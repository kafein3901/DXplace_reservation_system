// 保守用の API（docs/design/detailed/process/maint.md#create-admin・docs/design/detailed/process/maint.md#reset-password。ADM-2）。操作した管理者はいない
import { createAdminAccount, resetAdminAccountPassword } from './admin-accounts.js';

// POST /api/maint/admins（process/maint.md#create-admin）
export function createAdminByMaint(context, derivePassword) {
  return createAdminAccount(context, derivePassword, null);
}

// POST /api/maint/admins/{id}/reset-password（process/maint.md#reset-password）
export function resetAdminPasswordByMaint(context, derivePassword) {
  return resetAdminAccountPassword(context, derivePassword, null);
}
