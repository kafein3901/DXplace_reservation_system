// ログイン・登録・自分の情報・ログアウト（process/screens-user.md#account。USR-3〜USR-11）
import { messageFor } from '../messages.js';
import { currentScreen, setMessage } from '../screen.js';
import { cancelAutoLogin, identity, setUser, startAutoLogin, user } from './current-user.js';
import { defineScreen, show, showError, takeDestination } from './navigation.js';
import { forgetRefreshed } from './remaining.js';
import { request, submitWith } from './request.js';
import { forgetUser, rememberUser } from './storage.js';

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

// 送る前に確かめるのは、空の欄と、期生が数でないことだけ（process/screens.md#client-validation）。
// その画面にある欄だけを渡す（ない欄は undefined）。role は生徒か教員かで、期生を見るかを決めるのにも使う。
// 問題があれば文を、なければ null を返す
function checkFields({ role, studentId, name, cohort }) {
  if (role === null) return '生徒か教員かを選んでください。';
  if (studentId === '') return '学籍番号を入れてください。';
  if (name === '') return '名前を入れてください。';
  if (role === 'student' && cohort !== undefined) {
    if (cohort === '') return '期生を入れてください。';
    if (!Number.isFinite(Number(cohort))) return '期生は数で入れてください。';
  }
  return null;
}

// 名前と期生の送る値。名前は欄の値のまま送る（前後の空白は台帳が除く）。教員は期生を送らない
const profileBody = (role, name, cohort) => (role === 'student' ? { name, cohort: Number(cohort) } : { name });

// ---- 自動のログイン（process/screens.md#client-storage。USR-8） ----

// 覚えた識別の組で POST /api/me/login を呼ぶ。応答を待たずに画面を出す（空きの一覧の表示を待たせない）
export function loginRemembered(remembered) {
  startAutoLogin(async (isCurrent) => {
    const result = await request('POST', '/api/me/login', { role: remembered.role, student_id: remembered.student_id });
    if (!isCurrent()) return;
    // 覚えた内容には触れない。文は出さない（今の画面の文を消さない）
    if (result.ok) return setUser(result.data);
    if (result.code === 'AUTH_REQUIRED' || result.code === 'AUTH_REVOKED') return showError(result.code);
    // 未ログインのまま今の画面に文を出し、ログインの画面には移らない。
    // NOT_FOUND_USER なら、覚えた内容は request() が消している
    const text =
      result.code === 'NOT_FOUND_USER'
        ? 'この端末に覚えていた利用者が見つからないため、覚えた内容を消しました。ログインし直してください。'
        : messageFor(result.code);
    setMessage(currentScreen(), text, 'error');
  });
}

// ---- ログインと登録（process/screens-user.md#account-common・process/screens-user.md#login・process/screens-user.md#register） ----

// 成功したら（process/screens.md#client-storage）：チェックがあれば覚えた内容を応答の識別の組で置き換え、なければ消す（同じ利用者でも消す）。
// チェックは外す。覚えた行き先か予約状況を出し、そこに文を出す
function enterAs(data, rememberBox) {
  cancelAutoLogin();
  let text = `${data.name}として操作します。`;
  if (!rememberBox.checked) forgetUser();
  else if (!rememberUser(data)) text += 'この端末には覚えさせられませんでした。';
  loginRemember.checked = false;
  registerRemember.checked = false;
  setUser(data);
  const next = takeDestination() ?? 'day';
  show(next);
  setMessage(next, text, 'success');
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage('login', '', null);
  const role = selectedRole(loginForm);
  // 学籍番号は前後の空白だけ除く。全角・大文字は台帳がそろえる（process/screens-user.md#account-common）
  const studentId = loginStudentIdField.value.trim();
  const problem = checkFields({ role, studentId });
  if (problem !== null) return setMessage('login', problem, 'error');

  const result = await submitWith(loginForm, '/api/me/login', { role, student_id: studentId });
  // 断られたら利用者は変えない（NOT_FOUND_USER もこの画面では変えない）
  if (!result.ok) return showError(result.code);
  loginStudentIdField.value = result.data.student_id; // そろえた値に置き換える（USR-4）
  enterAs(result.data, loginRemember);
});

// 「初めて使う人は登録」：登録の欄が空なら、生徒か教員か・学籍番号を写す。覚えた行き先はそのまま（process/screens-user.md#login）
document.getElementById('login-to-register').addEventListener('click', () => {
  const loginRole = selectedRole(loginForm);
  if (selectedRole(registerForm) === null && loginRole !== null) {
    selectRole(registerForm, loginRole);
    registerCohortLabel.hidden = loginRole === 'teacher';
  }
  if (registerStudentIdField.value === '') registerStudentIdField.value = loginStudentIdField.value.trim();
  show('register');
});

