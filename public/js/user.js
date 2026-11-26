// 利用者の画面の動き（screens.md 2・3）
import { callApi } from './api.js';
import { messageFor } from './messages.js';
import { addMinutes, dayRange, displayDateTime, displayInDay, displayRange, displayRemaining, toMs } from './time.js';

const bar = document.getElementById('bar');
const barUser = document.getElementById('bar-user');
const userLabel = document.getElementById('user-label');

// 利用者（screens.md 3.1。USR-3）。登録・ログイン・名前と期生の変更・自己紹介の保存の応答の
// { role, student_id, name, cohort, intro }。なければ null。覚えさせた端末でも、ここに持つのは画面を開いている間だけ
let user = null;

// 利用者が要る画面を出そうとして利用者がいなかったときの行き先（screens.md 3.1）
let destination = null;

// 利用者が要る画面
const NEEDS_USER = new Set(['reserve', 'walk-in', 'mine', 'profile']);

// ログインと登録の画面。行き来しても覚えた行き先は消さない（screens.md 3.1）
const USER_ENTRY = new Set(['login', 'register']);

// ---- 端末に置くもの（screens.md 2.10。USR-8, VIW-5） ----
// 読み書きと消すことを try/catch で包む。localStorage が使えなければ、読むときは「ない」とし、書く・消すときは何もしない。
// 読むたびに window.localStorage から引く（モジュールの読み込みのときに写しておかない）

const USER_KEY = 'dxp_user';
const DEVICE_KEY = 'dxp_device';

// 読んだ値の形が合わなければ、ないものとしてそのキーを消す
function readStored(key, isValid) {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return null;
    let value;
    try {
      value = JSON.parse(raw);
    } catch {
      value = undefined;
    }
    if (isValid(value)) return value;
    window.localStorage.removeItem(key);
    return null;
  } catch {
    return null;
  }
}

// 書き込めたら true を返す
function writeStored(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function removeStored(key) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // 使えなければ、何もしなかったものとして続ける
  }
}

const isObject = (value) => typeof value === 'object' && value !== null;

// 覚えさせた利用者の識別の組 { role, student_id }。名前・期生・自己紹介は置かない
function readRememberedUser() {
  return readStored(
    USER_KEY,
    (value) => isObject(value) && (value.role === 'student' || value.role === 'teacher') && typeof value.student_id === 'string',
  );
}

// 開こうとしていた機器 { device_id, saved_at }。saved_at は置いたときの /api/session の応答の now_ms
function readSavedDevice() {
  return readStored(
    DEVICE_KEY,
    (value) => isObject(value) && Number.isSafeInteger(value.device_id) && value.device_id > 0 && typeof value.saved_at === 'number',
  );
}

// 「同じ」は role と student_id の文字列が両方とも完全に一致すること（screens.md 2.10）
function isRememberedUser(role, studentId) {
  const remembered = readRememberedUser();
  return remembered !== null && remembered.role === role && remembered.student_id === studentId;
}

// ---- API の呼び方と、断られたときの動き（screens.md 2.4） ----

// user.js からの API はすべてここを通す。送った role・student_id が覚えた組と同じ要求が NOT_FOUND_USER を受けたら、
// 覚えた利用者がいないので覚えた内容を消す（USR-8）。画面を移るかどうかによらず、どの API でも同じにする
async function request(method, path, body) {
  const result = await callApi(method, path, body);
  if (!result.ok && result.code === 'NOT_FOUND_USER' && isObject(body) && isRememberedUser(body.role, body.student_id)) {
    removeStored(USER_KEY);
  }
  return result;
}

// 画面を出す。利用の開始の画面では帯を隠す。画面を切り替えたら文を消す（screens.md 2.3・3.1）。
// target は予約状況で開く「指定の機器」の番号（screens.md 3.1）
function show(name, target = null) {
  for (const section of document.querySelectorAll('section')) {
    section.hidden = section.id !== `screen-${name}`;
  }
  bar.hidden = name === 'start';
  setMessage(name, '', null);
  // 残りの時間は自分の予約の画面を出している間だけ数える（screens.md 3.7.1）
  if (name !== 'mine') stopRemainingTimer();
  // 確保は出すたびに機器の名前と時刻の初期値を入れ直す（screens.md 3.5）
  if (name === 'reserve') fillReserveForm();
  // 予約なしの利用も出すたびに入れ直す（screens.md 3.6）
  if (name === 'walk-in') fillWalkInForm();
  // 空きの一覧・予約状況・自分の予約・自分の情報は出すたびに取り直す（screens.md 3.1）。
  // 応答は後で届くので、呼んだ側がこの後に出す文は消えない
  if (name === 'free') loadFree();
  if (name === 'day') loadDayDevices(target);
  if (name === 'mine' && user !== null) {
    hideRetimeForm();
    loadMine();
  }
  if (name === 'profile' && user !== null) loadProfile();
}

// 帯のボタンなどから画面を出す。利用者が要る画面で利用者がいなければ、行き先を覚えてログインを出す（screens.md 3.1）。
// 自動のログインの応答を待っていれば、届いてから決める（screens.md 2.10）。
// ログイン・登録以外の画面を自分で選んだら、前に覚えた行き先は使わない
async function open(name, target = null) {
  if (!USER_ENTRY.has(name)) destination = null;
  if (NEEDS_USER.has(name) && user === null && autoLogin !== null) await autoLogin;
  if (NEEDS_USER.has(name) && user === null) {
    destination = name;
    return show('login');
  }
  show(name, target);
}

function currentScreen() {
  return document.querySelector('section:not([hidden])').id.replace('screen-', '');
}

// 文は textContent で入れる（SEC-1）。kind は 'error' か 'success'
function setMessage(name, text, kind) {
  const element = document.querySelector(`#screen-${name} .message`);
  element.textContent = text;
  element.classList.toggle('error', kind === 'error');
  element.classList.toggle('success', kind === 'success');
}

