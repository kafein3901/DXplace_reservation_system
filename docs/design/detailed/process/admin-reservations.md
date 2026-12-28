# 予約の管理

## 位置づけ {#position}

管理者が、機器ごとの予約を見て、取り消すか終了させる処理を決める。経路、共通の確かめる順、自動の変化の反映は process/ledger.md#common-checks と process/ledger.md#auto-transition-writes にある。判定の関数の形と確かめる順は process/rules.md#function-shape と process/rules.md#check-order にある。理由のコードの意味は process/error-codes.md#list にある。

## モジュール構造 {#modules}

関係するモジュールと、それぞれが使う先は次のとおり。依存は `api/` から `rules/`・`store/`・`lib/` への一方向で、`rules/` は `store/` と `api/` を使わない。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/api/admin-reservations.js` | 機器ごとの予約の一覧と、管理者による取消と終了 | `api/auto.js`、`api/event.js`、`api/reservations.js`、`api/respond.js`、`lib/time.js`、`rules/admin-reservations.js`、`store/devices.js`、`store/events.js`、`store/reservations.js` |
| `src/rules/admin-reservations.js` | 管理者による取消と終了の判定 | `rules/devices.js`、`rules/reservations.js` |
| `src/rules/reservations.js` | 要件ごとの判定と、それを順に呼ぶ操作ごとの判定 | `lib/time.js`、`rules/devices.js`、`rules/settings.js` |
| `src/store/reservations.js` | `reservations` の読み書き | `store/query.js` |
| `src/store/devices.js` | `devices` の読み書き | `store/query.js` |

## 処理仕様 {#processing}

### 予約の管理（`src/rules/admin-reservations.js`。MNG-3, TIM-4, TIM-7） {#cancel-and-finish}

操作ごとの関数だけを足す（要件ごとの関数は、機器の確かめ（process/availability.md#day-rules の `checkDeviceActive`）と状態の確かめだけ）。

| 関数 | 引数 |
|---|---|
| `checkDeviceReservations({ device, deviceActive })` | `device`：store が番号で引いた機器の行（削除した行も含む。なければ `null`）。`deviceActive`：その機器の予約済・利用中の全件（利用者の `role`・`student_id`・`name` を付けたもの。#list） |
| `checkAdminCancel({ reservation })` | `reservation`：store が番号で引いた予約（状態を問わない。なければ `null`） |
| `checkAdminFinish({ reservation, nowMin })` | `reservation`：同じ |

`checkDeviceReservations`：

| 段 | 確かめること・すること | コード |
|---|---|---|
| 1 | なし（パスの `{id}` の形は共1） | ― |
| 2 | `checkDeviceActive(device)`（process/availability.md#day-rules） | `NOT_FOUND_DEVICE` |
| ― | `deviceActive` のうち、状態が `reserved`・`in_use` のものを、開始時刻の順（同じなら番号の順）に並べる | ― |

受け付けるときは `{ ok: true, reservations }` を返す。`reservations` は引数の要素をそのまま並べた配列（process/my-reservations.md#list-and-cancel の `checkMyReservations` と同じく、項目は選ばない）。

`checkAdminCancel`：

| 段 | 確かめること | コード |
|---|---|---|
| 1 | なし（本文は `{}`） | ― |
| 2 | `reservation` が `null` でない | `NOT_FOUND_RESERVATION` |
| 3 | `reservation.status` が `reserved` | `STATE_NOT_RESERVED` |
| 4〜8 | なし（時間帯を解放するだけ。process/my-reservations.md#list-and-cancel の `checkCancel` と同じ） | ― |

受け付けるときは `{ ok: true }` を返す。

`checkAdminFinish`：

| 段 | 確かめること | コード |
|---|---|---|
| 1 | なし（本文は `{}`） | ― |
| 2 | `reservation` が `null` でない | `NOT_FOUND_RESERVATION` |
| 3 | `reservation.status` が `in_use` | `STATE_NOT_IN_USE` |
| 4〜8 | なし（process/reservation-begin-finish.md#finish-rules の `checkFinish` と同じ理由） | ― |

受け付けるときは `{ ok: true, end: nowMin }` を返す（process/rules.md#return-value の「ルールで決まる値」。MNG-3「終了時刻は、操作した時刻から秒を切り捨てた時刻になる」、TIM-4）。`api/` はこの `end` をそのまま `end_at` に書く（#finish）。

- 本人のものかを確かめない。管理者はどの利用者の予約も取り消し・終了できる（MNG-3）。段 2 は予約があるかだけを見る。
- 状態のコードは利用者の操作と同じ `STATE_NOT_RESERVED`・`STATE_NOT_IN_USE` を使う。取り消せるのは予約済だけ、終了させられるのは利用中だけで、意味がそのまま合う。2回目の取消・終了も成功として返さない（process/my-reservations.md#list-and-cancel と同じ）。
- 猶予の中の予約済は取り消せる。猶予を過ぎた予約は反映した後には無断不使用なので、段 3 で断る（process/rules.md#preconditions、RSV-22）。終了時刻がちょうど `nowMin` の利用中は自動で終了になっていて、終了は `STATE_NOT_IN_USE` になる。
- 長さ0を認める（TIM-7）。同じ分に始めた利用中を終了させると `start_at = end_at` になる。段 5 を当てはめない（process/rules.md#check-order の注）。
- 削除した機器の予約は考えない。予約済・利用中の予約の機器は必ず削除されていない（process/my-reservations.md#list-and-cancel）。取消・終了では機器を確かめない。
- 予約は番号だけで指す。一覧（`checkDeviceReservations`）は機器ごとだが、取消・終了は機器の番号を受け取らない（external.md#api-list の経路）。
- 一覧は機器の存在を段 2 で確かめる。削除した機器は `NOT_FOUND_DEVICE`（process/availability.md#day-rules の予約状況と同じ）。画面は機器の一覧を読み直す。

### `GET /api/admin/devices/{id}/reservations`（機器ごとの予約の一覧。MNG-3, TIM-1） {#list}

管理者の画面の「予約の管理」で、機器を選んだとき・「最新にする」を押したとき・取消や終了の後に呼ぶ（VIW-3 と同じ考え方）。経路の表では、認証の種類は「管理者」、包むかは「包まない」。

要求：

| もの | 内容 |
|---|---|
| パスの `{id}` | 機器の番号。正の整数の形でなければ `NOT_FOUND_API`（process/ledger.md#request） |

処理：

1. 準備：管理者の Cookie の値のハッシュを求める（process/admin-auth.md#proof の 1）。
2. `clock()` で現在時刻を取り、`nowMin = floorMinute(now)`。
3. 共3（process/admin-auth.md#proof の 2）。`GET` なので共2・共4 はない。段 1 に当たるものはない。
4. `transactionSync` の中で：
   1. 自動の変化を反映する（process/rules.md#auto-transitions）。
   2. store が引く：`{id}` の機器（削除した行も含む。なければ `null`）、その機器の予約済・利用中の全件（`reservations_device_status`。tables.md#indexes）に `users` を結合して `role`・`student_id`・`name` を付けたもの。機器が `null` なら予約は空の配列とする。
   3. `checkDeviceReservations`（#cancel-and-finish）。断られたら、そのコードを返す（反映した自動の変化は残る。process/devices.md#create）。
5. 成功を返す（`Set-Cookie` で期限を延ばす。process/admin-auth.md#proof）。

決めたことと理由：

- 学籍番号を返す（MNG-3）。管理者の表示では、名前が重なりうるので学籍番号で利用者を見分ける。VIW-2 は一般の利用者への応答の決まりで、管理者の API には当てはまらない。
- 自動の変化を反映してから引く（RSV-21）。猶予を過ぎた予約済、終了時刻を過ぎた利用中は一覧に出ない。
- 名前は現在の値を返す（USR-7）。表示のたびに `users` から引く。
- 期生・`walk_in`・`now` を入れない。MNG-3 が挙げる項目は「生徒か教員か、学籍番号、名前」だけで、利用者は学籍番号で見分けられる。出す操作は `status` だけで決まり（予約済なら取消、利用中なら終了）、時刻によらない。
- 過去の予約は出さない。MNG-3 は対象を選ぶための一覧で、予約済・利用中だけを求めている。履歴は記録に残る（FUT-4）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `reservations` | `checkDeviceReservations` が返した順の配列。1つは下の表。なければ空の配列 |

`reservations` の1つ：

| 項目 | 内容 |
|---|---|
| `id` | 予約の番号。取消・終了の API のパスに使う |
| `start`・`end` | `formatDateTime` の値 |
| `status` | `reserved`・`in_use` のどちらか |
| `role` | 利用者の `student`・`teacher`（MNG-3「生徒か教員かの区別」） |
| `student_id` | 利用者のそろえた学籍番号（tables.md#users） |
| `name` | 利用者の現在の名前 |

返しうるコード（確かめる順）：`NOT_FOUND_API`（`{id}` が正の整数の形でないときも）→ `AUTH_REQUIRED`・`AUTH_REVOKED` → `NOT_FOUND_DEVICE`（段 2。ない、または削除済み）。

記録：読むだけなので書かない。反映した自動の変化は記録する（data-model.md#events）。

### `POST /api/admin/reservations/{id}/cancel`（管理者による取消。MNG-3, RSV-23, LOG-3, LOG-4） {#cancel}

管理者の画面の「予約の管理」で、予約済の予約の「取消」を押したときに呼ぶ。経路の表では、認証の種類は「管理者」、包むかは「包まない」。

要求：

| もの | 内容 |
|---|---|
| パスの `{id}` | 予約の番号。正の整数の形でなければ `NOT_FOUND_API`（process/ledger.md#request） |
| 本文 | 項目なし。画面は `{}` を送る（process/devices.md#delete と同じ） |

処理：

1. 準備：本文を読む。管理者の Cookie の値のハッシュを求める（process/admin-auth.md#proof の 1）。
2. `clock()` で現在時刻 `now` を取り、`nowMin = floorMinute(now)`。
3. 共2（`Origin`）→ 共3（process/admin-auth.md#proof の 2）→ 共4（本文が JSON のオブジェクトであること）。段 1 に当たるものはない。
4. `transactionSync` の中で：
   1. 自動の変化を反映する（process/rules.md#auto-transitions）。
   2. store が `{id}` の予約を引く（状態を問わない。なければ `null`）。
   3. `checkAdminCancel`（#cancel-and-finish）。断られたら、そのコードを返す（反映した自動の変化は残る。process/devices.md#create）。
   4. 予約の `status` を `admin_cancelled`、`cause` を `admin_action`、`released_at` を `now`（記録の `at` と同じ。tables.md#reservations）にする。`start_at`・`end_at` は変えない。記録を書く。
5. 成功を返す（`Set-Cookie` で期限を延ばす。process/admin-auth.md#proof）。

決めたことと理由：

- 本人の確かめはない（MNG-3）。予約は番号だけで引き、どの利用者の予約でも取り消せる。
- 自動の変化を先に反映する（RSV-22）。猶予の終わりがちょうど `nowMin` の予約済は無断不使用になり、管理者による取消は `STATE_NOT_RESERVED` になる。猶予の中なら開始時刻を過ぎていても取り消せる。
- 直ちに解放する。状態を `admin_cancelled` にした時点で重なり・件数の対象から外れる（process/reservations.md#create-rules は状態で数える）。
- ほぼ同時の操作（RSV-23）では、3 の後から 4 の終わりまでに `await` がないので、包まなくても割り込まれない。管理者による取消と、同じ予約への本人の取消・利用開始・時間帯の変更・機器の削除・ほかの管理者による取消が同時なら、先に処理された方の結果の状態を見て、後の方が断られる（後が管理者による取消なら `STATE_NOT_RESERVED`）。
- 時刻は秒を切り捨てない（TIM-5）。取消は時間帯の境界を決めないので、記録の `at` は `now` のまま。

応答の `data`：process/reservations.md#create と同じ形（`id`・`device_id`・`start`・`end`・`status`）。`status` は `admin_cancelled`。画面は成功したら一覧を取り直す。

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API`（`{id}` が正の整数の形でないときも） | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `AUTH_REQUIRED`・`AUTH_REVOKED` | 共3 |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `NOT_FOUND_RESERVATION` | 2 |
| 6 | `STATE_NOT_RESERVED` | 3 |

