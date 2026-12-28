// 機器（process/screens-admin.md#devices。MNG-1, MNG-2, VIW-5）
import { callApi } from '../api.js';
import { rowButton, rowText, setMessage, submitButton } from '../screen.js';
import { defineScreen, sendWith, showError } from './navigation.js';

const createForm = document.getElementById('device-create-form');
const createName = document.getElementById('device-create-name');
const empty = document.getElementById('device-empty');
const list = document.getElementById('device-list');
const renameForm = document.getElementById('device-rename-form');
const renameName = document.getElementById('device-rename-name');

// 名前の変更のフォームで扱っている機器 { id, name }。隠しているときは null
let renaming = null;

function showRenameForm(device) {
  renaming = device;
  renameName.value = device.name;
  renameForm.hidden = false;
  renameName.focus();
}

function hideRenameForm() {
  renaming = null;
  renameForm.hidden = true;
}

// 一覧を取り直して描く。文は消さない（取り直しが断られたときだけ、その文で置き換える。process/screens-user.md#overview）
async function load() {
  const result = await callApi('GET', '/api/admin/devices');
  if (!result.ok) return showError(result.code);
  const { devices } = result.data;
  empty.hidden = devices.length > 0;
  list.replaceChildren(...devices.map(deviceRow));
}

// 機器の URL は配っている場所のオリジンから作り、写せるように文字で出す（<a> にしない。VIW-5）
function deviceRow(device) {
  const item = document.createElement('li');
  item.append(
    rowText(device.name),
    rowText(`${location.origin}/?device=${device.id}`, 'name url'),
    rowButton('名前の変更', () => showRenameForm(device)),
    rowButton('削除', (button) => remove(device, button)),
  );
  return item;
}

// 成功したら文を出して一覧を取り直す。NOT_FOUND_DEVICE は文を出し、フォームを隠して一覧を取り直す。
// ほかのコードは一覧が変わっていないので、文だけを出して欄を残す
// doneText は応答の data から文を作る
function finish(result, doneText) {
  if (result.ok) {
    setMessage('devices', doneText(result.data), 'success');
  } else {
    showError(result.code);
    if (result.code !== 'NOT_FOUND_DEVICE') return;
    hideRenameForm();
  }
  load();
}

// 名前は欄の値のまま送る（前後の空白は台帳が除く）
createForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage('devices', '', null);
  const name = createName.value;
  if (name.trim() === '') return setMessage('devices', '名前を入れてください。', 'error');
  const result = await sendWith(submitButton(createForm), '/api/admin/devices', { name });
  if (result.ok) createName.value = '';
  finish(result, (created) => `「${created.name}」を追加しました。`);
});

// 同じ名前のまま決定しても成功する
renameForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage('devices', '', null);
  if (renaming === null) return;
  const name = renameName.value;
  if (name.trim() === '') return setMessage('devices', '名前を入れてください。', 'error');
  const result = await sendWith(submitButton(renameForm), `/api/admin/devices/${renaming.id}/rename`, { name });
  if (result.ok) hideRenameForm();
  finish(result, () => '名前を変えました。');
});

document.getElementById('device-rename-cancel').addEventListener('click', hideRenameForm);

// 確かめの文に件数は入れない（process/screens.md#confirm）
async function remove(device, button) {
  if (!confirm(`「${device.name}」を削除しますか？ この機器の予約済の予約はすべて取り消されます。`)) return;
  setMessage('devices', '', null);
  const result = await sendWith(button, `/api/admin/devices/${device.id}/delete`, {});
  if (result.ok && renaming?.id === device.id) hideRenameForm();
  finish(result, (removed) => `「${removed.name}」を削除しました。`);
}

defineScreen('devices', () => {
  hideRenameForm();
  load();
});
