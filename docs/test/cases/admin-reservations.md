# テストケース：予約の管理

## 位置づけ {#position}

process/admin-reservations.md#processing の処理を確かめるケースを並べる。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。自動テストは `test/rules/admin-reservations.test.js`、`test/ledger/admin-reservations.test.js` にある。

## テストケース {#cases}

### 部品とルールの層 {#rule-cases}

process/admin-reservations.md#cancel-and-finish のケース。

時刻は例として `nowMin` = 10:00とする。

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-AR-R01 | MNG-3（`checkDeviceReservations`） | 予約済・利用中（予約なしの利用で始めたものを含む）を開始時刻の順に返す。同じ開始時刻なら番号の順。異なる利用者の予約を合わせて返す。`deviceActive` が空なら空の配列。取消・無断不使用・終了などが混ざっていても落とす | `device` が `null`、削除した機器（`NOT_FOUND_DEVICE`） |
| TC-AR-R02 | MNG-3（`checkAdminCancel`） | 予約済（どの利用者のものでも）。開始時刻を過ぎた予約済（猶予の中） | `null`（`NOT_FOUND_RESERVATION`）。利用中・取消・無断不使用・終了・管理者による取消・管理者による終了（`STATE_NOT_RESERVED`） |
| TC-AR-R03 | MNG-3, TIM-4（`checkAdminFinish`） | 利用中 [9:00, 11:00) → `end` は 10:00。予約なしの利用で始めたもの（`walk_in = 1`）も同じ | `null`（`NOT_FOUND_RESERVATION`）。予約済・取消・無断不使用・終了・管理者による取消・管理者による終了（`STATE_NOT_IN_USE`） |
| TC-AR-R04 | TIM-7（`checkAdminFinish`） | 利用中 [10:00, 11:00)（同じ分に始めた）→ `end` は 10:00（長さ0） | ― |

### 台帳の層 {#ledger-cases}

時計は例として 10:00:30（`nowMin` = 10:00）、猶予は初期値（15分）。

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-AR-L01 | MNG-3 | 機器 A に、生徒の予約済・教員の予約済・予約なしの利用の利用中があり、機器 B にも予約済があるとき、A の一覧は A の3件だけを開始時刻の順に返す。取消・無断不使用・終了・管理者による取消・管理者による終了の予約は出ない。予約がなければ `reservations` は空の配列 |
| TC-AR-L02 | MNG-3 | 一覧の1つが `id`・`start`・`end`・`status`・`role`・`student_id`・`name` だけで、`student_id` はそろえた値、`name` は名前を置き換えた後の現在の値 |
| TC-AR-L03 | MNG-3 | 削除した機器、ない番号の一覧は `NOT_FOUND_DEVICE`（404） |
| TC-AR-L04 | MNG-3 | 予約済を管理者が取り消すと、`status` が `admin_cancelled`・`cause` が `admin_action`、`start_at`・`end_at` は変わらず、応答の `status` が `admin_cancelled`。`reservation_status` が1行でき、`detail` が `{"from":"reserved","to":"admin_cancelled","cause":"admin_action"}` |
| TC-AR-L05 | MNG-3 | 取り消した直後に、同じ機器の同じ時間帯を別の人が確保できる。取り消された人の件数（RSV-4）から外れる |
| TC-AR-L06 | MNG-3 | 開始時刻を過ぎて猶予の中の予約済は取り消せる。開始時刻＋猶予がちょうど `nowMin` の予約済は無断不使用になり（記録は自動）、取消は `STATE_NOT_RESERVED`（409） |
| TC-AR-L07 | MNG-3 | 利用中・2回目の管理者による取消・本人が取り消した予約の取消は `STATE_NOT_RESERVED` で、表と `events` が変わらない。ない番号は `NOT_FOUND_RESERVATION`（404） |
| TC-AR-L08 | MNG-3, TIM-4 | 利用中 [9:00, 11:00) を管理者が終了させると、`status` が `admin_finished`・`cause` が `admin_action`・`end_at` が 10:00、応答の `end` が `formatDateTime(nowMin)`。`reservation_status` の `detail` が `{"from":"in_use","to":"admin_finished","cause":"admin_action","end_at":{"before":11:00 のミリ秒,"after":10:00 のミリ秒}}` |
| TC-AR-L09 | MNG-3 | 終了させた直後に、同じ機器の [10:00, 11:00) を別の人が確保・予約なしの利用で使える。その日の予約状況に `admin_finished` として出る |
| TC-AR-L10 | MNG-3, RSV-22 | 終了時刻がちょうど 10:00 の利用中は自動で終了になり（`status` は `finished`、記録は `actor_kind = 'auto'`）、管理者による終了は `STATE_NOT_IN_USE`（409） |
| TC-AR-L11 | TIM-7 | 時計 10:00:10 に予約なしの利用を始め、10:00:50 に管理者が終了させると `start_at = end_at` = 10:00 で成功する |
| TC-AR-L12 | MNG-3 | 予約済・2回目の管理者による終了は `STATE_NOT_IN_USE`。ない番号は `NOT_FOUND_RESERVATION` |
| TC-AR-L13 | LOG-4 | 取消・終了の記録に `actor_kind = 'admin'` と、操作した管理者の番号の `actor_admin_id` が入り、`at` は秒を切り捨てていない時刻 |
| TC-AR-L14 | RSV-23 | 同じ予約への管理者による取消と本人の利用開始を同時に送ると、1つが成功し、もう1つが `STATE_NOT_RESERVED`。管理者による終了と本人の利用終了を同時に送ると、1つが `STATE_NOT_IN_USE`。記録の `reservation_status` はそれぞれ1行 |
| TC-AR-L15 | RSV-21 | 一覧・取消・終了とも、段 2 以降で断っても、反映した自動の変化が残る |
| TC-AR-L16 | ADM-1 | 3つの API とも、利用者の Cookie だけでは `AUTH_REQUIRED`。管理者の証明を解いた後は `AUTH_REVOKED` |
| TC-AR-L17 | API | 取消・終了で `Origin` がないと `AUTH_ORIGIN`、本文が壊れていると `INPUT_BODY`。一覧（`GET`）は `Origin` を確かめない。`{id}` が `0`・`01`・`abc` なら `NOT_FOUND_API`。終了の本文に `end` を入れても無視される |
| TC-AR-L18 | MNG-3 | 一覧の SQL を `EXPLAIN QUERY PLAN` で見ると `reservations_device_status` を使う（tables.md#indexes） |

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| ADM-1 | TC-AR-L16 |
| TIM-4 | TC-AR-R03、TC-AR-L08 |
| TIM-7 | TC-AR-R04、TC-AR-L11 |
| RSV-21 | TC-AR-L15 |
| RSV-22 | TC-AR-L10 |
| RSV-23 | TC-AR-L14 |
| MNG-3 | TC-AR-R01、TC-AR-R02、TC-AR-R03、TC-AR-L01、TC-AR-L02、TC-AR-L03、TC-AR-L04、TC-AR-L05、TC-AR-L06、TC-AR-L07、TC-AR-L08、TC-AR-L09、TC-AR-L10、TC-AR-L12、TC-AR-L18 |
| LOG-4 | TC-AR-L13 |
