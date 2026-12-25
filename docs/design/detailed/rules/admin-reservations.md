# 予約の管理の判定

関数の形と、確かめる順、自動の変化は rules.md にある。

## 予約の管理（`src/rules/admin-reservations.js`。MNG-3, TIM-4, TIM-7） {#cancel-and-finish}

操作ごとの関数だけを足す（要件ごとの関数は、機器の確かめ（rules/view.md#day の `checkDeviceActive`）と状態の確かめだけ）。

| 関数 | 引数 |
|---|---|
| `checkDeviceReservations({ device, deviceActive })` | `device`：store が番号で引いた機器の行（削除した行も含む。なければ `null`）。`deviceActive`：その機器の予約済・利用中の全件（利用者の `role`・`student_id`・`name` を付けたもの。api/admin-reservations.md#list） |
| `checkAdminCancel({ reservation })` | `reservation`：store が番号で引いた予約（状態を問わない。なければ `null`） |
| `checkAdminFinish({ reservation, nowMin })` | `reservation`：同じ |

`checkDeviceReservations`：

| 段 | 確かめること・すること | コード |
|---|---|---|
| 1 | なし（パスの `{id}` の形は共1） | ― |
| 2 | `checkDeviceActive(device)`（rules/view.md#day） | `NOT_FOUND_DEVICE` |
| ― | `deviceActive` のうち、状態が `reserved`・`in_use` のものを、開始時刻の順（同じなら番号の順）に並べる | ― |

受け付けるときは `{ ok: true, reservations }` を返す。`reservations` は引数の要素をそのまま並べた配列（rules/my-reservations.md#list-and-cancel の `checkMyReservations` と同じく、項目は選ばない）。

`checkAdminCancel`：

| 段 | 確かめること | コード |
|---|---|---|
| 1 | なし（本文は `{}`） | ― |
| 2 | `reservation` が `null` でない | `NOT_FOUND_RESERVATION` |
| 3 | `reservation.status` が `reserved` | `STATE_NOT_RESERVED` |
| 4〜8 | なし（時間帯を解放するだけ。rules/my-reservations.md#list-and-cancel の `checkCancel` と同じ） | ― |

受け付けるときは `{ ok: true }` を返す。

`checkAdminFinish`：

| 段 | 確かめること | コード |
|---|---|---|
| 1 | なし（本文は `{}`） | ― |
| 2 | `reservation` が `null` でない | `NOT_FOUND_RESERVATION` |
| 3 | `reservation.status` が `in_use` | `STATE_NOT_IN_USE` |
| 4〜8 | なし（rules/reservation-begin-finish.md#finish の `checkFinish` と同じ理由） | ― |

受け付けるときは `{ ok: true, end: nowMin }` を返す（rules.md#return-value の「ルールで決まる値」。MNG-3「終了時刻は、操作した時刻から秒を切り捨てた時刻になる」、TIM-4）。`api/` はこの `end` をそのまま `end_at` に書く（api/admin-reservations.md#finish）。

- 本人のものかを確かめない。管理者はどの利用者の予約も取り消し・終了できる（MNG-3）。段 2 は予約があるかだけを見る。
- 状態のコードは利用者の操作と同じ `STATE_NOT_RESERVED`・`STATE_NOT_IN_USE` を使う。取り消せるのは予約済だけ、終了させられるのは利用中だけで、意味がそのまま合う。2回目の取消・終了も成功として返さない（rules/my-reservations.md#list-and-cancel と同じ）。
- 猶予の中の予約済は取り消せる。猶予を過ぎた予約は反映した後には無断不使用なので、段 3 で断る（rules.md#preconditions、RSV-22）。終了時刻がちょうど `nowMin` の利用中は自動で終了になっていて、終了は `STATE_NOT_IN_USE` になる。
- 長さ0を認める（TIM-7）。同じ分に始めた利用中を終了させると `start_at = end_at` になる。段 5 を当てはめない（rules.md#check-order の注）。
- 削除した機器の予約は考えない。予約済・利用中の予約の機器は必ず削除されていない（rules/my-reservations.md#list-and-cancel）。取消・終了では機器を確かめない。
- 予約は番号だけで指す。一覧（`checkDeviceReservations`）は機器ごとだが、取消・終了は機器の番号を受け取らない（screens-and-api.md#api-list の経路）。
- 一覧は機器の存在を段 2 で確かめる。削除した機器は `NOT_FOUND_DEVICE`（rules/view.md#day の予約状況と同じ）。画面は機器の一覧を読み直す。

テストの観点（ルールの層）。時刻は例として `nowMin` = 10:00：

| ID | 受け付ける | 断る |
|---|---|---|
| MNG-3（`checkDeviceReservations`） | 予約済・利用中（予約なしの利用で始めたものを含む）を開始時刻の順に返す。同じ開始時刻なら番号の順。異なる利用者の予約を合わせて返す。`deviceActive` が空なら空の配列。取消・無断不使用・終了などが混ざっていても落とす | `device` が `null`、削除した機器（`NOT_FOUND_DEVICE`） |
| MNG-3（`checkAdminCancel`） | 予約済（どの利用者のものでも）。開始時刻を過ぎた予約済（猶予の中） | `null`（`NOT_FOUND_RESERVATION`）。利用中・取消・無断不使用・終了・管理者による取消・管理者による終了（`STATE_NOT_RESERVED`） |
| MNG-3, TIM-4（`checkAdminFinish`） | 利用中 [9:00, 11:00) → `end` は 10:00。予約なしの利用で始めたもの（`walk_in = 1`）も同じ | `null`（`NOT_FOUND_RESERVATION`）。予約済・取消・無断不使用・終了・管理者による取消・管理者による終了（`STATE_NOT_IN_USE`） |
| TIM-7（`checkAdminFinish`） | 利用中 [10:00, 11:00)（同じ分に始めた）→ `end` は 10:00（長さ0） | ― |
