# テストケース：利用開始と利用終了

## 位置づけ {#position}

process/reservation-begin-finish.md#processing の処理を確かめるケースを並べる。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。自動テストは `test/rules/reservations.test.js`、`test/ledger/reservation-begin-finish.test.js` にある。

## テストケース {#cases}

### 部品とルールの層 {#rule-cases}

process/reservation-begin-finish.md#begin-rules のケース。

時刻は例として `nowMin` = 10:00、長さの上限は初期値（1440分）とする。

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-BF-R01 | RSV-14（`checkBegin`） | 本人の予約済 [10:00, 11:00)（開始ちょうど）→ `start` は 10:00。[9:50, 11:00)（猶予のうち）→ `start` は 9:50 のまま | `user` が `null`（`NOT_FOUND_USER`）。`r` が `null`、他の利用者の予約（`NOT_FOUND_RESERVATION`） |
| TC-BF-R02 | RSV-14（状態） | 予約済 | 利用中（予約なしの利用で始めたものを含む）・取消・無断不使用・終了・管理者による取消・管理者による終了（`STATE_NOT_RESERVED`） |
| TC-BF-R03 | RSV-15（`checkBegin`） | 予約済 [10:30, 11:00) → `start` は 10:00。既存 [9:00, 10:00)（ちょうど `nowMin` に終わる）があっても受け付ける。既存 [10:00, 10:30) が取消・無断不使用・終了・管理者による取消・管理者による終了、または別の機器なら受け付ける | 既存 [10:00, 10:30)・[10:10, 10:20) の予約済、[9:00, 10:15) の利用中（どれも `RULE_BEGIN_OVERLAP`）。既存が同じ人の予約でも断る |
| TC-BF-R04 | RSV-15（`checkBeginOverlap`） | `[nowMin, 開始)` に重なる予約がない。`excludeId` の予約は除く | 1分でも重なる（[10:29, 10:30) に対して開始 10:30）。`RULE_BEGIN_OVERLAP` |
| TC-BF-R05 | RSV-6（`checkBeginLength`） | 予約済 [10:30, 翌 10:00) の前倒し（1440分ちょうど） | [10:30, 翌 10:01) の前倒し（1441分。`RULE_BEGIN_LENGTH`）。上限を 60 に変えた履歴（`effective_at` が `nowMin`）で [10:30, 11:01) の前倒し |
| TC-BF-R06 | RSV-6, RSV-25（前倒しでない） | 上限を 60 に変えた履歴で、確保済みの [10:00, 12:00)（120分）を開始ちょうどに利用開始 | ― |
| TC-BF-R07 | RSV-16（`checkBegin`） | 猶予 15分で [9:55, 10:05)（猶予より短い）の予約済を 10:00 に利用開始（反映した後のデータとして渡す） | ― |
| TC-BF-R08 | RSV-27（`checkBegin` の順） | ― | `user` が `null` で予約も `null` → `NOT_FOUND_USER`。他の利用者の利用中の予約 → `NOT_FOUND_RESERVATION`。本人の利用中で、前倒しなら重なる既存がある → `STATE_NOT_RESERVED`。長さ超えかつ重なり → `RULE_BEGIN_LENGTH` |

process/reservation-begin-finish.md#finish-rules のケース。

時刻は例として `nowMin` = 10:00とする。

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-BF-R09 | RSV-18（`checkFinish`） | 本人の利用中 [9:00, 11:00) → `end` は 10:00。予約なしの利用で始めたもの（`walk_in = 1`）も同じ | `user` が `null`（`NOT_FOUND_USER`）。`r` が `null`、他の利用者の予約（`NOT_FOUND_RESERVATION`） |
| TC-BF-R10 | TIM-7（`checkFinish`） | 利用中 [10:00, 11:00)（同じ分に始めた）→ `end` は 10:00（長さ0） | ― |
| TC-BF-R11 | RSV-18（状態） | 利用中 | 予約済・取消・無断不使用・終了・管理者による取消・管理者による終了（`STATE_NOT_IN_USE`） |
| TC-BF-R12 | RSV-27（`checkFinish` の順） | ― | `user` が `null` で予約も `null` → `NOT_FOUND_USER`。他の利用者の終了済みの予約 → `NOT_FOUND_RESERVATION`（`STATE_` にならない） |

### 台帳の層 {#ledger-cases}

