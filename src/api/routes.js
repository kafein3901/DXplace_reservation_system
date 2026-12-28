// 経路の表（docs/design/detailed/process/ledger.md#route-table）
//
// 1行が1つの API。各行は次の形：
//   method：'GET' か 'POST'
//   path：'/api/reservations/{id}/cancel' など。{id} は正の整数（先頭が0でない数字の並び）に当たる（process/ledger.md#request）
//   auth：認証の種類（external.md#entrances）。'public'（誰でも）、'user'（利用者）、'admin'（管理者）、'maint'（保守）
//   wrap：真なら処理全体を blockConcurrencyWhile で包む（PBKDF2 を使う操作だけ。process/ledger.md#exclusion）。省略は偽
//   handler：src/api/ の関数。共1〜共4（ownBodyCheck が真なら共1〜共3）と期限の延長は ledger.js の handle が済ませるので、
//     その後の部分だけを書く。wrap が偽の処理は await を挟まない（RSV-23）
//   ownBodyCheck：真なら handle は共4 を確かめず、処理が上限 → 本文 → 認証の値の順に確かめる（process/ledger.md#common-checks の例外）。省略は偽
//   prepare：省略できる。その API だけの await が要る準備。{ request, body }（body は読んだ結果）を受け取り、
//     結果は処理に routePrepared として渡る
//
// deps はテストが差し替える部品。derivePassword は PBKDF2 の関数で、テストは呼ばれた回数を数える（cases/maint.md#ledger-cases）。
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
    // 保守用の API（process/maint.md#create-admin・process/maint.md#reset-password。ADM-2）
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
    // 管理者の認証（process/admin-auth.md#login・process/admin-auth.md#me・process/admin-auth.md#logout。ADM-2）
    {
      method: 'POST',
      path: '/api/admin/login',
      auth: 'public',
      wrap: true,
      ownBodyCheck: true,
      prepare: prepareLogin,
      handler: (context) => login(context, derivePassword),
    },
    { method: 'GET', path: '/api/admin/me', auth: 'admin', handler: me },
    { method: 'POST', path: '/api/admin/logout', auth: 'admin', handler: logout },
    // 共有された情報の設定・変更（process/shared-info.md#set。ADM-3）。ハッシュは SHA-256 だけなので包まない
    {
      method: 'POST',
      path: '/api/admin/shared-info',
      auth: 'admin',
     
      prepare: prepareSharedInfo,
      handler: setSharedInfo,
    },
    // 利用の開始（process/session.md#start・process/session.md#status。USR-2）。認証の種類は「誰でも」で、利用者の証明は処理が確かめる
    {
      method: 'POST',
      path: '/api/session',
      auth: 'public',
     
      ownBodyCheck: true,
      prepare: prepareSession,
      handler: startSession,
    },
    {
      method: 'GET',
      path: '/api/session',
      auth: 'public',
     
      prepare: prepareSessionStatus,
      handler: sessionStatus,
    },
    // 登録・ログイン・名前と期生の変更・自己紹介の保存（process/users.md#endpoints。USR-3〜USR-11）。PBKDF2 がないので包まない
    { method: 'POST', path: '/api/me/register', auth: 'user', handler: registerUser },
    { method: 'POST', path: '/api/me/login', auth: 'user', handler: loginUser },
    { method: 'POST', path: '/api/me/change', auth: 'user', handler: changeUser },
    { method: 'POST', path: '/api/me/intro', auth: 'user', handler: saveIntro },
    // 機器（process/devices.md。MNG-1, MNG-2, VIW-1）
    { method: 'GET', path: '/api/admin/devices', auth: 'admin', handler: listDevicesForAdmin },
    { method: 'POST', path: '/api/admin/devices', auth: 'admin', handler: createDevice },
    { method: 'POST', path: '/api/admin/devices/{id}/rename', auth: 'admin', handler: renameDevice },
    { method: 'POST', path: '/api/admin/devices/{id}/delete', auth: 'admin', handler: deleteDevice },
    { method: 'GET', path: '/api/devices', auth: 'user', handler: listDevicesForUser },
    // 予約状況・確保（process/availability.md#day・process/reservations.md#create。VIW-1〜VIW-3, RSV-2〜RSV-6）
    { method: 'GET', path: '/api/devices/{id}/day', auth: 'user', handler: deviceDay },
    { method: 'POST', path: '/api/reservations', auth: 'user', handler: createReservation },
    { method: 'POST', path: '/api/walk-ins', auth: 'user', handler: startWalkIn },
    // 自分の予約・取消（process/my-reservations.md#list・process/my-reservations.md#cancel。RSV-7, RSV-8）
    { method: 'POST', path: '/api/my/reservations', auth: 'user', handler: listMyReservations },
    {
      method: 'POST',
      path: '/api/reservations/{id}/cancel',
      auth: 'user',
     
      handler: cancelReservation,
    },
    // 時間帯の変更（process/reservation-change.md#change。RSV-9〜RSV-12）
    {
      method: 'POST',
      path: '/api/reservations/{id}/change',
      auth: 'user',
     
      handler: changeReservation,
    },
    // 利用開始・利用終了（process/reservation-begin-finish.md#begin・process/reservation-begin-finish.md#finish。RSV-13〜RSV-19）
    {
      method: 'POST',
      path: '/api/reservations/{id}/begin',
      auth: 'user',
     
      handler: beginReservation,
    },
    {
      method: 'POST',
      path: '/api/reservations/{id}/finish',
      auth: 'user',
     
      handler: finishReservation,
    },
    // 予約の管理（process/admin-reservations.md。MNG-3）
    {
      method: 'GET',
      path: '/api/admin/devices/{id}/reservations',
      auth: 'admin',
     
      handler: listDeviceReservationsForAdmin,
    },
    {
      method: 'POST',
      path: '/api/admin/reservations/{id}/cancel',
      auth: 'admin',
     
      handler: cancelReservationByAdmin,
    },
    {
      method: 'POST',
      path: '/api/admin/reservations/{id}/finish',
      auth: 'admin',
     
      handler: finishReservationByAdmin,
    },
    // 数値の変更（process/settings.md#list・process/settings.md#change。RSV-25, RSV-26）
    { method: 'GET', path: '/api/admin/settings', auth: 'admin', handler: getSettings },
    { method: 'POST', path: '/api/admin/settings', auth: 'admin', handler: changeSetting },
    // 管理者の画面からの管理者のアカウント（process/admins.md。ADM-2）。PBKDF2 を使う作成・設定し直しだけ包む
    { method: 'GET', path: '/api/admin/admins', auth: 'admin', handler: listAdmins },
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
    { method: 'POST', path: '/api/admin/admins/{id}/delete', auth: 'admin', handler: deleteAdmin },
    // 利用者の自己紹介の管理（process/users.md#list・process/users.md#delete-intro。USR-11）
    { method: 'GET', path: '/api/admin/users', auth: 'admin', handler: listUsersWithIntro },
    {
      method: 'POST',
      path: '/api/admin/users/{id}/intro/delete',
      auth: 'admin',
     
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
