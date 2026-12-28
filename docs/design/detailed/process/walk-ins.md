# 予約なしの利用

## 位置づけ {#position}

確保をせずに、空いている機器をその場で使い始める処理を決める。経路、共通の確かめる順、自動の変化の反映は process/ledger.md#common-checks と process/ledger.md#auto-transition-writes にある。判定の関数の形と確かめる順は process/rules.md#function-shape と process/rules.md#check-order にある。理由のコードの意味は process/error-codes.md#list にある。

## モジュール構造 {#modules}

関係するモジュールと、それぞれが使う先は次のとおり。依存は `api/` から `rules/`・`store/`・`lib/` への一方向で、`rules/` は `store/` と `api/` を使わない。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/api/reservations.js` | 確保、予約なしの利用、自分の予約の一覧、取消、変更、利用開始、利用終了 | `api/event.js`、`api/user-input.js`、`lib/time.js`、`rules/reservations.js`、`rules/view.js`、`store/devices.js`、`store/events.js`、`store/reservations.js`、`store/settings.js` |
| `src/rules/reservations.js` | 要件ごとの判定と、それを順に呼ぶ操作ごとの判定 | `lib/time.js`、`rules/devices.js`、`rules/settings.js` |
| `src/rules/devices.js` | 機器があるか、名前が重ならないか、削除できるかの判定 | 使わない |
| `src/store/reservations.js` | `reservations` の読み書き | `store/query.js` |

## 処理仕様 {#processing}

### 予約なしの利用（`src/rules/reservations.js`。RSV-17, RSV-20, RSV-3, RSV-6, TIM-4, TIM-6） {#create-rules}

要件ごとの関数（process/rules.md#two-steps）を1つ足す。ほかは process/reservations.md#create-rules の関数を使う。

| 関数 | 段 | 確かめること | コード |
|---|---|---|---|
| `checkVacant(deviceActive, nowMin)` | 8 | `deviceActive` のうち、状態が `reserved`・`in_use` で `r.start_at <= nowMin かつ nowMin < r.end_at` のものが1件もない（RSV-20「現在時刻を含む確保済みの時間帯がない」、TIM-2） | `RULE_DEVICE_BUSY` |

操作ごとの関数：

| 関数 | 引数 |
|---|---|
| `checkWalkIn({ user, device, end, nowMin, settings, deviceActive })` | `user`・`device`・`settings`・`deviceActive`：`checkReserve`（process/reservations.md#create-rules）と同じ。`end`：process/rules.md#formats で直したミリ秒。開始時刻は受け取らない |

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

受け付けるときは `{ ok: true, start: nowMin }` を返す（process/rules.md#return-value の「ルールで決まる値」。TIM-4）。`api/` はこの `start` をそのまま `start_at` に書く。

- 開始時刻は `nowMin` で、入力から受け取らない（RSV-17, TIM-4, RSV-24）。開始が `nowMin` なので `checkStartNotPast` は必ず通り、呼ばない。
- 段 5 を確かめない。開始が `nowMin` なので、段 4 の `end > nowMin` を通れば `end > start` は必ず成り立ち、`RULE_TIME_ORDER` で断ることがない。テストで断る場合を作れない判定を置かない。
- RSV-20 を `RULE_OVERLAP` と別のコードにする。RSV-20 の条件は `[nowMin, end)` の重なりに含まれるので判定としては `RULE_OVERLAP` だけで足りるが、利用者が「今は使えない」のか「終了時刻を早めれば使える」のかを見分けられるようにする（RSV-27）。空いていないことは終了時刻を変えても直らないので、重なりより先に確かめる。
- `RULE_DEVICE_BUSY` は `RULE_DEVICE_IN_USE`（MNG-2）と別にする。空いていないのは利用中の予約に限らず、現在時刻を含む予約済（猶予の間で利用開始の前）でも空いていない。
- 自分の予約が現在時刻にかかっていても `RULE_DEVICE_BUSY` にする。RSV-3 は同じ人の予約どうしも含む。自分の予約なら利用開始を使う（画面の案内は process/screens.md）。
- 件数を数えない（RSV-17）。利用者の予約は引かず、上限もない。同じ人が別の機器で同時に予約なしの利用をすることは妨げない（RSV-3「別の機器であれば」）。
- 長さの上限は `nowMin` の時点の値を使う（process/rules.md#setting-history、RSV-6）。
- 自動の変化を反映した後のデータで判定する（process/rules.md#preconditions）。終了時刻がちょうど `nowMin` の利用中、猶予の終わりがちょうど `nowMin` の予約済は、すでに解放されていて妨げない（RSV-22）。

### `POST /api/walk-ins`（予約なしの利用。RSV-17, RSV-20, RSV-3, RSV-6, RSV-23, TIM-4, TIM-6, LOG-3） {#create}

利用者の画面の「予約なしの利用」で決定したときに呼ぶ。経路の表では、認証の種類は「利用者」、包むかは「包まない」。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `role`・`student_id` | 文字列 | できない | 識別の組（process/users.md#acting-user） |
| `device_id` | 数値 | できない | 機器の番号。process/reservations.md#create と同じ |
| `end` | 文字列 | できない | 終了時刻（`YYYY-MM-DDTHH:mm`、日本時間） |

開始時刻は受け取らない。`start` が送られても、知らない項目として無視する（process/ledger.md#request）。

処理：

1. 準備：本文を読む。利用者の Cookie の値のハッシュを求める（process/session.md#proof の 1）。
2. `clock()` で現在時刻 `now` を取り、`nowMin = floorMinute(now)`。
3. 共2（`Origin`）→ 共3（process/session.md#proof の 2）→ 共4（本文が JSON のオブジェクトで、`role`・`student_id`・`end` が文字列、`device_id` が正の安全な整数であること）。
4. 段 1：`validateRole` → `validateStudentId`（process/users.md#acting-user）→ `parseDateTime(end)`（process/rules.md#formats）。
5. `transactionSync` の中で：
   1. 自動の変化を反映する（process/rules.md#auto-transitions）。
   2. store が引く：識別の組の利用者（process/users.md#acting-user）、`device_id` の機器（削除した行も含む）、数値の履歴の全件、その機器の予約済・利用中の全件（`reservations_device_status`）。利用者の予約は引かない（件数を数えない。RSV-17）。機器が `null` なら機器の予約は空の配列とする（段 2 で断られるので使われない）。
   3. `checkWalkIn`（#create-rules）。断られたら、そのコードを返す（反映した自動の変化は残る。process/devices.md#create）。
   4. `reservations` に1行足す：`device_id`、`user_id`、`start_at` は `checkWalkIn` が返した `start`（= `nowMin`）、`end_at` は段 1 で直したミリ秒、`status = 'in_use'`、`cause = NULL`、`walk_in = 1`、`created_at = now`。記録を書く。
6. 成功を返す（`Set-Cookie` で期限を延ばす。process/session.md#proof）。

決めたことと理由：

- 開始時刻は台帳が決める（RSV-17, TIM-4, RSV-24）。画面から開始を受け取ると、RSV-17 の「現在時刻から」を画面の改ざんで破れる。`api/` は `checkWalkIn` が返した値を書き、自分で時刻を決めない（process/rules.md#return-value）。
- 段 1 で断るときは何も書かない。自動の変化も反映しない（process/reservations.md#create と同じ）。
- ほぼ同時の予約なしの利用・確保（RSV-3, RSV-23）では、3 の後から 5 の終わりまでに `await` がないので、包まなくても割り込まれない。同じ機器に2人が同時に送ると、後の要求は先の行（現在時刻を含む利用中）を見て `RULE_DEVICE_BUSY` になる。同じ機器への確保と同時なら、後の方が先の行との重なりで断られる。
- 時刻は、確かめる直前に取る（process/ledger.md#current-time）。2 で同期の区間の直前に取るので、遅い時刻の自動の変化が反映された後に早い時刻の予約なしの利用が処理されることはない。
- 自動の変化を先に反映する（RSV-22）。終了時刻がちょうど `nowMin` の利用中は終了に、猶予の終わりがちょうど `nowMin` の予約済は無断不使用になり、その分から使い始められる。
- 機器の削除と同時に届いたとき（RSV-23）は、削除の後に処理されれば `NOT_FOUND_DEVICE`。前に処理されれば利用中の予約ができ、削除は `RULE_DEVICE_IN_USE` になる（process/devices.md#delete）。
- 状態の変化の記録は書かない。予約なしの利用は最初から利用中で、状態が移らない（data-model.md#reservations の `[*] --> 利用中`）。`walk_in_started` の1行で足りる（確保の `reservation_created` と同じ）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `id` | 予約の番号 |
| `device_id` | 機器の番号 |
| `start`・`end` | `formatDateTime` の値（`start` は `nowMin`、`end` は送られた値と同じ） |
| `status` | `in_use` |

process/reservations.md#create と同じ形にする。画面は成功したら予約状況を取り直す（VIW-3）。

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API` | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `AUTH_REQUIRED`・`AUTH_REVOKED` | 共3 |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `INPUT_ROLE` → `INPUT_STUDENT_ID` → `INPUT_TIME` | 1 |
| 6 | `NOT_FOUND_USER` → `NOT_FOUND_DEVICE` | 2 |
| 7 | `RULE_PAST` | 4 |
| 8 | `RULE_LENGTH` | 6 |
| 9 | `RULE_DEVICE_BUSY` → `RULE_OVERLAP` | 8 |

