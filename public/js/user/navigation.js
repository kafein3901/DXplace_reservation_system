// 画面の移り方と、断られたときの動き（process/screens.md#message-area・process/screens.md#auto-navigation・process/screens-user.md#overview）
import { messageFor } from '../messages.js';
import { currentScreen, setMessage, showScreen } from '../screen.js';
import { autoLogin, setUser, user } from './current-user.js';

const bar = document.getElementById('bar');

// 利用者が要る画面
const NEEDS_USER = new Set(['reserve', 'walk-in', 'mine', 'profile']);

// ログインと登録の画面。行き来しても覚えた行き先は消さない（process/screens-user.md#overview）
const USER_ENTRY = new Set(['login', 'register']);

// 利用者が要る画面を出そうとして利用者がいなかったときの行き先（process/screens-user.md#overview）
let destination = null;

export function takeDestination() {
  const taken = destination;
  destination = null;
  return taken;
}

// 画面の名前 → { onShow, onLeave }
const hooks = new Map();

// 画面ごとの処理を置く。onShow(target) は画面を出すたびに、onLeave は別の画面を出すときに呼ぶ
export function defineScreen(name, { onShow = () => {}, onLeave = () => {} }) {
  hooks.set(name, { onShow, onLeave });
}

// 画面を出す。target は予約状況で開く「指定の機器」の番号（process/screens-user.md#overview）。
// onShow が取り直しを始めても応答は後で届くので、呼んだ側がこの後に出す文は消えない
export function show(name, target = null) {
  if (currentScreen() !== name) hooks.get(currentScreen())?.onLeave();
  showScreen(name);
  bar.hidden = name === 'start';
  hooks.get(name)?.onShow(target);
}

// 帯のボタンなどから画面を出す。利用者が要る画面で利用者がいなければ、行き先を覚えてログインを出す（process/screens-user.md#overview）。
// 自動のログインの応答を待っていれば、届いてから決める（process/screens.md#client-storage）。
// ログイン・登録以外の画面を自分で選んだら、前に覚えた行き先は使わない
export async function open(name, target = null) {
  if (!USER_ENTRY.has(name)) destination = null;
  if (NEEDS_USER.has(name) && user === null && autoLogin !== null) await autoLogin;
  if (NEEDS_USER.has(name) && user === null) {
    destination = name;
    return show('login');
  }
  show(name, target);
}

// 断られた応答を受け取る1つの関数（process/screens.md#auto-navigation）。
// AUTH_REQUIRED・AUTH_REVOKED なら利用の開始へ、NOT_FOUND_USER ならログインへ移ってそこに文を出し、
// ほかは今の画面に文を出す
export function showError(code) {
  if (code === 'AUTH_REQUIRED' || code === 'AUTH_REVOKED') {
    show('start');
  } else if (code === 'NOT_FOUND_USER' && currentScreen() !== 'login') {
    // 利用者を消し、元の画面を行き先として覚える。
    // ログインの画面で受けたときは移らず、利用者も変えない（process/screens-user.md#login）
    destination = currentScreen();
    setUser(null);
    show('login');
  }
  setMessage(currentScreen(), messageFor(code), 'error');
}

for (const button of bar.querySelectorAll('[data-screen]')) {
  button.addEventListener('click', () => open(button.dataset.screen));
}
