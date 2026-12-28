# 時間帯の変更

## 位置づけ {#position}

確保した予約の時間帯を、番号を変えずに置き換える処理を決める。経路、共通の確かめる順、自動の変化の反映は process/ledger.md#common-checks と process/ledger.md#auto-transition-writes にある。判定の関数の形と確かめる順は process/rules.md#function-shape と process/rules.md#check-order にある。理由のコードの意味は process/error-codes.md#list にある。

## モジュール構造 {#modules}

関係するモジュールと、それぞれが使う先は次のとおり。依存は `api/` から `rules/`・`store/`・`lib/` への一方向で、`rules/` は `store/` と `api/` を使わない。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/api/reservations.js` | 確保、予約なしの利用、自分の予約の一覧、取消、変更、利用開始、利用終了 | `api/event.js`、`api/user-input.js`、`lib/time.js`、`rules/reservations.js`、`rules/view.js`、`store/devices.js`、`store/events.js`、`store/reservations.js`、`store/settings.js` |
| `src/rules/reservations.js` | 要件ごとの判定と、それを順に呼ぶ操作ごとの判定 | `lib/time.js`、`rules/devices.js`、`rules/settings.js` |
| `src/rules/settings.js` | ある時刻に有効な数値を引く。数値の変更の判定 | 使わない |
| `src/store/reservations.js` | `reservations` の読み書き | `store/query.js` |

## 処理仕様 {#processing}

### 時間帯の変更（`src/rules/reservations.js`。RSV-9〜RSV-12, RSV-3, RSV-6, TIM-6, TIM-7） {#change-rules}

要件ごとの関数（process/rules.md#two-steps）を2つ足す。ほかは process/reservations.md#create-rules の関数を使う。

| 関数 | 段 | 確かめること | コード |
|---|---|---|---|
| `checkStartNotPassed(oldStart, nowMin)` | 4 | `nowMin < oldStart`（RSV-11「開始時刻を変更する操作は、変更前の開始時刻になる前にだけできる」。TIM-2 と同じく、ちょうど開始時刻の分からは変えられない） | `RULE_START_PASSED` |
| `checkChangeLength(oldStart, oldEnd, newStart, newEnd, limitMinutes)` | 6 | `newEnd − newStart <= limitMinutes × MINUTE_MS`、または `newEnd − newStart <= oldEnd − oldStart`（RSV-12） | `RULE_LENGTH` |

操作ごとの関数：

| 関数 | 引数 |
|---|---|
| `checkChange({ user, reservation, start, end, nowMin, settings, deviceActive })` | `user`：識別の組で引いた利用者（process/users.md#acting-user。なければ `null`）。`reservation`：store が番号で引いた予約（状態を問わない。なければ `null`）。`start`・`end`：process/rules.md#formats で直した、変更後の開始・終了のミリ秒（変えない側は今と同じ値）。`settings`：数値の履歴の全件（process/rules.md#setting-history）。`deviceActive`：その予約の機器の予約済・利用中の全件（その予約自身を含む） |

下の表で、`r` は `reservation`、「開始を変える」は `start !== r.start_at`、「終了を変える」は `end !== r.end_at` をいう（[process/rules.md#requirement-notes](rules.md)）。

| 段 | 確かめること | コード |
|---|---|---|
| 1 | （`api/` が先に確かめる）`validateRole` → `validateStudentId` → `parseDateTime(start)` → `parseDateTime(end)` | `INPUT_ROLE`・`INPUT_STUDENT_ID`・`INPUT_TIME` |
| 2 | `user` が `null` でない → `r` が `null` でなく、`r.user_id` が `user.id` と同じ（process/my-reservations.md#list-and-cancel の `checkCancel` と同じ） | `NOT_FOUND_USER` → `NOT_FOUND_RESERVATION` |
| 3 | `r.status` が `reserved`・`in_use` のどちらか | `STATE_NOT_ACTIVE` |
| 4 | 開始を変えるなら `checkStartNotPassed(r.start_at, nowMin)` → `checkStartNotPast(start, nowMin)`。終了を変えるなら `checkEndNotPast(end, nowMin)` | `RULE_START_PASSED` → `RULE_PAST` |
| 5 | `checkTimeOrder(start, end)`（変えない側の今の値と合わせて比べる） | `RULE_TIME_ORDER` |
| 6 | `checkChangeLength(r.start_at, r.end_at, start, end, settingAt(settings, 'max_length_minutes', nowMin))` | `RULE_LENGTH` |
| 7 | なし（件数を理由に断らない。RSV-12） | ― |
| 8 | `checkOverlap(deviceActive, start, end, r.id)` | `RULE_OVERLAP` |

受け付けるときは `{ ok: true, action }` を返す。`action` は、開始も終了も変えないなら `unchanged`、そうでなければ `change`。`api/` は `change` のときだけ `start`・`end` をそのまま `start_at`・`end_at` に書く（#change-rules）。

- 利用中の予約の開始の変更は `RULE_START_PASSED` で断る（RSV-10）。利用中の予約の開始時刻は必ず `nowMin` 以下になっている（利用開始は開始時刻より前なら `nowMin` にし（RSV-15）、予約なしの利用は `nowMin` から始める（RSV-17））。このため RSV-11 の開始の条件だけで、RSV-10「利用中は終了時刻だけ」が守られる。状態ごとに別の判定を置かない。
- 猶予の中の予約済（開始時刻を過ぎている）も、開始は `RULE_START_PASSED` で断り、終了だけは変えられる。開始を今と同じ値で送れば「変えない時刻」になる（[process/rules.md#requirement-notes](rules.md)）。
- `RULE_START_PASSED` を `RULE_PAST` と分ける。`RULE_PAST` は新しい時刻が過去のときで、入力を直せば通る。`RULE_START_PASSED` は変更前の開始時刻を過ぎているときで、どう入力しても開始は変えられない。利用者が見分けられるようにする（RSV-27）。どう入力しても直らないものを先に確かめる。
- 状態のコードは `STATE_NOT_RESERVED` を使わず `STATE_NOT_ACTIVE` にする。利用中も受け付けるので、「予約済でない」という意味と合わない。
- RSV-11 の終了の条件（変更前の終了時刻になる前）は確かめない。自動の変化を反映した後のデータ（process/rules.md#preconditions）では、終了時刻が `nowMin` 以下の利用中はすでに終了になっている。予約済は `min(開始 + 猶予, 終了)` で無断不使用になるので、終了時刻が `nowMin` 以下の予約済も残っていない。段 3 を通った予約は必ず `nowMin < r.end_at` で、断る場合をテストで作れない（process/walk-ins.md#create-rules の段 5 と同じ考え方）。
- 段 5 は確保と同じ関数を、変えない側の今の値と合わせて呼ぶ。利用中で終了だけを変えるときは、開始が `nowMin` 以下で段 4 で `end > nowMin` を確かめているので必ず通るが、予約済では断る場合がある（開始を終了より後へずらすなど）ので、状態で分けずに呼ぶ。
- 長さの判定（RSV-12）は次のとおり。上限は `nowMin` の時点の値（process/rules.md#setting-history）。上限を下げた後でも、変更前より長くしなければ受け付ける（短くする・ずらす）。上限を超えていても変更前の長さ以下なら受け付ける。
- 件数を数えない（RSV-12）。利用者の予約は引かない。`walk_in` は変えないので、予約なしの利用で始めたものは変更後も件数に数えない（RSV-17。process/reservations.md#create-rules）。
- 重なりは、その予約自身を除いて確かめる（RSV-11「変更後の時間帯にも RSV-3 を適用する」）。同じ人の別の予約との重なりも断る（RSV-3）。
- 猶予は変更後の開始時刻の時点の値になる（RSV-26）。猶予は確保の時点で写さず、`dueTransitions`（process/rules.md#due-transitions）が `start_at` から引く（data-model.md）ので、開始を変えれば自然に変わる。終了を早めて `開始 + 猶予` より前にした予約済は、その終了時刻に無断不使用になる（RSV-16）。
- 機器は変えない（RSV-9）。機器を受け取らない。予約済・利用中の予約の機器は削除されていない（process/my-reservations.md#list-and-cancel）ので、機器を確かめない。
- 両方とも変えないときも段 3〜8 を確かめる。段 2・3 を通った今の時間帯は、段 4〜8 を必ず通る（開始・終了は変えないので段 4 はなく、今の時間帯は終了 > 開始で、長さは変更前以下で、ほかの確保中の予約と重ならない）。`unchanged` のための分岐を判定の途中に置かない。
- 同時の操作（RSV-23）では、判定から書き込みまでの間に `await` がないので割り込まれない（#change-rules）。

### `POST /api/reservations/{id}/change`（時間帯の変更。RSV-9〜RSV-12, RSV-3, RSV-6, RSV-23, TIM-6, LOG-3） {#change}

利用者の画面の「自分の予約」で、予約済・利用中の予約の時間帯を変えて決定したときに呼ぶ。経路の表では、認証の種類は「利用者」、包むかは「包まない」。

要求：

| もの | 内容 |
|---|---|
| パスの `{id}` | 予約の番号。正の整数の形でなければ `NOT_FOUND_API`（process/ledger.md#request） |
| 本文の `role`・`student_id` | 識別の組（process/users.md#acting-user）。文字列で、省略できない |
| 本文の `start` | 変更後の開始時刻（`YYYY-MM-DDTHH:mm`、日本時間）。文字列で、省略できない。変えないなら今の値（process/my-reservations.md#list の `start`）を送る |
| 本文の `end` | 変更後の終了時刻（同じ形）。文字列で、省略できない。変えないなら今の値を送る |

機器は受け取らない（RSV-9）。`device_id` が送られても、知らない項目として無視する（process/ledger.md#request）。

処理：

1. 準備：本文を読む。利用者の Cookie の値のハッシュを求める（process/session.md#proof の 1）。
2. `clock()` で現在時刻 `now` を取り、`nowMin = floorMinute(now)`。
3. 共2（`Origin`）→ 共3（process/session.md#proof の 2）→ 共4（本文が JSON のオブジェクトで、`role`・`student_id`・`start`・`end` が文字列であること）。
4. 段 1：`validateRole` → `validateStudentId`（process/users.md#acting-user）→ `parseDateTime(start)` → `parseDateTime(end)`（process/rules.md#formats）。
5. `transactionSync` の中で：
   1. 自動の変化を反映する（process/rules.md#auto-transitions）。
   2. store が引く：識別の組の利用者（process/users.md#acting-user）、`{id}` の予約（状態を問わない。なければ `null`）、数値の履歴の全件、その予約の `device_id` の機器の予約済・利用中の全件（`reservations_device_status`。その予約自身を含む）。予約が `null` なら機器の予約は空の配列とする（段 2 で断られるので使われない）。
   3. `checkChange`（#change-rules）。断られたら、そのコードを返す（反映した自動の変化は残る。process/devices.md#create）。
   4. `action` が `change` なら、予約の `start_at`・`end_at` を段 1 で直したミリ秒にする。`status`・`cause`・`walk_in`・`device_id` は変えない。記録を書く。`unchanged` なら何も書かない。
6. 成功を返す（`Set-Cookie` で期限を延ばす。process/session.md#proof）。

決めたことと理由：

- 開始・終了の両方を受け取り、今と同じ値の側を「変えない時刻」とする（process/rules.md#requirement-notes）。比べるのは段 1 で直したミリ秒どうし（#change-rules）なので、文字列の書き方の違いは起きない（`parseDateTime` は1つの形しか受け付けない）。
- 予約は番号だけで引き、本人のものかは rules が確かめる（process/my-reservations.md#cancel と同じ）。
- 段 1 で断るときは何も書かない。自動の変化も反映しない（process/reservations.md#create と同じ）。
- 両方とも変えないときは成功を返し、何も書かない。記録もしない（process/devices.md#rename の機器の名前の変更の `unchanged` と同じ）。画面が終了の欄を触らずに決定しても、エラーにしない。
- ほぼ同時の操作（RSV-3, RSV-23）では、3 の後から 5 の終わりまでに `await` がないので、包まなくても割り込まれない。同じ機器で2つの予約を同時に同じ空きへ広げると、後の要求は先に書かれた時間帯を見て `RULE_OVERLAP` になる。変更と確保・予約なしの利用が同時でも、後の方が先の行との重なりで断られる。変更と取消・機器の削除が同時なら、先に処理された方の結果の状態を見て、後の変更は `STATE_NOT_ACTIVE` になる（機器の削除で `admin_cancelled` になった場合も）。
- 自動の変化を先に反映する（RSV-22）。終了時刻がちょうど `nowMin` の利用中は 手順 5.1 で終了になり、その延長は `STATE_NOT_ACTIVE`。開始時刻＋猶予がちょうど `nowMin` の予約済も無断不使用になり、変えられない。終了時刻がちょうど `nowMin` の他の予約は解放されていて、そこへ広げることを妨げない。
- 猶予は変更後の開始時刻で引かれる（RSV-26）。猶予は予約に写していない（data-model.md）ので、書き換えた `start_at` から次の要求の反映で引かれる。
- 時刻は入力どおりにする。時間帯の変更は境界を台帳が決めない（TIM-4 の対象でない）。記録の `at` は `now`（秒を切り捨てない。TIM-5）。

応答の `data`：process/reservations.md#create と同じ形（`id`・`device_id`・`start`・`end`・`status`）。`start`・`end` は変更後の値（`unchanged` なら今の値）、`status` は `reserved`・`in_use` のどちらか（変わらない）。画面は成功したら自分の予約と予約状況を取り直す（VIW-3）。

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API`（`{id}` が正の整数の形でないときも） | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `AUTH_REQUIRED`・`AUTH_REVOKED` | 共3 |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `INPUT_ROLE` → `INPUT_STUDENT_ID` → `INPUT_TIME` | 1 |
| 6 | `NOT_FOUND_USER` → `NOT_FOUND_RESERVATION` | 2 |
| 7 | `STATE_NOT_ACTIVE` | 3 |
| 8 | `RULE_START_PASSED` → `RULE_PAST` | 4 |
| 9 | `RULE_TIME_ORDER` | 5 |
| 10 | `RULE_LENGTH` | 6 |
| 11 | `RULE_OVERLAP` | 8 |

