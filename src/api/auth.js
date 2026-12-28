// 共3：認証（docs/design/detailed/process/ledger.md#common-checks・docs/design/detailed/process/maint.md#maint-key、docs/design/basic/external.md#entrances）
// 準備（await が要る）と、同期の区間での確かめ方を分ける
import { attemptOf, checkAttempts, countFailure } from './attempts.js';
import { ADMIN_COOKIE, USER_COOKIE, isTokenFormat, readCookie } from '../lib/cookie.js';
import { equalBytes, sha256 } from '../lib/hash.js';
import { checkAdminSession, checkUserSession } from '../rules/auth.js';
import { findAdminSessionByHash } from '../store/admin-sessions.js';
import { findAdminById } from '../store/admins.js';
import { findCurrentSharedInfo } from '../store/shared-infos.js';
import { findUserSessionByHash } from '../store/user-sessions.js';

// 保守用の鍵の最短の長さ。32バイトを base64url にした長さ。短ければ未設定とみなす（external.md）
export const MIN_MAINT_KEY_LENGTH = 43;

const BEARER = 'Bearer ';

// 準備（process/ledger.md#route-table の 2）。保守用の API では、鍵とヘッダの値の SHA-256 を求める（process/maint.md#maint-key）。
// 管理者・利用者の API では、Cookie の値とその SHA-256 を求める。形が違う値は Cookie がないものとする
// （process/admin-auth.md#proof の 1・process/session.md#proof の 1）
export async function prepareAuth(kind, request, env) {
  if (kind === 'admin') return prepareCookie(request, ADMIN_COOKIE);
  if (kind === 'user') return prepareUserCookie(request);
  if (kind !== 'maint') return {};
  const key = env.MAINT_KEY;
  const enabled = typeof key === 'string' && key.length >= MIN_MAINT_KEY_LENGTH;
  if (!enabled) return { enabled };

  // ヘッダがない、または「Bearer」と空白1つで始まらない（大文字・小文字も区別する）ときは、値がないものとする
  const header = request.headers.get('Authorization');
  const sent = header !== null && header.startsWith(BEARER) ? header.slice(BEARER.length) : null;
  return {
    enabled,
    keyHash: await sha256(key),
    sentHash: sent === null ? null : await sha256(sent),
  };
}

// 同期の区間で確かめる。通れば { ok: true }（管理者の API では admin と sessionId、利用者の API では sessionId も）、
// 断るなら { ok: false, code }
export function checkAuth(kind, { storage, request, prepared, now }) {
  switch (kind) {
    case 'public':
      return { ok: true };
    case 'admin':
      return checkAdmin(storage.sql, prepared);
    case 'user':
      return checkUserCookie(storage.sql, prepared);
    case 'maint':
      return checkMaint(storage, request, prepared, now);
    default:
      throw new Error(`知らない認証の種類：${kind}`);
  }
}

// 保守用の鍵（process/maint.md#maint-key。ADM-2, SEC-3）。未設定 → 試行の上限 → 鍵の順
function checkMaint(storage, request, prepared, now) {
  // 1. 未設定は試行にならないので数えない
  if (!prepared.enabled) return { ok: false, code: 'AUTH_MAINT_DISABLED' };

  // 2. 試行の上限
  const attempt = attemptOf('maint', request, now);
  const limit = checkAttempts(storage.sql, attempt);
  if (!limit.ok) return limit;

  // 3. 両方の SHA-256 を比べる（長さがそろい、鍵の長さもわからない）
  if (prepared.sentHash === null || !equalBytes(prepared.sentHash, prepared.keyHash)) {
    countFailure(storage, attempt, now);
    return { ok: false, code: 'AUTH_MAINT_KEY_INVALID' };
  }
  return { ok: true };
}

// 管理者の証明（process/admin-auth.md#proof の 2。ADM-2）。失敗として数えない
function checkAdmin(sql, prepared) {
  const session = prepared.tokenHash === null ? null : findAdminSessionByHash(sql, prepared.tokenHash);
  const admin = session === null ? null : findAdminById(sql, session.admin_id);
  const decision = checkAdminSession(session, admin);
  if (!decision.ok) return decision;
  return { ok: true, admin, sessionId: session.id };
}

async function prepareCookie(request, name) {
  const token = readCookie(request.headers.get('Cookie'), name);
  if (!isTokenFormat(token)) return { token: null, tokenHash: null };
  return { token, tokenHash: await sha256(token) };
}

// 利用者の Cookie の準備（process/session.md#proof の 1）。利用の開始（process/session.md#start）と GET /api/session（process/session.md#status）でも使う
export function prepareUserCookie(request) {
  return prepareCookie(request, USER_COOKIE);
}

// 利用者の証明（process/session.md#proof の 2。USR-2, ADM-3）。失敗として数えない。
// 利用の開始の有効な証明の確認（process/session.md#start）と GET /api/session（process/session.md#status）でも使う
export function checkUserCookie(sql, prepared) {
  const session = prepared.tokenHash === null ? null : findUserSessionByHash(sql, prepared.tokenHash);
  const current = findCurrentSharedInfo(sql);
  const decision = checkUserSession(session, current === null ? null : current.id);
  if (!decision.ok) return decision;
  return { ok: true, sessionId: session.id };
}
