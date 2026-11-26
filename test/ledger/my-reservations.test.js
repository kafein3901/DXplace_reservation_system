// 自分の予約・取消（api.md 8.29〜8.31。RSV-7, RSV-8, VIW-6, VIW-7）
import { describe, expect, test } from 'vitest';
import { MIN, T10, insertReservation, rows, withLedger } from './helpers.js';
import {
  STUDENT,
  TEACHER,
  at,
  body,
  codeOf,
  events,
  req,
  reservations,
  reserveReq,
  seed,
  send,
  setup,
} from './reservation-helpers.js';
import { SQL_MY_RESERVATIONS } from '../../src/store/reservations.js';

const myReq = (user, payload = STUDENT, options = {}) =>
  req('POST', '/api/my/reservations', { body: payload, user, ...options });
const cancelReq = (user, id, payload = STUDENT, options = {}) =>
  req('POST', `/api/reservations/${id}/cancel`, { body: payload, user, ...options });

const PAST_STATES = ['cancelled', 'no_show', 'finished', 'admin_cancelled', 'admin_finished'];
const allEvents = (state) => rows(state, 'SELECT * FROM events ORDER BY id');

describe('RSV-7 自分の予約の一覧', () => {
  test('RSV-7 予約済2件（別の機器）と予約なしの利用の利用中1件が開始時刻の順で出て、ほかは出ない', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { deviceId: 1, startAt: at(13), endAt: at(14), status: 'reserved' });
      insertReservation(state, { deviceId: 2, startAt: at(11), endAt: at(12), status: 'reserved' });
      insertReservation(state, { deviceId: 1, startAt: at(10), endAt: at(11), status: 'in_use', walkIn: 1 });
      for (const status of PAST_STATES) {
        insertReservation(state, { deviceId: 1, startAt: at(15), endAt: at(16), status });
      }
      insertReservation(state, { deviceId: 2, userId: 2, startAt: at(15), endAt: at(16), status: 'reserved' });

      const result = await send(ledger, myReq(user));
      expect(result.status).toBe(200);
      expect(result.setCookie).toMatch(/^__Host-dxp_user=/);
      // 終わりの状態の予約は released_at が NULL（記録がない）なので released にも出ない
      expect(result.body.data).toEqual({
        now: '2026-11-20T10:00',
        now_ms: T10,
        reservations: [
          {
            id: 3,
            device_id: 1,
            device_name: '3Dプリンタ1',
            start: '2026-11-20T10:00',
            end: '2026-11-20T11:00',
            status: 'in_use',
            deadline: '2026-11-20T11:00',
          },
          {
            id: 2,
            device_id: 2,
            device_name: 'PC1',
            start: '2026-11-20T11:00',
            end: '2026-11-20T12:00',
            status: 'reserved',
            deadline: '2026-11-20T11:15',
          },
          {
            id: 1,
            device_id: 1,
            device_name: '3Dプリンタ1',
            start: '2026-11-20T13:00',
            end: '2026-11-20T14:00',
            status: 'reserved',
            deadline: '2026-11-20T13:15',
          },
        ],
        released: [],
        released_days: 7,
      });
    });
  });

  test('RSV-7 予約がなければ reservations は空の配列。now は秒を切り捨てた時刻', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      const result = await send(ledger, myReq(user), { at: T10 + 59_999 });
      expect(result.body.data).toEqual({
        now: '2026-11-20T10:00',
        now_ms: T10 + 59_999,
        reservations: [],
        released: [],
        released_days: 7,
      });
    });
  });

  test('RSV-7 1つの項目は id・device_id・device_name・start・end・status・deadline だけで、学籍番号・名前を含まない', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { startAt: at(11), endAt: at(12), status: 'reserved' });
      const result = await send(ledger, myReq(user));
      expect(Object.keys(result.body.data.reservations[0]).sort()).toEqual(
        ['deadline', 'device_id', 'device_name', 'end', 'id', 'start', 'status'].sort(),
      );
      expect(result.text).not.toContain('12345678');
      expect(result.text).not.toContain('山田');
    });
  });

  test('MNG-1 機器の名前を変えた後の一覧では device_name が新しい名前', async () => {
    await withLedger(async (ledger, state) => {
      const { user, admin } = await setup(ledger);
      seed(state);
      insertReservation(state, { startAt: at(11), endAt: at(12), status: 'reserved' });
      const renamed = await send(
        ledger,
        req('POST', '/api/admin/devices/1/rename', { body: { name: '3Dプリンタ改' }, admin }),
      );
      expect(renamed.status).toBe(200);
      expect((await send(ledger, myReq(user))).body.data.reservations[0].device_name).toBe('3Dプリンタ改');
    });
  });

  test('RSV-21 猶予を過ぎた予約済・終了時刻を過ぎた利用中は出ず、無断不使用・終了になっている', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { startAt: at(9, 30), endAt: at(11), status: 'reserved' }); // 猶予の終わり 9:45
      insertReservation(state, { deviceId: 2, startAt: at(9), endAt: at(9, 50), status: 'in_use' });
      const result = await send(ledger, myReq(user), { at: T10 + 30_000 });
      expect(result.body.data.reservations).toEqual([]);
      expect(reservations(state).map((r) => r.status)).toEqual(['no_show', 'finished']);
      const status = events(state, 'reservation_status');
      expect(status.map((e) => [e.actor_kind, e.at, e.reservation_id]).sort((a, b) => a[2] - b[2])).toEqual([
        ['auto', at(9, 45), 1],
        ['auto', at(9, 50), 2],
      ]);
    });
  });

  test('RSV-21 段 1 で断ったときは変わらない', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { startAt: at(9), endAt: at(9, 50), status: 'in_use' });
      expect(codeOf(await send(ledger, myReq(user, { ...STUDENT, role: 'x' })))).toBe('INPUT_ROLE');
      expect(reservations(state)[0].status).toBe('in_use');
      expect(events(state, 'reservation_status')).toEqual([]);
    });
  });

  test('USR-4 教員の識別の組でも引ける', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { userId: 2, startAt: at(11), endAt: at(12), status: 'reserved' });
      const result = await send(ledger, myReq(user, TEACHER));
      expect(result.body.data.reservations.map((r) => r.id)).toEqual([1]);
    });
  });

  test('RSV-7 自分の予約の SQL は reservations_user_status を使う', async () => {
    await withLedger(async (_ledger, state) => {
      const plan = rows(state, `EXPLAIN QUERY PLAN ${SQL_MY_RESERVATIONS}`, 1)
        .map((r) => r.detail)
        .join('\n');
      expect(plan).toContain('reservations_user_status');
    });
  });
});

