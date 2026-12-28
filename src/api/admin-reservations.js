// 予約の管理（docs/design/detailed/process/admin-reservations.md。MNG-3, RSV-23, TIM-4, TIM-7, LOG-3, LOG-4）
import { withAutoTransitions } from './auto.js';
import { adminEvent, reservationColumns } from './event.js';
import { reservationData } from './reservations.js';
import { respond } from './respond.js';
import { formatDateTime } from '../lib/time.js';
import { checkAdminCancel, checkAdminFinish, checkDeviceReservations } from '../rules/admin-reservations.js';
import { findDevice } from '../store/devices.js';
import { insertEvent } from '../store/events.js';
import {
  findAdminDeviceReservations,
  findReservation,
  updateReservationAdminCancelled,
  updateReservationAdminFinished,
} from '../store/reservations.js';

// GET /api/admin/devices/{id}/reservations（process/admin-reservations.md#list）。管理者の API なので学籍番号を返す（MNG-3。VIW-2 は当てはまらない）
export function listDeviceReservationsForAdmin(context) {
  const result = withAutoTransitions(context, (sql) => {
    const device = findDevice(sql, context.params.id);
    const deviceActive = device === null ? [] : findAdminDeviceReservations(sql, device.id);
    const checked = checkDeviceReservations({ device, deviceActive });
    if (!checked.ok) return checked;
    const reservations = checked.reservations.map((reservation) => ({
      id: reservation.id,
      start: formatDateTime(reservation.start_at),
      end: formatDateTime(reservation.end_at),
      status: reservation.status,
      role: reservation.role,
      student_id: reservation.student_id,
      name: reservation.name,
    }));
    return { ok: true, data: { reservations } };
  });
  return respond(result);
}

// 管理者が予約の状態を変えたことを記録する
function recordStatusByAdmin(sql, { now, auth }, reservation, detail) {
  insertEvent(
    sql,
    adminEvent(now, auth.admin, { kind: 'reservation_status', ...reservationColumns(reservation), detail }),
  );
}

// POST /api/admin/reservations/{id}/cancel（process/admin-reservations.md#cancel）。本文は {} で、項目は読まない
export function cancelReservationByAdmin(context) {
  const result = withAutoTransitions(context, (sql) => {
    const reservation = findReservation(sql, context.params.id);
    const checked = checkAdminCancel({ reservation });
    if (!checked.ok) return checked;
    updateReservationAdminCancelled(sql, reservation.id, 'admin_action', context.now);
    // 時刻は変えないので start_at・end_at は入れない
    recordStatusByAdmin(sql, context, reservation, { from: 'reserved', to: 'admin_cancelled', cause: 'admin_action' });
    return { ok: true, data: reservationData({ ...reservation, status: 'admin_cancelled' }) };
  });
  return respond(result);
}

// POST /api/admin/reservations/{id}/finish（process/admin-reservations.md#finish）。終了時刻は受け取らない（MNG-3, TIM-4）。本文の end は読まない
export function finishReservationByAdmin(context) {
  const result = withAutoTransitions(context, (sql) => {
    const reservation = findReservation(sql, context.params.id);
    const checked = checkAdminFinish({ reservation, nowMin: context.nowMin });
    if (!checked.ok) return checked;
    updateReservationAdminFinished(sql, reservation.id, checked.end, context.now);
    // 予定していた終了時刻を before に残す（tables.md#reservations）
    recordStatusByAdmin(sql, context, reservation, {
      from: 'in_use',
      to: 'admin_finished',
      cause: 'admin_action',
      end_at: { before: reservation.end_at, after: checked.end },
    });
    return { ok: true, data: reservationData({ ...reservation, status: 'admin_finished', end_at: checked.end }) };
  });
  return respond(result);
}
