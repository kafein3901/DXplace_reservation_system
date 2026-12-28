// 操作する利用者（process/screens-user.md#overview。USR-3, USR-9）
// ほかのモジュールは user を読むだけで、変えるのはこのファイルの関数だけ

// 登録・ログイン・名前と期生の変更・自己紹介の保存の応答の { role, student_id, name, cohort, intro }。なければ null。
// 覚えさせた端末でも、ここに持つのは画面を開いている間だけ
export let user = null;

const barUser = document.getElementById('bar-user');
const userLabel = document.getElementById('user-label');

let clearPrevious = () => {};

// 別の利用者に変わったときに、前の利用者の表示を消す処理を置く
export function onUserChange(clear) {
  clearPrevious = clear;
}

// 利用者を応答の利用者で置き換え（null なら消し）、上の帯を直す（process/screens-user.md#account-common）
export function setUser(data) {
  const previous = user;
  user =
    data === null
      ? null
      : { role: data.role, student_id: data.student_id, name: data.name, cohort: data.cohort, intro: data.intro };
  const same =
    previous !== null && user !== null && previous.role === user.role && previous.student_id === user.student_id;
  if (!same) clearPrevious();
  renderUserLabel();
}

// 上の帯の1段目。ログインしている間だけ出す。名前は textContent（SEC-1）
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

// API に送る識別の組
export const identity = () => ({ role: user.role, student_id: user.student_id });

// ---- 自動のログイン（process/screens.md#client-storage。USR-8） ----

// 自動のログインの応答を待っている間の Promise。待っていなければ null
export let autoLogin = null;

// 自動のログインの回。ログインし直したとき・ログアウトしたときに進め、それより前の自動のログインの応答は使わない
let round = 0;

// run(isCurrent) を自動のログインとして始める。応答を使う前に isCurrent() で、まだ使ってよいかを確かめる
export function startAutoLogin(run) {
  const started = round;
  autoLogin = run(() => started === round);
  autoLogin.finally(() => {
    if (started === round) autoLogin = null;
  });
}

export function cancelAutoLogin() {
  round += 1;
  autoLogin = null;
}
