// 機器と予約状況（docs/design/detailed/process/devices.md・docs/design/detailed/process/availability.md#day。MNG-1, MNG-2, VIW-1〜VIW-4, LOG-2〜LOG-4）
import { withAutoTransitions } from './auto.js';
import { adminEvent, reservationColumns } from './event.js';
import { ok, refuse, respond } from './respond.js';
import { hasStringFields } from '../lib/body.js';
import { DAY_MS, formatDate, formatDateTime, parseDate } from '../lib/time.js';
import { validateDeviceName } from '../lib/validate.js';
import { checkDeviceActive, checkDeviceCreate, checkDeviceDelete, checkDeviceRename } from '../rules/devices.js';
import { daySlots, deviceState } from '../rules/view.js';
import {
  findCurrentDeviceByName,
  findDevice,
  insertDevice,
  listCurrentDevices,
  markDeviceDeleted,
  updateDeviceName,
} from '../store/devices.js';
import { insertEvent } from '../store/events.js';
import {
  findActiveReservationsByDevice,
  findAllActiveReservations,
  findDayReservations,
  updateReservationAdminCancelled,
} from '../store/reservations.js';
import { listSettings } from '../store/settings.js';

// GET /api/admin/devices（process/devices.md#admin-list）
export function listDevicesForAdmin(context) {
  return ok({ devices: withAutoTransitions(context, listCurrentDevices) });
}

// GET /api/devices（process/availability.md#user-list。VIW-4, RSV-20）。機器ごとの空きの状態と、その状態がいつまでかを付ける。
// 利用者の番号・名前・学籍番号は含まない（VIW-2）。now は画面が今日の日を決めるのに使う（TIM-1）
export function listDevicesForUser(context) {
  const { nowMin } = context;
  const devices = withAutoTransitions(context, (sql) => {
    const settings = listSettings(sql);
    // 全機器の確保中の予約を1回で引き、機器の番号で分ける（tables.md#indexes）
    const byDevice = Map.groupBy(findAllActiveReservations(sql), (reservation) => reservation.device_id);
    return listCurrentDevices(sql).map((device) => {
      const { state, until } = deviceState(byDevice.get(device.id) ?? [], nowMin, settings);
      return { id: device.id, name: device.name, state, until: until === null ? null : formatDateTime(until) };
    });
  });
  return ok({ devices, now: formatDateTime(nowMin) });
}

// GET /api/devices/{id}/day?date=YYYY-MM-DD（process/availability.md#day。VIW-1〜VIW-3）。識別の組は受け取らない。
// 応答の項目はここで選び、学籍番号・生徒か教員か・予約の番号・予約なしの利用かは入れない（VIW-2）
export function deviceDay(context) {
  const { request, params, nowMin } = context;
  // 段 1。同じ名前が2つあれば最初の値。ここで断るときは何も書かず、自動の変化も反映しない
  const date = parseDate(new URL(request.url).searchParams.get('date'));
  if (!date.ok) return refuse(date.code);
  const dayStart = date.value;
  const dayEnd = dayStart + DAY_MS;

  const result = withAutoTransitions(context, (sql) => {
    const checked = checkDeviceActive(findDevice(sql, params.id));
    if (!checked.ok) return checked;
    const slots = daySlots(findDayReservations(sql, params.id, dayStart, dayEnd), dayStart, dayEnd);
    return { ok: true, data: { date: formatDate(dayStart), now: formatDateTime(nowMin), slots: slots.map(slotData) } };
  });
  return respond(result);
}

// 日をまたいでも切らない（画面が切って描く）。名前・期生・自己紹介は現在の値（USR-7, USR-11）
function slotData(slot) {
  return {
    start: formatDateTime(slot.start_at),
    end: formatDateTime(slot.end_at),
    status: slot.status,
    user_id: slot.user_id,
    name: slot.name,
    cohort: slot.cohort,
    intro: slot.intro,
  };
}

// 追加・名前の変更に共通の流れ：共4 → 段 1 → 自動の変化の反映 → decide(sql, 前後の空白を除いた名前)。
// 段 1 までで断るときは何も書かず、自動の変化も反映しない
function handleDeviceName(context, decide) {
  if (!hasStringFields(context.body, ['name'])) return refuse('INPUT_BODY');
  const name = validateDeviceName(context.body.name);
  if (!name.ok) return refuse(name.code);
  return respond(withAutoTransitions(context, (sql) => decide(sql, name.value)));
}

// 管理者が機器に行った操作を記録する
function recordDevice(sql, { now, auth }, kind, deviceId, detail) {
  insertEvent(sql, adminEvent(now, auth.admin, { kind, device_id: deviceId, detail }));
}

// POST /api/admin/devices（process/devices.md#create）
export function createDevice(context) {
  return handleDeviceName(context, (sql, name) => {
    const checked = checkDeviceCreate(findCurrentDeviceByName(sql, name));
    if (!checked.ok) return checked;
    const device = insertDevice(sql, { name, createdAt: context.now });
    recordDevice(sql, context, 'device_created', device.id, { name });
    return { ok: true, data: { id: device.id, name } };
  });
}

// POST /api/admin/devices/{id}/rename（process/devices.md#rename）。今と同じ名前なら何も書かない
export function renameDevice(context) {
  return handleDeviceName(context, (sql, name) => {
    const device = findDevice(sql, context.params.id);
    const checked = checkDeviceRename(device, findCurrentDeviceByName(sql, name), name);
    if (!checked.ok) return checked;
    if (checked.action === 'rename') {
      updateDeviceName(sql, device.id, name);
      recordDevice(sql, context, 'device_renamed', device.id, { before: { name: device.name }, after: { name } });
    }
    return { ok: true, data: { id: device.id, name } };
  });
}

// POST /api/admin/devices/{id}/delete（process/devices.md#delete）。利用中があれば何も変えない（MNG-2）。
// 受け付けたら、機器の削除を先に記録し、予約済の取消を番号の順に1件ずつ記録する（LOG-3）
export function deleteDevice(context) {
  const { params, auth, now } = context;
  const result = withAutoTransitions(context, (sql) => {
    const device = findDevice(sql, params.id);
    const active = device === null ? [] : findActiveReservationsByDevice(sql, device.id);
    const checked = checkDeviceDelete(device, active);
    if (!checked.ok) return checked;

    markDeviceDeleted(sql, device.id, now);
    recordDevice(sql, context, 'device_deleted', device.id, { name: device.name });

    const byId = new Map(active.map((reservation) => [reservation.id, reservation]));
    for (const id of checked.cancel) {
      updateReservationAdminCancelled(sql, id, 'device_deleted', now);
      insertEvent(
        sql,
        adminEvent(now, auth.admin, {
          kind: 'reservation_status',
          ...reservationColumns(byId.get(id)),
          detail: { from: 'reserved', to: 'admin_cancelled', cause: 'device_deleted' },
        }),
      );
    }
    return { ok: true, data: { id: device.id, name: device.name } };
  });
  return respond(result);
}
