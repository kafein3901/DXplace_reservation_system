// 管理者の認証（docs/design/detailed/process/admin-auth.md。ADM-2, SEC-3）
import { adminData } from './admin-accounts.js';
import { attemptOf, checkAttempts, countFailure } from './attempts.js';
import { withAutoTransitions } from './auto.js';
import { adminEvent } from './event.js';
import { ok, refuse } from './respond.js';
import { hasStringFields } from '../lib/body.js';
import { adminCookie, clearAdminCookie } from '../lib/cookie.js';
import { PBKDF2_ITERATIONS, equalBytes, newSalt, newToken } from '../lib/hash.js';
import { validateLoginId } from '../lib/validate.js';
import { checkAdminLogin } from '../rules/auth.js';
import { endAdminSession, insertAdminSession } from '../store/admin-sessions.js';
import { findAdminByLoginId } from '../store/admins.js';
import { insertEvent } from '../store/events.js';

// 形式に合わない ID は値を残さずにこう書く（SEC-4。process/admin-auth.md#login）
const INVALID_LOGIN_ID = '(invalid)';

// 認証した・解いたことの記録。ip は CF-Connecting-IP の値をそのまま入れ、IPv6 を /64 にまとめない（process/admin-auth.md#login）。
// パスワード・ハッシュ・証明の値は入れない（SEC-4, LOG-4）
function recordAccess(sql, { request, now }, kind, admin) {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  insertEvent(sql, adminEvent(now, admin, { kind, admin_id: admin.id, detail: { ip } }));
}

// POST /api/admin/login の API ごとの準備（process/admin-auth.md#login の 1）。新しい証明と、ID がないときに使うダミーのソルト
export async function prepareLogin() {
  return { token: await newToken(), dummySalt: newSalt() };
}

// POST /api/admin/login（process/admin-auth.md#login）。経路の表で「包む」「本文を自分で確かめる」。
// 確かめる順は 上限 → 本文 → ID とパスワード（process/ledger.md#common-checks の例外）。derivePassword は PBKDF2 の関数（テストが差し替える）
export async function login(context, derivePassword) {
  const { storage, request, body, bodyOk, now, routePrepared } = context;

  // 共3（上限）。上限を超えた相手には本文の誤りも教えず、計算もしない
  const attempt = attemptOf('admin_login', request, now);
  const limit = checkAttempts(storage.sql, attempt);
  if (!limit.ok) return refuse(limit.code);

  // 共4。ID もパスワードも試していないので数えない
  if (!bodyOk || !hasStringFields(body, ['login_id', 'password'])) return refuse('INPUT_BODY');

  // 共3（ID とパスワード）。形式の誤りも AUTH_ADMIN_FAILED にする（INPUT_LOGIN_ID を返さない）
  const loginId = validateLoginId(body.login_id);
  const admin = loginId.ok ? findAdminByLoginId(storage.sql, loginId.value) : null;
  const usable = admin !== null && admin.deleted_at === null;

  // ID がない・形式が合わない・削除したときも、ある ID と同じ1回の計算をする（external.md#auth-responses）
  const derived = usable
    ? await derivePassword(body.password, new Uint8Array(admin.password_salt), admin.password_iterations)
    : await derivePassword(body.password, routePrepared.dummySalt, PBKDF2_ITERATIONS);
  const matches = usable && equalBytes(derived, admin.password_hash);

  const decision = checkAdminLogin(admin, matches);
  if (!decision.ok) {
    const triedId = loginId.ok ? loginId.value : INVALID_LOGIN_ID;
    countFailure(storage, attempt, now, { failure: decision.failure, loginId: triedId });
    return refuse(decision.code);
  }

  const { token } = routePrepared;
  withAutoTransitions(context, (sql) => {
    insertAdminSession(sql, {
      tokenHash: token.hash,
      adminId: admin.id,
      passwordVersion: admin.password_version,
      createdAt: now,
    });
    recordAccess(sql, context, 'admin_login', admin);
  });
  return ok(adminData(admin), [['Set-Cookie', adminCookie(token.value)]]);
}

// GET /api/admin/me（process/admin-auth.md#me）
export function me(context) {
  withAutoTransitions(context, () => {});
  return ok(adminData(context.auth.admin));
}

// POST /api/admin/logout（process/admin-auth.md#logout）。その端末の証明だけを止める。行は消さない（LOG-5）
export function logout(context) {
  const { auth, now } = context;
  withAutoTransitions(context, (sql) => {
    endAdminSession(sql, auth.sessionId, now);
    recordAccess(sql, context, 'admin_logout', auth.admin);
  });
  // 延ばさずに端末の Cookie を消す（ledger.js は Set-Cookie が付いた応答に足さない）
  return ok({}, [['Set-Cookie', clearAdminCookie()]]);
}
