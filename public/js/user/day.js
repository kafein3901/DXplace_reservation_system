// 予約状況（process/screens-user.md#day。VIW-1〜VIW-3）
import { messageFor } from '../messages.js';
import { currentScreen, fillDeviceOptions, introText, nameWithCohort, refreshButton, rowButton, rowText, setMessage } from '../screen.js';
import { dayRange, displayInDay } from '../time.js';
import { defineScreen, open, show, showError } from './navigation.js';
import { request } from './request.js';
import { now, setNow } from './server-now.js';

const deviceField = document.getElementById('day-device');
const dateField = document.getElementById('day-date');
const empty = document.getElementById('day-empty');
const none = document.getElementById('day-none');
const slotList = document.getElementById('day-slots');
const reserveButton = document.getElementById('day-reserve');
const walkInButton = document.getElementById('day-walk-in');

// 選んでいる機器 { id, name }。なければ null（process/screens-user.md#overview）。確保と予約なしの利用も、この機器を使う
export let selectedDevice = null;

// 選んでいる日（YYYY-MM-DD）。空のこともある
export const selectedDate = () => dateField.value;

// 開いたときの 1：機器の選択肢を作り直し、now を持つ。機器があれば 2 に進む。
// target（指定の機器の番号）があれば、それを選んで日を今日にする。選択肢になければ空きの一覧で NOT_FOUND_DEVICE を出す（VIW-5）
async function loadDevices(target = null) {
  const result = await request('GET', '/api/devices');
  if (!result.ok) return showError(result.code);
  if (currentScreen() !== 'day') return;
  setNow(result.data.now);
  const { devices } = result.data;

  if (target !== null) {
    const found = devices.find((device) => device.id === target);
    if (found === undefined) {
      show('free');
      setMessage('free', messageFor('NOT_FOUND_DEVICE'), 'error');
      return;
    }
    selectedDevice = found;
    dateField.value = now.slice(0, 10);
  } else {
    // 選んでいた機器が選択肢にあればそれを、なければ最初の機器を選ぶ
    selectedDevice = devices.find((device) => device.id === selectedDevice?.id) ?? devices[0] ?? null;
    if (dateField.value === '') dateField.value = now.slice(0, 10);
  }

  fillDeviceOptions(deviceField, devices, selectedDevice?.id ?? null);
  empty.hidden = devices.length > 0;
  reserveButton.disabled = devices.length === 0;
  walkInButton.disabled = devices.length === 0;

  if (selectedDevice === null) {
    slotList.replaceChildren();
    none.hidden = true;
    return;
  }
  await loadSlots();
}

// 開いたときの 2：選んでいる機器と日の予約状況を取り直して描く（process/availability.md#day）。文は消さない（process/screens-user.md#overview）
async function loadSlots() {
  if (selectedDevice === null) return;
  const date = dateField.value;
  if (date === '') return setMessage('day', '日を選んでください。', 'error');
  const result = await request('GET', `/api/devices/${selectedDevice.id}/day?date=${encodeURIComponent(date)}`);
  if (!result.ok) {
    showError(result.code);
    // 機器が削除されていたら、文を出したうえで選択肢から読み直す（process/screens.md#display-rules）
    if (result.code === 'NOT_FOUND_DEVICE') await loadDevices();
    return;
  }
  setNow(result.data.now);
  render(result.data.date, result.data.slots);
}

const STATUS_LABELS = {
  reserved: '予約済',
  in_use: '利用中',
  finished: '終了',
  admin_finished: '管理者による終了',
};

// 確保済み（予約済・利用中）か。利用があった時間帯（終了・管理者による終了）と色を分ける（VIW-1）
const isActive = (slot) => slot.status === 'reserved' || slot.status === 'in_use';

// YYYY-MM-DDTHH:mm は同じ形どうしなら文字列の順と時刻の順が一致するので、文字列で比べる
const byStart = (a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0);

// 空きの時間帯：[日 00:00, 翌日 00:00) から確保済みの時間帯を除いた残り。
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

function render(date, slots) {
  // 開始時刻の順。同じ開始時刻なら台帳が返した予約を先にする（sort は安定）
  const rows = [
    ...slots.map((slot) => ({ start: slot.start, element: slotRow(slot, date) })),
    ...freeRanges(date, slots).map((range) => ({ start: range.start, element: freeRow(range, date) })),
  ].sort(byStart);
  slotList.replaceChildren(...rows.map((row) => row.element));
  none.hidden = rows.length > 0;
}

// 日をまたぐ時間帯は切らず、選んだ日と違う日の端だけ日付を付ける
const timeText = ({ start, end }, date) => `${displayInDay(start, date)}–${displayInDay(end, date)}`;

function freeRow(range, date) {
  const item = document.createElement('li');
  item.className = 'slot-free';
  item.append(rowText(`${timeText(range, date)} 空き`));
  return item;
}

// 学籍番号は応答にない（VIW-2）
function slotRow(slot, date) {
  const item = document.createElement('li');
  item.className = isActive(slot) ? 'slot-active' : 'slot-used';
  item.append(rowText(`${timeText(slot, date)} ${STATUS_LABELS[slot.status]} ${nameWithCohort(slot)}`));
  if (slot.intro !== null) {
    // 押すと行のすぐ下に自己紹介を出し、もう1度押すと隠す（VIW-2, USR-11）
    const intro = introText(slot.intro);
    intro.hidden = true;
    const toggle = rowButton('自己紹介', () => {
      intro.hidden = !intro.hidden;
    });
    item.append(toggle, intro);
  }
  return item;
}

// 機器・日を変えたとき、「最新にする」を押したときは 2 だけを行う
deviceField.addEventListener('change', () => {
  const option = deviceField.selectedOptions[0];
  selectedDevice = option === undefined ? null : { id: Number(option.value), name: option.textContent };
  setMessage('day', '', null);
  loadSlots();
});

dateField.addEventListener('change', () => {
  setMessage('day', '', null);
  loadSlots();
});

// 機器が空いているかは画面で判定しない。空いていなければ台帳が RULE_DEVICE_BUSY で断る（RSV-24）
reserveButton.addEventListener('click', () => open('reserve'));
walkInButton.addEventListener('click', () => open('walk-in'));

defineScreen('day', { onShow: loadDevices });
refreshButton('day-refresh', 'day', loadSlots);
