// 経路の表（docs/design/detailed/api.md 3.3）
//
// 1行が1つの API。各行は次の形：
//   method：'GET' か 'POST'
//   path：'/api/reservations/{id}/cancel' など。{id} は正の整数（先頭が0でない数字の並び）に当たる（api.md 2）
//   auth：認証の種類（auth.md 1）。'public'（誰でも）、'user'（利用者）、'admin'（管理者）、'maint'（保守）
//   wrap：処理全体を blockConcurrencyWhile で包むか（PBKDF2 を使う操作だけ。time-and-concurrency.md 4）
//   handler：src/api/ の関数。共通の流れ（ledger.js の handle）の後の部分だけを書く
//   ownBodyCheck：真なら handle は共4 を確かめず、処理が上限 → 本文 → 認証の値の順に確かめる（api.md 4 の例外）。省略は偽
//   prepare：省略できる。その API だけの await が要る準備。{ request, body }（body は読んだ結果）を受け取り、
//     結果は処理に routePrepared として渡る
//
// API は機能ごとの実装で足す。
//
// deps はテストが差し替える部品。derivePassword は PBKDF2 の関数で、テストは呼ばれた回数を数える（api.md 8.3）。
// 本番の台帳は既定の部品で作った ROUTES だけを使う
import { login, logout, me, prepareLogin } from './admin-auth.js';
import {
  cancelReservationByAdmin,
  finishReservationByAdmin,
  listDeviceReservationsForAdmin,
} from './admin-reservations.js';
import { deleteIntroByAdmin, listUsersWithIntro } from './admin-users.js';
import {
  createDevice,
  deleteDevice,
  deviceDay,
  listDevicesForAdmin,
  listDevicesForUser,
  renameDevice,
} from './devices.js';
import { createAdminByAdmin, deleteAdmin, listAdmins, resetAdminPasswordByAdmin } from './admins.js';
import { changeUser, loginUser, registerUser, saveIntro } from './me.js';
import { createAdminByMaint, resetAdminPasswordByMaint } from './maint.js';
import {
  beginReservation,
  cancelReservation,
  changeReservation,
  createReservation,
  finishReservation,
  listMyReservations,
  startWalkIn,
} from './reservations.js';
import { prepareSession, prepareSessionStatus, sessionStatus, startSession } from './session.js';
import { changeSetting, getSettings } from './settings.js';
import { prepareSharedInfo, setSharedInfo } from './shared-info.js';
import { pbkdf2 } from '../lib/hash.js';

