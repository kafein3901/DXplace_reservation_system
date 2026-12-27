// 管理者の作成・パスワードの設定し直しの共通の流れ（docs/design/detailed/process/maint.md#create-admin・docs/design/detailed/process/maint.md#reset-password・docs/design/detailed/process/admins.md#create・docs/design/detailed/process/admins.md#reset-password。ADM-2, LOG-4）
// 保守用の API（maint.js）と管理者の画面の API（admins.js）が同じ判定・同じ値で作るため、1か所に置く。
// どちらも経路の表で「包む」（blockConcurrencyWhile）ので、判定から書き込みまで割り込まれない（RSV-23）。
//   operator：操作した管理者の行。保守用の API では null
//   derivePassword：PBKDF2 の関数（テストが差し替える）
import { withAutoTransitions } from './auto.js';
import { adminEvent } from './event.js';
import { ok, refuse } from './respond.js';
import { hasStringFields } from '../lib/body.js';
import { PBKDF2_ITERATIONS, newSalt } from '../lib/hash.js';
import { validateLoginId, validateName, validatePassword } from '../lib/validate.js';
import { checkAdminCreate, checkAdminPasswordReset } from '../rules/admins.js';
import { findAdminById, findAdminByLoginId, insertAdmin, updateAdminPassword } from '../store/admins.js';
import { insertEvent } from '../store/events.js';

// 応答の data（process/maint.md#create-admin）。パスワードとハッシュは返さない
export function adminData(admin) {
  return { id: admin.id, login_id: admin.login_id, display_name: admin.display_name };
}

// 対象の管理者のアカウントへの操作を記録する。パスワード・ハッシュ・ソルト・鍵は入れない（SEC-4, LOG-4）
export function recordAdminAccount(sql, now, operator, kind, target) {
  const event = { kind, admin_id: target.id, detail: { login_id: target.login_id, display_name: target.display_name } };
  insertEvent(sql, operator === null ? { at: now, actor_kind: 'maint', ...event } : adminEvent(now, operator, event));
}

// 保存する形にしたパスワード。判定がすべて通った後に呼び、断る要求には計算しない（nonfunctional.md#attempt-limits）
async function hashPassword(password, derivePassword) {
  const salt = newSalt();
  return {
    passwordHash: await derivePassword(password, salt, PBKDF2_ITERATIONS),
    passwordSalt: salt,
    passwordIterations: PBKDF2_ITERATIONS,
  };
}

// 作成（process/maint.md#create-admin・process/admins.md#create）
export async function createAdminAccount(context, derivePassword, operator) {
  const { storage, body, now } = context;
  if (!hasStringFields(body, ['login_id', 'display_name', 'password'])) return refuse('INPUT_BODY');

  // 段 1：入力の形式
  const loginId = validateLoginId(body.login_id);
  if (!loginId.ok) return refuse(loginId.code);
  const displayName = validateName(body.display_name);
  if (!displayName.ok) return refuse(displayName.code);
  const password = validatePassword(body.password);
  if (!password.ok) return refuse(password.code);

  // 段 8：同じ ID（削除した管理者を含む）
  const decision = checkAdminCreate(findAdminByLoginId(storage.sql, loginId.value));
  if (!decision.ok) return refuse(decision.code);

  const hashed = await hashPassword(password.value, derivePassword);
  const admin = withAutoTransitions(context, (sql) => {
    const id = insertAdmin(sql, {
      loginId: loginId.value,
      displayName: displayName.value,
      ...hashed,
      createdAt: now,
    });
    const created = { id, login_id: loginId.value, display_name: displayName.value };
    recordAdminAccount(sql, now, operator, 'admin_created', created);
    return created;
  });
  return ok(adminData(admin));
}

// パスワードの設定し直し（process/maint.md#reset-password・process/admins.md#reset-password）
export async function resetAdminAccountPassword(context, derivePassword, operator) {
  const { storage, params, body, now } = context;
  if (!hasStringFields(body, ['password'])) return refuse('INPUT_BODY');

  // 段 1：入力の形式
  const password = validatePassword(body.password);
  if (!password.ok) return refuse(password.code);

  // 段 2：対象の管理者、段 8：自分自身の設定し直し
  const admin = findAdminById(storage.sql, params.id);
  const decision = checkAdminPasswordReset(admin, operator === null ? null : operator.id);
  if (!decision.ok) return refuse(decision.code);

  const hashed = await hashPassword(password.value, derivePassword);
  withAutoTransitions(context, (sql) => {
    // 版が1増え、その管理者の認証した状態はすべての端末で止まる（ADM-2、process/credentials.md#proof）
    updateAdminPassword(sql, admin.id, hashed);
    recordAdminAccount(sql, now, operator, 'admin_password_reset', admin);
  });
  return ok(adminData(admin));
}
