# 登録・ログイン・自分の情報の API

すべての API に共通のことは api.md にある。

## 登録・ログイン・名前と期生の変更・自己紹介の保存（USR-3〜USR-11, LOG-1） {#endpoints}

利用者として誰かを決める登録・ログインの2つの API と、本人の情報を変える名前・期生の変更と自己紹介の保存の2つの API（screens-and-api.md#acting-user）。この節では、この4つを「4つ」と呼ぶ。`POST /api/me`（いなければ作り、いれば名前・期生を置き換える）は残さない。

### 4つに共通のこと {#common}

- 経路の表（api.md#route-table）では、4つとも認証の種類は「利用者」、包むかは「包まない」（PBKDF2 がない）。
- 処理の形は4つとも同じ：準備（本文を読む。利用者の Cookie の値のハッシュを求める。api/session.md#proof の 1）→ `clock()` → 共2（`Origin`）→ 共3（api/session.md#proof の 2）→ 共4 → 段 1 → `transactionSync` の中で、自動の変化を反映し（rules.md#auto-transitions）、store が `(role, そろえた学籍番号)` で `users` の行を引き（なければ `null`）、rules/users.md#register-login-change・rules/users.md#intro の関数で判定して書く → 成功を返す（`Set-Cookie` で利用者の Cookie の期限を延ばす。api/session.md#proof）。
- 段 1 で断るときは何も書かない。自動の変化も反映しない（api/maint.md#create-admin と同じ。応答に予約の情報を含まず、次の要求で反映されるので RSV-21 に反しない）。名前の誤りで断った要求で、期生だけが置き換わることもない。
- 段 2・段 8 で断るとき（`NOT_FOUND_USER`・`RULE_USER_DUPLICATE`）は、自動の変化だけを反映する。ほかの API の段 2 以降の断り方と同じ（rules.md#check-order。反映は判定の前）。
- 名前・期生を受け取るのは、登録と変更だけにする。ログインと自己紹介の保存は送られても読まない（知らない項目として無視する。api.md#request）。名前・期生を置き換えるのは変更だけ（USR-7、screens-and-api.md#requirement-notes）。
- 自己紹介を受け取るのは、自己紹介の保存だけにする。登録・ログイン・変更は `intro` が送られても読まない。登録で作った利用者は自己紹介を持たない（`intro` は `NULL`。登録の画面に自己紹介の欄はない。screens-and-api.md#user-screens）。
- ほぼ同時の操作（RSV-23）では、共2 の後から書き込みの終わりまでに `await` がないので、包まなくても割り込まれない。`users` の `UNIQUE (role, student_id)`（schema.md#users）は最後の守り。
- 端末ごとに利用者を覚えない（USR-3）。証明の行と利用者を結びつけない。画面は応答を変数に持つだけ。

応答の `data`（4つとも同じ形）：

| 項目 | 内容 |
|---|---|
| `id` | 利用者の内部の番号（`users.id`）。いまの画面は使わない（screens-and-api.md#api-list） |
| `role` | 生徒か教員か |
| `student_id` | そろえた後の学籍番号。画面はこの値を以後の操作の識別の組に使い、覚えさせるときは端末に置く（screens.md#client-storage） |
| `name` | 現在の名前（前後の空白を除いた値）。変更では置き換えた後の値 |
| `cohort` | 現在の期生。教員は `null` |
| `intro` | 現在の自己紹介の本文（改行は LF）。持たなければ `null`。自己紹介の保存では保存・削除した後の値 |

- ログインの応答にも名前・期生・自己紹介を入れる。画面が自分の情報の欄に今の値を入れておくため、上の帯に操作する人を出すため（USR-9。screens/user.md#overview）、覚えた端末で名前などをそのつどサーバから得るため（USR-8）。名前・期生・自己紹介はどのみち予約状況で全員に見える（VIW-2）ので、学籍番号を知っている人に新しく漏れるものはない。4つの応答を同じ形にすると、画面は利用者の変数を1つの書き方で作れる。

記録（`events`。LOG-1, USR-7, USR-11）：

| API | 場合 | `kind` | `detail` |
|---|---|---|---|
| 登録 | 作った | `user_created` | `{"name": …, "cohort": …}` |
| 変更 | 置き換えた（`rename`） | `user_renamed` | `{"before": {"name": …, "cohort": …}, "after": {"name": …, "cohort": …}}` |
| 自己紹介の保存 | 登録（`register`） | `user_intro_registered` | `{"before": null, "after": 本文}` |
| 自己紹介の保存 | 変更（`change`） | `user_intro_changed` | `{"before": 前の本文, "after": 本文}` |
| 自己紹介の保存 | 削除（`delete`） | `user_intro_deleted` | `{"before": 前の本文, "after": null}` |

