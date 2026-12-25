# 数値の変更の判定

関数の形と、確かめる順、自動の変化は rules.md にある。

## 数値の変更（`src/lib/`・`src/rules/settings.js`。RSV-25, RSV-26, VIW-6） {#change}

数値の項目の一覧（`max_count`・`grace_minutes`・`max_length_minutes`・`released_days`。schema.md#settings）は `src/rules/settings.js` に定数 `SETTING_KEYS` として1か所に置き、`api/` の共4（`key` が一覧のどれかか）と store が使う。

段 1（`src/lib/`。rules.md#input-validation の形）：

| 関数 | 手順 | `value` | コード |
|---|---|---|---|
| `validateSettingValue(key, v)` | (1) `Number.isSafeInteger(v)` が真で、1以上か確かめる。(2) `key` が `grace_minutes`・`max_length_minutes`（分）なら、さらに `Number.isSafeInteger(v * 60000)` が真か確かめる。`released_days`（日）なら、さらに `Number.isSafeInteger(v * 86400000)` が真か確かめる | `v` | `INPUT_SETTING_VALUE` |

- 条件は要件の「1以上の整数」だけで、実用上の上限は置かない（RSV-25 の表）。上限を置くと要件にない条件になる。
- 計算が正しく行える範囲を事実上の上限にする。件数は `Number.isSafeInteger` の範囲（rules/users.md#input の期生と同じ考え方）。分の2つは、ミリ秒に直して時刻に足す（rules.md#due-transitions、rules/reservations.md#create）ので、ミリ秒にしても正確に扱える範囲に限る。日の `released_days` も、ミリ秒に直して現在時刻から引く（rules/view.md#remaining-and-released の `releasedRange`）ので同じく限る。design-values.md には足さない（要件で「設計で定める」とされた値ではない）。
- `released_days` の有効になる時刻も `nowMin` にする。ほかの3つと同じ仕組み（下の `decideSettingChange`）を使う。表示する時点の値を引く（rules.md#setting-history）ので、変更した後の表示から使われる（RSV-25 の表の下の注）。
- `v` が数値でないとき（文字列、`null`、ない）は、この関数より前の共4 で `INPUT_BODY` にする（api/settings.md#change）。小数・0・負の数・範囲を超える数は、ここで `INPUT_SETTING_VALUE`。

操作ごとの関数（`src/rules/settings.js`）：

| 関数 | 引数 |
|---|---|
| `currentSettings(settings, nowMin)` | `settings`：数値の履歴の全件（rules.md#setting-history） |
| `decideSettingChange({ settings, key, value, nowMin })` | `settings`：同じ。`key`：`SETTING_KEYS` のどれか（共4 で確かめ済み）。`value`：段 1 を通った値 |

- `currentSettings` は `{ max_count, grace_minutes, max_length_minutes, released_days }` を返す。それぞれ `settingAt(settings, key, nowMin)`。判定はなく、`{ ok }` の形にしない（GET の応答を組むためだけの関数）。
- `decideSettingChange` は段 2〜8 に当たる判定がなく、断らない。`{ ok: true, action, before }` を返す。`before` は `settingAt(settings, key, nowMin)`、`action` は `before === value` なら `unchanged`、違えば `change`。

決めたことと理由：

- 有効になる時刻は `nowMin` にする（RSV-26）。`api/` は `change` のとき `effective_at = nowMin` の行を足す（api/settings.md#change）。変更の前に自動の変化を反映するので、`nowMin` 以下に起きる変化は前の値で確定している（RSV-22「同じ時刻では自動の変化が先」）。
- 猶予の変更を使うのは、開始時刻が `nowMin` 以降の予約だけである（RSV-26）。猶予は開始時刻の時点の値で引く（rules.md#setting-history）ので、開始を過ぎた予約は前の値のまま、開始が `nowMin` ちょうどの予約は変更後の値になる（`settingAt` が「以下」で引く）。このための処理は足さない。
- 確保済みの予約には手を付けない（RSV-25）。件数・長さの上限を下げても、すでに確保した予約は取り消さず、上限を超えていても残る。利用開始は前倒しのときだけ長さを確かめ（rules/reservation-begin-finish.md#begin）、時間帯の変更は RSV-12 で緩める（rules/reservation-change.md#change）ので、確保済みの予約はそのまま使える。下げた後の件数を超えている利用者は、件数が減るまで新しく確保できない（rules/reservations.md#create の段 7）。
- 同じ値への変更は `unchanged` にする。行も記録も足さない（rules/users.md#register-login-change・rules/devices.md#create-rename-delete の `unchanged` と同じ）。
- 同じ分の中で2回変えたときは、`effective_at` が同じ行が2つでき、番号の大きい行が勝つ（rules.md#setting-history）。その分の中で前の行の値を使った変化はない（猶予の終わりは開始時刻より後。rules.md#reservations-from-store）ので、食い違わない。記録には2回とも残る。

テストの観点：

| ID | 受け付ける | 断る |
|---|---|---|
| RSV-25（`validateSettingValue`、部品の層） | 1、3、`Number.MAX_SAFE_INTEGER`（`max_count`）、`Math.floor(Number.MAX_SAFE_INTEGER / 60000)`（分の2つ）、`Math.floor(Number.MAX_SAFE_INTEGER / 86400000)`（`released_days`） | 0、−1、1.5、`NaN`、`Infinity`、`Number.MAX_SAFE_INTEGER + 1`（`max_count`）、`Math.floor(Number.MAX_SAFE_INTEGER / 60000) + 1`（分の2つ）、`Math.floor(Number.MAX_SAFE_INTEGER / 86400000) + 1`（`released_days`）。どれも `INPUT_SETTING_VALUE` |
| RSV-25（`currentSettings`） | 初期データの4行だけなら 3・15・1440・7。変更の行があれば、`nowMin` の時点の値 | ― |
| RSV-25（`decideSettingChange`） | 違う値は `change` で `before` は今の値。同じ値は `unchanged` | ―（断らない） |
| RSV-26（`decideSettingChange`） | `effective_at` がちょうど `nowMin` の行があれば、その値を `before` にする。同じ `effective_at` の行が2つなら、番号の大きい行の値 | ― |