// 「ログインに戻る」：覚えた行き先はそのまま（process/screens-user.md#register）
document.getElementById('register-to-login').addEventListener('click', () => show('login'));

// 登録で教員を選んでいる間は期生の欄を隠す（値は残す。process/screens-user.md#account-common）
for (const radio of registerForm.querySelectorAll('input[name="role"]')) {
  radio.addEventListener('change', () => {
    registerCohortLabel.hidden = selectedRole(registerForm) === 'teacher';
  });
}

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  setMessage('register', '', null);
  const role = selectedRole(registerForm);
  const studentId = registerStudentIdField.value.trim();
  const name = registerNameField.value;
  const cohort = registerCohortField.value;
  const problem = checkFields({ role, studentId, name, cohort });
  if (problem !== null) return setMessage('register', problem, 'error');

  const body = { role, student_id: studentId, ...profileBody(role, name, cohort) };
  const result = await submitWith(registerForm, '/api/me/register', body);
  // RULE_USER_DUPLICATE でも自動ではログインしない（process/screens-user.md#register）
  if (!result.ok) return showError(result.code);
  // ログインの画面の欄も応答の値に置き換える
  selectRole(loginForm, result.data.role);
  loginStudentIdField.value = result.data.student_id;
  enterAs(result.data, registerRemember);
});

// ---- 自分の情報（process/screens-user.md#profile） ----

function fillChangeForm() {
  changeNameField.value = user.name;
  changeCohortField.value = user.cohort === null ? '' : String(user.cohort);
}

function fillIntroForm() {
  introField.value = user.intro ?? '';
}

// 欄を利用者の値で入れ直す。教員なら期生の欄を隠す
function fillProfileForms() {
  fillChangeForm();
  changeCohortLabel.hidden = user.role === 'teacher';
  fillIntroForm();
}

// 出すたびに、ログインで今の値を取り直してから欄に入れる。覚えた内容には触れない。
// 届かなかったときは文を出し、それまでの値で欄を入れる
async function loadProfile() {
  const result = await request('POST', '/api/me/login', identity());
  if (currentScreen() !== 'profile') return;
  if (result.ok) setUser(result.data);
  else showError(result.code);
  // NOT_FOUND_USER・AUTH_* で画面を移ったときは欄を入れない
  if (currentScreen() === 'profile' && user !== null) fillProfileForms();
}

// 2つのフォームに共通：API の path に、識別の組に readBody の値を足して送る。
// 断られたら文を出して欄を残す。成功したら onSaved が欄を入れ直し、出す文を返す。画面は移らない
function onProfileSubmit(form, path, readBody, onSaved) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setMessage('profile', '', null);
    if (user === null) return showError('NOT_FOUND_USER');
    const body = readBody();
    if (body === null) return;
    const result = await submitWith(form, path, { ...identity(), ...body });
    if (!result.ok) return showError(result.code);
    setUser(result.data);
    setMessage('profile', onSaved(), 'success');
  });
}

onProfileSubmit(
  changeForm,
  '/api/me/change',
  () => {
    const name = changeNameField.value;
    const cohort = changeCohortField.value;
    const problem = checkFields({ role: user.role, name, cohort });
    if (problem === null) return profileBody(user.role, name, cohort);
    setMessage('profile', problem, 'error');
    return null;
  },
  () => {
    fillChangeForm();
    return '名前・期生を変えました。';
  },
);

// 欄の値をそのまま送る。空でも送り、空なら削除になる（process/screens.md#client-validation。USR-11）
onProfileSubmit(
  introForm,
  '/api/me/intro',
  () => ({ intro: introField.value }),
  () => {
    fillIntroForm();
    return user.intro === null ? '自己紹介を空にしました。' : '自己紹介を保存しました。';
  },
);

defineScreen('profile', {
  onShow: () => {
    if (user !== null) loadProfile();
  },
});

// ---- ログアウト（process/screens-user.md#overview。USR-3, USR-8） ----

// 確かめずに行い、台帳は呼ばない
document.getElementById('logout').addEventListener('click', () => {
  cancelAutoLogin();
  setUser(null);
  forgetUser();
  takeDestination();
  forgetRefreshed();
  loginRemember.checked = false;
  registerRemember.checked = false;
  changeNameField.value = '';
  changeCohortField.value = '';
  introField.value = '';
  show('free');
  setMessage('free', 'ログアウトしました。', 'success');
});
