# テストケース：時間帯の変更

## 位置づけ {#position}

process/reservation-change.md#processing の処理を確かめるケースを並べる。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。自動テストは `test/rules/reservations.test.js`、`test/ledger/reservation-change.test.js` にある。

## テストケース {#cases}

### 部品とルールの層 {#rule-cases}

process/reservation-change.md#change-rules のケース。

時刻は例として `nowMin` = 10:00、長さの上限は初期値（1440分）とする。

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-RC-R01 | RSV-11（`checkStartNotPassed`） | 変更前の開始 10:01 | 変更前の開始 10:00（ちょうど `nowMin`）、9:59。どちらも `RULE_START_PASSED` |
| TC-RC-R02 | RSV-12（`checkChangeLength`） | 新しい長さが1440分ちょうど。上限を 60 に変えた履歴で、変更前 120分 → 変更後 120分（ずらす）・90分。変更前 30分 → 変更後 60分 | 上限 60 で、変更前 30分 → 変更後 61分。変更前 120分 → 変更後 121分。どちらも `RULE_LENGTH` |
| TC-RC-R03 | RSV-9（`checkChange`、予約済） | 予約済 [11:00, 12:00) を [13:00, 14:00)、[10:00, 11:00)（開始がちょうど `nowMin`）、[11:00, 12:30)、[11:30, 12:00) に。戻り値は `change`。両方とも今と同じなら `unchanged` | `user` が `null`（`NOT_FOUND_USER`）。`r` が `null`、他の利用者の予約（`NOT_FOUND_RESERVATION`） |
| TC-RC-R04 | RSV-9（状態） | 予約済、利用中 | 取消・無断不使用・終了・管理者による取消・管理者による終了（`STATE_NOT_ACTIVE`） |
| TC-RC-R05 | RSV-10（`checkChange`、利用中） | 利用中 [9:00, 11:00) の終了を 12:00（延長）、10:01（短縮）に。予約なしの利用で始めたもの（`walk_in = 1`）でも同じ | 開始を 9:30 に（`RULE_START_PASSED`）。終了を 10:00（ちょうど `nowMin`）に（`RULE_PAST`） |
| TC-RC-R06 | RSV-11（猶予の中の予約済） | 予約済 [9:55, 11:00) の終了を 11:30 に（開始は今と同じ） | 開始を 10:05 に（`RULE_START_PASSED`。新しい開始が未来でも断る） |
| TC-RC-R07 | TIM-6（`checkChange`） | 開始を `nowMin` ちょうどに。終了を 10:01 に | 予約済 [11:00, 12:00) の開始を 9:59 に、終了を 10:00 に（どちらも `RULE_PAST`） |
| TC-RC-R08 | TIM-7（`checkChange`） | 開始だけを終了の1分前に | 予約済 [11:00, 12:00) の開始だけを 12:00 に、12:30 に（変えない終了と合わせて `RULE_TIME_ORDER`） |
| TC-RC-R09 | RSV-12（件数） | 予約済・利用中が上限（3件）ある利用者の予約の変更も受け付ける | ― |
| TC-RC-R10 | RSV-3（`checkChange`） | 既存 [12:00, 13:00) に対して [11:00, 12:00) を [11:00, 12:00) のまま・[11:30, 12:00) に。自分自身との重なりは数えない（[11:00, 12:00) → [10:30, 11:30) で、元の自分と重なっても受け付ける） | 同じ既存に対して [11:00, 12:01) に（`RULE_OVERLAP`）。既存が自分の別の予約でも断る。利用中の延長が後の予約と重なるときも断る |
| TC-RC-R11 | RSV-27（`checkChange` の順） | ― | `user` が `null` で予約も `null` → `NOT_FOUND_USER`。他の利用者の取消済みの予約 → `NOT_FOUND_RESERVATION`。本人の取消済みの予約で新しい開始も過去 → `STATE_NOT_ACTIVE`。利用中で開始も過去に → `RULE_START_PASSED`（`RULE_PAST` にならない）。過去かつ長さ超え → `RULE_PAST`。終了 ≤ 開始かつ重なり → `RULE_TIME_ORDER`。長さ超えかつ重なり → `RULE_LENGTH` |

### 台帳の層 {#ledger-cases}

