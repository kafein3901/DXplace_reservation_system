// 自分の予約（process/screens-user.md#my-reservations。RSV-7〜RSV-19, VIW-6, VIW-7）
import { currentScreen, refreshButton, rowButton, rowText, setMessage, submitButton } from '../screen.js';
import { displayDateTime, displayRange } from '../time.js';
import { identity, onUserChange, user } from './current-user.js';
import { defineScreen, showError } from './navigation.js';
import { createRemaining, startRemaining, stopRemaining } from './remaining.js';
import { request, sendWith } from './request.js';
import { now, setNow } from './server-now.js';

const mineList = document.getElementById('mine-list');
const mineNone = document.getElementById('mine-none');
const releasedHeading = document.getElementById('released-heading');
const releasedList = document.getElementById('released-list');
const releasedNone = document.getElementById('released-none');

// 一覧を取り直して描き、残りの時間を数え直す（process/my-reservations.md#list）。
// 文は消さず（process/screens-user.md#overview）、時間帯の変更のフォームにも触れない。
// 断られた・届かなかったときは、前の一覧と前の基準のまま数え続ける
async function load() {
  if (user === null) return showError('NOT_FOUND_USER');
  const result = await request('POST', '/api/my/reservations', identity());
  if (!result.ok) return showError(result.code);
  // 応答の前にほかの画面に移っていれば描かず、数え始めない（次に出すときに取り直す）
  if (currentScreen() !== 'mine') return;
  const { reservations, released, released_days: days, now_ms: nowMs } = result.data;
  setNow(result.data.now);

  const rows = reservations.map(createRemaining);
  mineList.replaceChildren(...rows.map(mineRow));
  mineNone.hidden = reservations.length > 0;
  releasedHeading.textContent = `確保を解かれた予約（${days}日以内）`;
  releasedList.replaceChildren(...released.map(releasedRow));
  releasedNone.hidden = released.length > 0;
  startRemaining(rows, nowMs, load);
}

// 前の利用者の表示を消す
onUserChange(() => {
  stopRemaining();
  mineList.replaceChildren();
  mineNone.hidden = true;
  releasedList.replaceChildren();
  releasedNone.hidden = true;
});

const MINE_STATUS_LABELS = { reserved: '予約済', in_use: '利用中' };

// 1行は「機器の名前 時間帯 状態 残り」と操作のボタンで、残りが 0 になったときの文を下に出す。
// ボタンは status だけで決める。利用開始は開始時刻より前でも出し、前倒しできるかは台帳に任せる（RSV-15, RSV-24）
function mineRow({ reservation, label, note }) {
  const time = displayRange(reservation.start, reservation.end);
  const item = document.createElement('li');
  item.append(rowText(`${reservation.device_name} ${time} ${MINE_STATUS_LABELS[reservation.status]}`), label);
  const retime = rowButton('時間帯の変更', () => showRetimeForm(reservation));
  if (reservation.status === 'reserved') {
    item.append(operationButton('取消', reservation, OPERATIONS.cancel), retime, operationButton('利用開始', reservation, OPERATIONS.begin));
  } else if (reservation.status === 'in_use') {
    item.append(retime, operationButton('利用終了', reservation, OPERATIONS.finish));
  }
  item.append(note);
  return item;
}

const RELEASED_STATUS_LABELS = {
  cancelled: '取消',
  no_show: '無断不使用',
  finished: '終了',
  admin_cancelled: '管理者による取消',
  admin_finished: '管理者による終了',
};

const CAUSE_LABELS = { admin_action: '管理者の操作', device_deleted: '機器の削除' };

// 確保を解かれた予約（process/screens-user.md#released。VIW-6）。並びは応答の順のまま。操作のボタンと残りは出さない
function releasedRow(reservation) {
  let status = RELEASED_STATUS_LABELS[reservation.status] ?? '';
  if (Object.hasOwn(CAUSE_LABELS, reservation.cause ?? '')) status += `（${CAUSE_LABELS[reservation.cause]}）`;
  const item = document.createElement('li');
  item.append(
    rowText(
      [
        displayDateTime(reservation.released_at),
        reservation.device_name,
        displayRange(reservation.start, reservation.end),
        status,
      ].join(' '),
    ),
  );
  return item;
}

// ---- 予約の操作 ----

