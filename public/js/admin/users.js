// 利用者の自己紹介（process/screens-admin.md#user-intros。USR-11, LOG-4）
import { callApi } from '../api.js';
import { introText, nameWithCohort, refreshButton, rowButton, rowText, setMessage } from '../screen.js';
import { ROLE_LABELS } from './labels.js';
import { defineScreen, sendWith, showError } from './navigation.js';

const list = document.getElementById('users-list');
const empty = document.getElementById('users-empty');

// 一覧を取り直して描く（process/users.md#list）。並びは応答の順（利用者の番号の順）。文は消さない（process/screens-user.md#overview）
async function load() {
  const result = await callApi('GET', '/api/admin/users');
  if (!result.ok) return showError(result.code);
  const { users } = result.data;
  empty.hidden = users.length > 0;
  list.replaceChildren(...users.map(userRow));
}

// 1行目は「生徒か教員か 学籍番号 名前（期生）」と「消す」ボタン、その下に本文。
// 学籍番号は、名前が重複しうるので消す相手を見分けるのに出す（process/users.md#list）
function userRow(target) {
  const item = document.createElement('li');
  item.append(
    rowText(`${ROLE_LABELS[target.role]} ${target.student_id} ${nameWithCohort(target)}`),
    rowButton('消す', (button) => deleteIntro(target, button)),
    introText(target.intro),
  );
  return item;
}

// 消す（process/users.md#delete-intro）。管理者には本文を入れ直す手段がないので確かめる（process/screens.md#confirm）。
// もともと持っていなかったときも成功する。NOT_FOUND_USER は文を出して一覧を取り直す
async function deleteIntro(target, button) {
  if (!confirm(`${target.name}（${target.student_id}）の自己紹介を消しますか？`)) return;
  setMessage('users', '', null);
  const result = await sendWith(button, `/api/admin/users/${target.id}/intro/delete`, {});
  if (result.ok) {
    setMessage('users', `${result.data.name}（${result.data.student_id}）の自己紹介を消しました。`, 'success');
  } else {
    showError(result.code);
    if (result.code !== 'NOT_FOUND_USER') return;
  }
  load();
}

defineScreen('users', load);
refreshButton('users-refresh', 'users', load);
