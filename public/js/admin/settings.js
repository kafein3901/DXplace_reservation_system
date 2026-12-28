// 数値（process/screens-admin.md#settings。RSV-25, RSV-26）
import { callApi } from '../api.js';
import { setMessage } from '../screen.js';
import { defineScreen, sendWith, showError } from './navigation.js';

// 行は data-key（process/settings.md#list の項目の名前）と data-label（文に使う名前）を持つ
const rows = [...document.querySelectorAll('#screen-settings [data-key]')];

// 応答の4つの値で4つの欄をすべて入れ直す
function fill(values) {
  for (const row of rows) row.querySelector('input').value = String(values[row.dataset.key]);
}

// 断られたら文だけを出す
async function load() {
  const result = await callApi('GET', '/api/admin/settings');
  if (!result.ok) return showError(result.code);
  fill(result.data);
}

// 保存：その行の値だけを送る。空・数でなければ送らない（process/screens.md#client-validation）。小数・0 などは送り、台帳に任せる
for (const row of rows) {
  const input = row.querySelector('input');
  const button = row.querySelector('button');
  const { key, label } = row.dataset;
  button.addEventListener('click', async () => {
    setMessage('settings', '', null);
    if (input.value.trim() === '') return setMessage('settings', `${label}を入れてください。`, 'error');
    const value = Number(input.value);
    if (!Number.isFinite(value)) return setMessage('settings', `${label}を数で入れてください。`, 'error');

    const result = await sendWith(button, '/api/admin/settings', { key, value });
    // INPUT_SETTING_VALUE は文を出して欄を残す
    if (!result.ok) return showError(result.code);
    fill(result.data);
    setMessage('settings', '保存しました。', 'success');
  });
}

defineScreen('settings', load);
