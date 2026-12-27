# テストケース：自分の予約と取消

## 位置づけ {#position}

process/my-reservations.md#processing の処理を確かめるケースを並べる。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。自動テストは `test/rules/reservations.test.js`、`test/rules/view.test.js`、`test/ledger/my-reservations.test.js` にある。

## テストケース {#cases}

### 部品とルールの層 {#rule-cases}

process/my-reservations.md#list-and-cancel のケース。

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-MY-R01 | RSV-7（`checkMyReservations`） | 予約済・利用中（予約なしの利用で始めたものを含む）を開始時刻の順に返す。同じ開始時刻なら番号の順。別の機器の予約も合わせて返す。`userActive` が空なら空の配列。取消・無断不使用・終了などが混ざっていても落とす | `user` が `null`（`NOT_FOUND_USER`） |
| TC-MY-R02 | VIW-6（`checkMyReservations` の `released`） | 5つの終わりの状態（予約なしの利用で始めたものを含む）を `released_at` の新しい順に返す。同じ `released_at` なら番号の大きい順。`released_at` がちょうど `since` のものを返す（境界を含む）。秒を含む `released_at`（操作によるもの）と分の倍数のもの（自動の変化）が混ざっていても時刻の順。`released` が空なら空の配列 | `released_at` が `since` の1ミリ秒前のもの、`null` のもの、予約済・利用中のもの（store の誤りで混ざったとき）を落とす |
| TC-MY-R03 | RSV-8（`checkCancel`） | 本人の予約済。開始時刻を過ぎた予約済（猶予の中） | `user` が `null`（`NOT_FOUND_USER`）。`reservation` が `null`、他の利用者の予約（`NOT_FOUND_RESERVATION`）。本人の利用中・取消・無断不使用・終了・管理者による取消・管理者による終了（`STATE_NOT_RESERVED`） |
| TC-MY-R04 | RSV-27（`checkCancel` の順） | ― | `user` が `null` で予約も `null` → `NOT_FOUND_USER`。他の利用者の取消済みの予約 → `NOT_FOUND_RESERVATION`（`STATE_` にならない） |

process/my-reservations.md#remaining-and-released のケース。

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-MY-R05 | VIW-7（`deadlineAt`） | 予約済 [10:00, 11:00) は 10:15（猶予 15分）。予約済 [10:00, 10:05) は 10:05。利用中 [9:00, 11:00) は 11:00。開始前の予約済 [13:00, 14:00) は 13:15。取消の予約で例外を投げる |
| TC-MY-R06 | VIW-6（`releasedRange`） | 初期データだけなら `days` は 7、`since` は `nowMin − 7 × 86400000`。`released_days` を 1 に変えた履歴（`effective_at` が `nowMin` ちょうど）なら `days` は 1（「以下」で引く） |