- どれも `at` は `clock()` の時刻（切り捨てない。TIM-5）、`actor_kind = 'user'`、`user_id` はその利用者の番号、ほかの番号の列は `NULL`。
- `user_renamed` では、片方だけが変わったときも名前と期生の両方の前後を入れる。1件だけ見れば、その時点の名前・期生がわかるようにするため。自己紹介も、1件で前後の本文がわかる形にする（削除した本文も記録に残る。USR-11）。
- 学籍番号は `detail` に入れない（`user_id` から `users` を引けばわかる）。
- ログイン、変更・自己紹介の保存の `unchanged`、断った要求では書かない（反映した自動の変化は記録する。logging.md#events）。

### `POST /api/me/register`（登録。USR-3〜USR-7） {#register}

登録の画面で決定したときに呼ぶ。利用者がいなければ作る。いれば断り、名前・期生には触れない。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `role` | 文字列 | できない | `student`（生徒）か `teacher`（教員） |
| `student_id` | 文字列 | できない | 学籍番号。全角・大文字で送っても、そろえて引く（rules/users.md#input） |
| `name` | 文字列 | できない | 名前（USR-5）。前後の空白を除いて保存する |
| `cohort` | 数値 | 生徒はできない。教員は読まない | 期生（USR-6）。型も段 1 で確かめる（rules/users.md#input） |

処理（#common の形のうち、この API のもの）：

1. 共4：本文が JSON のオブジェクトで、`role`・`student_id`・`name` が文字列であること。`cohort` の型はここでは見ない。
2. 段 1：`validateRole` → `validateStudentId` → `validateName` → `validateCohort` の順に確かめる（rules/admins.md#input, rules/users.md#input）。画面の入力欄の並びと同じにする。
3. `transactionSync` の中で、行を引いて `checkUserRegister(行)`（rules/users.md#register-login-change）で判定する。
   - 断ったら `RULE_USER_DUPLICATE`（段 8）を返す。行は変えない。
   - 通ったら `users` に1行足し（`created_at` は `clock()` の時刻、`intro` は `NULL`）、記録 `user_created` を書く。応答は足した行（`intro` は `null`）。

- すでにいる利用者は、送られた名前・期生が同じでも違っても断る（USR-3「すでにいる利用者は登録できない」）。同じなら成功にする案は採らない。成功と同じ文を出すと、学籍番号が他の利用者と同じことに気づけない。断った後は、画面がログインへ案内する（screens/user.md#account）。
- 他の利用者の組を登録しようとしたことは見分けない。識別の組は認証ではない（PRE-1）。

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API` | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `AUTH_REQUIRED`・`AUTH_REVOKED` | 共3 |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `INPUT_ROLE` | 1 |
| 6 | `INPUT_STUDENT_ID` | 1 |
| 7 | `INPUT_NAME` | 1 |
| 8 | `INPUT_COHORT` | 1 |
| 9 | `RULE_USER_DUPLICATE` | 8 |

### `POST /api/me/login`（ログイン。USR-3, USR-4） {#login}

ログインの画面で決定したときに呼ぶ。利用者を引いて返す。利用者の表には何も書かず、記録もしない（screens-and-api.md#acting-user）。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `role` | 文字列 | できない | #register と同じ |
| `student_id` | 文字列 | できない | #register と同じ |

処理（#common の形のうち、この API のもの）：

1. 共4：本文が JSON のオブジェクトで、`role`・`student_id` が文字列であること。
2. 段 1：`validateRole` → `validateStudentId`（rules/users.md#input）。
3. `transactionSync` の中で、行を引いて `checkUserLogin(行)`（rules/users.md#register-login-change）で判定する。
   - 断ったら `NOT_FOUND_USER`（段 2）を返す（USR-3「登録していない利用者はログインできない」）。
   - 通ったら、その行を応答にする。

- `transactionSync` の中で行う。書くのは自動の変化だけだが、反映と引くことを1つの区間にまとめるのは、ほかの API と同じ（rules.md#auto-transitions）。
- ログインし直せば別の人に切り替えられる（USR-3）。台帳は前にだれでログインしていたかを知らない。画面が利用者の変数を置き換える。
- 他の利用者の学籍番号でもログインできる。USR-7 が承知のうえとしている制約（本人確認がない）。

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API` | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `AUTH_REQUIRED`・`AUTH_REVOKED` | 共3 |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `INPUT_ROLE` | 1 |
| 6 | `INPUT_STUDENT_ID` | 1 |
| 7 | `NOT_FOUND_USER` | 2 |