// 上の帯の1段目（screens.md 3.1。USR-9）。ログインしている間だけ出す。名前は textContent（SEC-1）
function renderUserLabel() {
  barUser.hidden = user === null;
  if (user === null) {
    userLabel.textContent = '';
  } else if (user.role === 'teacher') {
    userLabel.textContent = `操作する人：${user.name}（教員）`;
  } else {
    userLabel.textContent = `操作する人：${user.name}（${user.cohort}期・生徒）`;
  }
}

// 断られた応答を受け取る1つの関数（screens.md 2.4）。
// AUTH_REQUIRED・AUTH_REVOKED なら利用の開始へ、NOT_FOUND_USER ならログインへ移ってそこに文を出し、
// ほかは今の画面に文を出す
function showError(code) {
  if (code === 'AUTH_REQUIRED' || code === 'AUTH_REVOKED') {
    show('start');
    setMessage('start', messageFor(code), 'error');
    return;
  }
  // ログインの画面で受けたときは移らず、利用者の変数も変えない（screens.md 3.3.2）
  if (code === 'NOT_FOUND_USER' && currentScreen() !== 'login') {
    // 利用者の変数を消し、元の画面を行き先として覚える
    destination = currentScreen();
    setUser(null);
    show('login');
    setMessage('login', messageFor(code), 'error');
    return;
  }
  setMessage(currentScreen(), messageFor(code), 'error');
}

for (const button of bar.querySelectorAll('[data-screen]')) {
  button.addEventListener('click', () => open(button.dataset.screen));
}

// 操作のボタンを応答が返るまで止めて API を呼ぶ（screens.md 2.6）
async function sendWith(button, path, body) {
  button.disabled = true;
  try {
    return await request('POST', path, body);
  } finally {
    button.disabled = false;
  }
}

const submitWith = (form, path, body) => sendWith(form.querySelector('button[type="submit"]'), path, body);

// 「最新にする」：文を消し、押したボタンを止めて取り直す
function refreshButton(id, screen, load) {
  document.getElementById(id).addEventListener('click', async (event) => {
    const button = event.currentTarget;
    setMessage(screen, '', null);
    button.disabled = true;
    try {
      await load();
    } finally {
      button.disabled = false;
    }
  });
}

// 直近の応答の now（YYYY-MM-DDTHH:mm、日本時間）。初期値と出し分けはこれから作り、端末の時計は読まない（screens.md 2.8・3.1）
let now = null;

// ---- 空きの一覧（screens.md 3.8。VIW-3, VIW-4） ----

const freeList = document.getElementById('free-list');
const freeEmpty = document.getElementById('free-empty');

const FREE_STATE_LABELS = { free: '空き', in_use: '利用中', reserved: '予約済（猶予のうち）' };

// 一覧を取り直して描く（api.md 8.22）。.message は消さない（screens.md 3.1）
async function loadFree() {
  const result = await request('GET', '/api/devices');
  if (!result.ok) return showError(result.code);
  now = result.data.now;
  const { devices } = result.data;
  freeList.replaceChildren(...devices.map(freeRow));
  freeEmpty.hidden = devices.length > 0;
}

// 1行全体を1つのボタンにし、「機器の名前 状態 いつまで」を出す。名前は textContent（SEC-1）。
// 知らない状態（FUT-5 で足す値など）は「状態がわかりません」とし、いつまでかは出さない
function freeRow(device) {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'row-button';
  const known = Object.hasOwn(FREE_STATE_LABELS, device.state);
  if (known) button.classList.add(`state-${device.state.replace('_', '-')}`);
  const parts = [device.name, known ? FREE_STATE_LABELS[device.state] : '状態がわかりません'];
  if (known) parts.push(untilText(device.until));
  button.textContent = parts.join(' ');
  // 行を押すと、その機器の今日の予約状況を出す
  button.addEventListener('click', () => open('day', device.id));
  item.append(button);
  return item;
}

// until が今日なら時刻だけ、ほかの日なら日付も付ける（VIW-4）
function untilText(until) {
  if (until === null) return '次の予約はありません';
  return `${displayInDay(until, now.slice(0, 10))} まで`;
}

refreshButton('free-refresh', 'free', loadFree);

// ---- 予約状況（screens.md 3.4。VIW-1〜VIW-3） ----

const dayDeviceField = document.getElementById('day-device');
const dayDateField = document.getElementById('day-date');
const dayEmpty = document.getElementById('day-empty');
const dayNone = document.getElementById('day-none');
const daySlotsList = document.getElementById('day-slots');
const dayReserveButton = document.getElementById('day-reserve');
const dayWalkInButton = document.getElementById('day-walk-in');

// 選んでいる機器 { id, name }。なければ null（screens.md 3.1）。番号は数で持つ
let selectedDevice = null;

