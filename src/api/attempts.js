// 認証の試行の上限（docs/design/basic/auth.md 7、docs/design/detailed/rules.md 6.3。SEC-3）
// 入口・相手・10分の区切りごとに失敗を数える
import { clientKey } from '../lib/client.js';
import { windowStart } from '../lib/time.js';
import { ATTEMPT_LIMITS, checkAttemptLimit } from '../rules/auth.js';
import { findAuthFailure, recordAuthFailure } from '../store/auth-failures.js';

// 失敗を数える単位。entry は ATTEMPT_LIMITS の入口
export function attemptOf(entry, request, now) {
  return { entry, client: clientKey(request.headers.get('CF-Connecting-IP')), windowStart: windowStart(now) };
}

// 上限を超えていれば断る。超えた後は失敗を書かないので、呼ぶ側はここで止める（logging.md 4）
export function checkAttempts(sql, { entry, client, windowStart }) {
  return checkAttemptLimit(findAuthFailure(sql, entry, client, windowStart), ATTEMPT_LIMITS[entry]);
}

// 失敗を1つ数える。自動の変化は反映しない（api.md 8.4 の 6）。
// detail は管理者の認証だけが渡す { failure, loginId }
export function countFailure(storage, attempt, now, detail) {
  storage.transactionSync(() => recordAuthFailure(storage.sql, { ...attempt, at: now, ...detail }));
}
