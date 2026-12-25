// 保守用の API（docs/design/detailed/api.md 8.1・8.2。ADM-2）。操作した管理者はいない
import { createAdminAccount, resetAdminAccountPassword } from './admin-accounts.js';

// POST /api/maint/admins（api.md 8.1）
export function createAdminByMaint(context, derivePassword) {
  return createAdminAccount(context, derivePassword, null);
}

// POST /api/maint/admins/{id}/reset-password（api.md 8.2）
export function resetAdminPasswordByMaint(context, derivePassword) {
  return resetAdminAccountPassword(context, derivePassword, null);
}
