// 管理者の画面からの管理者のアカウント（docs/design/detailed/process/admins.md。ADM-2, LOG-2, LOG-4）
import { adminData, createAdminAccount, recordAdminAccount, resetAdminAccountPassword } from './admin-accounts.js';
import { withAutoTransitions } from './auto.js';
import { ok, refuse } from './respond.js';
import { clearAdminCookie } from '../lib/cookie.js';
import { checkAdminDelete } from '../rules/admins.js';
import { findAdminById, listActiveAdmins, markAdminDeleted } from '../store/admins.js';

// GET /api/admin/admins（process/admins.md#list）。削除していない管理者を番号の順に。自分の行の印は入れない
export function listAdmins(context) {
  return ok({ admins: withAutoTransitions(context, listActiveAdmins).map(adminData) });
}

// POST /api/admin/admins（process/admins.md#create）。作った管理者の証明は作らない
export function createAdminByAdmin(context, derivePassword) {
  return createAdminAccount(context, derivePassword, context.auth.admin);
}

// POST /api/admin/admins/{id}/reset-password（process/admins.md#reset-password）。自分自身は RULE_ADMIN_SELF_RESET
export function resetAdminPasswordByAdmin(context, derivePassword) {
  return resetAdminAccountPassword(context, derivePassword, context.auth.admin);
}

// POST /api/admin/admins/{id}/delete（process/admins.md#delete）。行は消さず deleted_at を入れる（LOG-2）
export function deleteAdmin(context) {
  const { params, auth, now } = context;
  const result = withAutoTransitions(context, (sql) => {
    const admin = findAdminById(sql, params.id);
    const checked = checkAdminDelete(admin, listActiveAdmins(sql));
    if (!checked.ok) return checked;
    markAdminDeleted(sql, admin.id, now);
    recordAdminAccount(sql, now, auth.admin, 'admin_deleted', admin);
    return { ok: true, admin };
  });
  if (!result.ok) return refuse(result.code);

  // 自分自身なら Cookie を消す（logout と同じ）。Set-Cookie を付けた応答は ledger.js が延ばさない
  const self = result.admin.id === auth.admin.id;
  return ok(adminData(result.admin), self ? [['Set-Cookie', clearAdminCookie()]] : undefined);
}