### 台帳の層 {#ledger-cases}

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-MY-L01 | RSV-7 | 予約済2件（別の機器）と予約なしの利用の利用中1件がある利用者で呼ぶと、3件が開始時刻の順で出る。取消・無断不使用・終了・管理者による取消・管理者による終了の予約、他の利用者の予約は出ない。予約がなければ `reservations` は空の配列 |
| TC-MY-L02 | RSV-7 | `now` が `formatDateTime(nowMin)`。`reservations` の1つの項目が `id`・`device_id`・`device_name`・`start`・`end`・`status`・`deadline` だけで、学籍番号・名前を含まない |
| TC-MY-L03 | VIW-7 | 時計が 10:00:30.123 のとき、`now_ms` がその値そのもの（切り捨てない数値）で、`now` は `…T10:00`。`deadline` は、予約済 [9:55, 11:00) が `…T10:10`、予約済 [9:58, 10:05) が `…T10:05`、開始前の予約済 [13:00, 14:00) が `…T13:15`、利用中 [9:00, 11:00) が `…T11:00`。猶予を変えた後も、開始時刻の時点の猶予で求める（RSV-26） |
| TC-MY-L04 | VIW-7, RSV-21 | `deadline` が `…T10:10` の予約済は、時計を 10:10:00 にして呼ぶと `reservations` から消え、`released` に `no_show`・`released_at` が `…T10:10` で出る |
| TC-MY-L05 | VIW-6 | `released` に、取消・無断不使用・終了・管理者による取消・管理者による終了（予約なしの利用で始めたものを含む）が `released_at` の新しい順で出る。同じ `released_at`（機器の削除で同時に取り消された2件）なら番号の大きい順。他の利用者の予約、予約済・利用中は出ない。予約がなければ空の配列 |
| TC-MY-L06 | VIW-6 | `released_days` が 7 のとき、`released_at` が `nowMin − 7日` ちょうどの予約は出て、その1ミリ秒前のものは出ない。`released_days` を 1 に変えると、次の要求から `released_days` が 1 で、1日より前に解かれた予約が出ない |
| TC-MY-L07 | VIW-6, LOG-3 | `released` の `cause` は、管理者による取消が `admin_action`、機器の削除が `device_deleted`、管理者による終了が `admin_action`、ほかは `null`。削除した機器の予約の `device_name` は削除の時点の名前。1つの項目が `id`・`device_id`・`device_name`・`start`・`end`・`status`・`cause`・`released_at` だけ |
| TC-MY-L08 | VIW-6 | `released_at` が経路ごとに正しい（tables.md#reservations）：自動の無断不使用と自動の終了はルール上の時刻（分の倍数）、取消・利用終了・管理者による取消・管理者による終了・機器の削除は秒を含む操作の時刻で、どれも記録の `at` と同じ値。利用開始・時間帯の変更では `NULL` のまま |
| TC-MY-L09 | VIW-6 | 確保を解かれた自分の予約の SQL を `EXPLAIN QUERY PLAN` で見ると `reservations_user_released` を使う（tables.md#indexes） |
| TC-MY-L10 | MNG-1 | 機器の名前を変えた後の一覧では、`device_name` が新しい名前 |
| TC-MY-L11 | RSV-21 | 開始時刻＋猶予を過ぎた予約済、終了時刻を過ぎた利用中は一覧に出ず、それぞれ無断不使用・終了になっている（記録は自動・ルール上の時刻）。段 1 で断ったときは変わらない |
| TC-MY-L12 | RSV-8 | 本人の予約済を取り消すと `status` が `cancelled`（`cause` は `NULL`、`start_at`・`end_at` は変わらない）になり、応答の `status` が `cancelled`。`reservation_status` が1行でき、`detail` が `{"from":"reserved","to":"cancelled"}`、`actor_kind = 'user'`、`at` は秒を切り捨てていない時刻 |
| TC-MY-L13 | RSV-8 | 取り消した直後に、同じ人が同じ機器の同じ時間帯を確保できる（解放）。件数の上限に達していた人が、1件取り消すと確保できる |
| TC-MY-L14 | RSV-8 | 開始時刻を過ぎて猶予の中の予約済は取り消せる。開始時刻＋猶予がちょうど `nowMin` の予約済は無断不使用になり（記録は自動）、取消は `STATE_NOT_RESERVED`（409） |
| TC-MY-L15 | RSV-8 | 2回目の取消、利用中（予約なしの利用で始めたものを含む）の取消は `STATE_NOT_RESERVED` で、表と `events` が変わらない |
| TC-MY-L16 | RSV-8 | 他の利用者の予約（予約済でも取消済みでも）、ない番号は `NOT_FOUND_RESERVATION`（404）で、表が変わらない |
| TC-MY-L17 | USR-4 | 識別の組の利用者がいなければ、一覧・取消とも `NOT_FOUND_USER` |
| TC-MY-L18 | RSV-23 | 同じ予約への取消を2つ同時に送ると、1つが成功し、もう1つが `STATE_NOT_RESERVED`。記録の `reservation_status` は1行 |
| TC-MY-L19 | USR-2 | 一覧・取消とも、Cookie がないと `AUTH_REQUIRED`、`Origin` がないと `AUTH_ORIGIN`。管理者の Cookie だけでも `AUTH_REQUIRED`（ADM-1） |
| TC-MY-L20 | API | 取消の `{id}` が `0`・`01`・`abc` なら `NOT_FOUND_API`。証明が有効で本文に `role` がないと `INPUT_BODY` |
| TC-MY-L21 | RSV-7 | 自分の予約の SQL を `EXPLAIN QUERY PLAN` で見ると `reservations_user_status` を使う（tables.md#indexes） |

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| USR-2 | TC-MY-L19 |
| USR-4 | TC-MY-L17 |
| RSV-7 | TC-MY-R01、TC-MY-L01、TC-MY-L02、TC-MY-L21 |
| RSV-8 | TC-MY-R03、TC-MY-L12、TC-MY-L13、TC-MY-L14、TC-MY-L15、TC-MY-L16 |
| RSV-21 | TC-MY-L04、TC-MY-L11 |
| RSV-23 | TC-MY-L18 |
| RSV-27 | TC-MY-R04 |
| VIW-6 | TC-MY-R02、TC-MY-R06、TC-MY-L05、TC-MY-L06、TC-MY-L07、TC-MY-L08、TC-MY-L09 |
| VIW-7 | TC-MY-R05、TC-MY-L03、TC-MY-L04 |
| MNG-1 | TC-MY-L10 |
| LOG-3 | TC-MY-L07 |
