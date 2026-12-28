// 数値の履歴（docs/design/detailed/process/rules.md#setting-history。RSV-25, RSV-26）

// settings：数値の履歴の全件（store が渡す。{ id, key, value, effective_at }）。
// key の行のうち、有効になる時刻が at 以下で最も新しい行の値を返す。
// 有効になる時刻が同じ行が複数あれば、番号の大きい行（後に足した行）を使う。
// 初期データ（effective_at = 0。tables.md#initial-data）があるので、値は必ず見つかる。見つからなければバグとして例外にする
export function settingAt(settings, key, at) {
  let found = null;
  for (const row of settings) {
    if (row.key !== key || row.effective_at > at) continue;
    if (
      found === null ||
      row.effective_at > found.effective_at ||
      (row.effective_at === found.effective_at && row.id > found.id)
    ) {
      found = row;
    }
  }
  if (found === null) throw new Error(`数値の履歴に値がない：${key}`);
  return found.value;
}

// 数値の項目の一覧（tables.md#settings。process/settings.md#change-rules）。api/ の共4 と store が使う
export const SETTING_KEYS = ['max_count', 'grace_minutes', 'max_length_minutes', 'released_days'];

// nowMin の時点の4つの値（process/settings.md#change-rules。RSV-25）。判定はなく、GET の応答を組むためだけに使う
export function currentSettings(settings, nowMin) {
  return Object.fromEntries(SETTING_KEYS.map((key) => [key, settingAt(settings, key, nowMin)]));
}

// 数値の変更（process/settings.md#change-rules。RSV-25, RSV-26）。断らない。
// before は nowMin の時点の値。同じ値なら unchanged、違えば change（effective_at = nowMin の行を足す）
export function decideSettingChange({ settings, key, value, nowMin }) {
  const before = settingAt(settings, key, nowMin);
  return { ok: true, action: before === value ? 'unchanged' : 'change', before };
}