`RULE_TIME_ORDER`・`RULE_COUNT` は返さない（#create-rules）。

記録（`events`。LOG-1, LOG-3）：`at = now`、`actor_kind = 'user'`、`kind = 'walk_in_started'`、`reservation_id`・`device_id`・`user_id` はその予約の値、`actor_admin_id`・`admin_id` は `NULL`、`detail` は `{"start_at": ミリ秒, "end_at": ミリ秒}`（tables.md#events）。断ったときは書かない（反映した自動の変化の記録を除く）。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 予約なしの利用で、画面から開始時刻も受け取る | RSV-17 の「現在時刻から」を画面の改ざんで破れる（RSV-24。#create） |
| RSV-20 を `RULE_OVERLAP` にまとめる | 利用者が、今は使えないのか、終了時刻を早めれば使えるのかを見分けられない（#create-rules） |
| 予約なしの利用でも段 5（`RULE_TIME_ORDER`）を確かめる | 段 4 を通れば必ず成り立ち、断る場合をテストで作れない（#create-rules） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 予約なしの利用（#create-rules） | RSV-17、RSV-20、RSV-3、RSV-6、TIM-4、TIM-6 | data-model.md#reservations、external.md#api-list |
| `POST /api/walk-ins`（#create） | RSV-17、RSV-20、RSV-3、RSV-6、RSV-23、TIM-4、TIM-6、LOG-3 | data-model.md#reservations、external.md#api-list |
