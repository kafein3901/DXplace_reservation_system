// 利用者の画面の入口。開いたときに出す画面を決める（process/screens.md#on-open・process/screens.md#device-url・process/screens-user.md#start。USR-2, VIW-5）
import { messageFor } from './messages.js';
import { setMessage } from './screen.js';
import { loginRemembered } from './user/account.js';
import './user/booking.js';
import './user/day.js';
import './user/free.js';
import './user/mine.js';
import { show, showError } from './user/navigation.js';
import { request } from './user/request.js';
import { forgetDevice, readRememberedUser, readSavedDevice, saveDevice } from './user/storage.js';

// 機器の URL の ?device= を読む。正の整数の形なら番号、形が違えば 'invalid'、なければ null（process/screens.md#device-url）
function readDeviceParam() {
  const value = new URLSearchParams(location.search).get('device');
  if (value === null) return null;
  if (/^[1-9][0-9]*$/.test(value) && Number.isSafeInteger(Number(value))) return Number(value);
  return 'invalid';
}

// 控えた機器を古いとみなす時間（30分。external.md）
const DEVICE_SAVE_LIMIT_MS = 30 * 60 * 1000;

// 利用を始めた後（process/screens.md#on-open）。nowMs は利用を始めた /api/session の応答の now_ms
function afterStart(urlDevice, nowMs) {
  // 1. 覚えた利用者がいれば自動のログインを始める。応答を待たずに次へ進む
  const remembered = readRememberedUser();
  if (remembered !== null) loginRemembered(remembered);

  // 2. 出す画面を決める
  if (urlDevice === 'invalid') {
    // 正しくない機器の URL は API で確かめずに空きの一覧で知らせる
    show('free');
    setMessage('free', messageFor('NOT_FOUND_DEVICE'), 'error');
    return;
  }
  const saved = readSavedDevice();
  // 3. 機器を開いたときも、控えが古かったときも、控えた機器を消す
  if (urlDevice !== null || saved !== null) forgetDevice();
  if (urlDevice !== null) return show('day', urlDevice);
  // 古さは /api/session の now_ms どうしで比べる
  if (saved !== null && nowMs - saved.saved_at <= DEVICE_SAVE_LIMIT_MS) return show('day', saved.device_id);
  show('free');
}

async function start() {
  const urlDevice = readDeviceParam();

  // #k= があれば値をそのまま送る（空の文字列でも送り、台帳が断る）。# があって k がなければ #k= がないものとする
  const k = location.hash === '' ? null : new URLSearchParams(location.hash.slice(1)).get('k');
  if (k !== null) {
    const pending = request('POST', '/api/session', { k });
    // 応答を待たずに URL から # 以降を消す（external.md#shared-info-qr）。?device= は消さない（process/screens.md#device-url）
    history.replaceState(null, '', location.pathname + location.search);
    const result = await pending;
    if (result.ok) return afterStart(urlDevice, result.data.now_ms);
    // 断られた・届かなかったときは now_ms がないので、機器を控えず、前の控えにも触れない
    show('start');
    return showError(result.code);
  }

  const result = await request('GET', '/api/session');
  if (result.ok && result.data.active) return afterStart(urlDevice, result.data.now_ms);
  show('start');
  if (!result.ok) return showError(result.code);
  // active が偽なら reason のコードの文を出す（process/session.md#status）。
  // 機器の URL で開かれたときは、番号と now_ms を控え、機器の案内を続ける（VIW-5）
  let text = messageFor(result.data.reason);
  if (typeof urlDevice === 'number') {
    saveDevice(urlDevice, result.data.now_ms);
    text += '掲示の QR コードを読むと、この機器の予約状況が開きます。';
  }
  setMessage('start', text, 'error');
}

start();
