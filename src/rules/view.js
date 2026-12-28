// 予約状況・空きの一覧・自分の予約の残りの期限と確保を解かれた予約の期間
// （docs/design/detailed/process/availability.md#day-rules・docs/design/detailed/process/availability.md#free-devices・docs/design/detailed/process/my-reservations.md#remaining-and-released。VIW-1, VIW-4, VIW-6, VIW-7, RSV-20）
import { DAY_MS } from '../lib/time.js';
import { byStart, currentReservations, isActive } from './reservations.js';
import { settingAt } from './settings.js';
import { graceEndAt } from './transitions.js';

// 表示する状態：確保済み（予約済・利用中）と、利用があった時間帯（終了・管理者による終了）
const SHOWN = new Set(['reserved', 'in_use', 'finished', 'admin_finished']);

// その日にかかるか。長さが正なら [開始, 終了) と日の範囲が重なるか（TIM-2）。
// 長さ0（TIM-7 の利用終了）は開始時刻を含む日に出す
function touchesDay(reservation, dayStart, dayEnd) {
  const { start_at: start, end_at: end } = reservation;
  if (start === end) return dayStart <= start && start < dayEnd;
  return start < dayEnd && end > dayStart;
}

// reservations：store が引いた、その機器の予約（状態で絞らない）。自動の変化を反映した後のもの（process/rules.md#preconditions）。
// 残す予約を、開始時刻の順（同じなら番号の順）に並べて返す。要素はそのまま返し、項目は選ばない
export function daySlots(reservations, dayStart, dayEnd) {
  return reservations
    .filter((reservation) => SHOWN.has(reservation.status) && touchesDay(reservation, dayStart, dayEnd))
    .sort(byStart);
}

// 空きの一覧の1つの機器（process/availability.md#free-devices。VIW-4, RSV-20）。判定はなく、{ ok } の形にしない。
// deviceActive：その機器の確保中の予約の全件。自動の変化を反映した後のもの（process/rules.md#preconditions）。
// 今の予約（nowMin を含む確保中の予約）がなければ free で、until は次の確保の開始時刻（なければ null）。
// 利用中なら in_use で until は終了時刻、予約済なら reserved で until は猶予の終わり（graceEndAt）
export function deviceState(deviceActive, nowMin, settings) {
  const current = currentReservations(deviceActive, nowMin);
  // RSV-3 により同じ機器の確保中の予約は重ならない。2件以上なら別の誤りがあるので、黙って1件を選ばない
  if (current.length > 1) throw new Error('現在時刻を含む確保中の予約が2件以上ある');
  if (current.length === 1) {
    const reservation = current[0];
    if (reservation.status === 'in_use') return { state: 'in_use', until: reservation.end_at };
    return { state: 'reserved', until: graceEndAt(reservation, settings) };
  }
  const next = deviceActive.filter((reservation) => isActive(reservation) && reservation.start_at > nowMin).sort(byStart);
  return { state: 'free', until: next.length === 0 ? null : next[0].start_at };
}

// 自分の予約の残りを数える期限（process/my-reservations.md#remaining-and-released。VIW-7）。予約済は猶予の終わり（開始前の予約済にも返す）、
// 利用中は終了時刻。どちらも自動の変化の起きる時刻と同じ値になる
export function deadlineAt(reservation, settings) {
  if (reservation.status === 'reserved') return graceEndAt(reservation, settings);
  if (reservation.status === 'in_use') return reservation.end_at;
  throw new Error(`確保中でない予約の期限を求めた：${reservation.status}`);
}

// 確保を解かれた自分の予約を出す期間（process/my-reservations.md#remaining-and-released。VIW-6）。日数は表示する時点（nowMin）の値（RSV-25 の表の下の注）。
// since は nowMin から日数 × 24時間さかのぼった時刻で、境界を含む。日の区切り（0:00）にはそろえない
export function releasedRange(settings, nowMin) {
  const days = settingAt(settings, 'released_days', nowMin);
  return { days, since: nowMin - days * DAY_MS };
}
