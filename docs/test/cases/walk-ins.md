# テストケース：予約なしの利用

## 位置づけ {#position}

process/walk-ins.md#processing の処理を確かめるケースを並べる。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。自動テストは `test/rules/reservations.test.js`、`test/ledger/walk-ins.test.js` にある。

## テストケース {#cases}

### 部品とルールの層 {#rule-cases}

process/walk-ins.md#create-rules のケース。

時刻は例として `nowMin` = 10:00、長さの上限は初期値（1440分）とする。

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-WK-R01 | RSV-20（`checkVacant`） | 予約がない。既存 [9:00, 10:00)（ちょうど `nowMin` に終わる）、[10:01, 11:00)。既存 [9:00, 11:00) が取消・無断不使用・終了・管理者による取消・管理者による終了 | 既存 [9:00, 11:00) が利用中、予約済。既存 [10:00, 11:00)（ちょうど `nowMin` に始まる）。どれも `RULE_DEVICE_BUSY` |
| TC-WK-R02 | RSV-17（`checkWalkIn`） | すべての段を通る入力で `start` が `nowMin`。終了 10:01 | `user` が `null`（`NOT_FOUND_USER`）。`device` が `null`・削除済み（`NOT_FOUND_DEVICE`） |
| TC-WK-R03 | TIM-6（`checkWalkIn`） | 終了 10:01 | 終了 10:00（ちょうど `nowMin`）、9:59。どちらも `RULE_PAST`（`RULE_TIME_ORDER` にならない） |
| TC-WK-R04 | RSV-6（`checkWalkIn`） | 終了が翌日 10:00（1440分） | 翌日 10:01（`RULE_LENGTH`） |
| TC-WK-R05 | RSV-3（`checkWalkIn`） | 既存の予約済 [10:30, 11:00) に対して終了 10:30 | 同じ既存に対して終了 10:31（`RULE_OVERLAP`）。自分の予約でも断る |
| TC-WK-R06 | RSV-17（件数） | 予約済・利用中が上限（3件）ある利用者でも受け付ける | ― |
| TC-WK-R07 | RSV-27（`checkWalkIn` の順） | ― | `user` が `null` で機器も削除済み → `NOT_FOUND_USER`。過去かつ空いていない → `RULE_PAST`。長さ超えかつ空いていない → `RULE_LENGTH`。空いていないかつ後の予約とも重なる → `RULE_DEVICE_BUSY` |

### 台帳の層 {#ledger-cases}

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-WK-L01 | RSV-17 | 時計が 10:00:30 のとき、`reservations` に1行でき（`in_use`、`walk_in = 1`、`start_at` は 10:00、`end_at` は入力をミリ秒に直した値、`created_at` は秒を切り捨てていない時刻）、応答の `data` の `start` が `…T10:00`。`walk_in_started` が1行でき、`detail` が `start_at`・`end_at`。`reservation_status` は書かれない。本文に `start` を入れても無視される |
| TC-WK-L02 | RSV-17（件数） | 予約済が上限（3件）ある利用者でも成功する。その後の確保も、予約なしの利用の行を数えずに判定される（cases/reservations.md#ledger-cases の RSV-4 と合わせて） |
| TC-WK-L03 | RSV-20 | 現在時刻を含む利用中・予約済（猶予の間）がある機器は `RULE_DEVICE_BUSY`（409）で、行が増えない。自分の予約でも断る |
| TC-WK-L04 | RSV-3 | 10:30 に始まる予約済がある機器で、終了 10:30 は成功、10:31 は `RULE_OVERLAP` |
| TC-WK-L05 | RSV-6 | 1440分は成功、1441分は `RULE_LENGTH` |
| TC-WK-L06 | TIM-6 | 終了がちょうど `nowMin` は `RULE_PAST`（`RULE_TIME_ORDER` ではない） |
| TC-WK-L07 | TIM-3 | `end` に秒がある、ありえない日時は `INPUT_TIME`。`end` がない・数値なら `INPUT_BODY`。`device_id` が `"1"`・1.5・0 なら `INPUT_BODY` |
| TC-WK-L08 | USR-4 | 識別の組の利用者がいなければ `NOT_FOUND_USER` |
| TC-WK-L09 | MNG-1 | ない機器・削除した機器は `NOT_FOUND_DEVICE` |
| TC-WK-L10 | RSV-23 | 同じ機器に2つ同時に送ると、1つが成功し、もう1つが `RULE_DEVICE_BUSY` |
| TC-WK-L11 | RSV-22 | 終了時刻がちょうど `nowMin` の利用中がある機器、猶予の終わりがちょうど `nowMin` の予約済がある機器で成功し、先の予約はそれぞれ終了・無断不使用（記録は自動・ルール上の時刻） |
| TC-WK-L12 | RSV-21 | 段 2 以降で断っても、反映した自動の変化が残る。段 1 で断ったときは変わらない |
| TC-WK-L13 | VIW-1 | 予約なしの利用が予約状況に利用中として出る |
| TC-WK-L14 | USR-2 | Cookie がないと `AUTH_REQUIRED`。`Origin` がないと `AUTH_ORIGIN` |

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| USR-2 | TC-WK-L14 |
| USR-4 | TC-WK-L08 |
| TIM-3 | TC-WK-L07 |
| TIM-6 | TC-WK-R03、TC-WK-L06 |
| RSV-3 | TC-WK-R05、TC-WK-L04 |
| RSV-6 | TC-WK-R04、TC-WK-L05 |
| RSV-17 | TC-WK-R02、TC-WK-R06、TC-WK-L01、TC-WK-L02 |
| RSV-20 | TC-WK-R01、TC-WK-L03 |
| RSV-21 | TC-WK-L12 |
| RSV-22 | TC-WK-L11 |
| RSV-23 | TC-WK-L10 |
| RSV-27 | TC-WK-R07 |
| VIW-1 | TC-WK-L13 |
| MNG-1 | TC-WK-L09 |