### `POST /api/me/change`（名前・期生の変更。USR-5〜USR-7） {#change}

名前・期生の変更の画面で決定したときに呼ぶ。名前・期生がそれまでと違えば置き換える。名前・期生を置き換えるのはこの API だけ。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `role` | 文字列 | できない | ログインしている利用者の生徒か教員か。画面は利用者の変数の値を送る |
| `student_id` | 文字列 | できない | ログインしている利用者の学籍番号。画面は利用者の変数の値（そろえた値）を送る。全角・大文字のままでも、そろえて引く |
| `name` | 文字列 | できない | 新しい名前（USR-5）。前後の空白を除いて保存する |
| `cohort` | 数値 | 生徒はできない。教員は読まない | 新しい期生（USR-6） |

処理（#common の形のうち、この API のもの）：

1. 共4：本文が JSON のオブジェクトで、`role`・`student_id`・`name` が文字列であること。`cohort` の型はここでは見ない。
2. 段 1：`validateRole` → `validateStudentId` → `validateName` → `validateCohort`（#register と同じ順）。
3. `transactionSync` の中で、行を引いて `decideUserChange(行, { name, cohort })`（rules/users.md#register-login-change）で判定する。
   - 断ったら `NOT_FOUND_USER`（段 2）を返す。
   - `rename`：その行の `name`・`cohort` を上書きし、記録 `user_renamed` を書く。応答は上書きした後の行。
   - `unchanged`：何も書かない。応答はその行。

- 識別の組は、ログインしている利用者のものを送る。画面にほかの利用者を選ぶ欄を置かないことで、「自分の名前と期生だけを変更できる」（USR-7）を満たす（screens-and-api.md#acting-user）。台帳は、送られた組がその端末でログインした利用者のものかを見分けない（端末ごとに覚えないため。#common）。
- 他の人の名前を書き換えうる。他の利用者の学籍番号でログインすれば、その利用者の名前・期生を置き換えられる。要件が承知のうえとしている制約（USR-7）で、置き換える前の確認は作らない（requirements.md#out-of-scope）。記録から前の値をたどれる。
- 生徒か教員かは変えられない。識別の組の一部なので（USR-4）、変えるときは別の利用者として登録する。

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API` | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `AUTH_REQUIRED`・`AUTH_REVOKED` | 共3 |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `INPUT_ROLE` | 1 |
| 6 | `INPUT_STUDENT_ID` | 1 |
| 7 | `INPUT_NAME` | 1 |
| 8 | `INPUT_COHORT` | 1 |
| 9 | `NOT_FOUND_USER` | 2 |

### `POST /api/me/intro`（自己紹介の保存。USR-10, USR-11, LOG-1） {#intro}

自分の情報の画面で、自己紹介のフォームを決定したときに呼ぶ。本文が空でなければ保存し（登録・変更）、前後の空白を除いて空なら削除する。自己紹介を変えるのはこの API と管理者による削除（api/users.md#delete-intro）だけ。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `role` | 文字列 | できない | ログインしている利用者の生徒か教員か（#change と同じ） |
| `student_id` | 文字列 | できない | ログインしている利用者の学籍番号（#change と同じ） |
| `intro` | 文字列 | できない | 自己紹介の本文。改行（LF・CR LF・CR）を含めてよい。削除するときは空の文字列（空白・改行だけでもよい）を送る |

処理（#common の形のうち、この API のもの）：

1. 共4：本文が JSON のオブジェクトで、`role`・`student_id`・`intro` が文字列であること。
2. 段 1：`validateRole` → `validateStudentId` → `validateIntro`（rules/users.md#input, rules/users.md#intro-input）。
3. `transactionSync` の中で、行を引いて `decideIntroChange(行, 段 1 の intro の value)`（rules/users.md#intro）で判定する。
   - 断ったら `NOT_FOUND_USER`（段 2）を返す。
   - `register`・`change`：その行の `intro` を段 1 の値で上書きし、記録を書く（#common の表）。
   - `delete`：その行の `intro` を `NULL` にし、記録 `user_intro_deleted` を書く。
   - `unchanged`：何も書かない。
   - 応答は書いた後の行（`unchanged` ならその行）。

決めたことと理由：

- 確かめる順は、名前・期生の変更（#change）と同じにする。識別の組を先に、その API の項目（ここでは `intro`）を後に確かめる（#acting-user の 2）。
- 削除は空の文字列で送る。`null` を送ると共4 の `INPUT_BODY` になる。画面は入力欄の値をそのまま送るので、欄を空にして決定すれば削除になる（USR-11「前後の空白を除いて空になったものは、削除として扱う」）。削除のための別の API を作らない。
- 本文の上限は 16 KiB（api.md#request）なので、200文字（日本語で約600バイト）を大きく超えて貼り付けた本文も、16 KiB までなら読んで `INPUT_INTRO` で断る。16 KiB を超えれば `INPUT_BODY`。
- 自分の分だけを保存できる（USR-11）。識別の組はログインしている利用者のものを送る。台帳は、送られた組がその端末でログインした利用者のものかを見分けない（#change と同じ。PRE-1）。
- ほぼ同時の操作（RSV-23）では、共2 の後から書き込みの終わりまでに `await` がないので、割り込まれない。同じ利用者の自己紹介を2つ同時に保存すると、後に処理された要求の値が残り、後の記録の `before` は先の値になる。

応答の `data`：#common の形。`intro` は保存した本文（前後の空白を除き、改行を LF にそろえた値）、削除したなら `null`。画面はこの値で欄を入れ直す。

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API` | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `AUTH_REQUIRED`・`AUTH_REVOKED` | 共3 |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `INPUT_ROLE` | 1 |
| 6 | `INPUT_STUDENT_ID` | 1 |
| 7 | `INPUT_INTRO` | 1 |
| 8 | `NOT_FOUND_USER` | 2 |