記録（`events`。LOG-3, LOG-4）：`at = now`、`actor_kind = 'admin'`、`actor_admin_id` は操作した管理者の番号、`kind = 'reservation_status'`、`reservation_id`・`device_id`・`user_id` はその予約の値、`admin_id` は `NULL`、`detail` は `{"from": "reserved", "to": "admin_cancelled", "cause": "admin_action"}`（時刻を書き換えないので `start_at`・`end_at` は入れない。tables.md#events）。断ったときは書かない（反映した自動の変化の記録を除く）。

### `POST /api/admin/reservations/{id}/finish`（管理者による終了。MNG-3, RSV-23, TIM-4, TIM-7, LOG-3, LOG-4） {#finish}

管理者の画面の「予約の管理」で、利用中の予約の「終了」を押したときに呼ぶ。経路の表では、認証の種類は「管理者」、包むかは「包まない」。

要求：#cancel と同じ（パスの `{id}` と本文 `{}`）。終了時刻は受け取らない（MNG-3、TIM-4）。`end` が送られても無視する（process/ledger.md#request）。

処理：#cancel と同じ流れで、4 を次のようにする。

1. 自動の変化を反映する（process/rules.md#auto-transitions）。
2. store が `{id}` の予約を引く（状態を問わない。なければ `null`）。
3. `checkAdminFinish`（#cancel-and-finish）。断られたら、そのコードを返す（反映した自動の変化は残る）。
4. 予約の `status` を `admin_finished`、`end_at` を返された `end`（`nowMin`）、`cause` を `admin_action`、`released_at` を `now`（秒を切り捨てない。記録の `at` と同じ。tables.md#reservations）にする。`start_at`・`walk_in`・`device_id` は変えない。記録を書く。