describe('VIW-7 自分の予約の残りを数える基準と期限', () => {
  test('VIW-7 時計が 10:00:30.123 のとき now_ms はその値そのもので now は 10:00。deadline は予約済・利用中ごとの期限', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { deviceId: 1, startAt: at(9, 55), endAt: at(11), status: 'reserved' });
      insertReservation(state, { deviceId: 2, startAt: at(9, 58), endAt: at(10, 5), status: 'reserved' });
      insertReservation(state, { deviceId: 1, startAt: at(13), endAt: at(14), status: 'reserved' });
      insertReservation(state, { deviceId: 2, startAt: at(9), endAt: at(9, 58), status: 'finished', releasedAt: at(9, 58) });
      insertReservation(state, { deviceId: 2, startAt: at(10, 5), endAt: at(11), status: 'reserved' });
      const result = await send(ledger, myReq(user), { at: T10 + 30_123 });
      expect(result.body.data.now_ms).toBe(T10 + 30_123);
      expect(result.body.data.now).toBe('2026-11-20T10:00');
      expect(result.body.data.reservations.map((r) => [r.id, r.deadline])).toEqual([
        [1, '2026-11-20T10:10'],
        [2, '2026-11-20T10:05'],
        [5, '2026-11-20T10:20'],
        [3, '2026-11-20T13:15'],
      ]);
    });
  });

  test('VIW-7 利用中 [9:00, 11:00) の deadline は 11:00', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { startAt: at(9), endAt: at(11), status: 'in_use' });
      const result = await send(ledger, myReq(user), { at: T10 + 30_000 });
      expect(result.body.data.reservations[0].deadline).toBe('2026-11-20T11:00');
    });
  });

  test('RSV-26 猶予を変えた後も、deadline は開始時刻の時点の猶予で求める', async () => {
    await withLedger(async (ledger, state) => {
      const { user, admin } = await setup(ledger);
      seed(state);
      insertReservation(state, { startAt: at(9, 55), endAt: at(11), status: 'reserved' }); // 開始を過ぎている
      insertReservation(state, { startAt: at(13), endAt: at(14), status: 'reserved' }); // 開始前
      const changed = await send(ledger, req('POST', '/api/admin/settings', { body: { key: 'grace_minutes', value: 5 }, admin }));
      expect(changed.status).toBe(200);
      const result = await send(ledger, myReq(user), { at: T10 + 30_000 });
      expect(result.body.data.reservations.map((r) => r.deadline)).toEqual(['2026-11-20T10:10', '2026-11-20T13:05']);
    });
  });

  test('VIW-7, RSV-21 deadline が 10:10 の予約済は、時計を 10:10:00 にして呼ぶと reservations から消え、released に no_show・10:10 で出る', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { startAt: at(9, 55), endAt: at(11), status: 'reserved' });
      expect((await send(ledger, myReq(user))).body.data.reservations[0].deadline).toBe('2026-11-20T10:10');
      const result = await send(ledger, myReq(user), { at: at(10, 10) });
      expect(result.body.data.reservations).toEqual([]);
      expect(result.body.data.released).toEqual([
        {
          id: 1,
          device_id: 1,
          device_name: '3Dプリンタ1',
          start: '2026-11-20T09:55',
          end: '2026-11-20T11:00',
          status: 'no_show',
          cause: null,
          released_at: '2026-11-20T10:10',
        },
      ]);
    });
  });
});