// 取消は process/my-reservations.md#cancel（RSV-8）、利用開始は process/reservation-begin-finish.md#begin（RSV-14, RSV-15）、利用終了は process/reservation-begin-finish.md#finish（RSV-18）。
// confirm は取り消せない操作だけ（process/screens.md#confirm）
const OPERATIONS = {
  cancel: { action: 'cancel', confirm: 'この予約を取り消しますか？', done: '取り消しました。' },
  begin: { action: 'begin', confirm: null, done: '利用を開始しました。' },
  finish: { action: 'finish', confirm: '利用を終了しますか？', done: '利用を終了しました。' },
};

function operationButton(text, reservation, operation) {
  return rowButton(text, (button) => {
    if (operation.confirm !== null && !confirm(operation.confirm)) return;
    setMessage('mine', '', null);
    if (user === null) return showError('NOT_FOUND_USER');
    return operate(button, `/api/reservations/${reservation.id}/${operation.action}`, {}, operation.done);
  });
}

// 表示が古いので、文を出したうえで一覧を取り直すコード
const STALE = new Set(['NOT_FOUND_RESERVATION', 'STATE_NOT_RESERVED', 'STATE_NOT_ACTIVE', 'STATE_NOT_IN_USE']);

// 識別の組に values を足して送り、文を出して一覧を取り直す。STALE でないコードでは、文だけを出してフォームを残す
async function operate(button, path, values, done) {
  const result = await sendWith(button, path, { ...identity(), ...values });
  if (result.ok) setMessage('mine', done, 'success');
  else showError(result.code);
  if (result.ok || STALE.has(result.code)) {
    hideRetimeForm();
    await load();
  }
}

// ---- 時間帯の変更（RSV-9〜RSV-12） ----

const retimeForm = document.getElementById('retime-form');
const retimeDeviceLabel = document.getElementById('retime-device');
const retimeStartField = document.getElementById('retime-start');
const retimeStartNote = document.getElementById('retime-start-note');
const retimeEndField = document.getElementById('retime-end');

// フォームで変えている予約。隠しているときは null
let retimeTarget = null;

// その予約の機器の名前と、今の start・end を初期値にした欄を出す。
// 利用中（RSV-10）、または開始時刻を過ぎた予約済（RSV-11）は開始の欄を止める。比べるのは文字列どうし（process/screens-user.md#day）
function showRetimeForm(reservation) {
  setMessage('mine', '', null);
  retimeTarget = reservation;
  retimeDeviceLabel.textContent = reservation.device_name; // SEC-1
  retimeStartField.value = reservation.start;
  retimeEndField.value = reservation.end;
  const startFixed = reservation.status === 'in_use' || (now !== null && reservation.start <= now);
  retimeStartField.disabled = startFixed;
  retimeStartNote.hidden = !startFixed;
  retimeForm.hidden = false;
}

function hideRetimeForm() {
  retimeTarget = null;
  retimeForm.hidden = true;
}

retimeForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage('mine', '', null);
  if (user === null) return showError('NOT_FOUND_USER');
  if (retimeTarget === null) return;
  // 変えない側も今の値を送る。disabled の欄も値を読んで送る（process/reservation-change.md#change）
  const start = retimeStartField.value;
  const end = retimeEndField.value;
  if (start === '' || end === '') return setMessage('mine', '開始時刻と終了時刻を入れてください。', 'error');
  await operate(submitButton(retimeForm), `/api/reservations/${retimeTarget.id}/change`, { start, end }, '時間帯を変えました。');
});

document.getElementById('retime-cancel').addEventListener('click', hideRetimeForm);

// ---- 取り直すとき ----

function reopen() {
  hideRetimeForm();
  return load();
}

refreshButton('mine-refresh', 'mine', reopen);

// 残りの時間は自分の予約の画面を出している間だけ数える（process/screens-user.md#remaining）
defineScreen('mine', {
  onShow: () => {
    if (user !== null) reopen();
  },
  onLeave: stopRemaining,
});

// 画面が前面に戻ったら、自分の予約の画面を出していれば取り直す（スマートフォンが眠っている間に
// performance.now() の進みが止まることがあるため）。ほかの画面では何もしない（次に出すときに取り直す）
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && currentScreen() === 'mine' && user !== null) load();
});
