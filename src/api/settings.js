// 数値の変更（docs/design/detailed/process/settings.md#list・docs/design/detailed/process/settings.md#change。RSV-25, RSV-26, RSV-22, RSV-23, LOG-4）
import { withAutoTransitions } from './auto.js';
import { adminEvent } from './event.js';
import { ok, refuse } from './respond.js';
import { validateSettingValue } from '../lib/validate.js';
import { SETTING_KEYS, currentSettings, decideSettingChange } from '../rules/settings.js';
import { insertEvent } from '../store/events.js';
import { insertSetting, listSettings } from '../store/settings.js';

// GET /api/admin/settings（process/settings.md#list）。履歴・有効になった時刻は返さない
export function getSettings(context) {
  return ok(withAutoTransitions(context, (sql) => currentSettings(listSettings(sql), context.nowMin)));
}

// POST /api/admin/settings（process/settings.md#change）。1回に1つの数値だけを変える
export function changeSetting(context) {
  const { body, auth, now, nowMin } = context;
  // 共4：key は画面が固定の値を送るので、誤りは INPUT_BODY。value が数値でないときも INPUT_BODY
  if (!SETTING_KEYS.includes(body.key) || typeof body.value !== 'number') return refuse('INPUT_BODY');
  const { key } = body;
  // 段 1。断ったら何も書かず、自動の変化も反映しない
  const value = validateSettingValue(key, body.value);
  if (!value.ok) return refuse(value.code);

  const values = withAutoTransitions(context, (sql) => {
    // ここまでに起きた自動の変化は、変える前の値で確定している（RSV-22）
    const decided = decideSettingChange({ settings: listSettings(sql), key, value: value.value, nowMin });
    if (decided.action === 'change') {
      // 変更は nowMin から有効（RSV-26）。確保済みの予約には触れない（RSV-25）
      insertSetting(sql, key, value.value, nowMin);
      insertEvent(
        sql,
        adminEvent(now, auth.admin, {
          kind: 'setting_changed',
          detail: { key, before: decided.before, after: value.value, effective_at: nowMin },
        }),
      );
    }
    return currentSettings(listSettings(sql), nowMin);
  });
  return ok(values);
}
