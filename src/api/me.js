// 登録・ログイン・名前と期生の変更・自己紹介の保存（docs/design/detailed/process/users.md#endpoints。USR-3〜USR-11, LOG-1）
// 端末と利用者は結びつけない（USR-3）
import { userEvent } from './event.js';
import { handleUserInput } from './user-input.js';
import { validateCohort, validateIntro, validateName } from '../lib/validate.js';
import { checkUserLogin, checkUserRegister, decideIntroChange, decideUserChange } from '../rules/users.js';
import { insertEvent } from '../store/events.js';
import { insertUser, updateUserIntro, updateUserProfile } from '../store/users.js';

// 応答の data（process/users.md#common）
export function userData(user) {
  return {
    id: user.id,
    role: user.role,
    student_id: user.student_id,
    name: user.name,
    cohort: user.cohort,
    intro: user.intro,
  };
}

const accepted = (user) => ({ ok: true, data: userData(user) });

// 登録・変更の段 1。画面の入力欄の並びと同じ順（name → cohort）
function validateProfile(body, role) {
  const name = validateName(body.name);
  if (!name.ok) return name;
  const cohort = validateCohort(role, body.cohort);
  if (!cohort.ok) return cohort;
  return { ok: true, profile: { name: name.value, cohort: cohort.value } };
}

// POST /api/me/register（process/users.md#register）。いれば名前・期生が同じでも断る。
// 送られた intro は読まない（作った利用者は自己紹介を持たない）
export function registerUser(context) {
  const { now } = context;
  return handleUserInput(context, {
    fields: ['name'], // cohort の型は段 1 で確かめる（process/users.md#input）
    validate: validateProfile,
    decide: (sql, existing, { role, studentId, profile }) => {
      const checked = checkUserRegister(existing);
      if (!checked.ok) return checked;
      const user = insertUser(sql, { role, studentId, ...profile, createdAt: now });
      insertEvent(sql, userEvent(now, { kind: 'user_created', user_id: user.id, detail: profile }));
      return accepted(user);
    },
  });
}

// POST /api/me/login（process/users.md#login）。引いて返すだけ。利用者の表には書かず、記録もしない
export function loginUser(context) {
  return handleUserInput(context, {
    decide: (sql, existing) => {
      const checked = checkUserLogin(existing);
      return checked.ok ? accepted(existing) : checked;
    },
  });
}

// POST /api/me/change（process/users.md#change）。名前・期生を置き換えるのはこの API だけ（USR-7）
export function changeUser(context) {
  const { now } = context;
  return handleUserInput(context, {
    fields: ['name'],
    validate: validateProfile,
    decide: (sql, existing, { profile }) => {
      const decided = decideUserChange(existing, profile);
      if (!decided.ok) return decided;
      if (decided.action === 'unchanged') return accepted(existing);
      updateUserProfile(sql, existing.id, profile);
      // 片方だけ変わっても両方の前後を入れる。学籍番号は入れない（process/users.md#common）
      const before = { name: existing.name, cohort: existing.cohort };
      insertEvent(sql, userEvent(now, { kind: 'user_renamed', user_id: existing.id, detail: { before, after: profile } }));
      return accepted({ ...existing, ...profile });
    },
  });
}

// 自己紹介の保存の action ごとの記録の種類（process/users.md#common）
const INTRO_EVENT_KINDS = {
  register: 'user_intro_registered',
  change: 'user_intro_changed',
  delete: 'user_intro_deleted',
};

// POST /api/me/intro（process/users.md#intro。USR-11）。空でなければ保存し、前後の空白を除いて空なら削除する。
// 同じ本文と、持たないのに空の保存（unchanged）では何も書かない。名前・期生は読まない
export function saveIntro(context) {
  const { now } = context;
  return handleUserInput(context, {
    fields: ['intro'],
    validate: (body) => validateIntro(body.intro),
    decide: (sql, existing, { value: intro }) => {
      const decided = decideIntroChange(existing, intro);
      if (!decided.ok) return decided;
      if (decided.action === 'unchanged') return accepted(existing);
      updateUserIntro(sql, existing.id, intro);
      // 削除した本文も before に残す。学籍番号は入れない（process/users.md#common）
      insertEvent(
        sql,
        userEvent(now, {
          kind: INTRO_EVENT_KINDS[decided.action],
          user_id: existing.id,
          detail: { before: decided.before, after: intro },
        }),
      );
      return accepted({ ...existing, intro });
    },
  });
}
