// 登録・ログイン・名前と期生の変更・自己紹介の保存（docs/design/detailed/api.md 8.15。USR-3〜USR-11, LOG-1）
// 共2・共3 は ledger.js が確かめ、期限の延長も ledger.js が付ける（api.md 8.12）。
// 4つとも、共3 から書き込みの終わりまで await がないので、ほぼ同時の要求も1つずつ処理される（RSV-23）。
// 端末と利用者は結びつけない（USR-3）
import { applyAutoTransitions } from './auto.js';
import { ok, refuse } from './respond.js';
import { hasStringFields } from '../lib/body.js';
import { validateCohort, validateIntro, validateName, validateRole, validateStudentId } from '../lib/validate.js';
import { checkUserLogin, checkUserRegister, decideIntroChange, decideUserChange } from '../rules/users.js';
import { insertEvent } from '../store/events.js';
import { findUserByIdentity, insertUser, updateUserIntro, updateUserProfile } from '../store/users.js';

// 段 1 の最初：識別の組（role → student_id）。断るなら { ok: false, code }、通れば { ok: true, role, studentId }
function validateIdentity(body) {
  const role = validateRole(body.role);
  if (!role.ok) return role;
  const studentId = validateStudentId(role.value, body.student_id);
  if (!studentId.ok) return studentId;
  return { ok: true, role: role.value, studentId: studentId.value };
}

// 登録・変更の段 1。画面の入力欄の並びと同じ順（role → student_id → name → cohort）。
// 通れば { ok: true, role, studentId, profile: { name, cohort } }
function validateProfileInput(body) {
  const identity = validateIdentity(body);
  if (!identity.ok) return identity;
  const name = validateName(body.name);
  if (!name.ok) return name;
  const cohort = validateCohort(identity.role, body.cohort);
  if (!cohort.ok) return cohort;
  return { ...identity, profile: { name: name.value, cohort: cohort.value } };
}

// 自己紹介の保存の段 1（role → student_id → intro）。通れば { ok: true, role, studentId, intro }（intro は削除なら null）
function validateIntroInput(body) {
  const identity = validateIdentity(body);
  if (!identity.ok) return identity;
  const intro = validateIntro(body.intro);
  if (!intro.ok) return intro;
  return { ...identity, intro: intro.value };
}

// 4つの応答の data（api.md 8.15.1）
function userData(user) {
  return {
    id: user.id,
    role: user.role,
    student_id: user.student_id,
    name: user.name,
    cohort: user.cohort,
    intro: user.intro,
  };
}

// 4つの処理に共通の流れ（api.md 8.15.1）：共4 → 段 1 → transactionSync の中で自動の変化を反映し、行を引いて decide に渡す。
// fields：共4 で文字列であることを確かめる項目。validate：段 1 の関数。
// 段 1 で断るときは何も書かず、自動の変化も反映しない。
// decide は { code }（断る。自動の変化は反映済み）か { user }（応答にする行）を返す
function handleUserInput({ storage, body, nowMin }, { fields, validate, decide }) {
  if (!hasStringFields(body, fields)) return refuse('INPUT_BODY');

  const input = validate(body);
  if (!input.ok) return refuse(input.code);

  const sql = storage.sql;
  const result = storage.transactionSync(() => {
    applyAutoTransitions(sql, nowMin);
    const existing = findUserByIdentity(sql, input.role, input.studentId);
    return decide(sql, existing, input);
  });
  if (result.code !== undefined) return refuse(result.code);
  return ok(userData(result.user));
}

// 共4：cohort の型は段 1 で確かめる（rules.md 6.4）
const PROFILE_FIELDS = ['role', 'student_id', 'name'];
const IDENTITY_FIELDS = ['role', 'student_id'];
const INTRO_FIELDS = ['role', 'student_id', 'intro'];

// POST /api/me/register（api.md 8.15.2）。いなければ作る。いれば名前・期生が同じでも断る。
// 送られた intro は読まない（作った利用者は自己紹介を持たない）
export function registerUser(context) {
  const { now } = context;
  return handleUserInput(context, {
    fields: PROFILE_FIELDS,
    validate: validateProfileInput,
    decide: (sql, existing, { role, studentId, profile }) => {
      const checked = checkUserRegister(existing);
      if (!checked.ok) return { code: checked.code };
      const user = insertUser(sql, { role, studentId, ...profile, createdAt: now });
      insertEvent(sql, { at: now, actor_kind: 'user', user_id: user.id, kind: 'user_created', detail: profile });
      return { user };
    },
  });
}

// POST /api/me/login（api.md 8.15.3）。引いて返すだけ。利用者の表には書かず、記録もしない
export function loginUser(context) {
  return handleUserInput(context, {
    fields: IDENTITY_FIELDS,
    validate: validateIdentity,
    decide: (sql, existing) => {
      const checked = checkUserLogin(existing);
      if (!checked.ok) return { code: checked.code };
      return { user: existing };
    },
  });
}

// POST /api/me/change（api.md 8.15.4）。名前・期生がそれまでと違えば置き換える。
// 名前・期生を置き換えるのはこの API だけ（USR-7）
export function changeUser(context) {
  const { now } = context;
  return handleUserInput(context, {
    fields: PROFILE_FIELDS,
    validate: validateProfileInput,
    decide: (sql, existing, { profile }) => {
      const decided = decideUserChange(existing, profile);
      if (!decided.ok) return { code: decided.code };
      if (decided.action === 'unchanged') return { user: existing };
      updateUserProfile(sql, existing.id, profile);
      // 片方だけ変わっても両方の前後を入れる。学籍番号は入れない（api.md 8.15.1）
      insertEvent(sql, {
        at: now,
        actor_kind: 'user',
        user_id: existing.id,
        kind: 'user_renamed',
        detail: { before: { name: existing.name, cohort: existing.cohort }, after: profile },
      });
      return { user: { ...existing, ...profile } };
    },
  });
}

// 自己紹介の保存の action ごとの記録の種類（api.md 8.15.1）
const INTRO_EVENT_KINDS = {
  register: 'user_intro_registered',
  change: 'user_intro_changed',
  delete: 'user_intro_deleted',
};

// POST /api/me/intro（api.md 8.15.5。USR-11）。空でなければ保存し、前後の空白を除いて空なら削除する。
// 同じ本文と、持たないのに空の保存（unchanged）では何も書かない。名前・期生は読まない
export function saveIntro(context) {
  const { now } = context;
  return handleUserInput(context, {
    fields: INTRO_FIELDS,
    validate: validateIntroInput,
    decide: (sql, existing, { intro }) => {
      const decided = decideIntroChange(existing, intro);
      if (!decided.ok) return { code: decided.code };
      if (decided.action === 'unchanged') return { user: existing };
      updateUserIntro(sql, existing.id, intro);
      // 削除した本文も before に残す。学籍番号は入れない（api.md 8.15.1）
      insertEvent(sql, {
        at: now,
        actor_kind: 'user',
        user_id: existing.id,
        kind: INTRO_EVENT_KINDS[decided.action],
        detail: { before: decided.before, after: intro },
      });
      return { user: { ...existing, intro } };
    },
  });
}
