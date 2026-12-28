// 利用の開始（docs/design/detailed/process/session.md#start・docs/design/detailed/process/session.md#status。USR-2, ADM-3, SEC-3, SEC-4）
// 成功の応答の now_ms は、この要求で clock() から取った時刻そのもの（秒以下を切り捨てない）。
// 画面は、開こうとしていた機器の控えを置く時刻と、その古さを比べる今の時刻に使う（VIW-5、TIM-1。process/session.md#start・process/session.md#status）
import { attemptOf, checkAttempts, countFailure } from './attempts.js';
import { checkUserCookie, prepareUserCookie } from './auth.js';
import { withAutoTransitions } from './auto.js';
import { ok, refuse } from './respond.js';
import { hasStringFields } from '../lib/body.js';
import { isTokenFormat, userCookie } from '../lib/cookie.js';
import { equalBytes, newToken, sha256 } from '../lib/hash.js';
import { checkSharedInfo } from '../rules/auth.js';
import { findCurrentSharedInfo } from '../store/shared-infos.js';
import { insertUserSession } from '../store/user-sessions.js';

// POST /api/session の API ごとの準備（process/session.md#start の 1）。利用者の Cookie のハッシュ、送られた k のハッシュ
// （文字列で isTokenFormat を通るときだけ）、新しい証明。新しい証明は成功するかどうかにかかわらず作る（process/credentials.md#proof）
export async function prepareSession({ request, body }) {
  const k = body.ok ? body.value.k : undefined;
  return {
    cookie: await prepareUserCookie(request),
    sentHash: isTokenFormat(k) ? await sha256(k) : null,
    token: await newToken(),
  };
}

// POST /api/session（process/session.md#start）。経路の表で「本文を自分で確かめる」。
// 確かめる順は 有効な証明 → 上限 → 本文 → 未設定 → 値（process/ledger.md#common-checks の例外）。Origin は ledger.js が先に確かめている
export function startSession(context) {
  const { storage, request, body, bodyOk, now, routePrepared } = context;
  const { cookie, sentHash, token } = routePrepared;

  // ii. 有効な証明があれば、値も本文も見ずに成功を返す。行は足さず、期限だけ延ばす
  if (checkUserCookie(storage.sql, cookie).ok) {
    withAutoTransitions(context, () => {});
    return ok({ now_ms: now }, [['Set-Cookie', userCookie(cookie.token)]]);
  }

  // iii. 試行の上限
  const attempt = attemptOf('shared_info', request, now);
  const limit = checkAttempts(storage.sql, attempt);
  if (!limit.ok) return refuse(limit.code);

  // iv. 本文。値を試していないので数えない
  if (!bodyOk || !hasStringFields(body, ['k'])) return refuse('INPUT_BODY');

  // v. 値。形が違う k はハッシュがないので一致しない（AUTH_SHARED_INFO_WRONG として数える）
  const current = findCurrentSharedInfo(storage.sql);
  const matches = current !== null && sentHash !== null && equalBytes(sentHash, current.hash);
  const decision = checkSharedInfo(current, matches);
  if (!decision.ok) {
    // 未設定（failure なし）は数えない
    if (decision.failure) countFailure(storage, attempt, now);
    return refuse(decision.code);
  }

  // 成功は記録しない（data-model.md#events）。値もハッシュも events に入れない（SEC-4）
  withAutoTransitions(context, (sql) => {
    insertUserSession(sql, { tokenHash: token.hash, sharedInfoId: current.id, createdAt: now });
  });
  return ok({ now_ms: now }, [['Set-Cookie', userCookie(token.value)]]);
}

// GET /api/session の API ごとの準備（process/session.md#status）
export async function prepareSessionStatus({ request }) {
  return { cookie: await prepareUserCookie(request) };
}

// GET /api/session（process/session.md#status）。断らず、有効かどうかを返す。有効なときだけ自動の変化を反映し、期限を延ばす
export function sessionStatus(context) {
  const { storage, now, routePrepared } = context;
  const { cookie } = routePrepared;
  const decision = checkUserCookie(storage.sql, cookie);
  if (!decision.ok) return ok({ active: false, reason: decision.code, now_ms: now });
  withAutoTransitions(context, () => {});
  return ok({ active: true, now_ms: now }, [['Set-Cookie', userCookie(cookie.token)]]);
}