時計は例として 10:00:30（`nowMin` = 10:00）。

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-RC-L01 | RSV-9 | 本人の予約済 [11:00, 12:00) を [13:00, 14:30) にすると、`start_at`・`end_at` が変わり、`status`・`walk_in`・`device_id` は変わらない。応答の `data` が変更後の値。`reservation_time_changed` が1行でき、`detail` の `before`・`after` が前後の `start_at`・`end_at`、`actor_kind = 'user'`、`at` は秒を切り捨てていない時刻。`reservation_status` は書かれない |
| TC-RC-L02 | RSV-9 | 終了だけを変えても `detail` の `before`・`after` に両方の時刻が入る。両方とも今と同じ値を送ると成功し、表と `events` が変わらない。本文に別の `device_id` を入れても機器は変わらない |
| TC-RC-L03 | RSV-10 | 利用中（予約なしの利用で始めたものを含む）の終了を延長・短縮できる。開始を変えようとすると `RULE_START_PASSED`（409）で、表が変わらない |
| TC-RC-L04 | RSV-11 | 開始時刻を過ぎて猶予の中の予約済は、終了だけ変えられ、開始を変えようとすると `RULE_START_PASSED`。開始がちょうど 10:00 の予約済の開始の変更も `RULE_START_PASSED` |
| TC-RC-L05 | TIM-6 | 開始をちょうど `nowMin` にする変更は成功。開始を1分前、終了をちょうど `nowMin` にすると `RULE_PAST` |
| TC-RC-L06 | TIM-7 | 開始だけを今の終了と同じ時刻にずらすと `RULE_TIME_ORDER` |
| TC-RC-L07 | RSV-12 | 数値の履歴に `max_length_minutes = 60` の行（`effective_at` が `nowMin`）を入れると、120分の予約済の時間帯をずらす・短くするのは成功し、121分にすると `RULE_LENGTH`。30分の予約を61分にすると `RULE_LENGTH`、60分は成功 |
| TC-RC-L08 | RSV-12 | 予約済・利用中が上限（3件）ある利用者の変更も成功する。予約なしの利用で始めたものの終了を延ばした後も、確保の件数に数えない（cases/reservations.md#ledger-cases の RSV-4 と合わせて） |
| TC-RC-L09 | RSV-3 | 同じ機器の [12:00, 13:00) の予約がある機器で、[11:00, 12:00) を [11:00, 12:01) にすると `RULE_OVERLAP`、[10:30, 11:30) は成功（自分自身とは重ならない）。既存が同じ人の予約でも断る。別の機器の予約とは重なってもよい |
| TC-RC-L10 | RSV-9 | 取消・無断不使用・終了・管理者による取消・管理者による終了の予約の変更は `STATE_NOT_ACTIVE`（409） |
| TC-RC-L11 | RSV-9 | 他の利用者の予約（予約済でも取消済みでも）、ない番号は `NOT_FOUND_RESERVATION`（404）で、表が変わらない |
| TC-RC-L12 | RSV-23 | 同じ機器の2つの予約を同じ空きへ同時に広げると、1つが成功し、もう1つが `RULE_OVERLAP`。同じ予約への変更と取消を同時に送ると、取消が先なら変更は `STATE_NOT_ACTIVE`、変更が先なら取消が成功する |
| TC-RC-L13 | RSV-22 | 終了時刻がちょうど `nowMin` の利用中の延長は、先に終了になって `STATE_NOT_ACTIVE`（記録は自動・終了時刻）。終了時刻がちょうど `nowMin` の他の利用中がある機器で、その時刻から始まるようにずらす変更は成功する |
| TC-RC-L14 | RSV-26 | 猶予 15分の予約済の開始を 11:00 から 12:00 にすると、時計を 12:14 にしても予約済のまま、12:15 で無断不使用になる（記録は自動・12:15）。開始を変えた後に猶予の数値を変えると、変更後の開始時刻の時点の値が使われる |
| TC-RC-L15 | RSV-16 | 猶予の中の予約済の終了を、開始＋猶予より前に短くすると、その終了時刻に無断不使用になる |
| TC-RC-L16 | RSV-21 | 段 2 以降で断っても、反映した自動の変化が残る。段 1 で断ったときは変わらない |
| TC-RC-L17 | TIM-3 | `start`・`end` に秒がある、ありえない日時は `INPUT_TIME`。`end` がない・数値なら `INPUT_BODY` |
| TC-RC-L18 | USR-4 | 識別の組の利用者がいなければ `NOT_FOUND_USER` |
| TC-RC-L19 | USR-2 | Cookie がないと `AUTH_REQUIRED`、`Origin` がないと `AUTH_ORIGIN`。管理者の Cookie だけでも `AUTH_REQUIRED`（ADM-1） |
| TC-RC-L20 | API | `{id}` が `0`・`01`・`abc` なら `NOT_FOUND_API` |

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| USR-2 | TC-RC-L19 |
| USR-4 | TC-RC-L18 |
| TIM-3 | TC-RC-L17 |
| TIM-6 | TC-RC-R07、TC-RC-L05 |
| TIM-7 | TC-RC-R08、TC-RC-L06 |
| RSV-3 | TC-RC-R10、TC-RC-L09 |
| RSV-9 | TC-RC-R03、TC-RC-R04、TC-RC-L01、TC-RC-L02、TC-RC-L10、TC-RC-L11 |
| RSV-10 | TC-RC-R05、TC-RC-L03 |
| RSV-11 | TC-RC-R01、TC-RC-R06、TC-RC-L04 |
| RSV-12 | TC-RC-R02、TC-RC-R09、TC-RC-L07、TC-RC-L08 |
| RSV-16 | TC-RC-L15 |
| RSV-21 | TC-RC-L16 |
| RSV-22 | TC-RC-L13 |
| RSV-23 | TC-RC-L12 |
| RSV-26 | TC-RC-L14 |
| RSV-27 | TC-RC-R11 |