// 開いたときの 1：機器の選択肢を作り直し、now を持つ。機器があれば 2 に進む。
// target（指定の機器の番号）があれば、それを選んで日を今日にする。選択肢になければ空きの一覧で NOT_FOUND_DEVICE を出す（VIW-5）
async function loadDayDevices(target = null) {
  const result = await request('GET', '/api/devices');
  if (!result.ok) return showError(result.code);
  if (currentScreen() !== 'day') return;
  now = result.data.now;
  const { devices } = result.data;

  if (target !== null) {
    const found = devices.find((device) => device.id === target);
    if (found === undefined) {
      show('free');
      setMessage('free', messageFor('NOT_FOUND_DEVICE'), 'error');
      return;
    }
    selectedDevice = found;
    dayDateField.value = now.slice(0, 10);
  } else {
    // 選んでいた機器が選択肢にあればそれを、なければ最初の機器を選ぶ
    const keep = selectedDevice === null ? undefined : devices.find((device) => device.id === selectedDevice.id);
    selectedDevice = keep ?? devices[0] ?? null;
    if (dayDateField.value === '') dayDateField.value = now.slice(0, 10);
  }

  dayDeviceField.replaceChildren(
    ...devices.map((device) => {
      const option = document.createElement('option');
      option.value = String(device.id);
      option.textContent = device.name; // SEC-1
      return option;
    }),
  );
  if (selectedDevice !== null) dayDeviceField.value = String(selectedDevice.id);
  dayEmpty.hidden = devices.length > 0;
  dayDeviceField.disabled = devices.length === 0;
  dayReserveButton.disabled = devices.length === 0;
  dayWalkInButton.disabled = devices.length === 0;

  if (selectedDevice === null) {
    // 機器がなければ 2 に進まない
    daySlotsList.replaceChildren();
    dayNone.hidden = true;
    return;
  }
  await loadDay();
}

// 開いたときの 2：選んでいる機器と日の予約状況を取り直して描く（api.md 8.24）。.message は消さない（screens.md 3.1）
async function loadDay() {
  if (selectedDevice === null) return;
  const date = dayDateField.value;
  if (date === '') return setMessage('day', '日を選んでください。', 'error');
  const result = await request('GET', `/api/devices/${selectedDevice.id}/day?date=${encodeURIComponent(date)}`);
  if (!result.ok) {
    showError(result.code);
    // 機器が削除されていたら、文を出したうえで選択肢から読み直す（screens.md 2.8・3.4）
    if (result.code === 'NOT_FOUND_DEVICE') await loadDayDevices();
    return;
  }
  now = result.data.now;
  renderDay(result.data.date, result.data.slots);
}

const STATUS_LABELS = {
  reserved: '予約済',
  in_use: '利用中',
  finished: '終了',
  admin_finished: '管理者による終了',
};

// 確保済み（予約済・利用中）か。利用があった時間帯（終了・管理者による終了）と色を分ける（VIW-1）
const isActive = (slot) => slot.status === 'reserved' || slot.status === 'in_use';

// YYYY-MM-DDTHH:mm は同じ形どうしなら文字列の順と時刻の順が一致するので、文字列で比べる（screens.md 3.4）
const byStart = (a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0);

// 空きの時間帯（screens.md 3.4）：[日 00:00, 翌日 00:00) から確保済みの時間帯を除いた残り。
// 始まりは now より前にしない（今日なら今より前、過去の日には出さない。TIM-6）
function freeRanges(date, slots) {
  const day = dayRange(date);
  let cursor = now > day.start ? now : day.start;
  const free = [];
  for (const slot of slots.filter(isActive).sort(byStart)) {
    if (cursor >= day.end) break;
    if (slot.start > cursor) free.push({ start: cursor, end: slot.start < day.end ? slot.start : day.end });
    if (slot.end > cursor) cursor = slot.end;
  }
  if (cursor < day.end) free.push({ start: cursor, end: day.end });
  return free;
}

function renderDay(date, slots) {
  // 開始時刻の順。同じ開始時刻なら台帳が返した予約を先にする（sort は安定）
  const lines = [
    ...slots.map((slot) => ({ slot, start: slot.start, end: slot.end })),
    ...freeRanges(date, slots),
  ].sort(byStart);

  daySlotsList.replaceChildren(
    ...lines.map((line) => {
      const item = document.createElement('li');
      const text = document.createElement('span');
      text.className = 'name';
      item.append(text);
      // 日をまたぐ時間帯は切らず、選んだ日と違う日の端だけ日付を付ける
      const time = `${displayInDay(line.start, date)}–${displayInDay(line.end, date)}`;
      if (line.slot === undefined) {
        item.className = 'slot-free';
        text.textContent = `${time} 空き`;
        return item;
      }
      const { slot } = line;
      item.className = isActive(slot) ? 'slot-active' : 'slot-used';
      // 名前は textContent で入れる（SEC-1）。教員は名前だけ。学籍番号は応答にない（VIW-2）
      const who = slot.cohort === null ? slot.name : `${slot.name}（${slot.cohort}期）`;
      text.textContent = `${time} ${STATUS_LABELS[slot.status]} ${who}`;
      if (slot.intro !== null) item.append(...introToggle(slot.intro));
      return item;
    }),
  );
  dayNone.hidden = lines.length > 0;
}

// 自己紹介のボタンと本文（VIW-2, USR-11）。押すと行のすぐ下に本文を出し、もう1度押すと隠す。
// 本文は textContent で入れ、CSS の white-space: pre-wrap で改行だけを改行として見せる（screens.md 2.8）
function introToggle(intro) {
  const body = document.createElement('p');
  body.className = 'intro';
  body.textContent = intro;
  body.hidden = true;
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = '自己紹介';
  button.addEventListener('click', () => {
    body.hidden = !body.hidden;
  });
  return [button, body];
}

// 機器・日を変えたとき、「最新にする」を押したときは 2 だけを行う（screens.md 3.4）
dayDeviceField.addEventListener('change', () => {
  const id = Number(dayDeviceField.value);
  const option = dayDeviceField.selectedOptions[0];
  selectedDevice = option === undefined ? null : { id, name: option.textContent };
  setMessage('day', '', null);
  loadDay();
});

dayDateField.addEventListener('change', () => {
  setMessage('day', '', null);
  loadDay();
});

refreshButton('day-refresh', 'day', loadDay);

// 「予約する」：確保を出す。利用者がなければ行き先を覚えてログインへ（screens.md 3.1・3.4）
dayReserveButton.addEventListener('click', () => open('reserve'));
// 機器が空いているかは画面で判定しない。空いていなければ台帳が RULE_DEVICE_BUSY で断る（RSV-24）
dayWalkInButton.addEventListener('click', () => open('walk-in'));

