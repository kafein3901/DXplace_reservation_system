# 機器

## 位置づけ {#position}

機器の一覧、追加、名前の変更、削除の処理を決める。経路、共通の確かめる順、自動の変化の反映は process/ledger.md#common-checks と process/ledger.md#auto-transition-writes にある。判定の関数の形と確かめる順は process/rules.md#function-shape と process/rules.md#check-order にある。理由のコードの意味は process/error-codes.md#list にある。

## モジュール構造 {#modules}

関係するモジュールと、それぞれが使う先は次のとおり。依存は `api/` から `rules/`・`store/`・`lib/` への一方向で、`rules/` は `store/` と `api/` を使わない。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/api/devices.js` | 機器の一覧、追加、名前の変更、削除と、予約状況 | `api/auto.js`、`api/event.js`、`api/respond.js`、`lib/body.js`、`lib/time.js`、`lib/validate.js`、`rules/devices.js`、`rules/view.js`、`store/devices.js`、`store/events.js`、`store/reservations.js`、`store/settings.js` |
| `src/rules/devices.js` | 機器があるか、名前が重ならないか、削除できるかの判定 | 使わない |
| `src/lib/validate.js` | 入力の形式の検証と正規化 | `lib/time.js` |
| `src/store/devices.js` | `devices` の読み書き | `store/query.js` |
| `src/store/reservations.js` | `reservations` の読み書き | `store/query.js` |

## 処理仕様 {#processing}

### 機器の名前の検証（`src/lib/`。MNG-1） {#name}

process/rules.md#input-validation の形で返す。

| 関数 | 手順 | `value` | コード |
|---|---|---|---|
| `validateDeviceName(s)` | `validateName`（process/admins.md#input）と同じ手順：(1) 改行と制御文字（Unicode の Cc、U+2028、U+2029）を1つでも含めば断る。(2) 前後の空白を除く。(3) 除いた後の長さがコードポイントで1以上30以下か確かめる | 前後の空白を除いた名前 | `INPUT_DEVICE_NAME` |

- 上限は30にする（external.md）。MNG-1 は上限を設計に任せている。利用者・管理者の名前（USR-5）と同じ値にそろえ、画面の選択肢の幅も同じ考え方で済ませる。「3Dプリンタ（Bambu Lab X1 Carbon）1号機」で28文字。
- 改行と制御文字を断る。MNG-1 には書かれていないが、名前は利用者の画面の選択肢・予約・記録に出るので、表示と Data Studio での読みを崩さないために断る。
- コードを `INPUT_NAME` と分ける。画面で「機器の名前は…」と出し分けるため。手順は同じなので、実装では `validateName` と共通の内部の関数を使ってよい（上限だけを引数にする）。
- 全角と半角、大文字と小文字はそろえない（#create-rename-delete の比べ方と同じ）。

### 機器の追加・名前の変更・削除（`src/rules/devices.js`。MNG-1, MNG-2） {#create-rename-delete}

| 関数 | 引数 | 段 | 確かめること | コード |
|---|---|---|---|---|
| `checkDeviceCreate(sameName)` | store が、削除していない機器から、前後の空白を除いた名前と完全に一致するものを引いた行。なければ `null` | 8 | `null` でなければ断る | `RULE_DEVICE_NAME_DUPLICATE` |
| `checkDeviceRename(device, sameName, name)` | `device`：store が番号で引いた機器の行（削除した行も含む。なければ `null`）。`sameName`：`checkDeviceCreate` と同じ。`name`：検証を通った新しい名前（`action` を決めるのに使う） | 2 | `device` が `null`、または `deleted_at` が `NULL` でなければ断る | `NOT_FOUND_DEVICE` |
| | | 8 | `sameName` があり、その番号が `device` と違えば断る | `RULE_DEVICE_NAME_DUPLICATE` |
| `checkDeviceDelete(device, active)` | `device`：`checkDeviceRename` と同じ。`active`：store が引いた、その機器の予約済・利用中の予約の全件 | 2 | `checkDeviceRename` の段 2 と同じ | `NOT_FOUND_DEVICE` |
| | | 8 | `active` に利用中が1件でもあれば断る | `RULE_DEVICE_IN_USE` |

受け付けるときの戻り値：

| 関数 | 戻り値 |
|---|---|
| `checkDeviceCreate` | `{ ok: true }` |
| `checkDeviceRename` | `{ ok: true, action }`。`action` は、`device.name` と新しい名前が同じなら `unchanged`、違えば `rename` |
| `checkDeviceDelete` | `{ ok: true, cancel }`。`cancel` は `active` のうち予約済の予約の番号の一覧（番号の順） |

- 名前は、前後の空白を除いた後の文字列をそのまま比べる。全角と半角、大文字と小文字はそろえない（`３Dプリンタ` と `3Dプリンタ` は別の名前）。要件は「重複しない」とだけ書いており、そろえるとどこまでを同じとみなすか（NFKC、途中の空白など）を新しく決めることになる。機器を足すのは管理者だけで台数も少ない。利用者の名前の比べ方（process/users.md#register-login-change）ともそろう。tables.md#devices の `devices_name_current` がそのまま最後の守りになる。
- 自分と同じ名前への変更は `unchanged` にする。`sameName` が自分自身なら重複にしない。`api/` は何も書かず、記録もしない（process/users.md#register-login-change の `unchanged` と同じ）。
- 削除した機器の名前は再び使える（MNG-1）。store が `sameName` を削除していない機器だけから引く。
- 削除で取り消す予約は、rules が決める。「その機器の予約済をすべて」という MNG-2 の判定を `api/` に書かないため。
- 利用中かどうかは、自動の変化を反映した後の状態で見る（process/rules.md#preconditions）。終了時刻が `nowMin` 以下の利用中の予約はすでに終了になっているので、削除を妨げない（RSV-22「同じ時刻では自動の変化が先」）。猶予を過ぎた予約済も、無断不使用になっていて `cancel` に入らない。
- 段 1 は `api/` が #name で確かめる。段 3〜7 に当たるものはない。重複と利用中を段 8 に置くのは、ほかの行しだいで変わるものを最後にする考え方（process/rules.md#check-order）による。
- 同時の操作（RSV-23）は、判定から書き込みまでの間に `await` がないので割り込まれない（#create・#rename・#delete）。

### `GET /api/admin/devices`（機器の一覧。MNG-1） {#admin-list}

管理者の画面で、機器の管理と予約の管理（MNG-3）の選択肢に使う。経路の表では、認証の種類は「管理者」、包むかは「包まない」。

処理：準備（process/admin-auth.md#proof の 1）→ `clock()` → 共3（process/admin-auth.md#proof の 2）→ `transactionSync` の中で自動の変化を反映し、store が削除していない機器を番号の順に引く → 成功を返す（`Set-Cookie` で期限を延ばす。process/admin-auth.md#proof）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `devices` | 削除していない機器の配列。番号の順（作った順。機器の順番は requirements.md#out-of-scope で除かれている）。1つは `{ id, name }` |

- 削除した機器は出さない。削除した機器の名前は記録（`events`）と `devices` の行に残る（LOG-2）。
- 機器が1つもなければ空の配列。

返しうるコード（確かめる順）：`NOT_FOUND_API` → `AUTH_REQUIRED` → `AUTH_REVOKED`。`GET` なので `Origin` と本文は確かめない。

記録：読むだけなので書かない。反映した自動の変化は記録する（data-model.md#events）。

### `POST /api/admin/devices`（機器の追加。MNG-1, LOG-4） {#create}

経路の表では、認証の種類は「管理者」、包むかは「包まない」。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `name` | 文字列 | できない | 機器の名前。前後の空白を除いて保存する（#name） |

処理：

1. 準備：本文を読む。管理者の Cookie の値のハッシュを求める（process/admin-auth.md#proof の 1）。
2. `clock()` で現在時刻を取る。
3. 共2（`Origin`）→ 共3（process/admin-auth.md#proof の 2）→ 共4（本文が JSON のオブジェクトで、`name` が文字列であること）。
4. 段 1：`validateDeviceName`（#name）。
5. `transactionSync` の中で：
   1. 自動の変化を反映する（process/rules.md#auto-transitions）。
   2. store が、削除していない機器から、前後の空白を除いた名前と完全に一致する行を引く（なければ `null`）。
   3. `checkDeviceCreate(行)`（#create-rename-delete）。断られたら、そのコードを返す（反映した自動の変化は残る）。
   4. `devices` に1行足し（`created_at` は 2 の時刻、`deleted_at` は `NULL`）、記録を書く。
6. 成功を返す（`Set-Cookie` で期限を延ばす）。

- 段 1 で断るときは何も書かない。自動の変化も反映しない（process/users.md#common と同じ）。
- 段 2・段 8 で断るときも、反映した自動の変化は残す。反映は操作と関係なく正しい変化で、取り消す理由がない。断るのは戻り値で行い、例外を投げないので `transactionSync` は取り消されない（process/rules.md#return-value）。#rename・#delete も同じ。
- ほぼ同時の追加（RSV-23）では、3 の後から 5 の終わりまでに `await` がないので、同じ名前を2つ同時に送ると、後の要求は先の行を見て `RULE_DEVICE_NAME_DUPLICATE` になる。`devices_name_current`（tables.md#devices）は最後の守りで、判定とコードは rules が持つ。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `id` | 機器の番号（`devices.id`） |
| `name` | 前後の空白を除いた名前 |

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API` | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `AUTH_REQUIRED`・`AUTH_REVOKED` | 共3 |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `INPUT_DEVICE_NAME` | 1 |
| 6 | `RULE_DEVICE_NAME_DUPLICATE` | 8 |

