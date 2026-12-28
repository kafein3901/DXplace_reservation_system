// Cookie の読み取りと Set-Cookie の値（docs/design/detailed/process/credentials.md#auth-and-limits、docs/design/detailed/process/credentials.md#proof。ADM-2, USR-2）

export const ADMIN_COOKIE = '__Host-dxp_admin';
export const USER_COOKIE = '__Host-dxp_user';

// 400日（process/credentials.md#proof）。使うたびに同じ値で送り直して延ばす
const MAX_AGE = 34_560_000;
const ATTRIBUTES = 'Path=/; Secure; HttpOnly; SameSite=Strict';

// Cookie ヘッダから名前の値を取り出す。ヘッダがない、名前がないときは null
export function readCookie(header, name) {
  if (typeof header !== 'string') return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

// 証明の値の形（32バイトを base64url にした43文字）。形が違う値はハッシュを求めず、Cookie がないものとする
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function isTokenFormat(s) {
  return typeof s === 'string' && TOKEN_PATTERN.test(s);
}

export function adminCookie(value) {
  return `${ADMIN_COOKIE}=${value}; Max-Age=${MAX_AGE}; ${ATTRIBUTES}`;
}

// 利用を始めた証明（USR-2）。属性は adminCookie と同じ。利用者には認証を解く操作がないので、消す関数は作らない
export function userCookie(value) {
  return `${USER_COOKIE}=${value}; Max-Age=${MAX_AGE}; ${ATTRIBUTES}`;
}

// 認証を解いた端末の Cookie を消す
export function clearAdminCookie() {
  return `${ADMIN_COOKIE}=; Max-Age=0; ${ATTRIBUTES}`;
}