決めたことと理由：

- 自動の変化を先に反映する（RSV-19, RSV-22）。終了時刻がちょうど `nowMin` の利用中は自動で終了（`finished`）になり、管理者による終了は `STATE_NOT_IN_USE` になる。結果の状態は `admin_finished` ではなく `finished` のまま。
- 直ちに解放する。状態を `admin_finished` にした時点で重なりの対象から外れ、`[nowMin, 元の終了)` は、その場で確保・予約なしの利用ができる。機器が使えなくなったときにその後の利用を止める手段は、機器の削除のほかにない（MNG-4。承知のうえの制約）。
- 長さ0を認める（TIM-7）。予約なしの利用・前倒しの利用開始と同じ分に終了させると `start_at = end_at` になる。予約状況では開始時刻を含む日に `admin_finished` として出る（process/availability.md#day-rules）。
- ほぼ同時の操作（RSV-23）では、3 の後から 4 の終わりまでに `await` がないので、包まなくても割り込まれない。同じ予約への本人の利用終了・ほかの管理者による終了が同時なら、後の方が `STATE_NOT_IN_USE`。終了時刻の延長と同時なら、先に処理された方の結果を見て、後の延長は `STATE_NOT_ACTIVE`、後の管理者による終了は延長後の予約を終える（process/reservation-begin-finish.md#finish と同じ）。
- 時刻は、TIM-4 と TIM-5 に合わせる。終了時刻は `nowMin`（TIM-4）。記録の `at` は `now`（TIM-5）。

