// 予約状況・空きの一覧・自分の予約の残りの期限と確保を解かれた予約の期間（process/availability.md#day-rules・process/availability.md#free-devices・process/my-reservations.md#remaining-and-released）
import { describe, expect, test } from 'vitest';
import { daySlots, deadlineAt, deviceState, releasedRange } from '../../src/rules/view.js';

const H = 3_600_000;
const DAY_START = Date.UTC(2026, 10, 19, 15, 0); // 2026-11-20T00:00（日本時間）
const DAY_END = DAY_START + 24 * H;

let nextId = 1;
const r = (startHour, endHour, status = 'reserved', id = nextId++) => ({
  id,
  start_at: DAY_START + startHour * H,
  end_at: DAY_START + endHour * H,
  status,
});
const ids = (list) => daySlots(list, DAY_START, DAY_END).map((x) => x.id);

describe('VIW-1 表示する状態（daySlots）', () => {
  test.each(['reserved', 'in_use', 'finished', 'admin_finished'])('VIW-1 %s は残す', (status) => {
    const x = r(10, 11, status);
    expect(ids([x])).toEqual([x.id]);
  });

  test.each(['cancelled', 'no_show', 'admin_cancelled'])('VIW-1 %s は残さない', (status) => {
    expect(ids([r(10, 11, status)])).toEqual([]);
  });
});

describe('VIW-1 その日にかかるか（daySlots。TIM-2）', () => {
  test.each([
    ['日の中に収まる', 10, 11],
    ['前の日の 23:00〜その日の 1:00', -1, 1],
    ['その日の 23:00〜次の日の 1:00', 23, 25],
    ['前の日から次の日まで', -2, 26],
    ['開始がちょうど日の始まり', 0, 1],
    ['長さ0で開始が日の始まりちょうど', 0, 0],
    ['長さ0で開始が 23:59', 23 + 59 / 60, 23 + 59 / 60],
  ])('VIW-1 %s は残す', (_, start, end) => {
    const x = r(start, end, 'finished');
    expect(ids([x])).toEqual([x.id]);
  });

  test.each([
    ['終了がちょうど日の始まり（長さが正）', -1, 0],
    ['開始がちょうど次の日の始まり', 24, 25],
    ['長さ0で開始が次の日の始まり', 24, 24],
  ])('VIW-1 %s は残さない', (_, start, end) => {
    expect(ids([r(start, end, 'finished')])).toEqual([]);
  });
});

describe('VIW-1 並び（daySlots）', () => {
  test('VIW-1 開始時刻の順。同じ開始時刻なら番号の順', () => {
    const a = r(12, 13, 'reserved', 30);
    const b = r(9, 10, 'finished', 20);
    const c = r(12, 12, 'finished', 10);
    expect(ids([a, b, c])).toEqual([20, 10, 30]);
  });

  test('VIW-1 引数を書き換えず、要素はそのまま返す', () => {
    const a = r(12, 13);
    const b = r(9, 10);
    const list = [a, b];
    const result = daySlots(list, DAY_START, DAY_END);
    expect(list).toEqual([a, b]);
    expect(result[0]).toBe(b);
  });
});

const MIN = 60_000;
const NOW = DAY_START + 10 * H; // 10:00
const SETTINGS = [
  { id: 1, key: 'max_count', value: 3, effective_at: 0 },
  { id: 2, key: 'grace_minutes', value: 15, effective_at: 0 },
  { id: 3, key: 'max_length_minutes', value: 1440, effective_at: 0 },
  { id: 4, key: 'released_days', value: 7, effective_at: 0 },
];
// 2026-11-20 の日本時間の時と分
const t = (hour, minute = 0) => DAY_START + hour * H + minute * MIN;
const res = (start, end, status = 'reserved', extra = {}) => ({
  id: nextId++,
  device_id: 1,
  start_at: start,
  end_at: end,
  status,
  walk_in: 0,
  ...extra,
});
const RELEASED_STATES = ['cancelled', 'no_show', 'admin_cancelled', 'finished', 'admin_finished'];

describe('VIW-4 空いている機器（deviceState の free）', () => {
  test('VIW-4 予約がなければ until は null', () => {
    expect(deviceState([], NOW, SETTINGS)).toEqual({ state: 'free', until: null });
  });

  test('VIW-4 予約済 [10:30, 11:00) と [12:00, 13:00) なら until は 10:30', () => {
    const list = [res(t(12), t(13)), res(t(10, 30), t(11))];
    expect(deviceState(list, NOW, SETTINGS)).toEqual({ state: 'free', until: t(10, 30) });
  });

  test('VIW-4 ちょうど nowMin に終わる利用中 [9:00, 10:00) と予約済 [10:01, 11:00) なら free で until は 10:01（TIM-2）', () => {
    const list = [res(t(9), t(10), 'in_use'), res(t(10, 1), t(11))];
    expect(deviceState(list, NOW, SETTINGS)).toEqual({ state: 'free', until: t(10, 1) });
  });

  test('VIW-4 利用中の予約も次の確保に数える', () => {
    expect(deviceState([res(t(11), t(12), 'in_use')], NOW, SETTINGS)).toEqual({ state: 'free', until: t(11) });
  });

  test.each(RELEASED_STATES)('VIW-4 %s の予約は見ない', (status) => {
    const list = [res(t(9), t(11), status), res(t(10, 30), t(11), status)];
    expect(deviceState(list, NOW, SETTINGS)).toEqual({ state: 'free', until: null });
  });

  test('VIW-4 次の日の予約だけなら until はその開始時刻', () => {
    expect(deviceState([res(t(24 + 9), t(24 + 10))], NOW, SETTINGS)).toEqual({ state: 'free', until: t(24 + 9) });
  });
});