記録：#common の表。

## 利用者の操作の API に共通の利用者の引き方（USR-3, USR-4, USR-7） {#acting-user}

予約の確保・予約なしの利用・自分の予約・取消・時間帯の変更・利用開始・利用終了の API（登録・ログイン・名前と期生の変更・自己紹介の保存（#endpoints）と予約状況・機器の一覧を除く利用者の API）は、すべて次のように利用者を引く。

要求の本文に、識別の組を必ず入れる。

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `role` | 文字列 | できない | #register と同じ |
| `student_id` | 文字列 | できない | 画面は登録・ログイン・変更の応答の値を送る。全角・大文字のままでも、そろえて引く |

1. 共4 で、`role`・`student_id` が文字列であることを確かめる。
2. 段 1 の最初に `validateRole` → `validateStudentId`（rules/users.md#input）を確かめる。その API のほかの項目（時刻など）は、その後に確かめる。
3. store が `(role, そろえた学籍番号)` で `users` の行を引き（なければ `null`）、操作ごとの関数に渡す。操作ごとの関数は段 2 の最初で、`null` なら `NOT_FOUND_USER` を返す（rules.md#two-steps）。予約が本人のものかどうかは、その後に確かめる。

- 名前・期生は読まない。送られても、知らない項目として無視する（api.md#request）。置き換えるのは名前・期生の変更だけ（USR-7、screens-and-api.md#acting-user）。
- 記録の `user_id` は、ここで引いた利用者の番号にする。予約の出来事では、予約の `user_id` と同じになる（本人の予約しか操作できないため。schema.md#events）。
- 操作ごとの関数での確かめ方は、それぞれの機能の設計で rules.md#rule-docs に書く。

## 台帳の層のテストの観点（登録・ログイン・名前と期生の変更・自己紹介の保存） {#test-points}