記録（`events`。LOG-4）：`at` は 2 の時刻、`actor_kind = 'admin'`、`actor_admin_id` は操作した管理者の番号、`kind = 'device_created'`、`device_id` は足した機器の番号、ほかの番号の列は `NULL`、`detail` は `{"name": …}`。

### `POST /api/admin/devices/{id}/rename`（機器の名前の変更。MNG-1, LOG-4） {#rename}

経路の表では、認証の種類は「管理者」、包むかは「包まない」。

要求の本文：#create と同じ（`name`）。

処理は #create と同じ流れで、5 が次のようになる。

1. 自動の変化を反映する。
2. store が `{id}` の機器の行を削除した行も含めて引き（なければ `null`）、あわせて #create の手順 5.2 と同じく同じ名前の行を引く。
3. `checkDeviceRename(機器, 同じ名前の行, 新しい名前)`（#create-rename-delete）。断られたら、そのコードを返す。
4. `action` が `rename` なら、その行の `name` を上書きし、記録を書く。`unchanged` なら何も書かない。

- 名前は行を上書きし、前の名前は記録に残す。予約や記録には機器の現在の名前を出す（MNG-1）ので、予約の側に名前を写さない。表示する API は `devices.name` を引く。
- 削除した機器の名前は変えられない。`NOT_FOUND_DEVICE` で断る。削除した機器の名前は、削除の時点の名前のまま残る（MNG-1）。

