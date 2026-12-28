// 空きの一覧（process/screens-user.md#free-devices。VIW-3, VIW-4）
import { refreshButton, rowButton } from '../screen.js';
import { displayInDay } from '../time.js';
import { defineScreen, open, showError } from './navigation.js';
import { request } from './request.js';
import { now, setNow } from './server-now.js';

const list = document.getElementById('free-list');
const empty = document.getElementById('free-empty');

const STATE_LABELS = { free: '空き', in_use: '利用中', reserved: '予約済（猶予のうち）' };

// 一覧を取り直して描く（process/availability.md#user-list）。文は消さない（process/screens-user.md#overview）
async function load() {
  const result = await request('GET', '/api/devices');
  if (!result.ok) return showError(result.code);
  setNow(result.data.now);
  const { devices } = result.data;
  list.replaceChildren(...devices.map(deviceRow));
  empty.hidden = devices.length > 0;
}

// 1行全体を1つのボタンにし、「機器の名前 状態 いつまで」を出す。押すと、その機器の今日の予約状況を出す。
// 知らない状態（FUT-5 で足す値など）は「状態がわかりません」とし、いつまでかは出さない
function deviceRow(device) {
  const known = Object.hasOwn(STATE_LABELS, device.state);
  const text = known
    ? `${device.name} ${STATE_LABELS[device.state]} ${untilText(device.until)}`
    : `${device.name} 状態がわかりません`;
  const button = rowButton(text, () => open('day', device.id));
  button.className = 'row-button';
  if (known) button.classList.add(`state-${device.state.replace('_', '-')}`);
  const item = document.createElement('li');
  item.append(button);
  return item;
}

// until が今日なら時刻だけ、ほかの日なら日付も付ける（VIW-4）
function untilText(until) {
  if (until === null) return '次の予約はありません';
  return `${displayInDay(until, now.slice(0, 10))} まで`;
}

defineScreen('free', { onShow: load });
refreshButton('free-refresh', 'free', load);
