# 予約状況と空きの一覧

## 位置づけ {#position}

機器を選んだときに見せる1日の予約状況と、すべての機器の空きの一覧を決める。どちらも読むだけの処理で、反映した自動の変化だけを書き込む。経路、共通の確かめる順、自動の変化の反映は process/ledger.md#common-checks と process/ledger.md#auto-transition-writes にある。判定の関数の形と確かめる順は process/rules.md#function-shape と process/rules.md#check-order にある。理由のコードの意味は process/error-codes.md#list にある。

## モジュール構造 {#modules}

関係するモジュールと、それぞれが使う先は次のとおり。依存は `api/` から `rules/`・`store/`・`lib/` への一方向で、`rules/` は `store/` と `api/` を使わない。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/api/devices.js` | 機器の一覧、追加、名前の変更、削除と、予約状況 | `api/auto.js`、`api/event.js`、`api/respond.js`、`lib/body.js`、`lib/time.js`、`lib/validate.js`、`rules/devices.js`、`rules/view.js`、`store/devices.js`、`store/events.js`、`store/reservations.js`、`store/settings.js` |
| `src/rules/devices.js` | 機器があるか、名前が重ならないか、削除できるかの判定 | 使わない |
| `src/rules/view.js` | 予約状況、空き、残りの期限、表示する期間の計算 | `lib/time.js`、`rules/reservations.js`、`rules/settings.js`、`rules/transitions.js` |
| `src/store/devices.js` | `devices` の読み書き | `store/query.js` |
| `src/store/reservations.js` | `reservations` の読み書き | `store/query.js` |
| `src/store/settings.js` | `settings` の読み書き | 使わない |

## 処理仕様 {#processing}

### 予約状況（`src/rules/devices.js`・`src/rules/view.js`。VIW-1, VIW-2） {#day-rules}

| 関数 | 引数 | 段 | 確かめること・すること | 戻り値 |
|---|---|---|---|---|
| `checkDeviceActive(device)` | store が番号で引いた機器の行（削除した行も含む。なければ `null`） | 2 | `null`、または `deleted_at` が `NULL` でなければ断る | `{ ok: true }` か `{ ok: false, code: 'NOT_FOUND_DEVICE' }` |
| `daySlots(reservations, dayStart, dayEnd)` | `reservations`：store が引いた、その機器の予約（状態で絞らない。#day-rules）。`dayStart`・`dayEnd`：日の範囲 | ― | 下の条件に合う予約を、開始時刻の順（同じなら番号の順）に並べて返す | 予約の配列（引数の要素をそのまま並べたもの） |

`daySlots` が残す予約：

| 条件 | 内容 | 要件 |
|---|---|---|
| 状態 | `reserved`・`in_use`（確保済み）、`finished`・`admin_finished`（利用があった）。`cancelled`・`no_show`・`admin_cancelled` は残さない | VIW-1 |
| 日にかかる | 長さが正なら `start_at < dayEnd かつ end_at > dayStart`（`[開始, 終了)` と日の範囲が重なる。TIM-2）。長さが0なら `dayStart <= start_at < dayEnd`（開始時刻を含む日に出す） | VIW-1, TIM-2, TIM-7 |

- `checkDeviceActive` は、予約状況・確保・予約なしの利用で使う。`checkDeviceRename`・`checkDeviceDelete` の段 2 も同じ判定なので、実装ではこの関数を呼んでよい。
- 長さ0の利用（TIM-7）は開始時刻を含む日に出す。`[s, s)` は TIM-2 の読み方ではどの日とも重ならないが、VIW-1 は利用があった予約を表示するとしている。0:00 ちょうどに始めて終えた利用は、重なりの式だけではどの日にも出ない。
- 日をまたぐ予約は、かかるすべての日に出る。開始・終了は切らずにそのまま返し、画面がその日の範囲に切って描く。終了時刻がちょうど日の始まりの予約（長さが正）は、その日には出ない（TIM-2）。
- 空きは返さない。空きは、確保済み（予約済・利用中）の時間帯のすき間として画面が描く（process/screens.md）。表示のためのもので、確保できるかの判定は確保の段 8 が行う（RSV-24）。
- 予約状況は自動の変化を反映した後のデータで作る（process/rules.md#preconditions）。猶予を過ぎた予約済はすでに無断不使用で、出ない。終了時刻を過ぎた利用中はすでに終了で、利用があった時間帯として出る。
- 学籍番号を返さないのは `api/` が応答を作るときに省くことで満たす（#day-rules）。`daySlots` は予約を選ぶだけで、項目を選ばない。

### 空きの一覧（`src/rules/view.js`。VIW-4, RSV-20） {#free-devices}

| 関数 | 引数 | 戻り値 |
|---|---|---|
| `deviceState(deviceActive, nowMin, settings)` | `deviceActive`：1つの機器の確保中（予約済・利用中）の予約の全件。`settings`：数値の履歴の全件（process/rules.md#setting-history） | `{ state, until }`。下の表。`until` はミリ秒か `null`。判定はなく、`{ ok }` の形にしない |

`deviceActive` のうち、状態が `reserved`・`in_use` で `start_at <= nowMin < end_at` のもの（現在時刻を含む確保。RSV-20、TIM-2）を「今の予約」とする。

| 今の予約 | `state` | `until` |
|---|---|---|
| ない | `free` | 状態が `reserved`・`in_use` で `start_at > nowMin` の予約のうち、最も早い `start_at`。なければ `null` |
| 利用中が1件 | `in_use` | その予約の `end_at` |
| 予約済が1件 | `reserved` | `graceEndAt(その予約, settings)`（process/rules.md#grace-end） |
| 2件以上 | ― | バグとして例外を投げる（process/rules.md#return-value。RSV-3 で同じ機器の確保中の予約は重ならない） |

- 空いているかの判定は、`checkVacant`（process/walk-ins.md#create-rules）と同じ条件にする。現在時刻を含む確保中の予約がないことを空き（RSV-20）とする。予約なしの利用の判定と表示が食い違わないように、条件を同じにする（実装では、今の予約を選ぶ内部の関数を `checkVacant` と共通にしてよい）。
- 自動の変化を反映した後のデータで作る（process/rules.md#preconditions）。今の予約が予約済なら、必ず猶予のうち（`nowMin < graceEndAt`）にある。猶予を過ぎた予約済はすでに無断不使用になっていて、今の予約にならない。このため `reserved` の `until` は必ず `nowMin` より後になる。
- `free` の `until` は次の確保の開始時刻にする（VIW-4）。日が違っても同じ値を返し、日付を付けるかは画面が決める（process/screens-user.md#free-devices）。予約済も利用中も「確保されている時間帯」なので両方を見る。
- FUT-5 でメンテナンスが加わったら、 `state` に `maintenance` を足し、`free` の `until` を次の確保の開始と次のメンテナンスの開始のうち早いほうにする（external.md#api-list）。
- 機器ごとの予約に分けるのは `api/`（#user-list）。番号で分けるだけで、判定ではない。

### `GET /api/devices/{id}/day?date=YYYY-MM-DD`（予約状況。VIW-1〜VIW-3, TIM-1） {#day}

利用者の画面の「機器の予約状況」で、機器と日を選んだとき・「最新にする」を押したとき・操作の後に呼ぶ（VIW-3）。経路の表では、認証の種類は「利用者」、包むかは「包まない」。識別の組は受け取らない（#user-list と同じ。external.md#api-list）。

要求：

| もの | 内容 |
|---|---|
| パスの `{id}` | 機器の番号。正の整数の形でなければ `NOT_FOUND_API`（process/ledger.md#request） |
| クエリの `date` | 日本時間の日（`YYYY-MM-DD`。external.md#time-format）。日は個人の情報ではないので URL に入れる。ないときも `INPUT_DATE`。同じ名前が2つあれば最初の値（`URLSearchParams.get`） |

処理：

1. 準備：利用者の Cookie の値のハッシュを求める（process/session.md#proof の 1）。
2. `clock()` で現在時刻を取り、`nowMin = floorMinute(now)`。
3. 共3（process/session.md#proof の 2）。`GET` なので共2・共4 はない。
4. 段 1：`parseDate(date)`（process/rules.md#formats）。日の範囲は `[dayStart, dayStart + DAY_MS)`。
5. `transactionSync` の中で：
   1. 自動の変化を反映する（process/rules.md#auto-transitions）。
   2. store が `{id}` の機器を削除した行も含めて引く（なければ `null`）。`checkDeviceActive`（#day-rules）。断られたら、そのコードを返す（反映した自動の変化は残る。process/devices.md#create）。
   3. store が、その機器の予約を `device_id = ? AND end_at >= dayStart AND start_at < dayEnd` で引き（`reservations_device_end`。tables.md#indexes）、`users` を結合して `name`・`cohort`・`intro` を付ける。状態では絞らない。
   4. `daySlots(予約, dayStart, dayEnd)`（#day-rules）で、表示する予約を選んで並べる。
6. 成功を返す（`Set-Cookie` で期限を延ばす。process/session.md#proof）。

決めたことと理由：

- SQL の条件は `end_at >= dayStart` にする。長さ0の利用を開始時刻を含む日に出す（#day-rules）ため、`>` ではなく `>=` にする。終了がちょうど日の始まりの予約（長さが正）も引かれるが、`daySlots` が落とす。`daySlots` が残すものを落とさない絞り方（process/rules.md#store-and-rules）。
- 状態は SQL で絞らない。VIW-1 の「表示する状態」は判定なので rules に置く（process/rules.md#store-and-rules）。その日にかかる予約だけなので、取消などを含めても NFR-3 の規模で小さい（1日20件、10倍でも200件）。先の予約も `end_at >= dayStart` に入るが、その機器の未来の予約だけで、履歴はたどらない。
- 応答の項目は `api/` が選ぶ（VIW-2）。下の表の項目だけを入れ、`users.student_id`・`role` は SQL でも引かない。
- 名前・期生・自己紹介は現在の値を返す（USR-7, USR-11）。予約は利用者の番号だけを持ち、表示のたびに `users` から引く（data-model.md#users）。
- 自己紹介は時間帯ごとに入れる。同じ利用者の時間帯が1日に何件もあれば同じ本文が繰り返されるが、1日の時間帯は NFR-3 の規模で20件ほどで、本文は200文字までなので小さい。利用者ごとにまとめた表を別に返す形にすると、画面でつなぎ合わせる処理が要る（external.md の採らなかった案の、内部の番号だけを返す案と同じ理由）。
- 段 1 で断るときは何も書かない。自動の変化も反映しない（process/users.md#common と同じ）。
- 削除した機器は `NOT_FOUND_DEVICE` にする。#user-list の一覧に出ない機器で、画面は一覧を読み直す（process/screens.md）。削除の時点の予約は、記録と予約の行に残る（LOG-2）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `date` | 引いた日（`formatDate(dayStart)`。送られた値と同じ） |
| `now` | 台帳の現在時刻（`formatDateTime(nowMin)`）。画面は、日の初期値（今日）・時刻の入力の初期値・過去の時間帯の表示をこれから作り、端末の時計に頼らない（TIM-1、external.md#time-format） |
| `slots` | `daySlots` が返した順の配列。1つは下の表 |

`slots` の1つ：

| 項目 | 内容 |
|---|---|
| `start`・`end` | `formatDateTime` の値。日をまたいでも切らない（画面が切って描く）。終了・管理者による終了では、利用した時間帯の終わり（tables.md#reservations） |
| `status` | `reserved`・`in_use`・`finished`・`admin_finished` のどれか（tables.md#reservations の値）。画面は前の2つを確保済み、後の2つを利用があった時間帯として区別して描く（VIW-1） |
| `user_id` | 利用者の内部の番号。いまの画面は使わない（external.md#api-list） |
| `name` | その利用者の現在の名前（VIW-2） |
| `cohort` | その利用者の現在の期生。教員は `null`（VIW-2「生徒は期生も」） |
| `intro` | その利用者の現在の自己紹介の本文（改行は LF）。持たなければ `null`（VIW-2、USR-11） |

- 学籍番号・生徒か教員か・予約の番号・予約なしの利用で始めたかは入れない。VIW-2 で学籍番号を除くほかは、要件の表示に要らないため。空きは返さない（#day-rules）。
- 予約がなければ `slots` は空の配列。

返しうるコード（確かめる順）：`NOT_FOUND_API`（`{id}` が正の整数の形でないときも）→ `AUTH_REQUIRED`・`AUTH_REVOKED` → `INPUT_DATE`（段 1）→ `NOT_FOUND_DEVICE`（段 2）。

記録：読むだけなので書かない。反映した自動の変化は記録する（data-model.md#events）。

### `GET /api/devices`（利用者の機器の一覧・空きの一覧。VIW-1, VIW-4, RSV-20） {#user-list}

利用者の画面で、空きの一覧と、予約状況・確保・予約なしの利用の機器の選択肢に使う。経路の表では、認証の種類は「利用者」、包むかは「包まない」。識別の組は受け取らない（見るだけで、利用者として操作しない。external.md#api-list の予約状況と同じ考え方）。

処理：

1. 準備（process/session.md#proof の 1）。
2. `clock()` で現在時刻を取り、`nowMin = floorMinute(now)`。
3. 共3（process/session.md#proof の 2）。`GET` なので共2・共4 はない。段 1 に当たるものはない。
4. `transactionSync` の中で：
   1. 自動の変化を反映する（process/rules.md#auto-transitions）。
   2. store が引く：削除していない機器（番号の順）、数値の履歴の全件、確保中の予約の全件（全機器。`status IN ('reserved', 'in_use')`。`reservations_status_start`。tables.md#indexes）。
   3. 機器ごとに、その機器の `device_id` を持つ予約を分け、`deviceState(その機器の予約, nowMin, 履歴)`（#free-devices）を呼ぶ。
5. 成功を返す（`Set-Cookie` で期限を延ばす。process/session.md#proof）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `devices` | 削除していない機器の配列。番号の順（作った順。機器の順番は requirements.md#out-of-scope で除かれている）。1つは下の表 |
| `now` | 台帳の現在時刻（`formatDateTime(nowMin)`。#day と同じ） |

`devices` の1つ：

| 項目 | 内容 |
|---|---|
| `id`・`name` | 機器の番号と現在の名前（process/devices.md#admin-list と同じ） |
| `state` | `free`（空いている）・`reserved`（現在時刻を含む予約済の予約がある。猶予のうち）・`in_use`（現在時刻を含む利用中の予約がある）のどれか（#free-devices） |
| `until` | いつまでか（`formatDateTime` の値）。`free` は次の確保の開始時刻で、なければ `null`。`reserved` は猶予の終わりと終了時刻のうち早いほう、`in_use` は終了時刻 |

- `now` を返す。予約状況（#day）は `date` を送らないと呼べないが、`now` はその応答で初めて得られる。画面は予約状況を出す前に必ずこの一覧を呼ぶので、ここで今日の日を決め、端末の時計を読まずに済む（TIM-1、process/screens.md#display-rules）。空きの一覧でも、`until` が今日かどうか（日付を付けるか）を `now` から決める（process/screens-user.md#free-devices）。管理者の一覧（process/devices.md#admin-list）には足さない（管理者の画面は日を使わない）。
- 空きの一覧のための API を別に作らない（external.md#api-list）。画面は予約状況を出す前にもこの一覧を呼ぶので、要求の数が増えない（NFR-2）。
- だれが使っているかは返さない。空きの一覧には出さないため（external.md#user-screens）。利用者の番号・名前・学籍番号は入れない（VIW-2）。
- 猶予の終わりは rules の1つの関数で求める（process/rules.md#grace-end の `graceEndAt`）。自動の変化の時刻と同じ値なので、`reserved` の `until` を過ぎた後に呼ぶと、その機器は無断不使用を反映した後の状態で返る。
- `state` の値は足すだけにする。FUT-5 でメンテナンスが加わったら `maintenance` を足す（process/ledger.md#version-mismatch の決まり。古い画面は知らない値を受けたら汎用の表示にする。process/screens-user.md#free-devices）。

返しうるコード（確かめる順）：`NOT_FOUND_API` → `AUTH_REQUIRED` → `AUTH_REVOKED`。

記録：読むだけなので書かない。

予約状況（`GET /api/devices/{id}/day`）は予約の操作の機能で決めた（#day）。予約の状態・日本時間の日の範囲・利用者の名前を扱い、予約がないうちは手で確かめられないため。機器ごとの予約の管理者向けの一覧（`GET /api/admin/devices/{id}/reservations`）は、予約の管理（MNG-3）の機能で決めた（process/admin-reservations.md#list）。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 予約状況（`GET /api/devices/{id}/day`）を機器の機能に含める | 予約の状態・日の範囲の部品を先に作ることになり、予約がないうちは手で確かめられない（#user-list） |
| 予約状況の SQL で、表示する状態だけを引く | VIW-1 の判定が SQL に入る（process/rules.md#store-and-rules）。その日にかかる予約だけなので、絞らなくても小さい（#day） |
| 予約状況で、利用者の `role` や予約の番号も返す | 要件の表示に要らない（#day） |
| 予約状況で、自己紹介を利用者ごとの表にまとめて返す | 画面でつなぎ合わせる処理が要る。時間帯ごとに入れても小さい（#day） |
| 空きの一覧で、機器ごとに確保中の予約を SQL で引く | 機器の数だけ SQL を実行する。全機器の確保中の予約を1回で引いても小さい（#user-list、tables.md#indexes） |
| 予約状況で、表示する状態を store の SQL で絞る | VIW-1 の判定が SQL に入り、DB なしで確かめられない（process/rules.md#store-and-rules、#day-rules） |
| 長さ0の利用を重なりの式どおりどの日にも出さない | 0:00 ちょうどに始めて終えた利用が表示されず、VIW-1「利用があった予約も表示する」に反する（#day-rules） |
| 台帳が空きの時間帯も計算して返す | 表示のためだけの値で、確保できるかは段 8 で決まる。画面がすき間から描けば足りる（#day-rules） |
| 空きの一覧で、今の予約が2件あるときは利用中を優先する | RSV-3 により起きないデータで、起きたら別の誤りがある。黙って1件を選ぶと気づけない（#free-devices） |
| 予約状況の最初の日を端末の時計から作り、応答の `now` と違えば呼び直す | API は変えずに済むが、process/screens.md#display-rules の「端末の時計を読まない」に例外ができる。`GET /api/devices` に `now` を足せば例外なしで済む（#user-list） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 予約状況（#day-rules） | VIW-1、VIW-2 | architecture.md#request-flow、external.md#api-list |
| 空きの一覧（#free-devices） | VIW-4、RSV-20 | architecture.md#request-flow、external.md#api-list |
| `GET /api/devices/{id}/day?date=YYYY-MM-DD`（#day） | VIW-1、VIW-2、VIW-3、TIM-1 | architecture.md#request-flow、external.md#api-list |
| `GET /api/devices`（#user-list） | VIW-1、VIW-4、RSV-20 | architecture.md#request-flow、external.md#api-list |