// ---- 確保（screens.md 3.5。RSV-2〜RSV-6） ----

const reserveForm = document.getElementById('reserve-form');
const reserveDeviceLabel = document.getElementById('reserve-device');
const reserveStartField = document.getElementById('reserve-start');
const reserveEndField = document.getElementById('reserve-end');

// 初期値：開始は「選んでいる日＋now の時刻」（今日なら now そのもの）、終了はその60分後。
// 出すたびに now を取り直す。予約状況を開いてから分が変わっても、初期値のまま送って RULE_PAST にならないように（screens.md 3.5）
async function fillReserveForm() {
  reserveDeviceLabel.textContent = selectedDevice === null ? '' : selectedDevice.name; // SEC-1
  reserveStartField.value = '';
  reserveEndField.value = '';
  const button = reserveForm.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const result = await request('GET', '/api/devices');
    // 応答の前に別の画面に移っていれば欄を入れない（次に出すときに入れ直す）
    if (currentScreen() !== 'reserve') return;
    if (result.ok) now = result.data.now;
    // 失敗したら文を出し、それまでの now で初期値を作る（欄を直して送れるように）
    else showError(result.code);
    if (now === null) return;
    const date = dayDateField.value === '' ? now.slice(0, 10) : dayDateField.value;
    const start = `${date}T${now.slice(11, 16)}`;
    reserveStartField.value = start;
    reserveEndField.value = addMinutes(start, 60);
  } finally {
    button.disabled = false;
  }
}

reserveForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage('reserve', '', null);
  if (user === null) return showError('NOT_FOUND_USER');
  if (selectedDevice === null) return show('day');
  const start = reserveStartField.value;
  const end = reserveEndField.value;
  if (start === '' || end === '') return setMessage('reserve', '開始時刻と終了時刻を入れてください。', 'error');

  // 欄の値（YYYY-MM-DDTHH:mm）をそのまま送る。判定は台帳が行う（RSV-24）
  const result = await submitWith(reserveForm, '/api/reservations', {
    role: user.role,
    student_id: user.student_id,
    device_id: selectedDevice.id,
    start,
    end,
  });
  if (!result.ok) {
    // 機器が削除されていたら予約状況に戻って文を出す（機器の選択肢が読み直される）
    if (result.code === 'NOT_FOUND_DEVICE') {
      show('day');
      return setMessage('day', messageFor(result.code), 'error');
    }
    // ほかのコードはこの画面に文を出し、欄を残す
    return showError(result.code);
  }
  // 成功したら予約状況を出す（出すときに取り直す。VIW-3）
  show('day');
  setMessage('day', '予約しました。', 'success');
});

document.getElementById('reserve-back').addEventListener('click', () => show('day'));

// ---- 予約なしの利用（screens.md 3.6。RSV-17, RSV-20） ----

const walkInForm = document.getElementById('walk-in-form');
const walkInDeviceLabel = document.getElementById('walk-in-device');
const walkInEndField = document.getElementById('walk-in-end');

// 初期値：終了は now の60分後。開始の欄はない（台帳が nowMin にする。api.md 8.27）
function fillWalkInForm() {
  walkInDeviceLabel.textContent = selectedDevice === null ? '' : selectedDevice.name; // SEC-1
  if (now === null) return;
  walkInEndField.value = addMinutes(now, 60);
}

walkInForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage('walk-in', '', null);
  if (user === null) return showError('NOT_FOUND_USER');
  if (selectedDevice === null) return show('day');
  const end = walkInEndField.value;
  if (end === '') return setMessage('walk-in', '終了時刻を入れてください。', 'error');

  // 開始時刻は送らない。判定は台帳が行う（RSV-24）
  const result = await submitWith(walkInForm, '/api/walk-ins', {
    role: user.role,
    student_id: user.student_id,
    device_id: selectedDevice.id,
    end,
  });
  if (!result.ok) {
    // 機器が削除されていたら予約状況に戻って文を出す（screens.md 3.5 と同じ）
    if (result.code === 'NOT_FOUND_DEVICE') {
      show('day');
      return setMessage('day', messageFor(result.code), 'error');
    }
    // ほかのコードはこの画面に文を出し、欄を残す
    return showError(result.code);
  }
  // 成功したら予約状況を出す（出すときに取り直す。VIW-3）
  show('day');
  setMessage('day', '使い始めました。使い終わったら「自分の予約」から利用終了してください。', 'success');
});

document.getElementById('walk-in-back').addEventListener('click', () => show('day'));

// ---- 自分の予約（screens.md 3.7。RSV-7〜RSV-19, VIW-6, VIW-7） ----

const mineList = document.getElementById('mine-list');
const mineNone = document.getElementById('mine-none');
const releasedHeading = document.getElementById('released-heading');
const releasedList = document.getElementById('released-list');
const releasedNone = document.getElementById('released-none');

const MINE_STATUS_LABELS = { reserved: '予約済', in_use: '利用中' };

// 一覧を取り直して描き、残りの時間の基準を新しくして数え始める（api.md 8.29、screens.md 3.7.1）。
// .message は消さない（screens.md 3.1）。時間帯の変更のフォームには触れない（隠すのは呼ぶ側）。
// 断られた・届かなかったときは、前の一覧と前の基準のまま数え続ける
async function loadMine() {
  if (user === null) return showError('NOT_FOUND_USER');
  const result = await request('POST', '/api/my/reservations', { role: user.role, student_id: user.student_id });
  if (!result.ok) return showError(result.code);
  // 応答の前にほかの画面に移っていれば描かず、数え始めない（次に出すときに取り直す）
  if (currentScreen() !== 'mine') return;
  now = result.data.now;
  renderMine(result.data.reservations);
  renderReleased(result.data.released, result.data.released_days);
  startRemaining(result.data.now_ms);
}

