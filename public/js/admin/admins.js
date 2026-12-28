// 管理者のアカウント（process/screens-admin.md#admins。ADM-2）
import { callApi } from '../api.js';
import { rowButton, rowText, setMessage, submitButton } from '../screen.js';
import { admin, defineScreen, leave, sendWith, showError } from './navigation.js';

const list = document.getElementById('admin-list');
const createForm = document.getElementById('admin-create-form');
const createId = document.getElementById('admin-create-id');
const createName = document.getElementById('admin-create-name');
const createPassword = document.getElementById('admin-create-password');
const resetForm = document.getElementById('admin-reset-form');
const resetTarget = document.getElementById('admin-reset-target');
const resetPassword = document.getElementById('admin-reset-password');

const adminText = (target) => `${target.display_name}（${target.login_id}）`;

// 設定し直しのフォームで扱っている管理者 { id, login_id, display_name }。隠しているときは null
let resetting = null;

function showResetForm(target) {
  resetting = target;
  resetTarget.textContent = adminText(target);
  resetPassword.value = '';
  resetForm.hidden = false;
  resetPassword.focus();
}

function hideResetForm() {
  resetting = null;
  resetPassword.value = '';
  resetForm.hidden = true;
}

// 一覧を取り直して描く（process/admins.md#list）。文は消さない（process/screens-user.md#overview）
async function load() {
  const result = await callApi('GET', '/api/admin/admins');
  if (!result.ok) return showError(result.code);
  list.replaceChildren(...result.data.admins.map(adminRow));
}

// 1行は「名前（ID）」と操作のボタン。
// 自分の行は「（自分）」を付け、設定し直しを出さない（process/admins.md#reset-password）。削除は出す（ADM-2）
function adminRow(target) {
  const self = admin !== null && target.id === admin.id;
  const item = document.createElement('li');
  item.append(rowText(self ? `${adminText(target)}（自分）` : adminText(target)));
  if (!self) item.append(rowButton('パスワードの設定し直し', () => showResetForm(target)));
  item.append(rowButton('削除', (button) => remove(target, self, button)));
  return item;
}

// NOT_FOUND_ADMIN は文を出し、フォームを隠して一覧を取り直す。
// 入力のコードと RULE_ADMIN_* は一覧が変わっていないので、文だけを出して欄を残す
function showErrorAndReload(code) {
  showError(code);
  if (code === 'NOT_FOUND_ADMIN') {
    hideResetForm();
    load();
  }
}

// 作成（process/admins.md#create）。ID は前後の空白を除き、名前とパスワードは欄の値のまま送る。空なら送らない（process/screens.md#client-validation）
createForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage('admins', '', null);
  const loginId = createId.value.trim();
  const displayName = createName.value;
  const password = createPassword.value;
  if (loginId === '') return setMessage('admins', 'ID を入れてください。', 'error');
  if (displayName.trim() === '') return setMessage('admins', '名前を入れてください。', 'error');
  if (password === '') return setMessage('admins', 'パスワードを入れてください。', 'error');

  const body = { login_id: loginId, display_name: displayName, password };
  const result = await sendWith(submitButton(createForm), '/api/admin/admins', body);
  if (!result.ok) return showErrorAndReload(result.code);
  createId.value = '';
  createName.value = '';
  createPassword.value = '';
  // そろえた ID で認証することを示す（process/maint.md#create-admin）
  setMessage('admins', `${result.data.display_name}を作成しました。ID は ${result.data.login_id} です。`, 'success');
  load();
});

// パスワードの設定し直し（process/admins.md#reset-password）
resetForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage('admins', '', null);
  if (resetting === null) return;
  const password = resetPassword.value;
  if (password === '') return setMessage('admins', 'パスワードを入れてください。', 'error');

  const path = `/api/admin/admins/${resetting.id}/reset-password`;
  const result = await sendWith(submitButton(resetForm), path, { password });
  if (!result.ok) return showErrorAndReload(result.code);
  const name = result.data.display_name;
  hideResetForm();
  setMessage('admins', `${name}のパスワードを設定し直しました。${name}の認証はすべての端末で解けました。`, 'success');
  load();
});

document.getElementById('admin-reset-cancel').addEventListener('click', hideResetForm);

// 削除（process/admins.md#delete）。自分を削除したら応答で Cookie が消えるので、認証の画面に移る
async function remove(target, self, button) {
  const question = self
    ? '自分のアカウントを削除しますか？ 削除すると、この画面の認証も解けます。'
    : `${adminText(target)}を削除しますか？`;
  if (!confirm(question)) return;
  setMessage('admins', '', null);
  const result = await sendWith(button, `/api/admin/admins/${target.id}/delete`, {});
  if (!result.ok) return showErrorAndReload(result.code);
  if (self) return leave('自分のアカウントを削除しました。', 'success');
  if (resetting?.id === target.id) hideResetForm();
  setMessage('admins', `${result.data.display_name}を削除しました。`, 'success');
  load();
}

defineScreen('admins', () => {
  hideResetForm();
  load();
});
