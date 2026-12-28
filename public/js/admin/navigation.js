// 画面の移り方と、断られたときの動き（process/screens.md#message-area・process/screens.md#auto-navigation・process/screens-admin.md#overview）
import { callApi } from '../api.js';
import { messageFor } from '../messages.js';
import { currentScreen, setMessage, showScreen, whileDisabled } from '../screen.js';

const bar = document.getElementById('bar');
const adminLabel = document.getElementById('admin-label');

// 認証している管理者 { id, login_id, display_name }。認証の画面に移るときは null（process/screens-admin.md#overview）
export let admin = null;

function setAdmin(value) {
  admin = value;
  adminLabel.textContent = admin === null ? '' : `管理者：${admin.display_name}（${admin.login_id}）`;
}

// 画面の名前 → 画面を出すたびに呼ぶ処理
const onShow = new Map();

export function defineScreen(name, load) {
  onShow.set(name, load);
}

export function open(name) {
  showScreen(name);
  bar.hidden = name === 'login';
  onShow.get(name)?.();
}

// 認証した後の最初の画面を出す
export function enterAs(data) {
  setAdmin(data);
  open('devices');
}

// 認証が解けた後の画面を出し、そこに文を出す
export function leave(text, kind) {
  setAdmin(null);
  open('login');
  setMessage('login', text, kind);
}

// 断られた応答を受け取る1つの関数（process/screens.md#auto-navigation）。
// AUTH_REQUIRED・AUTH_REVOKED なら認証の画面に移ってそこに文を出し、ほかは今の画面に文を出す
export function showError(code) {
  const text = messageFor(code, 'admin');
  if (code === 'AUTH_REQUIRED' || code === 'AUTH_REVOKED') return leave(text, 'error');
  setMessage(currentScreen(), text, 'error');
}

// 操作のボタンを応答が返るまで止めて送る（process/screens.md#double-submit）
export const sendWith = (button, path, body) => whileDisabled(button, () => callApi('POST', path, body));

for (const button of bar.querySelectorAll('[data-screen]')) {
  button.addEventListener('click', () => open(button.dataset.screen));
}
