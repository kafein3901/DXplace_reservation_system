// 管理者の認証（process/screens-admin.md#overview・process/screens-admin.md#login。ADM-2）
import { callApi } from '../api.js';
import { setMessage, submitButton, whileDisabled } from '../screen.js';
import { enterAs, leave, sendWith, showError } from './navigation.js';

const form = document.getElementById('login-form');
const idField = document.getElementById('login-id');
const passwordField = document.getElementById('login-password');
const logoutButton = document.getElementById('logout');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage('login', '', null);
  // ID は前後の空白を除き、パスワードは欄の値のまま送る。空なら送らない（process/screens.md#client-validation）
  const id = idField.value.trim();
  const password = passwordField.value;
  if (id === '') return setMessage('login', 'ID を入れてください。', 'error');
  if (password === '') return setMessage('login', 'パスワードを入れてください。', 'error');

  await whileDisabled(submitButton(form), async () => {
    const result = await callApi('POST', '/api/admin/login', { login_id: id, password });
    // 成功でも断られても、パスワードの欄を空にする。ID の欄は残す
    passwordField.value = '';
    if (result.ok) enterAs(result.data);
    else showError(result.code);
  });
});

// 認証を解く。確かめずに送る。
// AUTH_REQUIRED・AUTH_REVOKED はすでに解けていたものとして、showError の自動の遷移より先にここで受ける
logoutButton.addEventListener('click', async () => {
  const result = await sendWith(logoutButton, '/api/admin/logout', {});
  if (result.ok || result.code === 'AUTH_REQUIRED' || result.code === 'AUTH_REVOKED') {
    leave('認証を解きました。', 'success');
  } else {
    showError(result.code);
  }
});