応答の `data`：process/reservations.md#create と同じ形。`end` は `formatDateTime(nowMin)`、`status` は `admin_finished`。画面は成功したら一覧を取り直す。

返しうるコード（確かめる順）：#cancel と同じで、6 が `STATE_NOT_IN_USE`（段 3）。

記録（`events`。LOG-3, LOG-4）：#cancel と同じ形で、`detail` は `{"from": "in_use", "to": "admin_finished", "cause": "admin_action", "end_at": {"before": ミリ秒, "after": ミリ秒}}`（予定していた終了時刻を `before` に残す。process/reservation-begin-finish.md#finish と形をそろえる。data-model.md#events）。断ったときは書かない（反映した自動の変化の記録を除く）。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 予約の管理の一覧に期生も入れる | MNG-3 が挙げる項目にない。利用者は学籍番号で見分けられる（#list） |
| 予約の管理の一覧に `now` を入れる | 出す操作は状態だけで決まり、時刻によらない（#list） |
| 管理者による取消・終了のパスを機器の下に置く（`/api/admin/devices/{id}/reservations/{rid}/cancel`） | 基本設計の経路と変わる。予約の番号だけで対象が決まり、機器の番号が要らない（#cancel） |
| 管理者による取消・終了の状態の誤りに、新しいコード（`STATE_ADMIN_*` など）を使う | 利用者の操作と意味が同じで、コードが増えるだけ（#cancel-and-finish） |
| 管理者による取消・終了を、利用者の `checkCancel`・`checkFinish` に「管理者なら段 2 を飛ばす」引数を足して兼ねる | 本人の確かめの有無が引数の値しだいになり、テストで両方の組み合わせを確かめることになる。関数が短いので分けたほうが読みやすい（#cancel-and-finish） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 予約の管理（#cancel-and-finish） | MNG-3、TIM-4、TIM-7 | data-model.md#reservations、external.md#api-list |
| `GET /api/admin/devices/{id}/reservations`（#list） | MNG-3、TIM-1 | data-model.md#reservations、external.md#api-list |
| `POST /api/admin/reservations/{id}/cancel`（#cancel） | MNG-3、RSV-23、LOG-3、LOG-4 | data-model.md#reservations、external.md#api-list |
| `POST /api/admin/reservations/{id}/finish`（#finish） | MNG-3、RSV-23、TIM-4、TIM-7、LOG-3、LOG-4 | data-model.md#reservations、external.md#api-list |
| 使えなくなった機器の予約を取り消し、利用を終了させる（#cancel、#finish） | MNG-4 | external.md#admin-screens |