function clearMine() {
  stopRemainingTimer();
  remainingRows = [];
  mineList.replaceChildren();
  mineNone.hidden = true;
  releasedList.replaceChildren();
  releasedNone.hidden = true;
}

function renderMine(reservations) {
  remainingRows = [];
  mineList.replaceChildren(...reservations.map(mineRow));
  mineNone.hidden = reservations.length > 0;
}

function actionButton(label, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', () => onClick(button));
  return button;
}

// 1行は「機器の名前 時間帯 状態 残り」と操作のボタン。ボタンは status だけで決める（screens.md 3.7）。
// 機器の名前は textContent（SEC-1）
function mineRow(reservation) {
  const item = document.createElement('li');
  const text = document.createElement('span');
  text.className = 'name';
  text.textContent = `${reservation.device_name} ${displayRange(reservation.start, reservation.end)} ${MINE_STATUS_LABELS[reservation.status]}`;
  const remaining = document.createElement('span');
  item.append(text, remaining);
  if (reservation.status === 'reserved') {
    item.append(
      actionButton('取消', (button) => operateMine(reservation, button, MINE_OPERATIONS.cancel)),
      actionButton('時間帯の変更', () => showRetimeForm(reservation)),
      // 開始時刻より前でも出す。前倒しできるかは台帳に任せる（RSV-15, RSV-24）
      actionButton('利用開始', (button) => operateMine(reservation, button, MINE_OPERATIONS.begin)),
    );
  } else if (reservation.status === 'in_use') {
    item.append(
      actionButton('時間帯の変更', () => showRetimeForm(reservation)),
      actionButton('利用終了', (button) => operateMine(reservation, button, MINE_OPERATIONS.finish)),
    );
  }
  // 残りが 0 になったときの文（VIW-7）。行の下に出す
  const note = document.createElement('p');
  note.className = 'row-note';
  note.textContent = '状態が変わった可能性があります。最新にしてください。';
  note.hidden = true;
  item.append(note);
  remainingRows.push({
    reservation,
    startMs: toMs(reservation.start),
    deadlineMs: toMs(reservation.deadline),
    remaining,
    note,
  });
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

// 確保を解かれた予約（screens.md 3.7.2。VIW-6）。並びは応答の順のまま。操作のボタンと残りは出さない。
// 見出しの N は応答の released_days
function renderReleased(released, days) {
  releasedHeading.textContent = `確保を解かれた予約（${days}日以内）`;
  releasedList.replaceChildren(
    ...released.map((reservation) => {
      const item = document.createElement('li');
      const text = document.createElement('span');
      text.className = 'name';
      let status = RELEASED_STATUS_LABELS[reservation.status] ?? '';
      if (Object.hasOwn(CAUSE_LABELS, reservation.cause ?? '')) status += `（${CAUSE_LABELS[reservation.cause]}）`;
      // 機器の名前は textContent（SEC-1）
      text.textContent = [
        displayDateTime(reservation.released_at),
        reservation.device_name,
        displayRange(reservation.start, reservation.end),
        status,
      ].join(' ');
      item.append(text);
      return item;
    }),
  );
  releasedNone.hidden = released.length > 0;
}

// ---- 残りの時間（screens.md 3.7.1。VIW-7, TIM-1） ----
// 基準の時刻は、自分の予約の応答の now_ms に、受け取ってからの performance.now() の経過時間を足したもの。
// 端末の時計の時刻（Date.now()・new Date()）は読まない

// 基準 { ms, perf }。自分の予約の応答を受け取るたびに持ち直す
let base = null;

// 描いている予約ごとの { reservation, startMs, deadlineMs, remaining（残りを出す要素）, note（0 のときの文） }
let remainingRows = [];

let remainingTimer = null;

// 期限を過ぎて取り直した「予約の番号と deadline の組」。同じ組では2回目の取り直しをしない（ログアウトするまで持つ）
let refreshedDeadlines = new Set();

const referenceMs = () => base.ms + (performance.now() - base.perf);

function startRemaining(nowMs) {
  base = { ms: nowMs, perf: performance.now() };
  recalculateRemaining();
}

function stopRemainingTimer() {
  clearTimeout(remainingTimer);
  remainingTimer = null;
}

// すべての行の残りを基準から計算し直し、次の分の境目に計算し直すようにかけ直す。
// 0 以下になった行のうち、まだ取り直していない組があれば、一覧を1回だけ取り直す
function recalculateRemaining() {
  stopRemainingTimer();
  if (base === null) return;
  const ref = referenceMs();
  const expired = [];
  for (const row of remainingRows) {
    const { status, id, deadline } = row.reservation;
    // 開始前の予約済には出さない
    const label = status === 'in_use' ? '終了まで 残り' : row.startMs <= ref ? '猶予の残り' : null;
    if (label === null) {
      row.remaining.textContent = '';
      row.note.hidden = true;
      continue;
    }
    const left = row.deadlineMs - ref;
    row.remaining.textContent = `${label} ${displayRemaining(left)}`;
    row.note.hidden = left > 0;
    if (left <= 0) expired.push(`${id}|${deadline}`);
  }
  // 100ミリ秒は、境目のちょうど手前で動いて同じ分を2回出さないための余裕
  remainingTimer = setTimeout(recalculateRemaining, 60000 - (ref % 60000) + 100);

  const fresh = expired.filter((key) => !refreshedDeadlines.has(key));
  if (fresh.length > 0) {
    for (const key of fresh) refreshedDeadlines.add(key);
    loadMine();
  }
}

// 画面が前面に戻ったら、自分の予約の画面を出していれば取り直す（スマートフォンが眠っている間に
// performance.now() の進みが止まることがあるため）。ほかの画面では何もしない（次に出すときに取り直す）
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && currentScreen() === 'mine' && user !== null) loadMine();
});