応答の `data`：#create と同じ（`id`・`name`）。`unchanged` でも同じ形で返す。

返しうるコード（確かめる順）：`NOT_FOUND_API`（`{id}` が正の整数の形でないときも）→ `AUTH_ORIGIN` → `AUTH_REQUIRED`・`AUTH_REVOKED` → `INPUT_BODY` → `INPUT_DEVICE_NAME`（段 1）→ `NOT_FOUND_DEVICE`（段 2。ない、または削除済み）→ `RULE_DEVICE_NAME_DUPLICATE`（段 8）。

記録：`rename` のときだけ、#create と同じ形で `kind = 'device_renamed'`、`device_id` は対象の機器、`detail` は `{"before": {"name": …}, "after": {"name": …}}`（process/users.md#endpoints の `user_renamed` と形をそろえる）。

### `POST /api/admin/devices/{id}/delete`（機器の削除。MNG-1, MNG-2, LOG-2, LOG-3, LOG-4） {#delete}

経路の表では、認証の種類は「管理者」、包むかは「包まない」。

要求の本文：項目なし。画面は `{}` を送る（process/admin-auth.md#logout と同じ）。

処理：

1. 準備：本文を読む。管理者の Cookie の値のハッシュを求める。
2. `clock()` で現在時刻を取る。
3. 共2 → 共3 → 共4。段 1 に当たるものはない。
4. `transactionSync` の中で：
   1. 自動の変化を反映する。
   2. store が `{id}` の機器の行を削除した行も含めて引き（なければ `null`）、その機器の予約済・利用中の予約を全件引く（`reservations_device_status`。tables.md#indexes）。
   3. `checkDeviceDelete(機器, 予約の一覧)`（#create-rename-delete）。断られたら、そのコードを返す。
   4. 機器の `deleted_at` に 2 の時刻を書き、記録 `device_deleted` を書く。
   5. `cancel` の予約を番号の順に1件ずつ、`status = 'admin_cancelled'`・`cause = 'device_deleted'`・`released_at` を 2 の時刻（記録の `at` と同じ。tables.md#reservations）にし、1件ごとに記録 `reservation_status` を書く。
5. 成功を返す。

