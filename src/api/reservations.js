// 利用者の予約の操作（docs/design/detailed/process/users.md#acting-user・docs/design/detailed/process/reservations.md#create・docs/design/detailed/process/walk-ins.md#create・docs/design/detailed/process/my-reservations.md#list・docs/design/detailed/process/my-reservations.md#cancel・docs/design/detailed/process/reservation-change.md#change・docs/design/detailed/process/reservation-begin-finish.md#begin・docs/design/detailed/process/reservation-begin-finish.md#finish。
// RSV-2〜RSV-20, RSV-23, VIW-6, VIW-7, TIM-4, TIM-6, LOG-3）
// 記録の at は、時間帯の境界を決めないので秒を切り捨てない（TIM-5）
import { reservationColumns, userEvent } from './event.js';
import { handleUserInput } from './user-input.js';
import { formatDateTime, parseDateTime } from '../lib/time.js';
import {
  checkBegin,
  checkCancel,
  checkChange,
  checkFinish,
  checkMyReservations,
  checkReserve,
  checkWalkIn,
} from '../rules/reservations.js';
import { deadlineAt, releasedRange } from '../rules/view.js';
import { findDevice } from '../store/devices.js';
import { insertEvent } from '../store/events.js';
import {
  findActiveReservationsByDevice,
  findActiveReservationsByUser,
  findMyReleased,
  findMyReservations,
  findReservation,
  insertReservation,
  updateReservationBegin,
  updateReservationFinish,
  updateReservationStatus,
  updateReservationTimes,
} from '../store/reservations.js';
import { listSettings } from '../store/settings.js';

// 本文の device_id は正の安全な整数（process/reservations.md#create。小数・0・負の数・文字列は INPUT_BODY）
const hasDeviceId = (body) => Number.isSafeInteger(body.device_id) && body.device_id >= 1;

// 段 1 の時刻（start → end）
function validateTimes(body) {
  const start = parseDateTime(body.start);
  if (!start.ok) return start;
  const end = parseDateTime(body.end);
  if (!end.ok) return end;
  return { ok: true, start: start.value, end: end.value };
}

// 予約を書き換える API の応答の data（管理者の取消・終了も同じ形。process/reservations.md#create・process/admin-reservations.md#cancel）
export function reservationData(reservation) {
  return {
    id: reservation.id,
    device_id: reservation.device_id,
    start: formatDateTime(reservation.start_at),
    end: formatDateTime(reservation.end_at),
    status: reservation.status,
  };
}

const accepted = (reservation) => ({ ok: true, data: reservationData(reservation) });

// 利用者の操作を、対象の予約とともに記録する
function recordByUser(sql, now, kind, reservation, detail) {
  insertEvent(sql, userEvent(now, { kind, ...reservationColumns(reservation), detail }));
}

// 予約を1行足して記録する。確保と予約なしの利用で使う
function addReservation(sql, now, kind, values) {
  const reservation = insertReservation(sql, { ...values, createdAt: now });
  recordByUser(sql, now, kind, reservation, { start_at: reservation.start_at, end_at: reservation.end_at });
  return accepted(reservation);
}

// POST /api/reservations（process/reservations.md#create）
export function createReservation(context) {
  const { body, now, nowMin } = context;
  return handleUserInput(context, {
    fields: ['start', 'end'],
    accepts: hasDeviceId,
    validate: validateTimes,
    decide: (sql, user, { start, end }) => {
      const device = findDevice(sql, body.device_id);
      const checked = checkReserve({
        user,
        device,
        start,
        end,
        nowMin,
        settings: listSettings(sql),
        userActive: user === null ? [] : findActiveReservationsByUser(sql, user.id),
        deviceActive: device === null ? [] : findActiveReservationsByDevice(sql, device.id),
      });
      if (!checked.ok) return checked;
      return addReservation(sql, now, 'reservation_created', {
        deviceId: device.id,
        userId: user.id,
        startAt: start,
        endAt: end,
        status: 'reserved',
        walkIn: 0,
      });
    },
  });
}

// POST /api/walk-ins（process/walk-ins.md#create）。開始時刻は受け取らず、台帳が nowMin にする（RSV-17, TIM-4, RSV-24）。
// 本文に start があっても、知らない項目として読まない
export function startWalkIn(context) {
  const { body, now, nowMin } = context;
  return handleUserInput(context, {
    fields: ['end'],
    accepts: hasDeviceId,
    validate: ({ end }) => parseDateTime(end),
    decide: (sql, user, { value: end }) => {
      const device = findDevice(sql, body.device_id);
      // 利用者の予約は引かない（件数に数えない。RSV-17）
      const checked = checkWalkIn({
        user,
        device,
        end,
        nowMin,
        settings: listSettings(sql),
        deviceActive: device === null ? [] : findActiveReservationsByDevice(sql, device.id),
      });
      if (!checked.ok) return checked;
      // 最初から利用中なので、状態の変化の記録は書かない
      return addReservation(sql, now, 'walk_in_started', {
        deviceId: device.id,
        userId: user.id,
        startAt: checked.start,
        endAt: end,
        status: 'in_use',
        walkIn: 1,
      });
    },
  });
}

