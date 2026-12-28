# 数値の変更

## 位置づけ {#position}

管理者が変えられる4つの数値を、履歴として足していく処理を決める。経路、共通の確かめる順、自動の変化の反映は process/ledger.md#common-checks と process/ledger.md#auto-transition-writes にある。判定の関数の形と確かめる順は process/rules.md#function-shape と process/rules.md#check-order にある。理由のコードの意味は process/error-codes.md#list にある。

## モジュール構造 {#modules}

関係するモジュールと、それぞれが使う先は次のとおり。依存は `api/` から `rules/`・`store/`・`lib/` への一方向で、`rules/` は `store/` と `api/` を使わない。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/api/settings.js` | 数値の現在の値と変更 | `api/auto.js`、`api/event.js`、`api/respond.js`、`lib/validate.js`、`rules/settings.js`、`store/events.js`、`store/settings.js` |
| `src/rules/settings.js` | ある時刻に有効な数値を引く。数値の変更の判定 | 使わない |
| `src/lib/validate.js` | 入力の形式の検証と正規化 | `lib/time.js` |
| `src/store/settings.js` | `settings` の読み書き | 使わない |

## 処理仕様 {#processing}

### 数値の変更（`src/lib/`・`src/rules/settings.js`。RSV-25, RSV-26, VIW-6） {#change-rules}

数値の項目の一覧（`max_count`・`grace_minutes`・`max_length_minutes`・`released_days`。tables.md#settings）は `src/rules/settings.js` に定数 `SETTING_KEYS` として1か所に置き、`api/` の共4（`key` が一覧のどれかか）と store が使う。

段 1（`src/lib/`。process/rules.md#input-validation の形）：

| 関数 | 手順 | `value` | コード |
|---|---|---|---|
| `validateSettingValue(key, v)` | (1) `Number.isSafeInteger(v)` が真で、1以上か確かめる。(2) `key` が `grace_minutes`・`max_length_minutes`（分）なら、さらに `Number.isSafeInteger(v * 60000)` が真か確かめる。`released_days`（日）なら、さらに `Number.isSafeInteger(v * 86400000)` が真か確かめる | `v` | `INPUT_SETTING_VALUE` |

- 条件は要件の「1以上の整数」だけで、実用上の上限は置かない（RSV-25 の表）。上限を置くと要件にない条件になる。
- 計算が正しく行える範囲を事実上の上限にする。件数は `Number.isSafeInteger` の範囲（process/users.md#input の期生と同じ考え方）。分の2つは、ミリ秒に直して時刻に足す（process/rules.md#due-transitions、process/reservations.md#create-rules）ので、ミリ秒にしても正確に扱える範囲に限る。日の `released_days` も、ミリ秒に直して現在時刻から引く（process/my-reservations.md#remaining-and-released の `releasedRange`）ので同じく限る。external.md には足さない（要件で「設計で定める」とされた値ではない）。
- `released_days` の有効になる時刻も `nowMin` にする。ほかの3つと同じ仕組み（下の `decideSettingChange`）を使う。表示する時点の値を引く（process/rules.md#setting-history）ので、変更した後の表示から使われる（RSV-25 の表の下の注）。
- `v` が数値でないとき（文字列、`null`、ない）は、この関数より前の共4 で `INPUT_BODY` にする（#change-rules）。小数・0・負の数・範囲を超える数は、ここで `INPUT_SETTING_VALUE`。

操作ごとの関数（`src/rules/settings.js`）：

| 関数 | 引数 |
|---|---|
| `currentSettings(settings, nowMin)` | `settings`：数値の履歴の全件（process/rules.md#setting-history） |
| `decideSettingChange({ settings, key, value, nowMin })` | `settings`：同じ。`key`：`SETTING_KEYS` のどれか（共4 で確かめ済み）。`value`：段 1 を通った値 |

- `currentSettings` は `{ max_count, grace_minutes, max_length_minutes, released_days }` を返す。それぞれ `settingAt(settings, key, nowMin)`。判定はなく、`{ ok }` の形にしない（GET の応答を組むためだけの関数）。
- `decideSettingChange` は段 2〜8 に当たる判定がなく、断らない。`{ ok: true, action, before }` を返す。`before` は `settingAt(settings, key, nowMin)`、`action` は `before === value` なら `unchanged`、違えば `change`。

決めたことと理由：

- 有効になる時刻は `nowMin` にする（RSV-26）。`api/` は `change` のとき `effective_at = nowMin` の行を足す（#change-rules）。変更の前に自動の変化を反映するので、`nowMin` 以下に起きる変化は前の値で確定している（RSV-22「同じ時刻では自動の変化が先」）。
- 猶予の変更を使うのは、開始時刻が `nowMin` 以降の予約だけである（RSV-26）。猶予は開始時刻の時点の値で引く（process/rules.md#setting-history）ので、開始を過ぎた予約は前の値のまま、開始が `nowMin` ちょうどの予約は変更後の値になる（`settingAt` が「以下」で引く）。このための処理は足さない。
- 確保済みの予約には手を付けない（RSV-25）。件数・長さの上限を下げても、すでに確保した予約は取り消さず、上限を超えていても残る。利用開始は前倒しのときだけ長さを確かめ（process/reservation-begin-finish.md#begin-rules）、時間帯の変更は RSV-12 で緩める（process/reservation-change.md#change-rules）ので、確保済みの予約はそのまま使える。下げた後の件数を超えている利用者は、件数が減るまで新しく確保できない（process/reservations.md#create-rules の段 7）。
- 同じ値への変更は `unchanged` にする。行も記録も足さない（process/users.md#register-login-change・process/devices.md#create-rename-delete の `unchanged` と同じ）。
- 同じ分の中で2回変えたときは、`effective_at` が同じ行が2つでき、番号の大きい行が勝つ（process/rules.md#setting-history）。その分の中で前の行の値を使った変化はない（猶予の終わりは開始時刻より後。process/rules.md#reservations-from-store）ので、食い違わない。記録には2回とも残る。

### `GET /api/admin/settings`（数値の現在の値。RSV-25） {#list}

管理者の画面の「数値」で、4つの数値の欄の初期値に使う。経路の表では、認証の種類は「管理者」、包むかは「包まない」。

処理：準備（process/admin-auth.md#proof の 1）→ `clock()` で `now` を取り、`nowMin = floorMinute(now)` → 共3（process/admin-auth.md#proof の 2）→ `transactionSync` の中で自動の変化を反映し、store が数値の履歴の全件を引き、`currentSettings(履歴, nowMin)`（#change-rules）→ 成功を返す（`Set-Cookie` で期限を延ばす。process/admin-auth.md#proof）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `max_count` | 件数の上限（RSV-4）。件 |
| `grace_minutes` | 猶予（RSV-13）。分 |
| `max_length_minutes` | 長さの上限（RSV-6）。分 |
| `released_days` | 確保を解かれた自分の予約を表示する期間（VIW-6）。日 |

- 名前は `settings.key`（tables.md#settings）とそろえる。画面と台帳で項目の名前を読み替えない。
- 有効になった時刻・履歴は返さない。要件の画面は「現在の値と変更」だけ（external.md#admin-screens）。履歴は記録（`setting_changed`）と `settings` の行に残る。

返しうるコード（確かめる順）：`NOT_FOUND_API` → `AUTH_REQUIRED` → `AUTH_REVOKED`。`GET` なので `Origin` と本文は確かめない。

記録：読むだけなので書かない。反映した自動の変化は記録する（data-model.md#events）。

### `POST /api/admin/settings`（数値の変更。RSV-25, RSV-26, RSV-22, LOG-4） {#change}

経路の表では、認証の種類は「管理者」、包むかは「包まない」。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `key` | 文字列 | できない | `max_count`・`grace_minutes`・`max_length_minutes`・`released_days` のどれか（#change-rules の `SETTING_KEYS`） |
| `value` | 数値 | できない | 新しい値。1以上の整数（#change-rules） |

1回の要求で1つの数値だけを変える。

処理：

1. 準備：本文を読む。管理者の Cookie の値のハッシュを求める（process/admin-auth.md#proof の 1）。
2. `clock()` で現在時刻 `now` を取り、`nowMin = floorMinute(now)`。
3. 共2（`Origin`）→ 共3（process/admin-auth.md#proof の 2）→ 共4（本文が JSON のオブジェクトで、`key` が文字列で `SETTING_KEYS` のどれかであること、`value` が数値であること）。
4. 段 1：`validateSettingValue(key, value)`（#change-rules）。断ったら何も書かず、自動の変化も反映しない（process/users.md#common と同じ）。
5. `transactionSync` の中で：
   1. 自動の変化を反映する（process/rules.md#auto-transitions）。
   2. store が数値の履歴の全件を引く。
   3. `decideSettingChange({ settings, key, value, nowMin })`（#change-rules）。断らない。
   4. `action` が `change` なら、`settings` に `(key, value, effective_at = nowMin)` の1行を足し、記録を書く。`unchanged` なら何も書かない。
   5. 足した後の履歴で `currentSettings(履歴, nowMin)` を求める。
6. 成功を返す（`Set-Cookie` で期限を延ばす。process/admin-auth.md#proof）。

決めたことと理由：

- 1回に1つの数値だけを変える。4つをまとめて送る形では、ほかの管理者が直前に変えた値を、古い画面に残った前の値で戻してしまう。1つでも誤りがあったときに、残りをどうするかも決めることになる。画面は欄ごとに保存のボタンを置く（process/screens.md に回す）。
- `key` の誤りは `INPUT_BODY` にする。`key` は画面が固定の値を送るもので、利用者が入力しない。確保の `device_id` の形の誤り（process/reservations.md#create）と同じ扱いにする。
- 変更は `nowMin` から有効になる（RSV-26）。手順 5.1 で自動の変化を反映してから行を足すので、`nowMin` 以下に起きる変化は前の値で確定している（RSV-22。数値の変更も「操作」で、同じ時刻の自動の変化より後）。開始時刻がちょうど `nowMin` の予約には変更後の猶予が使われ、開始を過ぎた予約の猶予は変わらない（process/rules.md#setting-history）。
- 確保済みの予約を変えない（RSV-25）。予約の表には触れない。上限を下げても取り消さない（#change-rules）。
- `released_days` も同じ流れで変える。有効になる時刻は `nowMin` で、ほかの3つと同じく行を足す（#change-rules）。予約の表にも記録の表にも触れず、自分の予約の次の要求から新しい期間で返る（process/my-reservations.md#list）。
- 同じ値への変更は `unchanged` で、成功として返す。行も記録も足さない（process/devices.md#rename と同じ）。
- ほぼ同時の変更（RSV-23）では、3 の後から 5 の終わりまでに `await` がないので、割り込まれない。2人の管理者が同じ数値を同時に変えると、両方とも成功し、後に処理されたほうの値が残る。後の記録の `before` には先の値が入るので、記録からたどれる。後の操作を断る仕組み（直前の値を要求に入れさせるなど）は置かない（要件にない。process/shared-info.md#set の共有された情報と同じく、残るリスクとして受け入れる）。数値の変更とほかの操作（確保など）が同時なら、先に処理された方の値でもう一方が判定される。
- 記録の時刻は切り捨てない（TIM-5）。記録の `at` は `now`。`effective_at` は `nowMin`（境界の時刻。process/ledger.md#time-representation）。

応答の `data`：#list と同じ形（変更後の4つの値）。`unchanged` でも同じ形で返す。画面は応答で欄を更新し、取り直さなくてよい。

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API` | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `AUTH_REQUIRED`・`AUTH_REVOKED` | 共3 |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `INPUT_SETTING_VALUE` | 1 |