describe('VIW-6 確保を解かれた自分の予約', () => {
  test('VIW-6 5つの終わりの状態（予約なしの利用で始めたものを含む）が released_at の新しい順。同じ released_at なら番号の大きい順。他の利用者の予約、確保中は出ない', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      const span = { startAt: at(8), endAt: at(9) };
      const cancelled = insertReservation(state, { ...span, status: 'cancelled', releasedAt: at(7) + 12_345 });
      const noShow = insertReservation(state, { ...span, status: 'no_show', releasedAt: at(8, 15) });
      const finished = insertReservation(state, { ...span, status: 'finished', walkIn: 1, releasedAt: at(9) });
      const adminCancelled1 = insertReservation(state, { ...span, status: 'admin_cancelled', cause: 'device_deleted', releasedAt: at(9, 30) + 1 });
      const adminCancelled2 = insertReservation(state, { ...span, status: 'admin_cancelled', cause: 'device_deleted', releasedAt: at(9, 30) + 1 });
      const adminFinished = insertReservation(state, { ...span, status: 'admin_finished', cause: 'admin_action', releasedAt: at(8, 30) + 999 });
      insertReservation(state, { ...span, userId: 2, status: 'cancelled', releasedAt: at(9, 40) });
      insertReservation(state, { startAt: at(11), endAt: at(12), status: 'reserved' });

      const result = await send(ledger, myReq(user), { at: T10 + 30_000 });
      expect(result.body.data.released.map((r) => r.id)).toEqual([
        adminCancelled2,
        adminCancelled1,
        finished,
        adminFinished,
        noShow,
        cancelled,
      ]);
      expect(result.body.data.reservations.map((r) => r.status)).toEqual(['reserved']);
    });
  });

  test('VIW-6 予約がなければ released は空の配列', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      expect((await send(ledger, myReq(user))).body.data.released).toEqual([]);
    });
  });

  test('VIW-6 released_days が 7 のとき、released_at が nowMin − 7日ちょうどの予約は出て、その1ミリ秒前のものは出ない', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      const since = T10 - 7 * 24 * 60 * MIN;
      const edge = insertReservation(state, { startAt: at(8), endAt: at(9), status: 'cancelled', releasedAt: since });
      insertReservation(state, { startAt: at(8), endAt: at(9), status: 'cancelled', releasedAt: since - 1 });
      const result = await send(ledger, myReq(user), { at: T10 + 59_999 });
      expect(result.body.data.released_days).toBe(7);
      expect(result.body.data.released.map((r) => r.id)).toEqual([edge]);
    });
  });

  test('VIW-6 released_days を 1 に変えると、次の要求から released_days が 1 で、1日より前に解かれた予約が出ない', async () => {
    await withLedger(async (ledger, state) => {
      const { user, admin } = await setup(ledger);
      seed(state);
      const recent = insertReservation(state, { startAt: at(8), endAt: at(9), status: 'cancelled', releasedAt: T10 - 24 * 60 * MIN });
      const older = insertReservation(state, { startAt: at(8), endAt: at(9), status: 'cancelled', releasedAt: T10 - 24 * 60 * MIN - 1 });
      expect((await send(ledger, myReq(user))).body.data.released.map((r) => r.id)).toEqual([recent, older]);
      const changed = await send(ledger, req('POST', '/api/admin/settings', { body: { key: 'released_days', value: 1 }, admin }));
      expect(changed.status).toBe(200);
      const result = await send(ledger, myReq(user));
      expect(result.body.data.released_days).toBe(1);
      expect(result.body.data.released.map((r) => r.id)).toEqual([recent]);
    });
  });

  test('VIW-6, LOG-3 cause は管理者による取消が admin_action、機器の削除が device_deleted、管理者による終了が admin_action、ほかは null。削除した機器の予約の device_name は削除の時点の名前', async () => {
    await withLedger(async (ledger, state) => {
      const { user, admin } = await setup(ledger);
      seed(state);
      const deletedDevice = insertReservation(state, { deviceId: 2, startAt: at(11), endAt: at(12), status: 'reserved' });
      expect((await send(ledger, req('POST', '/api/admin/devices/2/delete', { body: {}, admin }), { at: T10 + 1_000 })).status).toBe(200);
      const byAdmin = insertReservation(state, { startAt: at(13), endAt: at(14), status: 'reserved' });
      expect((await send(ledger, req('POST', `/api/admin/reservations/${byAdmin}/cancel`, { body: {}, admin }), { at: T10 + 2_000 })).status).toBe(200);
      const finishedByAdmin = insertReservation(state, { startAt: at(9), endAt: at(11), status: 'in_use' });
      expect((await send(ledger, req('POST', `/api/admin/reservations/${finishedByAdmin}/finish`, { body: {}, admin }), { at: T10 + 3_000 })).status).toBe(200);
      const own = insertReservation(state, { startAt: at(15), endAt: at(16), status: 'reserved' });
      expect((await send(ledger, cancelReq(user, own), { at: T10 + 4_000 })).status).toBe(200);

      const result = await send(ledger, myReq(user), { at: T10 + 5_000 });
      const released = result.body.data.released;
      expect(released.map((r) => [r.id, r.status, r.cause, r.device_name])).toEqual([
        [own, 'cancelled', null, '3Dプリンタ1'],
        [finishedByAdmin, 'admin_finished', 'admin_action', '3Dプリンタ1'],
        [byAdmin, 'admin_cancelled', 'admin_action', '3Dプリンタ1'],
        [deletedDevice, 'admin_cancelled', 'device_deleted', 'PC1'],
      ]);
      expect(released[1]).toMatchObject({ end: '2026-11-20T10:00', released_at: '2026-11-20T10:00' });
      for (const item of released) {
        expect(Object.keys(item).sort()).toEqual(['cause', 'device_id', 'device_name', 'end', 'id', 'released_at', 'start', 'status']);
      }
    });
  });

  test('VIW-2 released の項目に学籍番号・名前・walk_in を含まない', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { startAt: at(8), endAt: at(9), status: 'finished', walkIn: 1, releasedAt: at(9) });
      const response = await send(ledger, myReq(user));
      expect(response.body.data.released).toHaveLength(1);
      expect(response.text).not.toContain('12345678');
      expect(response.text).not.toContain('山田');
      expect(response.text).not.toContain('walk_in');
    });
  });
});