// 予約の操作のコードごとの動き（screens.md 3.7）：表示が古いので、文を出したうえで一覧を取り直す
const MINE_STALE = new Set(['NOT_FOUND_RESERVATION', 'STATE_NOT_RESERVED', 'STATE_NOT_ACTIVE', 'STATE_NOT_IN_USE']);

// 行のボタンの操作（screens.md 3.7）。confirm は取り消せない操作だけ（screens.md 2.7）。
// 取消は api.md 8.30（RSV-8）、利用開始は 8.34（RSV-14, RSV-15）、利用終了は 8.35（RSV-18）
const MINE_OPERATIONS = {
  cancel: { action: 'cancel', confirm: 'この予約を取り消しますか？', done: '取り消しました。' },
  begin: { action: 'begin', confirm: null, done: '利用を開始しました。' },
  finish: { action: 'finish', confirm: '利用を終了しますか？', done: '利用を終了しました。' },
};

// 本文は識別の組だけ。成功したら文を出して一覧を取り直す。予約状況は次に出したときに取り直される（3.1）
async function operateMine(reservation, button, operation) {
  if (operation.confirm !== null && !confirm(operation.confirm)) return;
  setMessage('mine', '', null);
  if (user === null) return showError('NOT_FOUND_USER');
  const result = await sendWith(button, `/api/reservations/${reservation.id}/${operation.action}`, {
    role: user.role,
    student_id: user.student_id,
  });
  if (!result.ok) {
    showError(result.code);
    if (MINE_STALE.has(result.code)) {
      hideRetimeForm();
      await loadMine();
    }
    return;
  }
  setMessage('mine', operation.done, 'success');
  hideRetimeForm();
  await loadMine();
}

refreshButton('mine-refresh', 'mine', async () => {
  hideRetimeForm();
  await loadMine();
});

// ---- 時間帯の変更（screens.md 3.7。RSV-9〜RSV-12） ----

const retimeForm = document.getElementById('retime-form');
const retimeDeviceLabel = document.getElementById('retime-device');
const retimeStartField = document.getElementById('retime-start');
const retimeStartNote = document.getElementById('retime-start-note');
const retimeEndField = document.getElementById('retime-end');

// フォームで変えている予約。隠しているときは null
let retimeTarget = null;

// その予約の機器の名前と、今の start・end を初期値にした欄を出す。
// 利用中（RSV-10）、または開始時刻を過ぎた予約済（RSV-11）は開始の欄を止める。比べるのは文字列どうし（screens.md 3.4）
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
  // 変えない側も今の値を送る。disabled の欄も値を読んで送る（api.md 8.32）
  const start = retimeStartField.value;
  const end = retimeEndField.value;
  if (start === '' || end === '') return setMessage('mine', '開始時刻と終了時刻を入れてください。', 'error');

  // 判定は台帳が行う（RSV-24）
  const result = await submitWith(retimeForm, `/api/reservations/${retimeTarget.id}/change`, {
    role: user.role,
    student_id: user.student_id,
    start,
    end,
  });
  if (!result.ok) {
    showError(result.code);
    // 表示が古いときはフォームを隠して一覧を取り直す。ほかのコードはフォームを残す
    if (MINE_STALE.has(result.code)) {
      hideRetimeForm();
      await loadMine();
    }
    return;
  }
  setMessage('mine', '時間帯を変えました。', 'success');
  hideRetimeForm();
  await loadMine();
});

document.getElementById('retime-cancel').addEventListener('click', hideRetimeForm);

// ---- ログイン・登録・自分の情報（screens.md 3.3。USR-3〜USR-11） ----

const loginForm = document.getElementById('login-form');
const loginStudentIdField = document.getElementById('login-student-id');
const loginRemember = document.getElementById('login-remember');
const registerForm = document.getElementById('register-form');
const registerStudentIdField = document.getElementById('register-student-id');
const registerNameField = document.getElementById('register-name');
const registerCohortField = document.getElementById('register-cohort');
const registerCohortLabel = document.getElementById('register-cohort-label');
const registerRemember = document.getElementById('register-remember');
const changeForm = document.getElementById('change-form');
const changeNameField = document.getElementById('change-name');
const changeCohortField = document.getElementById('change-cohort');
const changeCohortLabel = document.getElementById('change-cohort-label');
const introForm = document.getElementById('intro-form');
const introField = document.getElementById('intro-text');

function selectedRole(form) {
  return form.querySelector('input[name="role"]:checked')?.value ?? null;
}

function selectRole(form, role) {
  for (const radio of form.querySelectorAll('input[name="role"]')) radio.checked = radio.value === role;
}

// 送る前に確かめるのは、空の欄と、期生が数でないことだけ（screens.md 2.9）。
// その画面にある欄だけを渡す（ない欄は undefined）。role は生徒か教員かで、期生を見るかを決めるのにも使う。
// 問題があれば文を、なければ null を返す
function checkFields({ role, studentId, name, cohort }) {
  if (role === null) return '生徒か教員かを選んでください。';
  if (studentId !== undefined && studentId === '') return '学籍番号を入れてください。';
  if (name !== undefined && name === '') return '名前を入れてください。';
  if (role === 'student' && cohort !== undefined) {
    if (cohort === '') return '期生を入れてください。';
    if (!Number.isFinite(Number(cohort))) return '期生は数で入れてください。';
  }
  return null;
}

// 利用者の変数を応答の利用者で置き換え（null なら消し）、上の帯を直す（screens.md 3.1・3.3.1）。
// 別の利用者に変わったら、前の利用者の自分の予約の表示を消す
function setUser(data) {
  const next = data === null ? null : { role: data.role, student_id: data.student_id, name: data.name, cohort: data.cohort, intro: data.intro };
  const changed = user === null || next === null || user.role !== next.role || user.student_id !== next.student_id;
  user = next;
  if (changed) clearMine();
  renderUserLabel();
}

