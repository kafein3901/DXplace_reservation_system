// 自動の変化の反映と書き込み（docs/design/detailed/process/ledger.md#auto-transition-writes。RSV-13, RSV-16, RSV-19, RSV-21, LOG-3）
import { reservationColumns } from './event.js';
import { dueTransitions } from '../rules/transitions.js';
import { insertEvent } from '../store/events.js';
import { findTransitionCandidates, updateReservationStatus } from '../store/reservations.js';
import { listSettings } from '../store/settings.js';

// 各 API の読み書きを包む。自動の変化を先に反映し（RSV-22）、その後の状態で work(sql) を動かす。
// work が断る結果を返しても、反映した変化は残る。例外を投げたときだけ、両方とも取り消される
export function withAutoTransitions({ storage, nowMin }, work) {
  return storage.transactionSync(() => {
    applyAutoTransitions(storage.sql, nowMin);
    return work(storage.sql);
  });
}

// transactionSync の中で呼ぶ
export function applyAutoTransitions(sql, nowMin) {
  const candidates = findTransitionCandidates(sql, nowMin);
  const byId = new Map(candidates.map((reservation) => [reservation.id, reservation]));

  // 返された順（起きる時刻の順、同じなら番号の順）に1件ずつ
  for (const { reservationId, to, at } of dueTransitions(candidates, listSettings(sql), nowMin)) {
    const reservation = byId.get(reservationId);
    // 確保を解かれた時刻も記録の at も、ルール上の時刻にする（RSV-21、tables.md#reservations）
    updateReservationStatus(sql, reservationId, to, at);
    insertEvent(sql, {
      at,
      actor_kind: 'auto',
      kind: 'reservation_status',
      ...reservationColumns(reservation),
      // 時刻を書き換えないので start_at・end_at は入れない（tables.md#events）
      detail: { from: reservation.status, to },
    });
  }
}
