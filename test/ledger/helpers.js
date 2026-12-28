// 台帳の層のテストの道具
import { env, runInDurableObject } from 'cloudflare:test';
import { expect } from 'vitest';
import { buildRoutes } from '../../src/api/routes.js';
import { sha256 } from '../../src/lib/hash.js';

export const ORIGIN = 'https://dxplace.example.test';
export const T10 = Date.UTC(2026, 10, 20, 1, 0); // 2026-11-20T10:00（日本時間）
export const MIN = 60_000;
export const IP = '192.0.2.1';
export const PASSWORD = 'Correct-Horse-Battery-01';
export const COOKIE_ATTRIBUTES = 'Max-Age=34560000; Path=/; Secure; HttpOnly; SameSite=Strict';

// テストごとに空の台帳を作り、その中で fn(instance, state) を動かす
export function withLedger(fn) {
  const stub = env.LEDGER.get(env.LEDGER.newUniqueId());
  return runInDurableObject(stub, fn);
}

// 要求を作る。headers の既定は同じサイトの Origin
export function request(method, path, { body, headers = { Origin: ORIGIN } } = {}) {
  const init = { method, headers };
  if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
  return new Request(`${ORIGIN}${path}`, init);
}

// 一定の時刻を返す時計と、呼ばれた回数
export function fixedClock(ms) {
  const clock = () => {
    clock.calls += 1;
    return ms;
  };
  clock.calls = 0;
  return clock;
}

export function rows(state, query, ...bindings) {
  return state.storage.sql.exec(query, ...bindings).toArray();
}

// 予約の前提になる機器と利用者を1つずつ作り、番号を返す
export function seedDeviceAndUser(state) {
  const sql = state.storage.sql;
  sql.exec("INSERT INTO devices (name, created_at) VALUES ('3Dプリンタ1', 0)");
  sql.exec("INSERT INTO users (role, student_id, name, cohort, created_at) VALUES ('student', 's001', '山田', 30, 0)");
  return { deviceId: 1, userId: 1 };
}

// cause と releasedAt は渡したときだけ書く。渡さなければ NULL。
// 渡さなければ版 1 の表（released_at がない）にも入れられる（schema.test.js）
export function insertReservation(state, { deviceId = 1, userId = 1, startAt, endAt, status, walkIn = 0, cause, releasedAt }) {
  const sql = state.storage.sql;
  sql.exec(
    `INSERT INTO reservations (device_id, user_id, start_at, end_at, status, cause, walk_in, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
    deviceId,
    userId,
    startAt,
    endAt,
    status,
    cause ?? null,
    walkIn,
  );
  const id = sql.exec('SELECT last_insert_rowid() AS id').one().id;
  if (releasedAt !== undefined) sql.exec('UPDATE reservations SET released_at = ? WHERE id = ?', releasedAt, id);
  return id;
}

export const allEvents = (state) => rows(state, 'SELECT * FROM events ORDER BY id');
export const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

export const setSetting = (state, key, value, effectiveAt) =>
  state.storage.sql.exec('INSERT INTO settings (key, value, effective_at) VALUES (?, ?, ?)', key, value, effectiveAt);

// PBKDF2 の代わりに使う速い計算の関数と、呼ばれた回数。
// delay を渡すと、その長さだけ待ってから返す（包んだ処理に割り込まれないことを確かめるため）
export function countingRoutes({ delay = 0 } = {}) {
  const derive = async (password, salt) => {
    derive.calls += 1;
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
    return sha256(`${password}:${[...salt].join(',')}`);
  };
  derive.calls = 0;
  return { routes: buildRoutes({ derivePassword: derive }), derive };
}

// PBKDF2 が対象でないテストで使う経路の表
export const fastRoutes = countingRoutes().routes;

// 画面からの要求。user は利用者の、admin は管理者の Cookie の値。origin が null なら Origin を付けない
export function req(method, path, { body, user, admin, origin = ORIGIN, ip = IP } = {}) {
  const headers = { 'CF-Connecting-IP': ip };
  if (origin !== null) headers.Origin = origin;
  const cookies = [];
  if (user !== undefined) cookies.push(`__Host-dxp_user=${user}`);
  if (admin !== undefined) cookies.push(`__Host-dxp_admin=${admin}`);
  if (cookies.length > 0) headers.Cookie = cookies.join('; ');
  return request(method, path, { body, headers });
}

// 保守用の API の要求。key が null なら Authorization を付けない
export function maintReq(path, body, { key = env.MAINT_KEY, ip = IP, headers = {} } = {}) {
  const authorization = key === null ? {} : { Authorization: `Bearer ${key}` };
  return request('POST', path, { body, headers: { 'CF-Connecting-IP': ip, ...headers, ...authorization } });
}

// 台帳に要求を渡し、応答を読む
export async function send(ledger, request, { at = T10, routes = fastRoutes } = {}) {
  const response = await ledger.handle(request, fixedClock(at), routes);
  const text = await response.text();
  const { status, headers } = response;
  return { status, headers, text, body: JSON.parse(text), setCookie: headers.get('Set-Cookie') };
}

export const codeOf = (result) => result.body.error?.code;
export const adminTokenOf = (result) => /^__Host-dxp_admin=([^;]*);/.exec(result.setCookie)[1];
export const userTokenOf = (result) => /^__Host-dxp_user=([^;]*);/.exec(result.setCookie)[1];

// 保守用の API で管理者を作り、応答の data を返す
export async function createAdmin(ledger, loginId = 'tanaka', { displayName = '田中 太郎', password = PASSWORD, ...options } = {}) {
  const account = { login_id: loginId, display_name: displayName, password };
  const result = await send(ledger, maintReq('/api/maint/admins', account), options);
  expect(result.status).toBe(200);
  return result.body.data;
}

// 管理者として認証し、Cookie の値を返す
export async function loginAdmin(ledger, loginId = 'tanaka', { password = PASSWORD, ...options } = {}) {
  const result = await send(ledger, req('POST', '/api/admin/login', { body: { login_id: loginId, password } }), options);
  expect(result.status).toBe(200);
  return adminTokenOf(result);
}

// 管理者を作って認証し、Cookie の値を返す
export async function loginNewAdmin(ledger, loginId = 'tanaka') {
  await createAdmin(ledger, loginId);
  return loginAdmin(ledger, loginId);
}

// 共有された情報を設定し、その値を返す
export async function setSharedInfo(ledger, admin) {
  const result = await send(ledger, req('POST', '/api/admin/shared-info', { body: {}, admin }));
  expect(result.status).toBe(200);
  return result.body.data.value;
}

// 利用を始め、Cookie の値を返す
export async function startUser(ledger, k) {
  const result = await send(ledger, req('POST', '/api/session', { body: { k } }));
  expect(result.status).toBe(200);
  return userTokenOf(result);
}

// 管理者を作って認証し、共有された情報を設定し、利用を始める
export async function setup(ledger) {
  const { id: adminId } = await createAdmin(ledger);
  const admin = await loginAdmin(ledger);
  const k = await setSharedInfo(ledger, admin);
  return { admin, adminId, k, user: await startUser(ledger, k) };
}