// POST /api/my/reservations（process/my-reservations.md#list。RSV-7, VIW-6, VIW-7）
export function listMyReservations(context) {
  const { now, nowMin } = context;
  return handleUserInput(context, {
    decide: (sql, user) => {
      const settings = listSettings(sql);
      const { days, since } = releasedRange(settings, nowMin);
      const checked = checkMyReservations({
        user,
        userActive: user === null ? [] : findMyReservations(sql, user.id),
        released: user === null ? [] : findMyReleased(sql, user.id, since),
        since,
      });
      if (!checked.ok) return checked;

      // 名前・期生・学籍番号・walk_in は入れない（process/my-reservations.md#list）
      const data = {
        now: formatDateTime(nowMin),
        // 残りの時間を数える基準。clock() から取った値そのもので、秒以下を切り捨てない（VIW-7）
        now_ms: now,
        reservations: checked.reservations.map((reservation) => ({
          ...myReservationData(reservation),
          deadline: formatDateTime(deadlineAt(reservation, settings)),
        })),
        // 並びは台帳が秒を含む released_at で決めたもの。released_at は分までの文字列で返す
        released: checked.released.map((reservation) => ({
          ...myReservationData(reservation),
          cause: reservation.cause,
          released_at: formatDateTime(reservation.released_at),
        })),
        released_days: days,
      };
      return { ok: true, data };
    },
  });
}

function myReservationData(reservation) {
  return {
    id: reservation.id,
    device_id: reservation.device_id,
    device_name: reservation.device_name,
    start: formatDateTime(reservation.start_at),
    end: formatDateTime(reservation.end_at),
    status: reservation.status,
  };
}

// POST /api/reservations/{id}/cancel（process/my-reservations.md#cancel。RSV-8）。予約は番号だけで引き、本人のものかは rules が確かめる
export function cancelReservation(context) {
  const { params, now } = context;
  return handleUserInput(context, {
    decide: (sql, user) => {
      const reservation = findReservation(sql, params.id);
      const checked = checkCancel({ user, reservation });
      if (!checked.ok) return checked;
      updateReservationStatus(sql, reservation.id, 'cancelled', now);
      recordByUser(sql, now, 'reservation_status', reservation, { from: 'reserved', to: 'cancelled' });
      return accepted({ ...reservation, status: 'cancelled' });
    },
  });
}

// POST /api/reservations/{id}/change（process/reservation-change.md#change。RSV-9〜RSV-12）。機器は受け取らない（RSV-9）。
// 変えない側も今の値を受け取り、今と同じ値の側を「変えない時刻」とする（process/reservation-change.md#change-rules）
export function changeReservation(context) {
  const { params, now, nowMin } = context;
  return handleUserInput(context, {
    fields: ['start', 'end'],
    validate: validateTimes,
    decide: (sql, user, { start, end }) => {
      const reservation = findReservation(sql, params.id);
      // 利用者の予約は引かない（件数を理由に断らない。RSV-12）
      const checked = checkChange({
        user,
        reservation,
        start,
        end,
        nowMin,
        settings: listSettings(sql),
        deviceActive: activeOnSameDevice(sql, reservation),
      });
      if (!checked.ok) return checked;
      if (checked.action === 'unchanged') return accepted(reservation);

      // 状態は変わらないので reservation_status は書かない
      updateReservationTimes(sql, reservation.id, start, end);
      recordByUser(sql, now, 'reservation_time_changed', reservation, {
        before: { start_at: reservation.start_at, end_at: reservation.end_at },
        after: { start_at: start, end_at: end },
      });
      return accepted({ ...reservation, start_at: start, end_at: end });
    },
  });
}

// その予約の機器の、予約済・利用中の予約。その予約自身を含む
function activeOnSameDevice(sql, reservation) {
  return reservation === null ? [] : findActiveReservationsByDevice(sql, reservation.device_id);
}

// POST /api/reservations/{id}/begin（process/reservation-begin-finish.md#begin。RSV-13〜RSV-16, RSV-6）。
// 開始時刻は受け取らず、rules が返した値を書く（RSV-15, TIM-4, RSV-24）
export function beginReservation(context) {
  const { params, now, nowMin } = context;
  return handleUserInput(context, {
    decide: (sql, user) => {
      const reservation = findReservation(sql, params.id);
      const checked = checkBegin({
        user,
        reservation,
        nowMin,
        settings: listSettings(sql),
        deviceActive: activeOnSameDevice(sql, reservation),
      });
      if (!checked.ok) return checked;

      updateReservationBegin(sql, reservation.id, checked.start);
      // 前倒しでも reservation_time_changed は書かず、1回の操作を1行にまとめる（tables.md#events）
      const detail = { from: 'reserved', to: 'in_use' };
      if (checked.start !== reservation.start_at) {
        detail.start_at = { before: reservation.start_at, after: checked.start };
      }
      recordByUser(sql, now, 'reservation_status', reservation, detail);
      return accepted({ ...reservation, status: 'in_use', start_at: checked.start });
    },
  });
}

// POST /api/reservations/{id}/finish（process/reservation-begin-finish.md#finish。RSV-18, RSV-19, TIM-7）。終了時刻は受け取らない（RSV-18, TIM-4）
export function finishReservation(context) {
  const { params, now, nowMin } = context;
  return handleUserInput(context, {
    decide: (sql, user) => {
      const reservation = findReservation(sql, params.id);
      const checked = checkFinish({ user, reservation, nowMin });
      if (!checked.ok) return checked;
      updateReservationFinish(sql, reservation.id, checked.end, now);
      // 予定していた終了時刻を before に残す（tables.md#reservations）
      recordByUser(sql, now, 'reservation_status', reservation, {
        from: 'in_use',
        to: 'finished',
        end_at: { before: reservation.end_at, after: checked.end },
      });
      return accepted({ ...reservation, status: 'finished', end_at: checked.end });
    },
  });
}