`RULE_COUNT` は返さない（RSV-12）。

記録（`events`。LOG-1, LOG-3）：`action` が `change` のときだけ、`at = now`、`actor_kind = 'user'`、`kind = 'reservation_time_changed'`、`reservation_id`・`device_id`・`user_id` はその予約の値、`actor_admin_id`・`admin_id` は `NULL`、`detail` は `{"before": {"start_at": ミリ秒, "end_at": ミリ秒}, "after": {"start_at": ミリ秒, "end_at": ミリ秒}}`（片方だけ変えても両方を入れる。process/users.md#endpoints の `user_renamed` と同じ。tables.md#events）。状態は変わらないので `reservation_status` は書かない。断ったときは書かない（反映した自動の変化の記録を除く）。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 時間帯の変更で、変える側の時刻だけを送らせる | 画面が変えた欄を見分ける必要があり、API の入力の形が変わる（process/rules.md#requirement-notes。#change） |
| 時間帯の変更で、両方とも変えないときに断る | 画面が欄を触らずに決定しただけでエラーになる。機器の名前の変更の `unchanged` と扱いがそろわない（#change） |
| 時間帯の変更の記録に、変えた側の時刻だけを入れる | 1件だけでその時点の時間帯がわからない（process/users.md#common の `user_renamed` と同じ。#change） |
| 利用中の予約の開始の変更を、段 3 で別のコード（`STATE_IN_USE` など）で断る | 利用中の開始は必ず `nowMin` 以下なので、RSV-11 の開始の条件で断れる。判定が RSV-10 と RSV-11 の2か所に分かれる（#change-rules） |
| 変更前の開始時刻を過ぎているときも `RULE_PAST` にまとめる | 入力を直せば通るのか、開始そのものを変えられないのかを利用者が見分けられない（#change-rules） |
| 時間帯の変更の状態の誤りに `STATE_NOT_RESERVED` を使う | 利用中も受け付けるので、「予約済でない」という意味と合わない（#change-rules） |
| RSV-11 の終了の条件（変更前の終了時刻になる前）も段 4 で確かめる | 自動の変化を反映した後には必ず成り立ち、断る場合をテストで作れない（#change-rules） |
| 両方とも変えないときは段 3 以降を確かめずに `unchanged` を返す | 今の時間帯は段 4〜8 を必ず通るので、分岐を足しても結果が変わらない（#change-rules） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 時間帯の変更（#change-rules） | RSV-9、RSV-10、RSV-11、RSV-12、RSV-3、RSV-6、TIM-6、TIM-7 | data-model.md#reservations、external.md#api-list |
| `POST /api/reservations/{id}/change`（#change） | RSV-9、RSV-10、RSV-11、RSV-12、RSV-3、RSV-6、RSV-23、TIM-6、LOG-3 | data-model.md#reservations、external.md#api-list |
