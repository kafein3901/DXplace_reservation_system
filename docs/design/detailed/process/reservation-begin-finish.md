# 利用開始と利用終了

## 位置づけ {#position}

確保した予約で機器を使い始める処理と、使い終える処理を決める。経路、共通の確かめる順、自動の変化の反映は process/ledger.md#common-checks と process/ledger.md#auto-transition-writes にある。判定の関数の形と確かめる順は process/rules.md#function-shape と process/rules.md#check-order にある。理由のコードの意味は process/error-codes.md#list にある。

## モジュール構造 {#modules}

関係するモジュールと、それぞれが使う先は次のとおり。依存は `api/` から `rules/`・`store/`・`lib/` への一方向で、`rules/` は `store/` と `api/` を使わない。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/api/reservations.js` | 確保、予約なしの利用、自分の予約の一覧、取消、変更、利用開始、利用終了 | `api/event.js`、`api/user-input.js`、`lib/time.js`、`rules/reservations.js`、`rules/view.js`、`store/devices.js`、`store/events.js`、`store/reservations.js`、`store/settings.js` |
| `src/rules/reservations.js` | 要件ごとの判定と、それを順に呼ぶ操作ごとの判定 | `lib/time.js`、`rules/devices.js`、`rules/settings.js` |
| `src/rules/transitions.js` | 起きるはずの自動の変化と、猶予の終わりの計算 | `lib/time.js`、`rules/settings.js` |
| `src/store/reservations.js` | `reservations` の読み書き | `store/query.js` |

## 処理仕様 {#processing}

### 利用開始（`src/rules/reservations.js`。RSV-14〜RSV-16, RSV-6, TIM-4） {#begin-rules}

要件ごとの関数（process/rules.md#two-steps）を2つ足す。条件は process/reservations.md#create-rules の関数と同じで、返すコードが違う（実装では process/reservations.md#create-rules の関数を呼び、断ったときにコードを置き換えてよい）。

| 関数 | 段 | 確かめること | コード |
|---|---|---|---|
| `checkBeginLength(nowMin, end, limitMinutes)` | 6 | `checkLength(nowMin, end, limitMinutes)` と同じ（RSV-6「開始時刻より前の利用開始（RSV-15）」、RSV-15「変更後の長さにも上限を適用する」） | `RULE_BEGIN_LENGTH` |
| `checkBeginOverlap(deviceActive, nowMin, start, excludeId)` | 8 | `checkOverlap(deviceActive, nowMin, start, excludeId)` と同じ。`[nowMin, 開始)` に、その予約を除く予約済・利用中がない（RSV-15「現在時刻から開始時刻までの間に、同じ機器を確保している他の予約がない」、TIM-2） | `RULE_BEGIN_OVERLAP` |

操作ごとの関数：

| 関数 | 引数 |
|---|---|
| `checkBegin({ user, reservation, nowMin, settings, deviceActive })` | `user`：識別の組で引いた利用者（process/users.md#acting-user。なければ `null`）。`reservation`：store が番号で引いた予約（状態を問わない。なければ `null`）。`settings`：数値の履歴の全件（process/rules.md#setting-history）。`deviceActive`：その予約の機器の予約済・利用中の全件（その予約自身を含む） |

下の表で、`r` は `reservation`、「前倒し」は `nowMin < r.start_at` をいう。

| 段 | 確かめること | コード |
|---|---|---|
| 1 | （`api/` が先に確かめる）`validateRole` → `validateStudentId` | `INPUT_ROLE`・`INPUT_STUDENT_ID` |
| 2 | `user` が `null` でない → `r` が `null` でなく、`r.user_id` が `user.id` と同じ（process/my-reservations.md#list-and-cancel の `checkCancel` と同じ） | `NOT_FOUND_USER` → `NOT_FOUND_RESERVATION` |
| 3 | `r.status` が `reserved` | `STATE_NOT_RESERVED` |
| 4・5 | なし（下の注） | ― |
| 6 | 前倒しのときだけ `checkBeginLength(nowMin, r.end_at, settingAt(settings, 'max_length_minutes', nowMin))` | `RULE_BEGIN_LENGTH` |
| 7 | なし（件数は変わらない。予約済も利用中も RSV-4 で数える） | ― |
| 8 | 前倒しのときだけ `checkBeginOverlap(deviceActive, nowMin, r.start_at, r.id)` | `RULE_BEGIN_OVERLAP` |

受け付けるときは `{ ok: true, start }` を返す（process/rules.md#return-value の「ルールで決まる値」。RSV-15, TIM-4）。`start` は、前倒しなら `nowMin`、そうでなければ `r.start_at`。`api/` はこの `start` をそのまま `start_at` に書く（#begin-rules）。

- 段 4・5 を確かめない。自動の変化を反映した後のデータ（process/rules.md#preconditions）では、予約済は必ず `nowMin < min(開始 + 猶予, 終了)` になっている（process/rules.md#due-transitions）。このため、猶予のうち（RSV-13）であること、猶予より短い予約では終了時刻まで（RSV-16）であること、終了 > `nowMin` は、段 3 を通れば必ず成り立つ。前倒しでも、新しい開始 `nowMin` は今の開始より前なので、終了 > 開始は必ず成り立つ。断る場合をテストで作れない判定を置かない（process/walk-ins.md#create-rules の段 5、process/reservation-change.md#change-rules の RSV-11 の終了の条件と同じ考え方）。
- 状態のコードは `STATE_NOT_RESERVED` を使う。利用開始できるのは予約済だけで、意味がそのまま合う。2回目の利用開始（すでに利用中）も成功として返さず、これで断る（process/my-reservations.md#list-and-cancel の取消と同じ）。
- 前倒しでないとき（開始時刻ちょうど、猶予のうち）は、時刻を変えず段 6・8 を確かめない。時間帯は確保したときのままで、長さも重なりも変わらない。上限を下げた後でも、確保済みの予約は開始時刻を過ぎれば利用開始できる（RSV-25「すでに確保された予約は、数値の変更によって取り消されない」）。
- 前倒しの長さは RSV-12 の緩和を使わない。RSV-6 は前倒し（RSV-15）を、時間帯の変更（「ただし RSV-12 による」）と別に挙げているので、`nowMin` の時点の上限以下であることだけを確かめる。上限ちょうどの予約は前倒しできず、開始時刻まで待てば始められる。
- 前倒しを断るコードを process/reservations.md#create-rules のものと分ける。確保の `RULE_OVERLAP`・`RULE_LENGTH` は「時刻を直せば通る」ものだが、利用開始には入力がなく、「開始時刻まで待てば始められる」という意味になる。画面がコードだけで文を決められるように分ける（`RULE_DEVICE_BUSY`・`RULE_START_PASSED` と同じ考え方）。重なりと長さで別のコードにし、どちらのルールで断ったかをテストで確かめられるようにする（RSV-27）。
- 前倒しに「何分前から」の制限を置かない。要件にない。長さの上限（段 6）があるので、前倒しできるのは `nowMin` が「終了 − 上限」以降のときに限られる。
- 重なりは `[nowMin, 開始)` だけを見る（RSV-15 の書き方どおり）。`[開始, 終了)` は確保・変更の時点で重ならないことを確かめてあるので、`[nowMin, 終了)` を見ても結果は同じ。同じ人の予約も「他の予約」として断る（RSV-3）。終了時刻がちょうど `nowMin` の予約は、反映した後には解放されていて妨げない（RSV-22）。
- 猶予は書き換えた開始時刻の時点の値になる。利用中になるので猶予はもう使わない（process/rules.md#due-transitions は利用中を終了時刻で見る）。
- `walk_in` は変えない。予約で始めたものは、利用中になっても件数に数える（RSV-5）。
- 機器は確かめない。予約済の予約の機器は削除されていない（process/my-reservations.md#list-and-cancel）。

### 利用終了（`src/rules/reservations.js`。RSV-18, RSV-19, TIM-4, TIM-7） {#finish-rules}

操作ごとの関数だけを足す（要件ごとの関数は状態の確かめだけで、段 3 に書く）。

| 関数 | 引数 |
|---|---|
| `checkFinish({ user, reservation, nowMin })` | `user`・`reservation`：`checkBegin`（#begin-rules）と同じ |

| 段 | 確かめること | コード |
|---|---|---|
| 1 | （`api/` が先に確かめる）`validateRole` → `validateStudentId` | `INPUT_ROLE`・`INPUT_STUDENT_ID` |
| 2 | `user` が `null` でない → `r` が `null` でなく、`r.user_id` が `user.id` と同じ（process/my-reservations.md#list-and-cancel の `checkCancel` と同じ） | `NOT_FOUND_USER` → `NOT_FOUND_RESERVATION` |
| 3 | `r.status` が `in_use` | `STATE_NOT_IN_USE` |
| 4〜8 | なし（下の注） | ― |

受け付けるときは `{ ok: true, end: nowMin }` を返す（process/rules.md#return-value の「ルールで決まる値」。RSV-18, TIM-4）。`api/` はこの `end` をそのまま `end_at` に書く（#finish-rules）。

- 段 4 を確かめない。反映した後のデータ（process/rules.md#preconditions）では、終了時刻が `nowMin` 以下の利用中はすでに終了になっている（RSV-19）。段 3 を通った利用中は必ず `nowMin < r.end_at` で、新しい終了 `nowMin` は今の終了より前になる。
- 段 5 を当てはめない（TIM-7、process/rules.md#check-order の注）。利用中の開始は必ず `nowMin` 以下なので、新しい終了 `nowMin` は開始以上になる。開始と同じ分に終えたら長さ0（開始 = 終了）になり、それを認める。
- 段 6〜8 はない。時間帯を縮めるだけで、長さ・件数・重なりは悪くならない。
- 予約なしの利用で始めたものも同じに扱う（RSV-17「利用中の予約として扱う」）。
- 状態のコードは新しく `STATE_NOT_IN_USE` にする。基本設計（external.md#response-format）で例に挙げた名前。予約済の利用終了、2回目の利用終了（すでに終了）もこれで断る。
- 管理者による終了（MNG-3）は別の関数にする。本人のものかの確かめ（段 2）がなく、`cause` を書く（process/admin-reservations.md#cancel-and-finish の `checkAdminFinish`）。

### `POST /api/reservations/{id}/begin`（利用開始。RSV-14〜RSV-16, RSV-6, RSV-23, TIM-4, LOG-3） {#begin}

利用者の画面の「自分の予約」で、予約済の予約の「利用開始」を押したときに呼ぶ。経路の表では、認証の種類は「利用者」、包むかは「包まない」。

要求：

| もの | 内容 |
|---|---|
| パスの `{id}` | 予約の番号。正の整数の形でなければ `NOT_FOUND_API`（process/ledger.md#request） |
| 本文の `role`・`student_id` | 識別の組（process/users.md#acting-user）。文字列で、省略できない |

開始時刻は受け取らない（RSV-15、TIM-4、RSV-24）。`start` が送られても、知らない項目として無視する（process/ledger.md#request）。

処理：

1. 準備：本文を読む。利用者の Cookie の値のハッシュを求める（process/session.md#proof の 1）。
2. `clock()` で現在時刻 `now` を取り、`nowMin = floorMinute(now)`。
3. 共2（`Origin`）→ 共3（process/session.md#proof の 2）→ 共4（本文が JSON のオブジェクトで、`role`・`student_id` が文字列であること）。
4. 段 1：`validateRole` → `validateStudentId`（process/users.md#acting-user）。
5. `transactionSync` の中で：
   1. 自動の変化を反映する（process/rules.md#auto-transitions）。
   2. store が引く：識別の組の利用者（process/users.md#acting-user）、`{id}` の予約（状態を問わない。なければ `null`）、数値の履歴の全件、その予約の `device_id` の機器の予約済・利用中の全件（`reservations_device_status`。その予約自身を含む）。予約が `null` なら機器の予約は空の配列とする（process/reservation-change.md#change と同じ）。
   3. `checkBegin`（#begin-rules）。断られたら、そのコードを返す（反映した自動の変化は残る。process/devices.md#create）。
   4. 予約の `status` を `in_use` に、`start_at` を返された `start` にする（前倒しでなければ値は変わらない）。`end_at`・`cause`・`walk_in`・`device_id` は変えない。記録を書く。
6. 成功を返す（`Set-Cookie` で期限を延ばす。process/session.md#proof）。

決めたことと理由：

- 予約は番号だけで引き、本人のものかは rules が確かめる（process/my-reservations.md#cancel と同じ）。
- 段 1 で断るときは何も書かない。自動の変化も反映しない（process/reservations.md#create と同じ）。
- 開始時刻は rules が返した値を書く（process/rules.md#return-value）。`api/` は前倒しかどうかを自分で決めない。
- 自動の変化を先に反映する（RSV-22）。開始時刻＋猶予（猶予より短い予約は終了時刻。RSV-16）がちょうど `nowMin` の予約済は 手順 5.1 で無断不使用になり、利用開始は `STATE_NOT_RESERVED` になる。`[nowMin, 開始)` にかかる他の予約のうち、終了時刻がちょうど `nowMin` の利用中、無断不使用になる時刻がちょうど `nowMin` の予約済は、先に解放されていて前倒しを妨げない。
- ほぼ同時の操作（RSV-3, RSV-23）では、3 の後から 5 の終わりまでに `await` がないので、包まなくても割り込まれない。前倒しと、同じ機器の `[nowMin, 開始)` にかかる確保・予約なしの利用・時間帯の変更が同時なら、先に処理された方の行を見て、後の方が断られる（後が前倒しなら `RULE_BEGIN_OVERLAP`、後が確保などなら `RULE_OVERLAP`・`RULE_DEVICE_BUSY`）。同じ予約への利用開始と取消・機器の削除が同時なら、後の方が状態で断られる。同じ予約への利用開始を2つ同時に送ると、後の要求は `STATE_NOT_RESERVED`。
- 時刻は、TIM-4 と TIM-5 に合わせる。前倒しの開始時刻は `nowMin`（秒を切り捨てる。TIM-4）。記録の `at` は `now`（秒を切り捨てない。TIM-5）。

応答の `data`：process/reservations.md#create と同じ形（`id`・`device_id`・`start`・`end`・`status`）。`start` は書いた後の値（前倒しなら `formatDateTime(nowMin)`）、`status` は `in_use`。画面は成功したら自分の予約と予約状況を取り直す（VIW-3）。

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API`（`{id}` が正の整数の形でないときも） | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `AUTH_REQUIRED`・`AUTH_REVOKED` | 共3 |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `INPUT_ROLE` → `INPUT_STUDENT_ID` | 1 |
| 6 | `NOT_FOUND_USER` → `NOT_FOUND_RESERVATION` | 2 |
| 7 | `STATE_NOT_RESERVED` | 3 |
| 8 | `RULE_BEGIN_LENGTH` | 6 |
| 9 | `RULE_BEGIN_OVERLAP` | 8 |

