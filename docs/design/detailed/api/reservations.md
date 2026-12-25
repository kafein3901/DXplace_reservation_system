# 予約状況と確保の API

すべての API に共通のことは api.md にある。

## `GET /api/devices/{id}/day?date=YYYY-MM-DD`（予約状況。VIW-1〜VIW-3, TIM-1） {#day}

利用者の画面の「機器の予約状況」で、機器と日を選んだとき・「最新にする」を押したとき・操作の後に呼ぶ（VIW-3）。経路の表では、認証の種類は「利用者」、包むかは「包まない」。識別の組は受け取らない（api/devices.md#user-list と同じ。screens-and-api.md#api-list）。

要求：

| もの | 内容 |
|---|---|
| パスの `{id}` | 機器の番号。正の整数の形でなければ `NOT_FOUND_API`（api.md#request） |
| クエリの `date` | 日本時間の日（`YYYY-MM-DD`。screens-and-api.md#time-format）。日は個人の情報ではないので URL に入れる。ないときも `INPUT_DATE`。同じ名前が2つあれば最初の値（`URLSearchParams.get`） |

処理：

1. 準備：利用者の Cookie の値のハッシュを求める（api/session.md#proof の 1）。
2. `clock()` で現在時刻を取り、`nowMin = floorMinute(now)`。
3. 共3（api/session.md#proof の 2）。`GET` なので共2・共4 はない。
4. 段 1：`parseDate(date)`（rules/time.md#formats）。日の範囲は `[dayStart, dayStart + DAY_MS)`。
5. `transactionSync` の中で：
   1. 自動の変化を反映する（rules.md#auto-transitions）。
   2. store が `{id}` の機器を削除した行も含めて引く（なければ `null`）。`checkDeviceActive`（rules/view.md#day）。断られたら、そのコードを返す（反映した自動の変化は残る。api/devices.md#create）。
   3. store が、その機器の予約を `device_id = ? AND end_at >= dayStart AND start_at < dayEnd` で引き（`reservations_device_end`。schema.md#indexes）、`users` を結合して `name`・`cohort`・`intro` を付ける。状態では絞らない。
   4. `daySlots(予約, dayStart, dayEnd)`（rules/view.md#day）で、表示する予約を選んで並べる。
6. 成功を返す（`Set-Cookie` で期限を延ばす。api/session.md#proof）。

決めたことと理由：

- SQL の条件は `end_at >= dayStart` にする。長さ0の利用を開始時刻を含む日に出す（rules/view.md#day）ため、`>` ではなく `>=` にする。終了がちょうど日の始まりの予約（長さが正）も引かれるが、`daySlots` が落とす。`daySlots` が残すものを落とさない絞り方（rules.md#store-and-rules）。
- 状態は SQL で絞らない。VIW-1 の「表示する状態」は判定なので rules に置く（rules.md#store-and-rules）。その日にかかる予約だけなので、取消などを含めても NFR-3 の規模で小さい（1日20件、10倍でも200件）。先の予約も `end_at >= dayStart` に入るが、その機器の未来の予約だけで、履歴はたどらない。
- 応答の項目は `api/` が選ぶ（VIW-2）。下の表の項目だけを入れ、`users.student_id`・`role` は SQL でも引かない。
- 名前・期生・自己紹介は現在の値を返す（USR-7, USR-11）。予約は利用者の番号だけを持ち、表示のたびに `users` から引く（domain-model.md#users）。
- 自己紹介は時間帯ごとに入れる。同じ利用者の時間帯が1日に何件もあれば同じ本文が繰り返されるが、1日の時間帯は NFR-3 の規模で20件ほどで、本文は200文字までなので小さい。利用者ごとにまとめた表を別に返す形にすると、画面でつなぎ合わせる処理が要る（screens-and-api.md の採らなかった案の、内部の番号だけを返す案と同じ理由）。
- 段 1 で断るときは何も書かない。自動の変化も反映しない（api/me.md#common と同じ）。
- 削除した機器は `NOT_FOUND_DEVICE` にする。api/devices.md#user-list の一覧に出ない機器で、画面は一覧を読み直す（screens.md）。削除の時点の予約は、記録と予約の行に残る（LOG-2）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `date` | 引いた日（`formatDate(dayStart)`。送られた値と同じ） |
| `now` | 台帳の現在時刻（`formatDateTime(nowMin)`）。画面は、日の初期値（今日）・時刻の入力の初期値・過去の時間帯の表示をこれから作り、端末の時計に頼らない（TIM-1、screens-and-api.md#time-format） |
| `slots` | `daySlots` が返した順の配列。1つは下の表 |

`slots` の1つ：