// ---- 自動のログイン（screens.md 2.10。USR-8） ----

// 自動のログインの応答を待っている間の Promise。待っていなければ null
let autoLogin = null;

// 自動のログインの回。ログインし直したとき・ログアウトしたときに進め、それより前の自動のログインの応答は使わない
let loginRound = 0;

// 覚えた識別の組で POST /api/me/login を呼ぶ。応答を待たずに画面を出す（空きの一覧の表示を待たせない）
function startAutoLogin(remembered) {
  const round = loginRound;
  autoLogin = (async () => {
    const result = await request('POST', '/api/me/login', { role: remembered.role, student_id: remembered.student_id });
    if (round !== loginRound) return;
    if (result.ok) {
      // dxp_user には触れない。文は出さない（今の画面の文を消さない）
      setUser(result.data);
      return;
    }
    if (result.code === 'NOT_FOUND_USER') {
      // dxp_user は request() が消している。ログインの画面には移らない
      setMessage(currentScreen(), 'この端末に覚えていた利用者が見つからないため、覚えた内容を消しました。ログインし直してください。', 'error');
      return;
    }
    if (result.code === 'AUTH_REQUIRED' || result.code === 'AUTH_REVOKED') return showError(result.code);
    // そのほかは dxp_user に触れず、未ログインのまま今の画面に文を出す
    setMessage(currentScreen(), messageFor(result.code), 'error');
  })();
  autoLogin.finally(() => {
    if (round === loginRound) autoLogin = null;
  });
}

// ログイン・登録が成功したら（screens.md 2.10・3.3.1）：
// チェックがあれば dxp_user を応答の識別の組で置き換え、なければ消す（同じ利用者でも消す）。チェックは外す。
// 覚えた行き先か予約状況を出し、そこに文を出す
function enterAs(data, rememberBox) {
  loginRound += 1;
  autoLogin = null;
  let text = `${data.name}として操作します。`;
  if (rememberBox.checked) {
    if (!writeStored(USER_KEY, { role: data.role, student_id: data.student_id })) text += 'この端末には覚えさせられませんでした。';
  } else {
    removeStored(USER_KEY);
  }
  loginRemember.checked = false;
  registerRemember.checked = false;
  setUser(data);
  const next = destination ?? 'day';
  destination = null;
  show(next);
  setMessage(next, text, 'success');
}

// ログイン（screens.md 3.3.2）
loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage('login', '', null);
  const role = selectedRole(loginForm);
  // 学籍番号は前後の空白だけ除く。全角・大文字は台帳がそろえる（screens.md 3.3.1）
  const studentId = loginStudentIdField.value.trim();
  const problem = checkFields({ role, studentId });
  if (problem !== null) return setMessage('login', problem, 'error');

  const result = await submitWith(loginForm, '/api/me/login', { role, student_id: studentId });
  // 断られたら利用者の変数は変えない（NOT_FOUND_USER もこの画面では変えない）。
  // dxp_user は、送った組が覚えた組と同じ NOT_FOUND_USER のときだけ request() が消す
  if (!result.ok) return showError(result.code);
  loginStudentIdField.value = result.data.student_id; // そろえた値に置き換える（USR-4）
  enterAs(result.data, loginRemember);
});

// 「初めて使う人は登録」：登録の欄が空なら、生徒か教員か・学籍番号を写す。覚えた行き先はそのまま（screens.md 3.3.2）
document.getElementById('login-to-register').addEventListener('click', () => {
  const loginRole = selectedRole(loginForm);
  if (selectedRole(registerForm) === null && loginRole !== null) {
    selectRole(registerForm, loginRole);
    registerCohortLabel.hidden = loginRole === 'teacher';
  }
  if (registerStudentIdField.value === '') registerStudentIdField.value = loginStudentIdField.value.trim();
  show('register');
});

// 「ログインに戻る」：覚えた行き先はそのまま（screens.md 3.3.3）
document.getElementById('register-to-login').addEventListener('click', () => show('login'));

// 登録で教員を選んでいる間は期生の欄を隠す（値は残す。screens.md 3.3.1）
for (const radio of registerForm.querySelectorAll('input[name="role"]')) {
  radio.addEventListener('change', () => {
    registerCohortLabel.hidden = selectedRole(registerForm) === 'teacher';
  });
}

// 登録（screens.md 3.3.3）
registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage('register', '', null);
  const role = selectedRole(registerForm);
  const studentId = registerStudentIdField.value.trim();
  const name = registerNameField.value;
  const cohort = registerCohortField.value;
  const problem = checkFields({ role, studentId, name, cohort });
  if (problem !== null) return setMessage('register', problem, 'error');

  // 名前は欄の値のまま送る（前後の空白は台帳が除く）。教員は期生を送らない
  const body = { role, student_id: studentId, name };
  if (role === 'student') body.cohort = Number(cohort);
  const result = await submitWith(registerForm, '/api/me/register', body);
  // RULE_USER_DUPLICATE でも自動ではログインしない（screens.md 3.3.3）
  if (!result.ok) return showError(result.code);
  // ログインの画面の欄も応答の値に置き換える
  selectRole(loginForm, result.data.role);
  loginStudentIdField.value = result.data.student_id;
  enterAs(result.data, registerRemember);
});

// 自分の情報の欄を利用者の変数の値で入れ直す。教員なら期生の欄を隠す（screens.md 3.3.4）
function fillProfileForms() {
  changeNameField.value = user.name;
  changeCohortField.value = user.cohort === null ? '' : String(user.cohort);
  changeCohortLabel.hidden = user.role === 'teacher';
  introField.value = user.intro ?? '';
}

