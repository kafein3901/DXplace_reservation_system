// 認証の判定（docs/design/detailed/process/credentials.md#auth-and-limits。ADM-2, USR-2, ADM-3, SEC-3）

// 入口ごとの試行の上限（10分の区切りごとの失敗の数。external.md、nonfunctional.md#attempt-limits）
export const ATTEMPT_LIMITS = {
  shared_info: 200,
  admin_login: 10,
  maint: 5,
};

// row：auth_failures から入口・相手・区切りで引いた行。なければ null
export function checkAttemptLimit(row, limit) {
  if (row !== null && row.failures >= limit) return { ok: false, code: 'LIMIT_ATTEMPTS' };
  return { ok: true };
}

// 管理者の認証（ADM-2）。admin：そろえた ID で引いた行（削除した行も含む。形式が合わない、ないときは null）、
// passwordMatches：PBKDF2 の結果が保存してあるハッシュと等しかったか。
// failure は記録のためだけの印で、応答には code だけを入れる（external.md#auth-responses）
export function checkAdminLogin(admin, passwordMatches) {
  // 削除した管理者は「ID がない」に数える。パスワードより先に確かめる
  if (admin === null || admin.deleted_at !== null) {
    return { ok: false, code: 'AUTH_ADMIN_FAILED', failure: 'unknown_id' };
  }
  if (!passwordMatches) return { ok: false, code: 'AUTH_ADMIN_FAILED', failure: 'wrong_password' };
  return { ok: true };
}

// 管理者の証明（ADM-2）。session：Cookie の値のハッシュで引いた admin_sessions の行（なければ null）、
// admin：その行の admin_id の管理者の行（session が null なら null）
export function checkAdminSession(session, admin) {
  if (session === null) return { ok: false, code: 'AUTH_REQUIRED' };
  // 管理者の行は消さないので、ここで null になるのはバグ（process/rules.md#return-value）
  if (admin === null) throw new Error('証明の行に当たる管理者の行がない');
  if (session.ended_at !== null || admin.deleted_at !== null || session.password_version !== admin.password_version) {
    return { ok: false, code: 'AUTH_REVOKED' };
  }
  return { ok: true };
}

// 利用の開始（USR-2）。current：現在の共有された情報の行（shared_infos の id の最も大きい行。なければ null）、
// matches：送られた値の SHA-256 がその行の hash と等しかったか（値の形が違う、行がないときは偽）。
// 未設定は試行にならないので failure を付けない。failure があるときだけ api/ が失敗を数える（process/session.md#start）
export function checkSharedInfo(current, matches) {
  if (current === null) return { ok: false, code: 'AUTH_SHARED_INFO_UNSET' };
  if (!matches) return { ok: false, code: 'AUTH_SHARED_INFO_WRONG', failure: 'wrong' };
  return { ok: true };
}

// 利用者の証明（USR-2, ADM-3）。session：Cookie の値のハッシュで引いた user_sessions の行（なければ null）、
// currentVersion：現在の共有された情報の版（shared_infos の最も大きい id。なければ null）
export function checkUserSession(session, currentVersion) {
  if (session === null) return { ok: false, code: 'AUTH_REQUIRED' };
  // shared_infos の行は消さず、shared_info_id に REFERENCES があるので、ここで null になるのはバグ（process/rules.md#return-value）
  if (currentVersion === null) throw new Error('証明の行があるのに共有された情報の行がない');
  if (session.shared_info_id !== currentVersion) return { ok: false, code: 'AUTH_REVOKED' };
  return { ok: true };
}