| ID | 確かめること |
|---|---|
| USR-3 | 登録：生徒で呼ぶと `users` に1行でき、応答の `data` が `id`・`role`・そろえた `student_id`・前後の空白を除いた `name`・`cohort`・`intro`（`null`）になる。教員では `cohort` が `null`。本文に `intro` を入れても読まず、`users.intro` は `NULL` |
| USR-8, USR-11 | ログイン・変更の応答の `intro` が、保存してある自己紹介の本文（なければ `null`）。ログイン・変更の本文に `intro` を入れても読まず、行が変わらない |
| USR-11 | 自己紹介の保存：持たない利用者が保存すると `users.intro` が本文になり、`user_intro_registered` が1行でき、`detail` が `{"before":null,"after":本文}`。別の本文で保存すると `user_intro_changed`（`before` が前の本文）。空の文字列・空白と改行だけで保存すると `users.intro` が `NULL` になり、`user_intro_deleted`（`after` が `null`）。応答の `intro` がそれぞれ本文・本文・`null` |
| USR-11 | 自己紹介の保存：同じ本文で保存すると、行も `events` も変わらない。前後に空白を足した本文、改行を CR LF にした本文も同じ本文として変わらない。持たない利用者が空を保存しても変わらない |
| USR-11 | 自己紹介の保存：`a\r\nb` は `a\nb` で保存される。前後の空白・改行は除かれる。200文字（コードポイント）は成功、201文字・途中のタブは `INPUT_INTRO`（400）で、行も `events` も変わらず、自動の変化も反映されない |
| USR-11 | 自己紹介の保存：`intro` がない・数値・`null` なら `INPUT_BODY`。登録していない組では `NOT_FOUND_USER`。名前・期生を本文に入れても読まず、名前・期生は変わらない |
| LOG-1 | 自己紹介の記録は `actor_kind = 'user'`、`user_id` は対象の利用者、`at` は秒を切り捨てていない時刻、`detail` に学籍番号が入っていない |
| RSV-23 | 同じ利用者の自己紹介を違う本文で2つ同時に保存すると、残る本文は後に処理された要求の値で、記録は2行（2行目の `before` が1行目の `after`） |
| USR-3 | 登録：すでにいる組で呼ぶと、名前・期生が同じでも違っても `RULE_USER_DUPLICATE`（409）で、行も `events` も変わらない |
| USR-3 | ログイン：登録した組で呼ぶと、応答の `data` が登録の応答と同じ値になる。`users` も `events` も変わらない。本文に `name`・`cohort` を入れても読まず、行が変わらない |
| USR-3 | ログイン：登録していない組では `NOT_FOUND_USER`（404）で、`users` も `events` も変わらない |
| USR-4 | `１２３４５６７８` で登録した後に `12345678` で登録すると `RULE_USER_DUPLICATE`、ログイン・変更は同じ行を引く。教員の `Tanaka.T` と `tanaka.t` も同じ |
| USR-4 | `00000001` は受け付け、`0000001`（7桁）は3つとも `INPUT_STUDENT_ID`。生徒と教員で同じ `12345678` を登録すると別の行になる。生徒で英字を含む値は `INPUT_STUDENT_ID` |
| USR-5 | 登録・変更で、名前が空白だけ、31文字、改行入りなら `INPUT_NAME` で、表が変わらない |
| USR-6 | 登録・変更で、生徒で `cohort` がない、0、1.5、`"1"` なら `INPUT_COHORT`。教員で `cohort` に 5 や `"abc"` を送っても受け付け、`NULL` で保存される |
| USR-7 | 変更：同じ値で呼ぶと、行も `events` も変わらず、応答はその行。名前だけ・期生だけを変えると行が上書きされ、`user_renamed` が1行でき、`detail` の `before`・`after` が前後の値になり、応答は新しい値 |
| USR-7 | 変更：登録していない組では `NOT_FOUND_USER` で、行ができない |
| USR-7 | 変更：段 1 で断った要求（名前は正しく期生が誤りなど）では、名前も置き換わらない |
| LOG-1 | 登録の記録は `user_created`、変更の記録は `user_renamed`。どちらも `actor_kind` は `user`、`user_id` は対象の利用者、`at` は秒を切り捨てていない時刻。`detail` に学籍番号が入っていない |
| ADM-3 | 共有された情報を設定し直すと、前の版で始めた証明で4つとも `AUTH_REVOKED` になる（api/session.md#test-points から回したもの）。`Set-Cookie` が付かず、表が変わらない |
| USR-2 | Cookie がないと `AUTH_REQUIRED`。本文が壊れていて Cookie もないと `AUTH_REQUIRED`（認証が先）。`Origin` がないと `AUTH_ORIGIN` |
| USR-2 | 段 1・段 2・段 8 で断る応答（`INPUT_*`・`NOT_FOUND_USER`・`RULE_USER_DUPLICATE`）にも、受け取った値と同じ `Set-Cookie` が付く |
| RSV-23 | 同じ組で2つ同時に登録すると、行は1つで、片方が成功し、もう片方は `RULE_USER_DUPLICATE`。`user_created` は1行 |
| RSV-23 | 同じ組で違う名前の変更を2つ同時に送ると、`user_renamed` が2行でき、残る名前は後に処理された要求の値 |
| RSV-21 | 開始時刻＋猶予を過ぎた予約済の予約がある台帳で、登録・ログイン・変更・自己紹介の保存（`unchanged` を含む）が成功すると無断不使用になる。`NOT_FOUND_USER`・`RULE_USER_DUPLICATE` で断ったときもなる。段 1 で断ったときは変わらない |

#acting-user の共通の引き方での `NOT_FOUND_USER` は、それを使う最初の API（予約の確保）のテストで確かめる（api/reservations.md#test-points）。ログイン・変更の `NOT_FOUND_USER` は上の表で確かめる。