export function buildRoutes({ derivePassword = pbkdf2 } = {}) {
  return [
    // 保守用の API（api.md 8.1・8.2。ADM-2）
    {
      method: 'POST',
      path: '/api/maint/admins',
      auth: 'maint',
      wrap: true,
      handler: (context) => createAdminByMaint(context, derivePassword),
    },
    {
      method: 'POST',
      path: '/api/maint/admins/{id}/reset-password',
      auth: 'maint',
      wrap: true,
      handler: (context) => resetAdminPasswordByMaint(context, derivePassword),
    },
    // 管理者の認証（api.md 8.4・8.6・8.7。ADM-2）
    {
      method: 'POST',
      path: '/api/admin/login',
      auth: 'public',
      wrap: true,
      ownBodyCheck: true,
      prepare: prepareLogin,
      handler: (context) => login(context, derivePassword),
    },
    { method: 'GET', path: '/api/admin/me', auth: 'admin', wrap: false, handler: me },
    { method: 'POST', path: '/api/admin/logout', auth: 'admin', wrap: false, handler: logout },
    // 共有された情報の設定・変更（api.md 8.9。ADM-3）。ハッシュは SHA-256 だけなので包まない
    {
      method: 'POST',
      path: '/api/admin/shared-info',
      auth: 'admin',
      wrap: false,
      prepare: prepareSharedInfo,
      handler: setSharedInfo,
    },
    // 利用の開始（api.md 8.11・8.13。USR-2）。認証の種類は「誰でも」で、利用者の証明は処理が確かめる
    {
      method: 'POST',
      path: '/api/session',
      auth: 'public',
      wrap: false,
      ownBodyCheck: true,
      prepare: prepareSession,
      handler: startSession,
    },
    {
      method: 'GET',
      path: '/api/session',
      auth: 'public',
      wrap: false,
      prepare: prepareSessionStatus,
      handler: sessionStatus,
    },
    // 登録・ログイン・名前と期生の変更・自己紹介の保存（api.md 8.15。USR-3〜USR-11）。PBKDF2 がないので包まない
    { method: 'POST', path: '/api/me/register', auth: 'user', wrap: false, handler: registerUser },
    { method: 'POST', path: '/api/me/login', auth: 'user', wrap: false, handler: loginUser },
    { method: 'POST', path: '/api/me/change', auth: 'user', wrap: false, handler: changeUser },
    { method: 'POST', path: '/api/me/intro', auth: 'user', wrap: false, handler: saveIntro },
    // 機器（api.md 8.18〜8.22。MNG-1, MNG-2, VIW-1）
    { method: 'GET', path: '/api/admin/devices', auth: 'admin', wrap: false, handler: listDevicesForAdmin },
    { method: 'POST', path: '/api/admin/devices', auth: 'admin', wrap: false, handler: createDevice },
    { method: 'POST', path: '/api/admin/devices/{id}/rename', auth: 'admin', wrap: false, handler: renameDevice },
    { method: 'POST', path: '/api/admin/devices/{id}/delete', auth: 'admin', wrap: false, handler: deleteDevice },
    { method: 'GET', path: '/api/devices', auth: 'user', wrap: false, handler: listDevicesForUser },
    // 予約状況・確保（api.md 8.24・8.25。VIW-1〜VIW-3, RSV-2〜RSV-6）
    { method: 'GET', path: '/api/devices/{id}/day', auth: 'user', wrap: false, handler: deviceDay },
    { method: 'POST', path: '/api/reservations', auth: 'user', wrap: false, handler: createReservation },
    { method: 'POST', path: '/api/walk-ins', auth: 'user', wrap: false, handler: startWalkIn },
    // 自分の予約・取消（api.md 8.29・8.30。RSV-7, RSV-8）
    { method: 'POST', path: '/api/my/reservations', auth: 'user', wrap: false, handler: listMyReservations },
    {
      method: 'POST',
      path: '/api/reservations/{id}/cancel',
      auth: 'user',
      wrap: false,
      handler: cancelReservation,
    },
    // 時間帯の変更（api.md 8.32。RSV-9〜RSV-12）
    {
      method: 'POST',
      path: '/api/reservations/{id}/change',
      auth: 'user',
      wrap: false,
      handler: changeReservation,
    },
    // 利用開始・利用終了（api.md 8.34・8.35。RSV-13〜RSV-19）
    {
      method: 'POST',
      path: '/api/reservations/{id}/begin',
      auth: 'user',
      wrap: false,
      handler: beginReservation,
    },
    {
      method: 'POST',
      path: '/api/reservations/{id}/finish',
      auth: 'user',
      wrap: false,
      handler: finishReservation,
    },
    // 予約の管理（api.md 8.37〜8.39。MNG-3）
    {
      method: 'GET',
      path: '/api/admin/devices/{id}/reservations',
      auth: 'admin',
      wrap: false,
      handler: listDeviceReservationsForAdmin,
    },
    {
      method: 'POST',
      path: '/api/admin/reservations/{id}/cancel',
      auth: 'admin',
      wrap: false,
      handler: cancelReservationByAdmin,
    },
    {
      method: 'POST',
      path: '/api/admin/reservations/{id}/finish',
      auth: 'admin',
      wrap: false,
      handler: finishReservationByAdmin,
    },
    // 数値の変更（api.md 8.41・8.42。RSV-25, RSV-26）
    { method: 'GET', path: '/api/admin/settings', auth: 'admin', wrap: false, handler: getSettings },
    { method: 'POST', path: '/api/admin/settings', auth: 'admin', wrap: false, handler: changeSetting },
    // 管理者の画面からの管理者のアカウント（api.md 8.44〜8.47。ADM-2）。PBKDF2 を使う作成・設定し直しだけ包む
    { method: 'GET', path: '/api/admin/admins', auth: 'admin', wrap: false, handler: listAdmins },
    {
      method: 'POST',
      path: '/api/admin/admins',
      auth: 'admin',
      wrap: true,
      handler: (context) => createAdminByAdmin(context, derivePassword),
    },
    {
      method: 'POST',
      path: '/api/admin/admins/{id}/reset-password',
      auth: 'admin',
      wrap: true,
      handler: (context) => resetAdminPasswordByAdmin(context, derivePassword),
    },
    { method: 'POST', path: '/api/admin/admins/{id}/delete', auth: 'admin', wrap: false, handler: deleteAdmin },
    // 利用者の自己紹介の管理（api.md 8.49・8.50。USR-11）
    { method: 'GET', path: '/api/admin/users', auth: 'admin', wrap: false, handler: listUsersWithIntro },
    {
      method: 'POST',
      path: '/api/admin/users/{id}/intro/delete',
      auth: 'admin',
      wrap: false,
      handler: deleteIntroByAdmin,
    },
  ];
}

export const ROUTES = buildRoutes();

const ID_PATTERN = /^[1-9][0-9]*$/;

// メソッドとパスに当たる行を引く。なければ null（NOT_FOUND_API）。
// 当たれば { route, params }。params.id はパスの {id} を数値にしたもの
export function findRoute(routes, method, pathname) {
  const segments = pathname.split('/');
  for (const route of routes) {
    if (route.method !== method) continue;
    const params = matchPath(route.path.split('/'), segments);
    if (params !== null) return { route, params };
  }
  return null;
}

function matchPath(patternSegments, segments) {
  if (patternSegments.length !== segments.length) return null;
  const params = {};
  for (let i = 0; i < segments.length; i++) {
    const pattern = patternSegments[i];
    const segment = segments[i];
    if (pattern === '{id}') {
      if (!ID_PATTERN.test(segment)) return null;
      params.id = Number(segment);
    } else if (pattern !== segment) {
      return null;
    }
  }
  return params;
}