describe('VIW-6 確保を解かれた時刻（released_at）を書く6つの経路（schema.md 2.3）', () => {
  // 予約の released_at と、その状態へ移った記録の at を返す
  function releasedAndEventAt(state, id) {
    const reservation = rows(state, 'SELECT status, released_at FROM reservations WHERE id = ?', id)[0];
    const event = rows(
      state,
      "SELECT at FROM events WHERE kind = 'reservation_status' AND reservation_id = ? AND json_extract(detail, '$.to') = ?",
      id,
      reservation.status,
    );
    expect(event).toHaveLength(1);
    return { status: reservation.status, releasedAt: reservation.released_at, eventAt: event[0].at };
  }

  test('VIW-6 自動の無断不使用と自動の終了は、ルール上の時刻（分の倍数）で、記録の at と同じ', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      const noShow = insertReservation(state, { deviceId: 1, startAt: at(9, 30), endAt: at(11), status: 'reserved' });
      const finished = insertReservation(state, { deviceId: 2, startAt: at(9), endAt: at(9, 50), status: 'in_use' });
      await send(ledger, myReq(user), { at: T10 + 30_123 });
      expect(releasedAndEventAt(state, noShow)).toEqual({ status: 'no_show', releasedAt: at(9, 45), eventAt: at(9, 45) });
      expect(releasedAndEventAt(state, finished)).toEqual({ status: 'finished', releasedAt: at(9, 50), eventAt: at(9, 50) });
    });
  });

  test('VIW-6 取消・利用終了は、秒を含む操作の時刻で、記録の at と同じ', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      const cancelled = insertReservation(state, { deviceId: 1, startAt: at(11), endAt: at(12), status: 'reserved' });
      const finished = insertReservation(state, { deviceId: 2, startAt: at(9), endAt: at(11), status: 'in_use' });
      expect((await send(ledger, cancelReq(user, cancelled), { at: T10 + 12_345 })).status).toBe(200);
      const finish = req('POST', `/api/reservations/${finished}/finish`, { body: STUDENT, user });
      expect((await send(ledger, finish, { at: T10 + 23_456 })).status).toBe(200);
      expect(releasedAndEventAt(state, cancelled)).toEqual({ status: 'cancelled', releasedAt: T10 + 12_345, eventAt: T10 + 12_345 });
      expect(releasedAndEventAt(state, finished)).toEqual({ status: 'finished', releasedAt: T10 + 23_456, eventAt: T10 + 23_456 });
    });
  });

  test('VIW-6 管理者による取消・管理者による終了・機器の削除による取消は、秒を含む操作の時刻で、記録の at と同じ', async () => {
    await withLedger(async (ledger, state) => {
      const { admin } = await setup(ledger);
      seed(state);
      const cancelled = insertReservation(state, { deviceId: 1, startAt: at(11), endAt: at(12), status: 'reserved' });
      const finished = insertReservation(state, { deviceId: 1, startAt: at(9), endAt: at(11), status: 'in_use' });
      const deleted = insertReservation(state, { deviceId: 2, startAt: at(11), endAt: at(12), status: 'reserved' });
      const adminReq = (path) => req('POST', path, { body: {}, admin });
      expect((await send(ledger, adminReq(`/api/admin/reservations/${cancelled}/cancel`), { at: T10 + 1_111 })).status).toBe(200);
      expect((await send(ledger, adminReq(`/api/admin/reservations/${finished}/finish`), { at: T10 + 2_222 })).status).toBe(200);
      expect((await send(ledger, adminReq('/api/admin/devices/2/delete'), { at: T10 + 3_333 })).status).toBe(200);
      expect(releasedAndEventAt(state, cancelled)).toEqual({ status: 'admin_cancelled', releasedAt: T10 + 1_111, eventAt: T10 + 1_111 });
      expect(releasedAndEventAt(state, finished)).toEqual({ status: 'admin_finished', releasedAt: T10 + 2_222, eventAt: T10 + 2_222 });
      expect(releasedAndEventAt(state, deleted)).toEqual({ status: 'admin_cancelled', releasedAt: T10 + 3_333, eventAt: T10 + 3_333 });
    });
  });

  test('VIW-6 利用開始・時間帯の変更では released_at は NULL のまま', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      const begun = insertReservation(state, { deviceId: 1, startAt: at(10), endAt: at(11), status: 'reserved' });
      const changed = insertReservation(state, { deviceId: 2, startAt: at(11), endAt: at(12), status: 'reserved' });
      expect((await send(ledger, req('POST', `/api/reservations/${begun}/begin`, { body: STUDENT, user }))).status).toBe(200);
      const change = req('POST', `/api/reservations/${changed}/change`, {
        body: { ...STUDENT, start: '2026-11-20T11:00', end: '2026-11-20T12:30' },
        user,
      });
      expect((await send(ledger, change)).status).toBe(200);
      expect(rows(state, 'SELECT status, released_at FROM reservations ORDER BY id')).toEqual([
        { status: 'in_use', released_at: null },
        { status: 'reserved', released_at: null },
      ]);
    });
  });
});

