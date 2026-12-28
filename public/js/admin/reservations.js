// 予約の管理（process/screens-admin.md#reservations。MNG-3）
import { callApi } from '../api.js';
import { fillDeviceOptions, rowButton, rowText, setMessage } from '../screen.js';
import { displayRange } from '../time.js';
import { ROLE_LABELS } from './labels.js';
import { defineScreen, sendWith, showError } from './navigation.js';

const deviceField = document.getElementById('manage-device');
const refresh = document.getElementById('manage-refresh');
const noDevices = document.getElementById('manage-no-devices');
const empty = document.getElementById('manage-empty');
const list = document.getElementById('manage-list');

const STATUS_LABELS = { reserved: '予約済', in_use: '利用中' };

// 選んでいる機器の番号。なければ null
let deviceId = null;

function clearList() {
  list.replaceChildren();
  empty.hidden = true;
}

// 開いたときの 1：機器の選択肢を作り直す。選んでいた機器が選択肢にあればそれを、なければ最初の機器を選ぶ（process/screens-user.md#day と同じ）。
// 機器があれば 2 に進む
async function loadDevices() {
  const result = await callApi('GET', '/api/admin/devices');
  if (!result.ok) return showError(result.code);
  const { devices } = result.data;
  if (!devices.some((device) => device.id === deviceId)) deviceId = devices[0]?.id ?? null;
  fillDeviceOptions(deviceField, devices, deviceId);
  noDevices.hidden = devices.length > 0;
  refresh.disabled = devices.length === 0;
  if (deviceId === null) return clearList();
  await loadReservations();
}

// 開いたときの 2：選んでいる機器の予約済・利用中の一覧を取り直して描く（process/admin-reservations.md#list）。文は消さない（process/screens-user.md#overview）
async function loadReservations() {
  if (deviceId === null) return;
  const result = await callApi('GET', `/api/admin/devices/${deviceId}/reservations`);
  if (!result.ok) return showErrorAndReload(result.code);
  const { reservations } = result.data;
  empty.hidden = reservations.length > 0;
  list.replaceChildren(...reservations.map(reservationRow));
}

const OPERATIONS = {
  reserved: { label: '取消', action: 'cancel', confirm: 'この予約を取り消しますか？', done: '取り消しました。' },
  in_use: { label: '終了', action: 'finish', confirm: 'この利用を終了させますか？', done: '利用を終了させました。' },
};

// 1行は「時間帯 状態 生徒か教員か 学籍番号 名前」と操作のボタン。ボタンは status だけで決める。
// 学籍番号は MNG-3 により出す（VIW-2 は管理者の画面には当てはまらない）
function reservationRow(reservation) {
  const item = document.createElement('li');
  const operation = reservation.status === 'reserved' ? OPERATIONS.reserved : OPERATIONS.in_use;
  item.append(
    rowText(
      [
        displayRange(reservation.start, reservation.end),
        STATUS_LABELS[reservation.status],
        ROLE_LABELS[reservation.role],
        reservation.student_id,
        reservation.name,
      ].join(' '),
    ),
    rowButton(operation.label, (button) => operate(reservation.id, button, operation)),
  );
  return item;
}

// 予約のコードは文を出して一覧を取り直し、NOT_FOUND_DEVICE は機器の選択肢から読み直す
function showErrorAndReload(code) {
  showError(code);
  if (code === 'NOT_FOUND_RESERVATION' || code === 'STATE_NOT_RESERVED' || code === 'STATE_NOT_IN_USE') {
    loadReservations();
  } else if (code === 'NOT_FOUND_DEVICE') {
    loadDevices();
  }
}

async function operate(id, button, operation) {
  if (!confirm(operation.confirm)) return;
  setMessage('reservations', '', null);
  const result = await sendWith(button, `/api/admin/reservations/${id}/${operation.action}`, {});
  if (!result.ok) return showErrorAndReload(result.code);
  setMessage('reservations', operation.done, 'success');
  loadReservations();
}

// 機器を変えたとき、「最新にする」を押したときは 2 だけを行う
deviceField.addEventListener('change', () => {
  deviceId = Number(deviceField.value);
  setMessage('reservations', '', null);
  clearList();
  loadReservations();
});

refresh.addEventListener('click', () => {
  setMessage('reservations', '', null);
  loadReservations();
});

defineScreen('reservations', loadDevices);