// 自分の情報を出すたびに、ログインで今の値を取り直してから欄に入れる（screens.md 3.3.4）。dxp_user には触れない。
// 届かなかったときは文を出し、それまでの値で欄を入れる
async function loadProfile() {
  const result = await request('POST', '/api/me/login', { role: user.role, student_id: user.student_id });
  if (currentScreen() !== 'profile') return;
  if (!result.ok) {
    showError(result.code);
    // NOT_FOUND_USER・AUTH_* で画面を移ったときは欄を入れない
    if (currentScreen() === 'profile' && user !== null) fillProfileForms();
    return;
  }
  setUser(result.data);
  fillProfileForms();
}

// 名前・期生の変更（screens.md 3.3.4）。識別の組は利用者の変数の値を送る
changeForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage('profile', '', null);
  if (user === null) return showError('NOT_FOUND_USER');
  const name = changeNameField.value;
  const cohort = changeCohortField.value;
  const problem = checkFields({ role: user.role, name, cohort });
  if (problem !== null) return setMessage('profile', problem, 'error');

  const body = { role: user.role, student_id: user.student_id, name };
  if (user.role === 'student') body.cohort = Number(cohort);
  const result = await submitWith(changeForm, '/api/me/change', body);
  // INPUT_NAME・INPUT_COHORT は文を出して欄を残す
  if (!result.ok) return showError(result.code);
  // 同じ値で決定しても成功する。画面は移らない
  setUser(result.data);
  changeNameField.value = user.name;
  changeCohortField.value = user.cohort === null ? '' : String(user.cohort);
  setMessage('profile', '名前・期生を変えました。', 'success');
});

// 自己紹介の保存（screens.md 3.3.4。USR-11）。欄の値をそのまま送る（空でも送り、空なら削除になる。2.9）
introForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage('profile', '', null);
  if (user === null) return showError('NOT_FOUND_USER');
  const result = await submitWith(introForm, '/api/me/intro', {
    role: user.role,
    student_id: user.student_id,
    intro: introField.value,
  });
  // INPUT_INTRO は文を出して欄を残す
  if (!result.ok) return showError(result.code);
  // 欄を応答の値（前後の空白を除き改行をそろえた値）で入れ直す
  setUser(result.data);
  introField.value = user.intro ?? '';
  setMessage('profile', user.intro === null ? '自己紹介を空にしました。' : '自己紹介を保存しました。', 'success');
});

// ログアウト（screens.md 3.1。USR-3, USR-8）。確かめずに行い、台帳は呼ばない
document.getElementById('logout').addEventListener('click', () => {
  loginRound += 1;
  autoLogin = null;
  setUser(null);
  removeStored(USER_KEY);
  destination = null;
  refreshedDeadlines = new Set();
  loginRemember.checked = false;
  registerRemember.checked = false;
  changeNameField.value = '';
  changeCohortField.value = '';
  introField.value = '';
  show('free');
  setMessage('free', 'ログアウトしました。', 'success');
});

// ---- 開いたとき（screens.md 2.5・2.11・3.2。USR-2, VIW-5） ----

// 機器の URL の ?device= を読む。正の整数の形なら番号、形が違えば 'invalid'、なければ null（screens.md 2.11）
function readDeviceParam() {
  const value = new URLSearchParams(location.search).get('device');
  if (value === null) return null;
  if (/^[1-9][0-9]*$/.test(value) && Number.isSafeInteger(Number(value))) return Number(value);
  return 'invalid';
}

// 控えた機器を古いとみなす時間（30分。design-values.md）
const DEVICE_SAVE_LIMIT_MS = 30 * 60 * 1000;

// 利用を始めた後（screens.md 2.5）。nowMs は利用を始めた /api/session の応答の now_ms
function afterStart(urlDevice, nowMs) {
  // 1. 覚えた利用者がいれば自動のログインを始める。応答を待たずに次へ進む
  const remembered = readRememberedUser();
  if (remembered !== null) startAutoLogin(remembered);

  // 2. 出す画面を決める
  if (urlDevice === 'invalid') {
    // 正しくない機器の URL は API で確かめずに空きの一覧で知らせる
    show('free');
    setMessage('free', messageFor('NOT_FOUND_DEVICE'), 'error');
    return;
  }
  if (urlDevice !== null) {
    removeStored(DEVICE_KEY);
    show('day', urlDevice);
    return;
  }
  const saved = readSavedDevice();
  if (saved !== null) {
    // 3. 開いたときも古かったときも、控えた機器を消す。古さは /api/session の now_ms どうしで比べる
    removeStored(DEVICE_KEY);
    if (nowMs - saved.saved_at <= DEVICE_SAVE_LIMIT_MS) {
      show('day', saved.device_id);
      return;
    }
  }
  show('free');
}

async function start() {
  const urlDevice = readDeviceParam();

  // #k= があれば値をそのまま送る（空の文字列でも送り、台帳が断る）。# があって k がなければ #k= がないものとする
  const k = location.hash === '' ? null : new URLSearchParams(location.hash.slice(1)).get('k');
  if (k !== null) {
    const pending = request('POST', '/api/session', { k });
    // 応答を待たずに URL から # 以降を消す（auth.md 2）。?device= は消さない（screens.md 2.11）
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
  // active が偽なら reason のコードの文を出す（api.md 8.13）。
  // 機器の URL で開かれたときは、番号と now_ms を控え、機器の案内を続ける（VIW-5）
  let text = messageFor(result.data.reason);
  if (typeof urlDevice === 'number') {
    writeStored(DEVICE_KEY, { device_id: urlDevice, saved_at: result.data.now_ms });
    text += '掲示の QR コードを読むと、この機器の予約状況が開きます。';
  }
  setMessage('start', text, 'error');
}

start();