記録（`events`。LOG-1, LOG-3）：`at = now`、`actor_kind = 'user'`、`kind = 'reservation_status'`、`reservation_id`・`device_id`・`user_id` はその予約の値、`actor_admin_id`・`admin_id` は `NULL`。`detail` は次の形：

| 場合 | `detail` |
|---|---|
| 前倒し（開始時刻を書き換えた） | `{"from": "reserved", "to": "in_use", "start_at": {"before": ミリ秒, "after": ミリ秒}}` |
| 前倒しでない | `{"from": "reserved", "to": "in_use"}` |

前倒しでも `reservation_time_changed` は書かない（1回の操作を1行にする。tables.md#events、data-model.md#events）。断ったときは書かない（反映した自動の変化の記録を除く）。

### `POST /api/reservations/{id}/finish`（利用終了。RSV-18, RSV-19, RSV-23, TIM-4, TIM-7, LOG-3） {#finish}

利用者の画面の「自分の予約」で、利用中の予約の「利用終了」を押したときに呼ぶ。経路の表では、認証の種類は「利用者」、包むかは「包まない」。

要求：#begin と同じ（パスの `{id}` と本文の識別の組だけ）。終了時刻は受け取らない（RSV-18、TIM-4）。`end` が送られても無視する（process/ledger.md#request）。

