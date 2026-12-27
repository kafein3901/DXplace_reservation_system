// 管理者の画面の入口。開いたときに出す画面を決める（process/screens.md#on-open・process/screens-admin.md#overview）
import './admin/admins.js';
import './admin/auth.js';
import './admin/devices.js';
import './admin/reservations.js';
import './admin/settings.js';
import './admin/shared-info.js';
import './admin/users.js';
import { callApi } from './api.js';
import { enterAs, open, showError } from './admin/navigation.js';

async function start() {
  const result = await callApi('GET', '/api/admin/me');
  if (result.ok) return enterAs(result.data);
  open('login');
  showError(result.code);
}

start();
