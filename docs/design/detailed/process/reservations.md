# 予約の確保

## 位置づけ {#position}

空いている時間帯を確保する処理を決める。経路、共通の確かめる順、自動の変化の反映は process/ledger.md#common-checks と process/ledger.md#auto-transition-writes にある。判定の関数の形と確かめる順は process/rules.md#function-shape と process/rules.md#check-order にある。理由のコードの意味は process/error-codes.md#list にある。

## モジュール構造 {#modules}

関係するモジュールと、それぞれが使う先は次のとおり。依存は `api/` から `rules/`・`store/`・`lib/` への一方向で、`rules/` は `store/` と `api/` を使わない。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/api/reservations.js` | 確保、予約なしの利用、自分の予約の一覧、取消、変更、利用開始、利用終了 | `api/event.js`、`api/user-input.js`、`lib/time.js`、`rules/reservations.js`、`rules/view.js`、`store/devices.js`、`store/events.js`、`store/reservations.js`、`store/settings.js` |
| `src/api/user-input.js` | 利用者の操作に共通の、本文の検証と利用者の引き当てをする | `api/auto.js`、`api/respond.js`、`lib/body.js`、`lib/validate.js`、`store/users.js` |
| `src/rules/reservations.js` | 要件ごとの判定と、それを順に呼ぶ操作ごとの判定 | `lib/time.js`、`rules/devices.js`、`rules/settings.js` |
| `src/rules/devices.js` | 機器があるか、名前が重ならないか、削除できるかの判定 | 使わない |
| `src/rules/settings.js` | ある時刻に有効な数値を引く。数値の変更の判定 | 使わない |
| `src/store/reservations.js` | `reservations` の読み書き | `store/query.js` |
| `src/store/devices.js` | `devices` の読み書き | `store/query.js` |
| `src/store/settings.js` | `settings` の読み書き | 使わない |

## 処理仕様 {#processing}

### 確保（`src/rules/reservations.js`。RSV-2〜RSV-6, TIM-6, TIM-7） {#create-rules}

要件ごとの関数（process/rules.md#two-steps）。ここで作るものは、予約なしの利用・時間帯の変更・利用開始（②〜⑤）でも使う。時刻はミリ秒、`nowMin` は process/rules.md#arguments のとおり。

| 関数 | 段 | 確かめること | コード |
|---|---|---|---|
| `checkStartNotPast(start, nowMin)` | 4 | `start >= nowMin`（TIM-6「開始時刻は現在時刻以降」） | `RULE_PAST` |
| `checkEndNotPast(end, nowMin)` | 4 | `end > nowMin`（TIM-6「終了時刻は現在時刻より後」） | `RULE_PAST` |
| `checkTimeOrder(start, end)` | 5 | `end > start`（TIM-7, RSV-5） | `RULE_TIME_ORDER` |
| `checkLength(start, end, limitMinutes)` | 6 | `end − start <= limitMinutes × MINUTE_MS`（RSV-6） | `RULE_LENGTH` |
| `checkCount(userActive, limit)` | 7 | `userActive` のうち、状態が `reserved`・`in_use` で `walk_in` が 0 のものの件数が `limit` 未満（RSV-4, RSV-5） | `RULE_COUNT` |
| `checkOverlap(deviceActive, start, end, excludeId)` | 8 | `deviceActive` のうち、状態が `reserved`・`in_use` で、番号が `excludeId` でなく、`r.start_at < end かつ start < r.end_at` のものが1件もない（RSV-1, RSV-3, TIM-2）。`excludeId` は確保では `null` | `RULE_OVERLAP` |

- 受け付けるときは `{ ok: true }` だけを返す。
- 状態は rules でも確かめる。store は予約済・利用中だけを引くが（process/rules.md#store-and-rules の「多め」に返してよい決まり）、数え方と重なりの対象（RSV-1）は rules が決める。
- 重なりの式は、長さが正の時間帯どうしのためのものである。長さ0になるのは利用終了の後（TIM-7）で、そのとき状態は終了なので重なりの対象に入らない。
- `RULE_PAST` は開始と終了で分けない。どちらの欄が過去かは、画面が入力と応答の `now`（process/availability.md#day）からわかる。

操作ごとの関数：

| 関数 | 引数 |
|---|---|
| `checkReserve({ user, device, start, end, nowMin, settings, userActive, deviceActive })` | `user`：識別の組で引いた利用者（process/users.md#acting-user。なければ `null`）。`device`：番号で引いた機器（削除した行も含む。なければ `null`）。`start`・`end`：process/rules.md#formats で直したミリ秒。`settings`：数値の履歴の全件（process/rules.md#setting-history）。`userActive`：その利用者の予約済・利用中の全件（全機器）。`deviceActive`：その機器の予約済・利用中の全件 |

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

- 受け付けるときは `{ ok: true }` を返す（process/rules.md#return-value の「ルールで決まる値」はない。開始・終了は入力どおり）。
- 件数は全機器で数える（RSV-4「1人が同時に確保できる」）。重なりはその機器だけ（RSV-3「この制限は機器ごと」）。同じ人の予約どうしの重なりも断る。
- 件数に予約なしの利用で始めたものを数えない（RSV-5, RSV-17）。`walk_in` は作るときに決まり変わらない（tables.md#reservations）ので、時間帯を変えた後も数えない。
- 件数の上限と長さの上限は `nowMin` の時点の値を使う（process/rules.md#setting-history）。
- 開始時刻がちょうど `nowMin` の確保は受け付ける。すぐに予約済になり、猶予はその開始時刻から数える（process/rules.md#due-transitions）。
- 開室時間は確かめない（TIM-8）。深夜・休日も確保できる。

### `POST /api/reservations`（予約の確保。RSV-2〜RSV-6, RSV-23, TIM-6, LOG-3） {#create}

利用者の画面の「確保」で決定したときに呼ぶ。経路の表では、認証の種類は「利用者」、包むかは「包まない」。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `role`・`student_id` | 文字列 | できない | 識別の組（process/users.md#acting-user） |
| `device_id` | 数値 | できない | 機器の番号。正の整数（`Number.isSafeInteger` で1以上） |
| `start` | 文字列 | できない | 開始時刻（`YYYY-MM-DDTHH:mm`、日本時間） |
| `end` | 文字列 | できない | 終了時刻（同じ形） |

処理：

1. 準備：本文を読む。利用者の Cookie の値のハッシュを求める（process/session.md#proof の 1）。
2. `clock()` で現在時刻 `now` を取り、`nowMin = floorMinute(now)`。
3. 共2（`Origin`）→ 共3（process/session.md#proof の 2）→ 共4（本文が JSON のオブジェクトで、`role`・`student_id`・`start`・`end` が文字列、`device_id` が正の安全な整数であること）。
4. 段 1：`validateRole` → `validateStudentId`（process/users.md#acting-user）→ `parseDateTime(start)` → `parseDateTime(end)`（process/rules.md#formats）。
5. `transactionSync` の中で：
   1. 自動の変化を反映する（process/rules.md#auto-transitions）。
   2. store が引く：識別の組の利用者（process/users.md#acting-user）、`device_id` の機器（削除した行も含む）、数値の履歴の全件、その利用者の予約済・利用中の全件（`reservations_user_status`）、その機器の予約済・利用中の全件（`reservations_device_status`）。利用者が `null` なら利用者の予約は空の配列とする（段 2 で断られるので使われない）。機器が `null` のときも同じ。
   3. `checkReserve`（#create-rules）。断られたら、そのコードを返す（反映した自動の変化は残る。process/devices.md#create）。
   4. `reservations` に1行足す：`device_id`、`user_id`、`start_at`・`end_at` は段 1 で直したミリ秒、`status = 'reserved'`、`cause = NULL`、`walk_in = 0`、`created_at = now`。記録を書く。
6. 成功を返す（`Set-Cookie` で期限を延ばす。process/session.md#proof）。

決めたことと理由：

- `device_id` の形は共4 で確かめる。パスの `{id}` は形が違えば `NOT_FOUND_API` にする（process/ledger.md#request）が、本文の項目は型の誤りとして `INPUT_BODY` にする（process/error-codes.md#input）。小数・0・負の数・文字列もここで断るので、store は整数で引くだけでよい。
- 段 1 で断るときは何も書かない。自動の変化も反映しない（process/users.md#common と同じ）。
- ほぼ同時の確保（RSV-3, RSV-4, RSV-23）では、3 の後から 5 の終わりまでに `await` がないので、包まなくても割り込まれない。同じ機器の重なる時間帯を2つ同時に送ると、後の要求は先の行を見て `RULE_OVERLAP` になる。同じ人が件数の上限 − 1 の状態で別の機器を2つ同時に送ると、後の要求は `RULE_COUNT` になる。予約の表には重なりを禁じる制約がない（data-model.md#reservations）ので、守りはこの判定だけ。
- 機器の削除と同時の確保（RSV-23）は、削除の後に処理されれば `NOT_FOUND_DEVICE`、前なら削除で `admin_cancelled` になる（process/devices.md#delete）。
- 自動の変化を先に反映する（RSV-22）。終了時刻がちょうど `nowMin` の利用中は 手順 5.1 で終了になり、その時刻から始まる確保を妨げない。猶予を過ぎた予約済は無断不使用になり、件数にも重なりにも入らない。
- 時刻は入力どおりにする。確保は境界を台帳が決めない（TIM-4 の対象でない）。`created_at` と記録の `at` は `now`（秒を切り捨てない。TIM-5）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `id` | 予約の番号 |
| `device_id` | 機器の番号 |
| `start`・`end` | `formatDateTime` の値（送られた値と同じ） |
| `status` | `reserved` |

画面は成功したら予約状況を取り直す（VIW-3、external.md#user-screens）。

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
| 8 | `RULE_TIME_ORDER` | 5 |
| 9 | `RULE_LENGTH` | 6 |
| 10 | `RULE_COUNT` | 7 |
| 11 | `RULE_OVERLAP` | 8 |

記録（`events`。LOG-1, LOG-3）：`at = now`、`actor_kind = 'user'`、`kind = 'reservation_created'`、`reservation_id`・`device_id`・`user_id` はその予約の値、`actor_admin_id`・`admin_id` は `NULL`、`detail` は `{"start_at": ミリ秒, "end_at": ミリ秒}`（tables.md#events）。断ったときは書かない（反映した自動の変化の記録を除く）。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 確保の本文の `device_id` の形の誤りを `NOT_FOUND_DEVICE` にする | 本文の型の誤りは `INPUT_BODY` という決まり（process/error-codes.md#input）とそろわず、store が整数でない値で引くことになる（#create） |
| `RULE_PAST` を開始と終了で分ける | 画面は入力と `now` からどちらの欄かわかる。コードが増えるだけ（#create-rules） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 確保（#create-rules） | RSV-2、RSV-3、RSV-4、RSV-5、RSV-6、TIM-6、TIM-7 | data-model.md#reservations、external.md#api-list |
| `POST /api/reservations`（#create） | RSV-2、RSV-3、RSV-4、RSV-5、RSV-6、RSV-23、TIM-6、LOG-3 | data-model.md#reservations、external.md#api-list |
| 開室時間を確かめない（#create-rules） | TIM-8 | external.md#api-list |