記録（`events`。LOG-4）：`change` のときだけ、`at = now`、`actor_kind = 'admin'`、`actor_admin_id` は操作した管理者の番号、`kind = 'setting_changed'`、`reservation_id`・`device_id`・`user_id`・`admin_id` は `NULL`、`detail` は `{"key": …, "before": 変更前の値, "after": 変更後の値, "effective_at": nowMin のミリ秒}`（tables.md#events）。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 数値の変更で、4つの数値をまとめて送る | 古い画面から送ると、ほかの管理者が直前に変えた値を戻してしまう。1つでも誤りがあったときの扱いが増える（#change） |
| 数値の変更で、`key` の誤りに専用のコードを付ける | `key` は画面が固定の値を送るもので、利用者が入力しない（#change） |
| 数値の現在の値の応答に、有効になった時刻や履歴を入れる | 要件の画面は現在の値と変更だけ（#list） |
| 数値に実用上の上限（猶予は1440分までなど）を置く | 要件の条件は「1以上の整数」だけで、要件にない条件になる（#change-rules） |
| 数値の値の型の誤り（文字列など）も `INPUT_SETTING_VALUE` にする | 値はどの項目でも必ず数値で、型の誤りは `INPUT_BODY` という決まり（process/error-codes.md#input）とそろえる。期生は要るかどうかが変わるので例外にした（process/users.md#input）が、ここでは当たらない（#change-rules） |
| 数値の画面に、保存した値の履歴を出す | 要件の画面は「現在の値と変更」だけ（external.md#admin-screens。#list） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 数値の変更（#change-rules） | RSV-25、RSV-26、VIW-6 | data-model.md#setting-history、external.md#api-list |
| `GET /api/admin/settings`（#list） | RSV-25 | data-model.md#setting-history、external.md#api-list |
| `POST /api/admin/settings`（#change） | RSV-25、RSV-26、RSV-22、LOG-4 | data-model.md#setting-history、external.md#api-list |
