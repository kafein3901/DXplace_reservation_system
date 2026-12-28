// 確保（process/screens-user.md#reserve。RSV-2〜RSV-6）と予約なしの利用（process/screens-user.md#walk-in。RSV-17, RSV-20）
// どちらも予約状況で選んだ機器を使い、成功したら予約状況に戻る。判定は台帳が行う（RSV-24）
import { messageFor } from '../messages.js';
import { currentScreen, setMessage, submitButton, whileDisabled } from '../screen.js';
import { addMinutes } from '../time.js';
import { identity, user } from './current-user.js';
import { selectedDate, selectedDevice } from './day.js';
import { defineScreen, show, showError } from './navigation.js';
import { request, submitWith } from './request.js';
import { now, setNow } from './server-now.js';

const reserveForm = document.getElementById('reserve-form');
const reserveDeviceLabel = document.getElementById('reserve-device');
const reserveStartField = document.getElementById('reserve-start');
const reserveEndField = document.getElementById('reserve-end');
const walkInForm = document.getElementById('walk-in-form');
const walkInDeviceLabel = document.getElementById('walk-in-device');
const walkInEndField = document.getElementById('walk-in-end');

// 初期値：開始は「選んでいる日＋now の時刻」（今日なら now そのもの）、終了はその60分後。
// 出すたびに now を取り直す。予約状況を開いてから分が変わっても、初期値のまま送って RULE_PAST にならないように（process/screens-user.md#reserve）
function fillReserveForm() {
  reserveDeviceLabel.textContent = selectedDevice?.name ?? ''; // SEC-1
  reserveStartField.value = '';
  reserveEndField.value = '';
  return whileDisabled(submitButton(reserveForm), async () => {
    const result = await request('GET', '/api/devices');
    // 応答の前に別の画面に移っていれば欄を入れない（次に出すときに入れ直す）
    if (currentScreen() !== 'reserve') return;
    if (result.ok) setNow(result.data.now);
    // 失敗したら文を出し、それまでの now で初期値を作る（欄を直して送れるように）
    else showError(result.code);
    if (now === null) return;
    const start = `${selectedDate() || now.slice(0, 10)}T${now.slice(11, 16)}`;
    reserveStartField.value = start;
    reserveEndField.value = addMinutes(start, 60);
  });
}

// 初期値：終了は now の60分後。開始の欄はない（台帳が nowMin にする。process/walk-ins.md#create）
function fillWalkInForm() {
  walkInDeviceLabel.textContent = selectedDevice?.name ?? ''; // SEC-1
  if (now !== null) walkInEndField.value = addMinutes(now, 60);
}

// フォームを決定したとき。readTimes は送る時刻を欄から読む（YYYY-MM-DDTHH:mm のまま送る）
function onSubmit(form, screen, { path, readTimes, missing, done }) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setMessage(screen, '', null);
    if (user === null) return showError('NOT_FOUND_USER');
    if (selectedDevice === null) return show('day');
    const times = readTimes();
    if (Object.values(times).includes('')) return setMessage(screen, missing, 'error');

    const result = await submitWith(form, path, { ...identity(), device_id: selectedDevice.id, ...times });
    // 機器が削除されていたら予約状況に戻って文を出す（機器の選択肢が読み直される）。
    // ほかのコードはこの画面に文を出し、欄を残す
    if (!result.ok && result.code !== 'NOT_FOUND_DEVICE') return showError(result.code);
    show('day');
    if (result.ok) setMessage('day', done, 'success');
    else setMessage('day', messageFor(result.code), 'error');
  });
}

onSubmit(reserveForm, 'reserve', {
  path: '/api/reservations',
  readTimes: () => ({ start: reserveStartField.value, end: reserveEndField.value }),
  missing: '開始時刻と終了時刻を入れてください。',
  done: '予約しました。',
});

onSubmit(walkInForm, 'walk-in', {
  path: '/api/walk-ins',
  readTimes: () => ({ end: walkInEndField.value }),
  missing: '終了時刻を入れてください。',
  done: '使い始めました。使い終わったら「自分の予約」から利用終了してください。',
});

document.getElementById('reserve-back').addEventListener('click', () => show('day'));
document.getElementById('walk-in-back').addEventListener('click', () => show('day'));

defineScreen('reserve', { onShow: fillReserveForm });
defineScreen('walk-in', { onShow: fillWalkInForm });