処理：#begin と同じ流れで、5 を次のようにする。

1. 自動の変化を反映する（process/rules.md#auto-transitions）。
2. store が引く：識別の組の利用者（process/users.md#acting-user）、`{id}` の予約（状態を問わない。なければ `null`）。数値の履歴と機器の予約は引かない。
3. `checkFinish`（#finish-rules）。断られたら、そのコードを返す（反映した自動の変化は残る）。
4. 予約の `status` を `finished` に、`end_at` を返された `end`（`nowMin`）に、`released_at` を `now`（秒を切り捨てない。記録の `at` と同じ。tables.md#reservations）にする。`cause` は `NULL` のまま、`start_at`・`walk_in`・`device_id` は変えない。記録を書く。

決めたことと理由：

- 終了は、本人の操作でも自動でも `finished` にする（tables.md#reservations、data-model.md#state-transitions）。どちらによるかは記録の `actor_kind` で区別する。
- 自動の変化を先に反映する（RSV-19, RSV-22）。終了時刻がちょうど `nowMin` の利用中は 手順 5.1 で自動で終了になり（`end_at` は変わらない）、利用終了は `STATE_NOT_IN_USE` になる。
- 直ちに解放する（RSV-19）。状態を `finished` にした時点で重なりの対象から外れる。`[nowMin, 元の終了)` は、その場で確保・予約なしの利用ができる。
- 長さ0を認める（TIM-7）。予約なしの利用・前倒しの利用開始と同じ分に終えると `start_at = end_at` になる。表に「終了 > 開始」の制約はない（tables.md#reservations）。予約状況では開始時刻を含む日に出る（process/availability.md#day-rules）。
- ほぼ同時の操作（RSV-23）では、3 の後から 5 の終わりまでに `await` がないので、包まなくても割り込まれない。同じ予約への利用終了を2つ同時に送ると、後の要求は `STATE_NOT_IN_USE`。利用終了と終了時刻の延長が同時なら、先に処理された方の結果を見て、後の延長は `STATE_NOT_ACTIVE`、後の利用終了は延長後の予約を終える。
- 時刻は、TIM-4 と TIM-5 に合わせる。終了時刻は `nowMin`（TIM-4）。記録の `at` は `now`（TIM-5）。

