# テストケース：予約の確保

## 位置づけ {#position}

process/reservations.md#processing の処理を確かめるケースを並べる。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。自動テストは `test/rules/reservations.test.js`、`test/ledger/reservations.test.js` にある。

## テストケース {#cases}

### 部品とルールの層 {#rule-cases}

process/reservations.md#create-rules のケース。

時刻は例として `nowMin` = 10:00、上限は初期値（3件、1440分）とする。

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-RV-R01 | TIM-6（`checkStartNotPast`・`checkEndNotPast`） | 開始 10:00（ちょうど `nowMin`）。終了 10:01 | 開始 9:59。終了 10:00（ちょうど `nowMin`）。どちらも `RULE_PAST` |
| TC-RV-R02 | TIM-7, RSV-5（`checkTimeOrder`） | 終了が開始の1分後 | 終了 = 開始、終了 < 開始（`RULE_TIME_ORDER`） |
| TC-RV-R03 | RSV-6（`checkLength`） | 1440分ちょうど | 1441分（`RULE_LENGTH`）。上限を 60 に変えた履歴（`effective_at` が `nowMin` ちょうど）では61分を断る（RSV-26 と同じく「以下」で引く） |
| TC-RV-R04 | RSV-4（`checkCount`） | 予約済・利用中が2件。予約なしの利用で始めた利用中が3件あっても0件と数える。取消・無断不使用・終了などは数えない。別の機器の予約も合わせて数える | 予約済・利用中が3件（`RULE_COUNT`）。上限を 1 に変えた履歴では1件で断る |
| TC-RV-R05 | RSV-3（`checkOverlap`） | 既存 [10:00, 11:00) に対して [11:00, 12:00)、[9:00, 10:00)。既存が取消・無断不使用・終了・管理者による取消・管理者による終了なら同じ時間帯でも受け付ける。`excludeId` の予約は除く | [10:59, 11:30)、[9:00, 10:01)、[10:15, 10:45)（含まれる）、[9:00, 12:00)（含む）、同じ時間帯。既存が利用中でも断る。どれも `RULE_OVERLAP` |
| TC-RV-R06 | TIM-8（`checkReserve`） | 深夜 [2:00, 3:00)、休日（日曜日）の時間帯。開室時間で断る段はない | ― |
| TC-RV-R07 | RSV-2（`checkReserve`） | すべての段を通る入力 | `user` が `null`（`NOT_FOUND_USER`）。`device` が `null`・削除済み（`NOT_FOUND_DEVICE`） |
| TC-RV-R08 | RSV-27（`checkReserve` の順） | ― | `user` が `null` で機器も削除済み → `NOT_FOUND_USER`。過去かつ長さ超え → `RULE_PAST`。終了 = 開始かつ件数超え → `RULE_TIME_ORDER`。長さ超えかつ件数超え → `RULE_LENGTH`。件数超えかつ重なり → `RULE_COUNT`。機器が削除済みかつ過去 → `NOT_FOUND_DEVICE` |

