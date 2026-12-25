# 予約なしの利用の判定

関数の形と、確かめる順、自動の変化は rules.md にある。

## 予約なしの利用（`src/rules/reservations.js`。RSV-17, RSV-20, RSV-3, RSV-6, TIM-4, TIM-6） {#create}

要件ごとの関数（rules.md#two-steps）を1つ足す。ほかは rules/reservations.md#create の関数を使う。

| 関数 | 段 | 確かめること | コード |
|---|---|---|---|
| `checkVacant(deviceActive, nowMin)` | 8 | `deviceActive` のうち、状態が `reserved`・`in_use` で `r.start_at <= nowMin かつ nowMin < r.end_at` のものが1件もない（RSV-20「現在時刻を含む確保済みの時間帯がない」、TIM-2） | `RULE_DEVICE_BUSY` |

操作ごとの関数：

| 関数 | 引数 |
|---|---|
| `checkWalkIn({ user, device, end, nowMin, settings, deviceActive })` | `user`・`device`・`settings`・`deviceActive`：`checkReserve`（rules/reservations.md#create）と同じ。`end`：rules/time.md#formats で直したミリ秒。開始時刻は受け取らない |

| 段 | 確かめること | コード |
|---|---|---|
| 1 | （`api/` が先に確かめる）`validateRole` → `validateStudentId` → `parseDateTime(end)` | `INPUT_ROLE`・`INPUT_STUDENT_ID`・`INPUT_TIME` |
| 2 | `user` が `null` でない → `checkDeviceActive(device)` | `NOT_FOUND_USER` → `NOT_FOUND_DEVICE` |
| 3 | なし（新しく作るので状態がない） | ― |
| 4 | `checkEndNotPast(end, nowMin)` | `RULE_PAST` |
| 5 | なし（下の注） | ― |
| 6 | `checkLength(nowMin, end, settingAt(settings, 'max_length_minutes', nowMin))` | `RULE_LENGTH` |
| 7 | なし（件数に数えない。RSV-17） | ― |
| 8 | `checkVacant(deviceActive, nowMin)` → `checkOverlap(deviceActive, nowMin, end, null)` | `RULE_DEVICE_BUSY` → `RULE_OVERLAP` |

受け付けるときは `{ ok: true, start: nowMin }` を返す（rules.md#return-value の「ルールで決まる値」。TIM-4）。`api/` はこの `start` をそのまま `start_at` に書く。

- 開始時刻は `nowMin` で、入力から受け取らない（RSV-17, TIM-4, RSV-24）。開始が `nowMin` なので `checkStartNotPast` は必ず通り、呼ばない。
- 段 5 を確かめない。開始が `nowMin` なので、段 4 の `end > nowMin` を通れば `end > start` は必ず成り立ち、`RULE_TIME_ORDER` で断ることがない。テストで断る場合を作れない判定を置かない。
- RSV-20 を `RULE_OVERLAP` と別のコードにする。RSV-20 の条件は `[nowMin, end)` の重なりに含まれるので判定としては `RULE_OVERLAP` だけで足りるが、利用者が「今は使えない」のか「終了時刻を早めれば使える」のかを見分けられるようにする（RSV-27）。空いていないことは終了時刻を変えても直らないので、重なりより先に確かめる。
- `RULE_DEVICE_BUSY` は `RULE_DEVICE_IN_USE`（MNG-2）と別にする。空いていないのは利用中の予約に限らず、現在時刻を含む予約済（猶予の間で利用開始の前）でも空いていない。
- 自分の予約が現在時刻にかかっていても `RULE_DEVICE_BUSY` にする。RSV-3 は同じ人の予約どうしも含む。自分の予約なら利用開始を使う（画面の案内は screens.md）。
- 件数を数えない（RSV-17）。利用者の予約は引かず、上限もない。同じ人が別の機器で同時に予約なしの利用をすることは妨げない（RSV-3「別の機器であれば」）。
- 長さの上限は `nowMin` の時点の値を使う（rules.md#setting-history、RSV-6）。
- 自動の変化を反映した後のデータで判定する（rules.md#preconditions）。終了時刻がちょうど `nowMin` の利用中、猶予の終わりがちょうど `nowMin` の予約済は、すでに解放されていて妨げない（RSV-22）。

テストの観点（ルールの層）。時刻は例として `nowMin` = 10:00、長さの上限は初期値（1440分）：

| ID | 受け付ける | 断る |
|---|---|---|
| RSV-20（`checkVacant`） | 予約がない。既存 [9:00, 10:00)（ちょうど `nowMin` に終わる）、[10:01, 11:00)。既存 [9:00, 11:00) が取消・無断不使用・終了・管理者による取消・管理者による終了 | 既存 [9:00, 11:00) が利用中、予約済。既存 [10:00, 11:00)（ちょうど `nowMin` に始まる）。どれも `RULE_DEVICE_BUSY` |
| RSV-17（`checkWalkIn`） | すべての段を通る入力で `start` が `nowMin`。終了 10:01 | `user` が `null`（`NOT_FOUND_USER`）。`device` が `null`・削除済み（`NOT_FOUND_DEVICE`） |
| TIM-6（`checkWalkIn`） | 終了 10:01 | 終了 10:00（ちょうど `nowMin`）、9:59。どちらも `RULE_PAST`（`RULE_TIME_ORDER` にならない） |
| RSV-6（`checkWalkIn`） | 終了が翌日 10:00（1440分） | 翌日 10:01（`RULE_LENGTH`） |
| RSV-3（`checkWalkIn`） | 既存の予約済 [10:30, 11:00) に対して終了 10:30 | 同じ既存に対して終了 10:31（`RULE_OVERLAP`）。自分の予約でも断る |
| RSV-17（件数） | 予約済・利用中が上限（3件）ある利用者でも受け付ける | ― |
| RSV-27（`checkWalkIn` の順） | ― | `user` が `null` で機器も削除済み → `NOT_FOUND_USER`。過去かつ空いていない → `RULE_PAST`。長さ超えかつ空いていない → `RULE_LENGTH`。空いていないかつ後の予約とも重なる → `RULE_DEVICE_BUSY` |