describe('VIW-4 利用中の機器（deviceState の in_use）', () => {
  test('VIW-4 利用中 [9:00, 11:00) なら until は 11:00', () => {
    const list = [res(t(9), t(11), 'in_use'), res(t(12), t(13))];
    expect(deviceState(list, NOW, SETTINGS)).toEqual({ state: 'in_use', until: t(11) });
  });

  test('VIW-4 予約なしの利用で始めたものも同じ', () => {
    const list = [res(t(9), t(11), 'in_use', { walk_in: 1 })];
    expect(deviceState(list, NOW, SETTINGS)).toEqual({ state: 'in_use', until: t(11) });
  });
});

describe('VIW-4 予約済の機器（deviceState の reserved）', () => {
  test('VIW-4 予約済 [9:55, 11:00) なら until は 10:10（猶予の終わり）', () => {
    expect(deviceState([res(t(9, 55), t(11))], NOW, SETTINGS)).toEqual({ state: 'reserved', until: t(10, 10) });
  });

  test('VIW-4 予約済 [10:00, 10:05)（猶予より短い）なら until は 10:05', () => {
    expect(deviceState([res(t(10), t(10, 5))], NOW, SETTINGS)).toEqual({ state: 'reserved', until: t(10, 5) });
  });

  test('VIW-4 ちょうど nowMin に始まる予約済 [10:00, 11:00) なら reserved で until は 10:15（TIM-2）', () => {
    expect(deviceState([res(t(10), t(11))], NOW, SETTINGS)).toEqual({ state: 'reserved', until: t(10, 15) });
  });

  test('RSV-26 開始時刻の時点で猶予が 5分の履歴なら until は 10:05', () => {
    const settings = [...SETTINGS, { id: 5, key: 'grace_minutes', value: 5, effective_at: t(9) }];
    expect(deviceState([res(t(10), t(11))], NOW, settings)).toEqual({ state: 'reserved', until: t(10, 5) });
  });
});

describe('RSV-3 空きの一覧の前提（deviceState）', () => {
  test('RSV-3 今の予約が2件ある引数で例外を投げる', () => {
    expect(() => deviceState([res(t(9), t(11), 'in_use'), res(t(9, 30), t(10, 30))], NOW, SETTINGS)).toThrow();
  });

  test('RSV-3 引数を書き換えない', () => {
    const list = [res(t(12), t(13)), res(t(10, 30), t(11))];
    const copy = structuredClone(list);
    deviceState(list, NOW, SETTINGS);
    expect(list).toEqual(copy);
  });
});

describe('VIW-7 自分の予約の残りを数える期限（deadlineAt）', () => {
  test('VIW-7 予約済 [10:00, 11:00) は 10:15（猶予 15分）', () => {
    expect(deadlineAt(res(t(10), t(11)), SETTINGS)).toBe(t(10, 15));
  });

  test('VIW-7 予約済 [10:00, 10:05) は 10:05', () => {
    expect(deadlineAt(res(t(10), t(10, 5)), SETTINGS)).toBe(t(10, 5));
  });

  test('VIW-7 利用中 [9:00, 11:00) は 11:00', () => {
    expect(deadlineAt(res(t(9), t(11), 'in_use'), SETTINGS)).toBe(t(11));
  });

  test('VIW-7 開始前の予約済 [13:00, 14:00) は 13:15', () => {
    expect(deadlineAt(res(t(13), t(14)), SETTINGS)).toBe(t(13, 15));
  });

  test.each(RELEASED_STATES)('VIW-7 %s の予約で例外を投げる', (status) => {
    expect(() => deadlineAt(res(t(10), t(11), status), SETTINGS)).toThrow();
  });
});

describe('VIW-6 確保を解かれた予約を出す期間（releasedRange）', () => {
  test('VIW-6 初期データだけなら days は 7、since は nowMin − 7 × 86400000', () => {
    expect(releasedRange(SETTINGS, NOW)).toEqual({ days: 7, since: NOW - 7 * 86_400_000 });
  });

  test('VIW-6 released_days を 1 に変えた履歴（effective_at が nowMin ちょうど）なら days は 1', () => {
    const settings = [...SETTINGS, { id: 5, key: 'released_days', value: 1, effective_at: NOW }];
    expect(releasedRange(settings, NOW)).toEqual({ days: 1, since: NOW - 86_400_000 });
  });

  test('VIW-6 effective_at が nowMin より後の変更は使わない', () => {
    const settings = [...SETTINGS, { id: 5, key: 'released_days', value: 1, effective_at: NOW + MIN }];
    expect(releasedRange(settings, NOW).days).toBe(7);
  });

  test('VIW-6 since は日の区切り（0:00）にそろえない', () => {
    const now = t(10, 37);
    expect(releasedRange(SETTINGS, now).since).toBe(now - 7 * 86_400_000);
  });
});