describe('RSV-8 取消', () => {
  test('RSV-8 本人の予約済を取り消すと cancelled になり、reservation_status が1行できる', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { startAt: at(11), endAt: at(12), status: 'reserved' });
      const result = await send(ledger, cancelReq(user, 1), { at: T10 + 30_123 });
      expect(result.status).toBe(200);
      expect(result.setCookie).toMatch(/^__Host-dxp_user=/);
      expect(result.body.data).toEqual({
        id: 1,
        device_id: 1,
        start: '2026-11-20T11:00',
        end: '2026-11-20T12:00',
        status: 'cancelled',
      });
      expect(reservations(state)[0]).toMatchObject({
        status: 'cancelled',
        cause: null,
        start_at: at(11),
        end_at: at(12),
      });
      const status = events(state, 'reservation_status');
      expect(status).toHaveLength(1);
      expect(status[0]).toMatchObject({
        at: T10 + 30_123,
        actor_kind: 'user',
        actor_admin_id: null,
        admin_id: null,
        reservation_id: 1,
        device_id: 1,
        user_id: 1,
      });
      expect(JSON.parse(status[0].detail)).toEqual({ from: 'reserved', to: 'cancelled' });
    });
  });

  test('RSV-8 取り消した直後に、同じ人が同じ機器の同じ時間帯を確保できる', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      expect((await send(ledger, reserveReq(user, body('11:00', '12:00')))).status).toBe(200);
      expect(codeOf(await send(ledger, reserveReq(user, body('11:00', '12:00'))))).toBe('RULE_OVERLAP');
      expect((await send(ledger, cancelReq(user, 1))).status).toBe(200);
      expect((await send(ledger, reserveReq(user, body('11:00', '12:00')))).status).toBe(200);
    });
  });

  test('RSV-8 件数の上限に達していた人が、1件取り消すと確保できる', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      for (const [start, end] of [
        ['11:00', '12:00'],
        ['12:00', '13:00'],
        ['13:00', '14:00'],
      ]) {
        expect((await send(ledger, reserveReq(user, body(start, end)))).status).toBe(200);
      }
      expect(codeOf(await send(ledger, reserveReq(user, body('14:00', '15:00'))))).toBe('RULE_COUNT');
      expect((await send(ledger, cancelReq(user, 2))).status).toBe(200);
      expect((await send(ledger, reserveReq(user, body('14:00', '15:00')))).status).toBe(200);
    });
  });

  test('RSV-8 開始時刻を過ぎて猶予の中の予約済は取り消せる', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { startAt: at(9, 50), endAt: at(11), status: 'reserved' }); // 猶予の終わり 10:05
      expect((await send(ledger, cancelReq(user, 1))).status).toBe(200);
      expect(reservations(state)[0].status).toBe('cancelled');
    });
  });

  test('RSV-8 開始時刻＋猶予がちょうど nowMin の予約済は無断不使用になり、取消は STATE_NOT_RESERVED（409）', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { startAt: at(9, 45), endAt: at(11), status: 'reserved' });
      const result = await send(ledger, cancelReq(user, 1), { at: T10 + 30_000 });
      expect(result.status).toBe(409);
      expect(codeOf(result)).toBe('STATE_NOT_RESERVED');
      expect(reservations(state)[0].status).toBe('no_show');
      const status = events(state, 'reservation_status');
      expect(status).toHaveLength(1);
      expect(status[0]).toMatchObject({ actor_kind: 'auto', at: T10 });
    });
  });

  test('RSV-8 2回目の取消は STATE_NOT_RESERVED で、表と events が変わらない', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { startAt: at(11), endAt: at(12), status: 'reserved' });
      expect((await send(ledger, cancelReq(user, 1))).status).toBe(200);
      const before = { reservations: reservations(state), events: allEvents(state) };
      expect(codeOf(await send(ledger, cancelReq(user, 1)))).toBe('STATE_NOT_RESERVED');
      expect(reservations(state)).toEqual(before.reservations);
      expect(allEvents(state)).toEqual(before.events);
    });
  });

  test.each([
    ['利用中', 0],
    ['予約なしの利用で始めた利用中', 1],
  ])('RSV-8 %sの取消は STATE_NOT_RESERVED で、表と events が変わらない', async (_, walkIn) => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { startAt: at(10), endAt: at(11), status: 'in_use', walkIn });
      const before = { reservations: reservations(state), events: allEvents(state) };
      expect(codeOf(await send(ledger, cancelReq(user, 1)))).toBe('STATE_NOT_RESERVED');
      expect(reservations(state)).toEqual(before.reservations);
      expect(allEvents(state)).toEqual(before.events);
    });
  });

  test.each([
    ['他の利用者の予約済', 'reserved'],
    ['他の利用者の取消済みの予約', 'cancelled'],
    ['ない番号', null],
  ])('RSV-8 %sは NOT_FOUND_RESERVATION（404）で、表が変わらない', async (_, status) => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      if (status !== null) insertReservation(state, { userId: 2, startAt: at(11), endAt: at(12), status });
      const before = { reservations: reservations(state), events: allEvents(state) };
      const result = await send(ledger, cancelReq(user, status === null ? 99 : 1));
      expect(result.status).toBe(404);
      expect(codeOf(result)).toBe('NOT_FOUND_RESERVATION');
      expect(reservations(state)).toEqual(before.reservations);
      expect(allEvents(state)).toEqual(before.events);
    });
  });
});