| 項目 | 内容 |
|---|---|
| `start`・`end` | `formatDateTime` の値。日をまたいでも切らない（画面が切って描く）。終了・管理者による終了では、利用した時間帯の終わり（schema.md#reservations） |
| `status` | `reserved`・`in_use`・`finished`・`admin_finished` のどれか（schema.md#reservations の値）。画面は前の2つを確保済み、後の2つを利用があった時間帯として区別して描く（VIW-1） |
| `user_id` | 利用者の内部の番号。いまの画面は使わない（screens-and-api.md#api-list） |
| `name` | その利用者の現在の名前（VIW-2） |
| `cohort` | その利用者の現在の期生。教員は `null`（VIW-2「生徒は期生も」） |
| `intro` | その利用者の現在の自己紹介の本文（改行は LF）。持たなければ `null`（VIW-2、USR-11） |

- 学籍番号・生徒か教員か・予約の番号・予約なしの利用で始めたかは入れない。VIW-2 で学籍番号を除くほかは、要件の表示に要らないため。空きは返さない（rules/view.md#day）。
- 予約がなければ `slots` は空の配列。

返しうるコード（確かめる順）：`NOT_FOUND_API`（`{id}` が正の整数の形でないときも）→ `AUTH_REQUIRED`・`AUTH_REVOKED` → `INPUT_DATE`（段 1）→ `NOT_FOUND_DEVICE`（段 2）。

記録：読むだけなので書かない。反映した自動の変化は記録する（logging.md#events）。

## `POST /api/reservations`（予約の確保。RSV-2〜RSV-6, RSV-23, TIM-6, LOG-3） {#create}

利用者の画面の「確保」で決定したときに呼ぶ。経路の表では、認証の種類は「利用者」、包むかは「包まない」。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `role`・`student_id` | 文字列 | できない | 識別の組（api/me.md#acting-user） |
| `device_id` | 数値 | できない | 機器の番号。正の整数（`Number.isSafeInteger` で1以上） |
| `start` | 文字列 | できない | 開始時刻（`YYYY-MM-DDTHH:mm`、日本時間） |
| `end` | 文字列 | できない | 終了時刻（同じ形） |

処理：

1. 準備：本文を読む。利用者の Cookie の値のハッシュを求める（api/session.md#proof の 1）。
2. `clock()` で現在時刻 `now` を取り、`nowMin = floorMinute(now)`。
3. 共2（`Origin`）→ 共3（api/session.md#proof の 2）→ 共4（本文が JSON のオブジェクトで、`role`・`student_id`・`start`・`end` が文字列、`device_id` が正の安全な整数であること）。
4. 段 1：`validateRole` → `validateStudentId`（api/me.md#acting-user）→ `parseDateTime(start)` → `parseDateTime(end)`（rules/time.md#formats）。
5. `transactionSync` の中で：
   1. 自動の変化を反映する（rules.md#auto-transitions）。
   2. store が引く：識別の組の利用者（api/me.md#acting-user）、`device_id` の機器（削除した行も含む）、数値の履歴の全件、その利用者の予約済・利用中の全件（`reservations_user_status`）、その機器の予約済・利用中の全件（`reservations_device_status`）。利用者が `null` なら利用者の予約は空の配列とする（段 2 で断られるので使われない）。機器が `null` のときも同じ。
   3. `checkReserve`（rules/reservations.md#create）。断られたら、そのコードを返す（反映した自動の変化は残る。api/devices.md#create）。
   4. `reservations` に1行足す：`device_id`、`user_id`、`start_at`・`end_at` は段 1 で直したミリ秒、`status = 'reserved'`、`cause = NULL`、`walk_in = 0`、`created_at = now`。記録を書く。
6. 成功を返す（`Set-Cookie` で期限を延ばす。api/session.md#proof）。

決めたことと理由：

- `device_id` の形は共4 で確かめる。パスの `{id}` は形が違えば `NOT_FOUND_API` にする（api.md#request）が、本文の項目は型の誤りとして `INPUT_BODY` にする（error-codes.md#input）。小数・0・負の数・文字列もここで断るので、store は整数で引くだけでよい。
- 段 1 で断るときは何も書かない。自動の変化も反映しない（api/me.md#common と同じ）。
- ほぼ同時の確保（RSV-3, RSV-4, RSV-23）では、3 の後から 5 の終わりまでに `await` がないので、包まなくても割り込まれない。同じ機器の重なる時間帯を2つ同時に送ると、後の要求は先の行を見て `RULE_OVERLAP` になる。同じ人が件数の上限 − 1 の状態で別の機器を2つ同時に送ると、後の要求は `RULE_COUNT` になる。予約の表には重なりを禁じる制約がない（domain-model.md#reservations）ので、守りはこの判定だけ。
- 機器の削除と同時の確保（RSV-23）は、削除の後に処理されれば `NOT_FOUND_DEVICE`、前なら削除で `admin_cancelled` になる（api/devices.md#delete）。
- 自動の変化を先に反映する（RSV-22）。終了時刻がちょうど `nowMin` の利用中は 手順 5.1 で終了になり、その時刻から始まる確保を妨げない。猶予を過ぎた予約済は無断不使用になり、件数にも重なりにも入らない。
- 時刻は入力どおりにする。確保は境界を台帳が決めない（TIM-4 の対象でない）。`created_at` と記録の `at` は `now`（秒を切り捨てない。TIM-5）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `id` | 予約の番号 |
| `device_id` | 機器の番号 |
| `start`・`end` | `formatDateTime` の値（送られた値と同じ） |
| `status` | `reserved` |

