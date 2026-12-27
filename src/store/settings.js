// 数値の履歴の表（docs/design/detailed/tables.md#settings）

// 全件を返す。変更のたびに1行なので小さい（process/rules.md#setting-history）
export function listSettings(sql) {
  return sql.exec('SELECT id, key, value, effective_at FROM settings').toArray();
}

// 変更の1行を足す（process/settings.md#change）。effective_at は境界の時刻（nowMin）
export function insertSetting(sql, key, value, effectiveAt) {
  sql.exec('INSERT INTO settings (key, value, effective_at) VALUES (?, ?, ?)', key, value, effectiveAt);
}