### 台帳の層 {#ledger-cases}

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-RV-L01 | RSV-2, RSV-5 | 確保すると `reservations` に1行でき（`reserved`、`walk_in = 0`、`start_at`・`end_at` は日本時間の入力をミリ秒に直した値、`created_at` は秒を切り捨てていない時刻）、応答の `data` がその値になる。`reservation_created` が1行でき、`detail` が `start_at`・`end_at` |
| TC-RV-L02 | RSV-3 | 同じ機器の [10:00, 11:00) の後に [10:30, 11:30) は `RULE_OVERLAP`（409）で、行が増えない。[11:00, 12:00) は成功（TIM-2）。同じ人でも断る。別の機器なら同じ人の同じ時間帯も成功 |
| TC-RV-L03 | RSV-4 | 上限（3件）まで成功し、4件目は `RULE_COUNT`。予約なしの利用で始めた利用中の行（テストが表に入れる）は数えない。1件を取消の状態にすると（テストが書き換える）また確保できる |
| TC-RV-L04 | RSV-6 | 1440分は成功、1441分は `RULE_LENGTH`。数値の履歴に `max_length_minutes = 60` の行（`effective_at` が `nowMin`）を入れると61分を断る |
| TC-RV-L05 | TIM-6 | 開始がちょうど `nowMin`（時計は 10:00:30、開始 10:00）は成功。開始が1分前、終了がちょうど `nowMin` は `RULE_PAST` |
| TC-RV-L06 | TIM-7 | 終了 = 開始は `RULE_TIME_ORDER` |
| TC-RV-L07 | TIM-3 | `start` に秒がある、`2026-02-30T10:00` などは `INPUT_TIME`（400）。`start` が数値なら `INPUT_BODY`。`device_id` が `"1"`・1.5・0 なら `INPUT_BODY` |
| TC-RV-L08 | USR-4 | 識別の組の利用者がいなければ `NOT_FOUND_USER`（404）（cases/users.md#ledger-cases から回したもの）。全角の学籍番号でも、そろえて同じ利用者を引く |
| TC-RV-L09 | MNG-1 | ない機器・削除した機器への確保は `NOT_FOUND_DEVICE`（404） |
| TC-RV-L10 | RSV-23 | 同じ機器の重なる時間帯を2つ同時に送ると、1つが成功し、もう1つが `RULE_OVERLAP`。上限 − 1 件の利用者が別の機器を2つ同時に送ると、1つが成功し、もう1つが `RULE_COUNT` |
| TC-RV-L11 | RSV-22 | 終了時刻がちょうど `nowMin` の利用中の予約がある機器で、その時刻から始まる確保が成功し、先の予約は終了（記録は自動・終了時刻）。開始時刻＋猶予がちょうど `nowMin` の予約済は無断不使用になり、件数に数えず、その時間帯も確保できる |
| TC-RV-L12 | RSV-21 | 段 2 以降で断った確保と予約状況でも、反映した自動の変化が残る。段 1 で断ったときは変わらない |
| TC-RV-L13 | VIW-1 | 予約状況に、予約済・利用中・終了・管理者による終了が開始時刻の順で出て、取消・無断不使用・管理者による取消は出ない。終了は利用した時間帯の終わりで出る。日をまたぐ予約は両方の日に出る。長さ0の終了は開始時刻を含む日にだけ出る。0:00 に終わる予約は次の日に出ない |
| TC-RV-L14 | VIW-2 | 予約状況の応答の本文（JSON の文字列）に、どの利用者の学籍番号も含まれない。`name`・`cohort` は現在の値（`POST /api/me/change` で置き換えた後は新しい名前） |
| TC-RV-L15 | VIW-2, USR-11 | 予約状況の `intro` が、その利用者の現在の自己紹介（改行を含む本文はそのまま LF で）。持たない利用者は `null`。`POST /api/me/intro` で削除した後は `null`、管理者が消した後も `null` |
| TC-RV-L16 | VIW-1 | `now` が `formatDateTime(nowMin)`。`date` がない、`2026-11-31` なら `INPUT_DATE`（400）。ない機器・削除した機器は `NOT_FOUND_DEVICE` |
| TC-RV-L17 | VIW-1 | 予約状況の SQL を `EXPLAIN QUERY PLAN` で見ると `reservations_device_end` を使う（tables.md#indexes） |
| TC-RV-L18 | USR-2 | 予約状況・確保は、Cookie がないと `AUTH_REQUIRED`。管理者の Cookie だけでも `AUTH_REQUIRED`（ADM-1）。確保で `Origin` がないと `AUTH_ORIGIN`。予約状況（`GET`）は `Origin` を確かめない |
| TC-RV-L19 | API | 確保で本文が壊れていて Cookie もないと `AUTH_REQUIRED`（認証が先） |

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| USR-2 | TC-RV-L18 |
| USR-4 | TC-RV-L08 |
| USR-11 | TC-RV-L15 |
| TIM-3 | TC-RV-L07 |
| TIM-6 | TC-RV-R01、TC-RV-L05 |
| TIM-7 | TC-RV-R02、TC-RV-L06 |
| TIM-8 | TC-RV-R06 |
| RSV-2 | TC-RV-R07、TC-RV-L01 |
| RSV-3 | TC-RV-R05、TC-RV-L02 |
| RSV-4 | TC-RV-R04、TC-RV-L03 |
| RSV-5 | TC-RV-R02、TC-RV-L01 |
| RSV-6 | TC-RV-R03、TC-RV-L04 |
| RSV-21 | TC-RV-L12 |
| RSV-22 | TC-RV-L11 |
| RSV-23 | TC-RV-L10 |
| RSV-27 | TC-RV-R08 |
| VIW-1 | TC-RV-L13、TC-RV-L16、TC-RV-L17 |
| VIW-2 | TC-RV-L14、TC-RV-L15 |
| MNG-1 | TC-RV-L09 |