応答の `data`：process/reservations.md#create と同じ形。`end` は `formatDateTime(nowMin)`、`status` は `finished`。画面は成功したら自分の予約と予約状況を取り直す（VIW-3）。

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API`（`{id}` が正の整数の形でないときも） | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `AUTH_REQUIRED`・`AUTH_REVOKED` | 共3 |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `INPUT_ROLE` → `INPUT_STUDENT_ID` | 1 |
| 6 | `NOT_FOUND_USER` → `NOT_FOUND_RESERVATION` | 2 |
| 7 | `STATE_NOT_IN_USE` | 3 |

記録（`events`。LOG-1, LOG-3）：`at = now`、`actor_kind = 'user'`、`kind = 'reservation_status'`、`reservation_id`・`device_id`・`user_id` はその予約の値、`actor_admin_id`・`admin_id` は `NULL`、`detail` は `{"from": "in_use", "to": "finished", "end_at": {"before": ミリ秒, "after": ミリ秒}}`（予定していた終了時刻を `before` に残す。tables.md#reservations）。自動の終了（RSV-19）は `end_at` を書き換えないので、その記録の `detail` に `end_at` は入らない。断ったときは書かない（反映した自動の変化の記録を除く）。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 前倒しの利用開始で断るときに `RULE_OVERLAP`・`RULE_LENGTH` を使う | 確保では「時刻を直せば通る」、利用開始では「開始時刻まで待てば始められる」と、同じコードで直し方が変わる。画面がコードだけで文を決められず、操作とコードの組で文を引く仕組みが要る（#begin-rules） |
| 前倒しの利用開始で断るときのコードを1つにまとめる | 重なりと長さのどちらで断ったかをコードで見分けられず、RSV-27 のテストで確かめられない（#begin-rules） |
| 前倒しの利用開始の長さに RSV-12 の緩和（変更前の長さ以下なら受け付ける）を当てはめる | RSV-6 は前倒し（RSV-15）を時間帯の変更（RSV-12 による）と別に挙げている（#begin-rules） |
| 前倒しの利用開始に「何分前から」の制限を置く | 要件にない。長さの上限があるので、前倒しは終了時刻の上限の長さ前までに収まる（#begin-rules） |
| 2回目の利用開始を成功として返す | 取消と同じく、何が起きたかが曖昧になる（process/my-reservations.md#list-and-cancel、#begin-rules） |
| 利用終了で段 4（終了時刻を過ぎていないか）を確かめる | 反映した後には、終了時刻が `nowMin` 以下の利用中は残っていない。断る場合をテストで作れない（#finish-rules） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 利用開始（#begin-rules） | RSV-14、RSV-15、RSV-16、RSV-6、TIM-4 | data-model.md#reservations、external.md#api-list |
| 利用終了（#finish-rules） | RSV-18、RSV-19、TIM-4、TIM-7 | data-model.md#reservations、external.md#api-list |
| `POST /api/reservations/{id}/begin`（#begin） | RSV-14、RSV-15、RSV-16、RSV-6、RSV-23、TIM-4、LOG-3 | data-model.md#reservations、external.md#api-list |
| `POST /api/reservations/{id}/finish`（#finish） | RSV-18、RSV-19、RSV-23、TIM-4、TIM-7、LOG-3 | data-model.md#reservations、external.md#api-list |