画面は成功したら予約状況を取り直す（VIW-3、screens-and-api.md#user-screens）。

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

記録（`events`。LOG-1, LOG-3）：`at = now`、`actor_kind = 'user'`、`kind = 'reservation_created'`、`reservation_id`・`device_id`・`user_id` はその予約の値、`actor_admin_id`・`admin_id` は `NULL`、`detail` は `{"start_at": ミリ秒, "end_at": ミリ秒}`（schema.md#events）。断ったときは書かない（反映した自動の変化の記録を除く）。

## 台帳の層のテストの観点（予約状況・確保） {#test-points}

| ID | 確かめること |
|---|---|
| RSV-2, RSV-5 | 確保すると `reservations` に1行でき（`reserved`、`walk_in = 0`、`start_at`・`end_at` は日本時間の入力をミリ秒に直した値、`created_at` は秒を切り捨てていない時刻）、応答の `data` がその値になる。`reservation_created` が1行でき、`detail` が `start_at`・`end_at` |
| RSV-3 | 同じ機器の [10:00, 11:00) の後に [10:30, 11:30) は `RULE_OVERLAP`（409）で、行が増えない。[11:00, 12:00) は成功（TIM-2）。同じ人でも断る。別の機器なら同じ人の同じ時間帯も成功 |
| RSV-4 | 上限（3件）まで成功し、4件目は `RULE_COUNT`。予約なしの利用で始めた利用中の行（テストが表に入れる）は数えない。1件を取消の状態にすると（テストが書き換える）また確保できる |
| RSV-6 | 1440分は成功、1441分は `RULE_LENGTH`。数値の履歴に `max_length_minutes = 60` の行（`effective_at` が `nowMin`）を入れると61分を断る |
| TIM-6 | 開始がちょうど `nowMin`（時計は 10:00:30、開始 10:00）は成功。開始が1分前、終了がちょうど `nowMin` は `RULE_PAST` |
| TIM-7 | 終了 = 開始は `RULE_TIME_ORDER` |
| TIM-3 | `start` に秒がある、`2026-02-30T10:00` などは `INPUT_TIME`（400）。`start` が数値なら `INPUT_BODY`。`device_id` が `"1"`・1.5・0 なら `INPUT_BODY` |
| USR-4 | 識別の組の利用者がいなければ `NOT_FOUND_USER`（404）（api/me.md#test-points から回したもの）。全角の学籍番号でも、そろえて同じ利用者を引く |
| MNG-1 | ない機器・削除した機器への確保は `NOT_FOUND_DEVICE`（404） |
| RSV-23 | 同じ機器の重なる時間帯を2つ同時に送ると、1つが成功し、もう1つが `RULE_OVERLAP`。上限 − 1 件の利用者が別の機器を2つ同時に送ると、1つが成功し、もう1つが `RULE_COUNT` |
| RSV-22 | 終了時刻がちょうど `nowMin` の利用中の予約がある機器で、その時刻から始まる確保が成功し、先の予約は終了（記録は自動・終了時刻）。開始時刻＋猶予がちょうど `nowMin` の予約済は無断不使用になり、件数に数えず、その時間帯も確保できる |
| RSV-21 | 段 2 以降で断った確保と予約状況でも、反映した自動の変化が残る。段 1 で断ったときは変わらない |
| VIW-1 | 予約状況に、予約済・利用中・終了・管理者による終了が開始時刻の順で出て、取消・無断不使用・管理者による取消は出ない。終了は利用した時間帯の終わりで出る。日をまたぐ予約は両方の日に出る。長さ0の終了は開始時刻を含む日にだけ出る。0:00 に終わる予約は次の日に出ない |
| VIW-2 | 予約状況の応答の本文（JSON の文字列）に、どの利用者の学籍番号も含まれない。`name`・`cohort` は現在の値（`POST /api/me/change` で置き換えた後は新しい名前） |
| VIW-2, USR-11 | 予約状況の `intro` が、その利用者の現在の自己紹介（改行を含む本文はそのまま LF で）。持たない利用者は `null`。`POST /api/me/intro` で削除した後は `null`、管理者が消した後も `null` |
| VIW-1 | `now` が `formatDateTime(nowMin)`。`date` がない、`2026-11-31` なら `INPUT_DATE`（400）。ない機器・削除した機器は `NOT_FOUND_DEVICE` |
| VIW-1 | 予約状況の SQL を `EXPLAIN QUERY PLAN` で見ると `reservations_device_end` を使う（schema.md#indexes） |
| USR-2 | 予約状況・確保は、Cookie がないと `AUTH_REQUIRED`。管理者の Cookie だけでも `AUTH_REQUIRED`（ADM-1）。確保で `Origin` がないと `AUTH_ORIGIN`。予約状況（`GET`）は `Origin` を確かめない |
| API | 確保で本文が壊れていて Cookie もないと `AUTH_REQUIRED`（認証が先） |