時計は例として 10:00:30（`nowMin` = 10:00）、猶予は初期値（15分）。

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-BF-L01 | RSV-14 | 本人の予約済 [10:00, 11:00) を利用開始すると、`status` が `in_use`、`start_at` は 10:00 のまま、応答の `status` が `in_use`。`reservation_status` が1行でき、`detail` が `{"from":"reserved","to":"in_use"}`（`start_at` を含まない）、`actor_kind = 'user'`、`at` は秒を切り捨てていない時刻 |
| TC-BF-L02 | RSV-13 | 開始 9:50 の予約済（猶予のうち）は利用開始でき、`start_at` は 9:50 のまま。開始 9:45 の予約済（猶予の終わりがちょうど `nowMin`）は無断不使用になり（記録は自動・9:45＋15分 = 10:00）、利用開始は `STATE_NOT_RESERVED`（409） |
| TC-BF-L03 | RSV-16 | [9:55, 10:05) の予約済（猶予より短い）は 10:00 に利用開始できる。利用開始しないまま時計を 10:05 にすると無断不使用になり（記録の `at` は 10:05）、利用開始は `STATE_NOT_RESERVED` |
| TC-BF-L04 | RSV-15 | 予約済 [10:30, 11:00) を利用開始すると、`start_at` が 10:00 になり、応答の `start` が `formatDateTime(nowMin)`。記録は `reservation_status` の1行だけで、`detail` が `{"from":"reserved","to":"in_use","start_at":{"before":10:30 のミリ秒,"after":10:00 のミリ秒}}`。`reservation_time_changed` は書かれない |
| TC-BF-L05 | RSV-15 | 同じ機器に [10:00, 10:30) の予約済（他の人でも同じ人でも）があると、[10:30, 11:00) の利用開始は `RULE_BEGIN_OVERLAP`（409）で、表と `events` が変わらない。既存が別の機器、または取消済みなら成功する |
| TC-BF-L06 | RSV-22 | 同じ機器に、終了時刻がちょうど 10:00 の利用中 [9:00, 10:00) があっても、[10:30, 11:00) の前倒しは成功する（先に自動で終了になる。記録は自動・10:00） |
| TC-BF-L07 | RSV-6 | [10:30, 翌 10:00) の予約済の前倒しは成功、[10:30, 翌 10:01) は `RULE_BEGIN_LENGTH`。数値の履歴に `max_length_minutes = 60` の行（`effective_at` が `nowMin`）を入れると、確保済みの [10:00, 12:00) は開始ちょうどに利用開始でき、[10:30, 11:31) の前倒しは `RULE_BEGIN_LENGTH` |
| TC-BF-L08 | RSV-5 | 予約で始めた利用中は、確保の件数に数え続ける（`walk_in` が 0 のまま。cases/reservations.md#ledger-cases の RSV-4 と合わせて） |
| TC-BF-L09 | RSV-14 | 利用中（2回目の利用開始）、取消・終了などの予約の利用開始は `STATE_NOT_RESERVED`。他の利用者の予約、ない番号は `NOT_FOUND_RESERVATION`（404） |
| TC-BF-L10 | RSV-18 | 本人の利用中 [9:00, 11:00) を利用終了すると、`status` が `finished`（`cause` は `NULL`）、`end_at` が 10:00、応答の `end` が `formatDateTime(nowMin)`・`status` が `finished`。`reservation_status` が1行でき、`detail` が `{"from":"in_use","to":"finished","end_at":{"before":11:00 のミリ秒,"after":10:00 のミリ秒}}`、`actor_kind = 'user'` |
| TC-BF-L11 | RSV-19 | 利用終了した直後に、同じ機器の [10:00, 11:00) を別の人が確保・予約なしの利用で使える |
| TC-BF-L12 | RSV-19 | 終了時刻がちょうど 10:00 の利用中は自動で終了になり（`end_at` は変わらない、記録は `actor_kind = 'auto'`・`at` は 10:00・`detail` に `end_at` を含まない）、利用終了は `STATE_NOT_IN_USE`（409） |
| TC-BF-L13 | TIM-7 | 時計 10:00:10 に予約なしの利用を始め、10:00:50 に利用終了すると `start_at = end_at` = 10:00 で成功する。その日の予約状況に `finished` として出る |
| TC-BF-L14 | RSV-17 | 予約なしの利用で始めた利用中も利用終了できる |
| TC-BF-L15 | RSV-18 | 予約済・2回目の利用終了は `STATE_NOT_IN_USE`。他の利用者の予約、ない番号は `NOT_FOUND_RESERVATION` |
| TC-BF-L16 | RSV-23 | 同じ予約への利用開始を2つ同時に送ると、1つが成功し、もう1つが `STATE_NOT_RESERVED`（記録は1行）。前倒しの利用開始と、同じ機器の [10:00, 10:30) の確保を同時に送ると、どちらか1つだけが成功する。利用終了を2つ同時に送ると、1つが `STATE_NOT_IN_USE` |
| TC-BF-L17 | RSV-21 | 段 2 以降で断っても、反映した自動の変化が残る。段 1 で断ったときは変わらない |
| TC-BF-L18 | USR-4 | 識別の組の利用者がいなければ、どちらも `NOT_FOUND_USER` |
| TC-BF-L19 | USR-2 | どちらも、Cookie がないと `AUTH_REQUIRED`、`Origin` がないと `AUTH_ORIGIN`。管理者の Cookie だけでも `AUTH_REQUIRED`（ADM-1） |
| TC-BF-L20 | API | `{id}` が `0`・`01`・`abc` なら `NOT_FOUND_API`。本文に `start`・`end` を入れても無視される（前倒しの開始は `nowMin`、終了は `nowMin`） |

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| USR-2 | TC-BF-L19 |
| USR-4 | TC-BF-L18 |
| TIM-7 | TC-BF-R10、TC-BF-L13 |
| RSV-5 | TC-BF-L08 |
| RSV-6 | TC-BF-R05、TC-BF-R06、TC-BF-L07 |
| RSV-13 | TC-BF-L02 |
| RSV-14 | TC-BF-R01、TC-BF-R02、TC-BF-L01、TC-BF-L09 |
| RSV-15 | TC-BF-R03、TC-BF-R04、TC-BF-L04、TC-BF-L05 |
| RSV-16 | TC-BF-R07、TC-BF-L03 |
| RSV-17 | TC-BF-L14 |
| RSV-18 | TC-BF-R09、TC-BF-R11、TC-BF-L10、TC-BF-L15 |
| RSV-19 | TC-BF-L11、TC-BF-L12 |
| RSV-21 | TC-BF-L17 |
| RSV-22 | TC-BF-L06 |
| RSV-23 | TC-BF-L16 |
| RSV-25 | TC-BF-R06 |
| RSV-27 | TC-BF-R08、TC-BF-R12 |