describe('USR-4 利用者がいない', () => {
  test('USR-4 識別の組の利用者がいなければ、一覧・取消とも NOT_FOUND_USER', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { startAt: at(11), endAt: at(12), status: 'reserved' });
      const nobody = { role: 'student', student_id: '99999999' };
      expect(codeOf(await send(ledger, myReq(user, nobody)))).toBe('NOT_FOUND_USER');
      expect(codeOf(await send(ledger, cancelReq(user, 1, nobody)))).toBe('NOT_FOUND_USER');
      expect(reservations(state)[0].status).toBe('reserved');
    });
  });
});

describe('RSV-23 ほぼ同時の取消', () => {
  test('RSV-23 同じ予約への取消を2つ同時に送ると、1つが成功し、もう1つが STATE_NOT_RESERVED', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { startAt: at(11), endAt: at(12), status: 'reserved' });
      const results = await Promise.all([send(ledger, cancelReq(user, 1)), send(ledger, cancelReq(user, 1))]);
      expect(results.map((r) => codeOf(r) ?? null).sort()).toEqual([null, 'STATE_NOT_RESERVED'].sort());
      expect(events(state, 'reservation_status')).toHaveLength(1);
    });
  });
});

describe('USR-2 認証', () => {
  test('USR-2 一覧・取消とも Cookie がないと AUTH_REQUIRED', async () => {
    await withLedger(async (ledger, state) => {
      await setup(ledger);
      seed(state);
      expect(codeOf(await send(ledger, myReq(undefined)))).toBe('AUTH_REQUIRED');
      expect(codeOf(await send(ledger, cancelReq(undefined, 1)))).toBe('AUTH_REQUIRED');
    });
  });

  test('USR-2 一覧・取消とも Origin がないと AUTH_ORIGIN', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      insertReservation(state, { startAt: at(11), endAt: at(12), status: 'reserved' });
      expect(codeOf(await send(ledger, myReq(user, STUDENT, { origin: null })))).toBe('AUTH_ORIGIN');
      expect(codeOf(await send(ledger, cancelReq(user, 1, STUDENT, { origin: null })))).toBe('AUTH_ORIGIN');
      expect(reservations(state)[0].status).toBe('reserved');
    });
  });

  test('ADM-1 管理者の Cookie だけでも AUTH_REQUIRED', async () => {
    await withLedger(async (ledger, state) => {
      const { admin } = await setup(ledger);
      seed(state);
      expect(codeOf(await send(ledger, myReq(undefined, STUDENT, { admin })))).toBe('AUTH_REQUIRED');
      expect(codeOf(await send(ledger, cancelReq(undefined, 1, STUDENT, { admin })))).toBe('AUTH_REQUIRED');
    });
  });
});

describe('API 経路と本文', () => {
  test.each(['0', '01', 'abc'])('API 取消の {id} が %s なら NOT_FOUND_API', async (id) => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      expect(codeOf(await send(ledger, cancelReq(user, id)))).toBe('NOT_FOUND_API');
    });
  });

  test('API 証明が有効で本文に role がないと、一覧・取消とも INPUT_BODY', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await setup(ledger);
      seed(state);
      const payload = { student_id: '12345678' };
      expect(codeOf(await send(ledger, myReq(user, payload)))).toBe('INPUT_BODY');
      expect(codeOf(await send(ledger, cancelReq(user, 1, payload)))).toBe('INPUT_BODY');
    });
  });
});
