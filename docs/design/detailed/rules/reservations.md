# 確保の判定

関数の形と、確かめる順、自動の変化は rules.md にある。

## 確保（`src/rules/reservations.js`。RSV-2〜RSV-6, TIM-6, TIM-7） {#create}

要件ごとの関数（rules.md#two-steps）。ここで作るものは、予約なしの利用・時間帯の変更・利用開始（②〜⑤）でも使う。時刻はミリ秒、`nowMin` は rules.md#arguments のとおり。

| 関数 | 段 | 確かめること | コード |
|---|---|---|---|
| `checkStartNotPast(start, nowMin)` | 4 | `start >= nowMin`（TIM-6「開始時刻は現在時刻以降」） | `RULE_PAST` |
| `checkEndNotPast(end, nowMin)` | 4 | `end > nowMin`（TIM-6「終了時刻は現在時刻より後」） | `RULE_PAST` |
| `checkTimeOrder(start, end)` | 5 | `end > start`（TIM-7, RSV-5） | `RULE_TIME_ORDER` |
| `checkLength(start, end, limitMinutes)` | 6 | `end − start <= limitMinutes × MINUTE_MS`（RSV-6） | `RULE_LENGTH` |
| `checkCount(userActive, limit)` | 7 | `userActive` のうち、状態が `reserved`・`in_use` で `walk_in` が 0 のものの件数が `limit` 未満（RSV-4, RSV-5） | `RULE_COUNT` |
| `checkOverlap(deviceActive, start, end, excludeId)` | 8 | `deviceActive` のうち、状態が `reserved`・`in_use` で、番号が `excludeId` でなく、`r.start_at < end かつ start < r.end_at` のものが1件もない（RSV-1, RSV-3, TIM-2）。`excludeId` は確保では `null` | `RULE_OVERLAP` |

- 受け付けるときは `{ ok: true }` だけを返す。
- 状態は rules でも確かめる。store は予約済・利用中だけを引くが（rules.md#store-and-rules の「多め」に返してよい決まり）、数え方と重なりの対象（RSV-1）は rules が決める。
- 重なりの式は、長さが正の時間帯どうしのためのものである。長さ0になるのは利用終了の後（TIM-7）で、そのとき状態は終了なので重なりの対象に入らない。
- `RULE_PAST` は開始と終了で分けない。どちらの欄が過去かは、画面が入力と応答の `now`（api/reservations.md#day）からわかる。

操作ごとの関数：

| 関数 | 引数 |
|---|---|
| `checkReserve({ user, device, start, end, nowMin, settings, userActive, deviceActive })` | `user`：識別の組で引いた利用者（api/me.md#acting-user。なければ `null`）。`device`：番号で引いた機器（削除した行も含む。なければ `null`）。`start`・`end`：rules/time.md#formats で直したミリ秒。`settings`：数値の履歴の全件（rules.md#setting-history）。`userActive`：その利用者の予約済・利用中の全件（全機器）。`deviceActive`：その機器の予約済・利用中の全件 |

| 段 | 確かめること | コード |
|---|---|---|
| 1 | （`api/` が先に確かめる）`validateRole` → `validateStudentId` → `parseDateTime(start)` → `parseDateTime(end)` | `INPUT_ROLE`・`INPUT_STUDENT_ID`・`INPUT_TIME` |
| 2 | `user` が `null` でない → `checkDeviceActive(device)` | `NOT_FOUND_USER` → `NOT_FOUND_DEVICE` |
| 3 | なし（新しく作るので状態がない） | ― |
| 4 | `checkStartNotPast` → `checkEndNotPast` | `RULE_PAST` |
| 5 | `checkTimeOrder` | `RULE_TIME_ORDER` |
| 6 | `checkLength(start, end, settingAt(settings, 'max_length_minutes', nowMin))` | `RULE_LENGTH` |
| 7 | `checkCount(userActive, settingAt(settings, 'max_count', nowMin))` | `RULE_COUNT` |
| 8 | `checkOverlap(deviceActive, start, end, null)` | `RULE_OVERLAP` |

- 受け付けるときは `{ ok: true }` を返す（rules.md#return-value の「ルールで決まる値」はない。開始・終了は入力どおり）。
- 件数は全機器で数える（RSV-4「1人が同時に確保できる」）。重なりはその機器だけ（RSV-3「この制限は機器ごと」）。同じ人の予約どうしの重なりも断る。
- 件数に予約なしの利用で始めたものを数えない（RSV-5, RSV-17）。`walk_in` は作るときに決まり変わらない（schema.md#reservations）ので、時間帯を変えた後も数えない。
- 件数の上限と長さの上限は `nowMin` の時点の値を使う（rules.md#setting-history）。
- 開始時刻がちょうど `nowMin` の確保は受け付ける。すぐに予約済になり、猶予はその開始時刻から数える（rules.md#due-transitions）。
- 開室時間は確かめない（TIM-8）。深夜・休日も確保できる。

テストの観点（ルールの層）。時刻は例として `nowMin` = 10:00、上限は初期値（3件、1440分）：

| ID | 受け付ける | 断る |
|---|---|---|
| TIM-6（`checkStartNotPast`・`checkEndNotPast`） | 開始 10:00（ちょうど `nowMin`）。終了 10:01 | 開始 9:59。終了 10:00（ちょうど `nowMin`）。どちらも `RULE_PAST` |
| TIM-7, RSV-5（`checkTimeOrder`） | 終了が開始の1分後 | 終了 = 開始、終了 < 開始（`RULE_TIME_ORDER`） |
| RSV-6（`checkLength`） | 1440分ちょうど | 1441分（`RULE_LENGTH`）。上限を 60 に変えた履歴（`effective_at` が `nowMin` ちょうど）では61分を断る（RSV-26 と同じく「以下」で引く） |
| RSV-4（`checkCount`） | 予約済・利用中が2件。予約なしの利用で始めた利用中が3件あっても0件と数える。取消・無断不使用・終了などは数えない。別の機器の予約も合わせて数える | 予約済・利用中が3件（`RULE_COUNT`）。上限を 1 に変えた履歴では1件で断る |
| RSV-3（`checkOverlap`） | 既存 [10:00, 11:00) に対して [11:00, 12:00)、[9:00, 10:00)。既存が取消・無断不使用・終了・管理者による取消・管理者による終了なら同じ時間帯でも受け付ける。`excludeId` の予約は除く | [10:59, 11:30)、[9:00, 10:01)、[10:15, 10:45)（含まれる）、[9:00, 12:00)（含む）、同じ時間帯。既存が利用中でも断る。どれも `RULE_OVERLAP` |
| TIM-8（`checkReserve`） | 深夜 [2:00, 3:00)、休日（日曜日）の時間帯。開室時間で断る段はない | ― |
| RSV-2（`checkReserve`） | すべての段を通る入力 | `user` が `null`（`NOT_FOUND_USER`）。`device` が `null`・削除済み（`NOT_FOUND_DEVICE`） |
| RSV-27（`checkReserve` の順） | ― | `user` が `null` で機器も削除済み → `NOT_FOUND_USER`。過去かつ長さ超え → `RULE_PAST`。終了 = 開始かつ件数超え → `RULE_TIME_ORDER`。長さ超えかつ件数超え → `RULE_LENGTH`。件数超えかつ重なり → `RULE_COUNT`。機器が削除済みかつ過去 → `NOT_FOUND_DEVICE` |