- 利用中があれば何も変えない（MNG-2）。手順 4.3 で断るので、予約済の予約も取り消されない。
- 判定と書き込みを分けない（RSV-23）。4 の中に `await` がないので、削除と同時に送られた確保・予約なしの利用・利用開始は、削除の前か後のどちらかに処理される。前なら削除の判定に入り（利用中なら断る、予約済なら取り消す）、後なら機器が削除済みとして断られる（予約の操作の設計で `NOT_FOUND_DEVICE` を返す）。
- 自動の変化を先に反映する（RSV-22）。終了時刻が `nowMin` 以下の利用中は手順 4.1 で終了になるので、削除を妨げない。猶予を過ぎた予約済は無断不使用になり、管理者による取消にはならない。
- 時刻は秒を切り捨てない（TIM-5）。`deleted_at` と記録の `at` は 2 の時刻のまま。取消は時間帯の境界を決めないので、予約の `start_at`・`end_at` は変えない。
- 取り消した件数は返さない。影響範囲の事前表示は requirements.md#out-of-scope で除かれており、後から示すことも要件にない。取り消したことは記録に残る。
- 行は消さない（LOG-2）。機器・予約とも状態の列を書き換えるだけ。

応答の `data`：#create と同じ（`id`・`name`。`name` は削除の時点の名前）。

返しうるコード（確かめる順）：`NOT_FOUND_API` → `AUTH_ORIGIN` → `AUTH_REQUIRED`・`AUTH_REVOKED` → `INPUT_BODY` → `NOT_FOUND_DEVICE`（段 2。ない、またはすでに削除済み）→ `RULE_DEVICE_IN_USE`（段 8）。

記録（`events`。LOG-2〜LOG-4）：どれも `at` は 2 の時刻、`actor_kind = 'admin'`、`actor_admin_id` は操作した管理者の番号。原因が先に読めるよう、機器の削除を先に書き、取消をその後に番号の順に書く。

| 何 | `kind` | 番号の列 | `detail` |
|---|---|---|---|
| 機器の削除 | `device_deleted` | `device_id` | `{"name": 削除の時点の名前}` |
| 予約済の取消（1件ごと） | `reservation_status` | `reservation_id`・`device_id`・`user_id`（その予約の値） | `{"from": "reserved", "to": "admin_cancelled", "cause": "device_deleted"}` |

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 管理者の機器の一覧に、削除した機器も出す | 要件にない。削除した機器は記録と行に残る（#admin-list） |
| 機器の削除の応答で、取り消した予約の件数を返す | 要件にない。影響範囲の事前表示は requirements.md#out-of-scope で除かれている（#delete） |
| 機器の追加・名前の変更・削除で、段 2・段 8 で断ったときに反映した自動の変化も取り消す | 反映は操作と関係なく正しい変化で、取り消すと次の要求でまた反映するだけになる（#create） |
| 機器の削除の記録で、取消を機器の削除より先に書く | 記録を番号の順に読んだときに、原因（機器の削除）より先に結果が出る（#delete） |
| 管理者の一覧に、削除した管理者も出す | 要件にない。削除した管理者は記録と行に残る（process/admins.md#list。機器の一覧 #admin-list と同じ） |
| 機器の名前を `toHalfWidthLower` でそろえて比べる（比べる列を足す） | どこまでを同じとみなすかを新しく決めることになり、機器を足すのは管理者だけで得るものが小さい（#create-rename-delete） |
| 機器の名前の上限を50などにする | 名前（USR-5）と別の値になり、画面の幅も考え直すことになる（#name） |
| 機器の名前は前後の空白を除くことと長さだけを確かめる | 改行や制御文字が選択肢・記録に入り、表示が崩れる（#name） |
| 削除で取り消す予約を `api/` が選ぶ | MNG-2 の判定が `api/` に入る（#create-rename-delete） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 機器の名前の検証（#name） | MNG-1 | external.md#api-list |
| 機器の追加・名前の変更・削除（#create-rename-delete） | MNG-1、MNG-2 | external.md#api-list |
| `GET /api/admin/devices`（#admin-list） | MNG-1 | external.md#api-list |
| `POST /api/admin/devices`（#create） | MNG-1、LOG-4 | external.md#api-list |
| `POST /api/admin/devices/{id}/rename`（#rename） | MNG-1、LOG-4 | external.md#api-list |
| `POST /api/admin/devices/{id}/delete`（#delete） | MNG-1、MNG-2、LOG-2、LOG-3、LOG-4 | external.md#api-list |
