# 利用者

## 位置づけ {#position}

登録、ログイン、名前と期生の変更、自己紹介の保存と、管理者による自己紹介の削除を決める。経路、共通の確かめる順、自動の変化の反映は process/ledger.md#common-checks と process/ledger.md#auto-transition-writes にある。判定の関数の形と確かめる順は process/rules.md#function-shape と process/rules.md#check-order にある。理由のコードの意味は process/error-codes.md#list にある。

## モジュール構造 {#modules}

関係するモジュールと、それぞれが使う先は次のとおり。依存は `api/` から `rules/`・`store/`・`lib/` への一方向で、`rules/` は `store/` と `api/` を使わない。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/api/me.js` | 登録、ログイン、名前と期生の変更、自己紹介の保存 | `api/event.js`、`api/user-input.js`、`lib/validate.js`、`rules/users.js`、`store/events.js`、`store/users.js` |
| `src/api/admin-users.js` | 自己紹介を持つ利用者の一覧と、管理者による自己紹介の削除 | `api/auto.js`、`api/event.js`、`api/me.js`、`api/respond.js`、`rules/users.js`、`store/events.js`、`store/users.js` |
| `src/api/user-input.js` | 利用者の操作に共通の、本文の検証と利用者の引き当てをする | `api/auto.js`、`api/respond.js`、`lib/body.js`、`lib/validate.js`、`store/users.js` |
| `src/rules/users.js` | 登録、ログイン、変更、自己紹介の判定 | 使わない |
| `src/lib/validate.js` | 入力の形式の検証と正規化 | `lib/time.js` |
| `src/store/users.js` | `users` の読み書き | `store/query.js` |

## 処理仕様 {#processing}

### 利用者の入力の検証（`src/lib/`。USR-3〜USR-6） {#input}

process/rules.md#input-validation の形で返す。登録・ログイン・名前と期生の変更・自己紹介の保存（#endpoints）と、利用者の操作の API の識別の組（#acting-user）で使う。名前は process/admins.md#input の `validateName` を使う。

| 関数 | 手順 | `value` | コード |
|---|---|---|---|
| `validateRole(s)` | `'student'` か `'teacher'` のどちらかと完全に一致するか確かめる。大文字・小文字はそろえない（画面が決まった値を送る） | 入力どおりの値 | `INPUT_ROLE` |
| `validateStudentId(role, s)` | `toHalfWidthLower`（process/admins.md#input）でそろえ、`role` が `'student'` なら `^[0-9]{8}$`、`'teacher'` なら `^[a-z0-9._-]{1,64}$` に合うか確かめる。前後の空白は除かない（空白は形式の誤りになる。`validateLoginId` と同じ） | そろえた学籍番号 | `INPUT_STUDENT_ID` |
| `validateCohort(role, v)` | `role` が `'student'` なら、`v` が数値で `Number.isSafeInteger(v)` が真で、1以上か確かめる（ない、`null`、文字列、小数、0、負の数はどれも断る）。`'teacher'` なら `v` を見ずに受け付ける | 生徒は `v`、教員は `null` | `INPUT_COHORT` |

- `validateStudentId`・`validateCohort` は、先に `validateRole` を通った `role` を受け取る。
- 先頭の0を残す（USR-4）。学籍番号は文字列のまま扱い、数値に直さない。7桁は、先頭の0を省いたものも含めて断る。
- 全角はそろえてから形式を確かめる（USR-4）。`１２３４５６７８` は `12345678` に、全角の `－`・`．`・`＿` は半角になる。長音符の `ー`（U+30FC）は全角の英数字・記号ではないのでそのまま残り、形式の誤りになる。
- 期生は JSON の数値で受け取る。文字列にすると、先頭の0（`"007"`）や全角の数字の読み方を別に決めることになる。画面は入力欄の値を数値に直して送る。上限は要件にないので設けない。`Number.isSafeInteger` の範囲（2^53 − 1 まで）が、JavaScript で正確に扱える整数の上限として事実上の上限になる。
- 期生の型の誤りも `INPUT_COHORT` にする。ほかの項目は型の誤りを `INPUT_BODY`（共4）にするが、期生は要るかどうかが `role` で変わるので、型も含めてここで確かめる（process/error-codes.md#input）。
- 教員の期生は送られても無視する（USR-6「教員は期生を持たない」）。画面で生徒から教員に切り替えると、前に入れた期生が残りやすい。`role` で意図は曖昧なく読める。

### 登録・ログイン・名前と期生の変更（`src/rules/users.js`。USR-3, USR-7） {#register-login-change}

USR-3・USR-7 に合わせて、判定を次の3つに分ける。

| 関数 | 引数 | 戻り値 |
|---|---|---|
| `checkUserRegister(existing)` | `existing`：store が `(role, そろえた学籍番号)` で引いた `users` の行（なければ `null`） | `null` なら `{ ok: true }`。でなければ `RULE_USER_DUPLICATE`（段 8） |
| `checkUserLogin(existing)` | 同上 | `null` なら `NOT_FOUND_USER`（段 2）。でなければ `{ ok: true }` |
| `decideUserChange(existing, input)` | `existing`：同上。`input`：#input と `validateName` を通った後の `{ name, cohort }` | `null` なら `NOT_FOUND_USER`（段 2）。でなければ `{ ok: true, action }`。`action` は下の表 |

`decideUserChange` の `action`：

| `action` | 条件 |
|---|---|
| `rename` | `existing.name` と `input.name`、または `existing.cohort` と `input.cohort` の少なくとも一方が違う |
| `unchanged` | どちらも同じ |

- 1行で済む判定も関数にする。いるかいないかで断るのは判定であり、`api/` に判定を書かないため（architecture.md#code-layout）。理由のコードを決めるのも `rules/` の役目にそろえる。
- 登録は、すでにいれば名前・期生を比べずに断る（USR-3「すでにいる利用者は登録できない」。#register）。
- `RULE_USER_DUPLICATE` は段 8 で返す。保存してある値（ほかの利用者の組）と比べる重複なので、`RULE_ADMIN_ID_DUPLICATE`・`RULE_DEVICE_NAME_DUPLICATE` と同じ段に置く（process/rules.md#check-order）。
- 名前は前後の空白を除いた後の値を、そのまま比べる。全角・半角や Unicode の正規化はしない。表示のための値で、利用者が入れたとおりに置き換えるため（USR-7「それまでと異なれば」）。
- 期生は数値か `null` で比べる。教員はどちらも `null` なので、名前だけで決まる。
- 生徒か教員かは識別の組の一部なので、同じ行の中で変わることはない。

### 自己紹介の検証（`src/lib/validate.js`。USR-11） {#intro-input}

process/rules.md#input-validation の形で返す。引数が文字列でないことはここでは扱わない（`api/` が共4 で `INPUT_BODY` にする。#intro-rules）。

| 関数 | 手順 | `value` | コード |
|---|---|---|---|
| `validateIntro(s)` | (1) 改行の CR LF（U+000D U+000A）と、単独の CR（U+000D）を LF（U+000A）にそろえる。(2) 前後の空白（`String.prototype.trim` の対象。改行・全角の空白を含む）を除く。(3) 除いた後の文字列に、LF 以外の制御文字（Unicode の Cc のうち U+000A 以外、U+2028、U+2029）が1つでもあれば断る。(4) 長さをコードポイントで数え、200 を超えれば断る。(5) 空の文字列なら `value` を `null` にする（削除） | 自己紹介の本文（LF にそろえ、前後の空白を除いた文字列）か、`null` | `INPUT_INTRO` |

- 手順の順は、改行をそろえる → 前後を除く → 制御文字 → 長さ → 空にする。前後の空白を除いた後で制御文字を確かめるので、前後にあるタブなど（`trim` の対象）は除かれて受け付ける。途中にあるタブは断る。名前（process/admins.md#input の `validateName`）は前後を除く前に確かめるが、名前は改行も断るので、末尾の改行も断る必要があった。自己紹介は改行を含められる（USR-11）ので、貼り付けたときに付く前後の空白や改行を除いてから確かめる。
- U+2028・U+2029 は断る。改行として表示されうる文字だが、自己紹介の改行は LF に1つに決める。名前（process/admins.md#input）で制御文字と同じ扱いにしている文字とそろえる。前後にあるものは `trim` で除かれる。
- 文字はコードポイントで数える（USR-11、external.md）。名前と同じ数え方（process/admins.md#input）。200 は前後の空白を除き、改行を LF にそろえた後の長さなので、CR LF の改行は1文字と数える。
- 空なら削除として扱う（USR-11「前後の空白を除いて空になったものは、削除として扱う」）。空白や改行だけの入力も、手順 (2) で空になって削除になる。
- 全角・半角や Unicode の正規化はしない。書式を解釈しない文字だけの文章として、入れたとおりに持つ（USR-11）。
- コードを `INPUT_NAME` と分ける。画面で「自己紹介は…」と出し分けるため（process/devices.md#name の `INPUT_DEVICE_NAME` と同じ理由）。

### 自己紹介の保存・管理者による削除・自己紹介を持つ利用者の一覧（`src/rules/users.js`。USR-11） {#intro-rules}

| 関数 | 引数 | 戻り値 |
|---|---|---|
| `decideIntroChange(existing, intro)` | `existing`：store が `(role, そろえた学籍番号)` で引いた `users` の行（なければ `null`）。`intro`：#intro-input の `validateIntro` を通った値（文字列か `null`） | `existing` が `null` なら `NOT_FOUND_USER`（段 2）。でなければ `{ ok: true, action, before }`。`before` は `existing.intro`、`action` は下の表 |
| `decideAdminIntroDelete(user)` | `user`：store がパスの `{id}` で引いた `users` の行（なければ `null`） | `user` が `null` なら `NOT_FOUND_USER`（段 2）。`user.intro` が `null` なら `{ ok: true, action: 'unchanged', before: null }`。でなければ `{ ok: true, action: 'delete', before: user.intro }` |
| `usersWithIntro(users)` | `users`：store が引いた `users` の全件 | `intro` が `null` でない行を、番号の順に並べた配列（引数の要素をそのまま並べたもの）。判定はなく、`{ ok }` の形にしない |

`decideIntroChange` の `action`：

| `existing.intro` | `intro` | `action` | 記録（#intro-rules） |
|---|---|---|---|
| `null` | `null` | `unchanged` | 書かない |
| `null` | 文字列 | `register` | `user_intro_registered` |
| 文字列 | 同じ文字列 | `unchanged` | 書かない |
| 文字列 | 違う文字列 | `change` | `user_intro_changed` |
| 文字列 | `null` | `delete` | `user_intro_deleted` |

- 比べるのは、`validateIntro` を通った後の値どうしにする。保存してある本文も同じ関数を通った値なので、改行の CR LF と LF の違いや前後の空白の違いは、同じ本文として `unchanged` になる。全角・半角の違いは別の本文（#register-login-change の名前と同じく、入れたとおりに置き換える）。
- 持たないのに空を保存したときは `unchanged` にする。記録も書かない（名前・期生の変更の `unchanged` と同じ。#register-login-change）。
- 管理者による削除で、もともと持たないときも成功にする（`unchanged`）。何も書かず、記録もしない。同じ利用者の自己紹介を2人の管理者がほぼ同時に消したとき、後の管理者を断らないため（結果はどちらも「持たない」で同じ）。
- 自己紹介を持つ利用者は、rules が選ぶ。store は `users` を全件渡す（480人までで小さい。NFR-3）。表示する利用者の選び方を SQL に入れない（process/rules.md#store-and-rules、process/availability.md#day-rules の `daySlots` と同じ考え方）。
- 本人の自己紹介かどうかは確かめない。識別の組は認証ではなく（PRE-1）、画面がログインしている利用者の組だけを送ることで「自分の分だけ」を満たす（external.md#acting-user、#change と同じ）。

### 登録・ログイン・名前と期生の変更・自己紹介の保存（USR-3〜USR-11, LOG-1） {#endpoints}

利用者として誰かを決める登録・ログインの2つの API と、本人の情報を変える名前・期生の変更と自己紹介の保存の2つの API（external.md#acting-user）。この節では、この4つを「4つ」と呼ぶ。`POST /api/me`（いなければ作り、いれば名前・期生を置き換える）は残さない。

#### 4つに共通のこと {#common}

- 経路の表（process/ledger.md#route-table）では、4つとも認証の種類は「利用者」、包むかは「包まない」（PBKDF2 がない）。
- 処理の形は4つとも同じ：準備（本文を読む。利用者の Cookie の値のハッシュを求める。process/session.md#proof の 1）→ `clock()` → 共2（`Origin`）→ 共3（process/session.md#proof の 2）→ 共4 → 段 1 → `transactionSync` の中で、自動の変化を反映し（process/rules.md#auto-transitions）、store が `(role, そろえた学籍番号)` で `users` の行を引き（なければ `null`）、#register-login-change・#intro-rules の関数で判定して書く → 成功を返す（`Set-Cookie` で利用者の Cookie の期限を延ばす。process/session.md#proof）。
- 段 1 で断るときは何も書かない。自動の変化も反映しない（process/maint.md#create-admin と同じ。応答に予約の情報を含まず、次の要求で反映されるので RSV-21 に反しない）。名前の誤りで断った要求で、期生だけが置き換わることもない。
- 段 2・段 8 で断るとき（`NOT_FOUND_USER`・`RULE_USER_DUPLICATE`）は、自動の変化だけを反映する。ほかの API の段 2 以降の断り方と同じ（process/rules.md#check-order。反映は判定の前）。
- 名前・期生を受け取るのは、登録と変更だけにする。ログインと自己紹介の保存は送られても読まない（知らない項目として無視する。process/ledger.md#request）。名前・期生を置き換えるのは変更だけ（USR-7、external.md#requirement-notes）。
- 自己紹介を受け取るのは、自己紹介の保存だけにする。登録・ログイン・変更は `intro` が送られても読まない。登録で作った利用者は自己紹介を持たない（`intro` は `NULL`。登録の画面に自己紹介の欄はない。external.md#user-screens）。
- ほぼ同時の操作（RSV-23）では、共2 の後から書き込みの終わりまでに `await` がないので、包まなくても割り込まれない。`users` の `UNIQUE (role, student_id)`（tables.md#users）は最後の守り。
- 端末ごとに利用者を覚えない（USR-3）。証明の行と利用者を結びつけない。画面は応答を変数に持つだけ。

応答の `data`（4つとも同じ形）：

| 項目 | 内容 |
|---|---|
| `id` | 利用者の内部の番号（`users.id`）。いまの画面は使わない（external.md#api-list） |
| `role` | 生徒か教員か |
| `student_id` | そろえた後の学籍番号。画面はこの値を以後の操作の識別の組に使い、覚えさせるときは端末に置く（process/screens.md#client-storage） |
| `name` | 現在の名前（前後の空白を除いた値）。変更では置き換えた後の値 |
| `cohort` | 現在の期生。教員は `null` |
| `intro` | 現在の自己紹介の本文（改行は LF）。持たなければ `null`。自己紹介の保存では保存・削除した後の値 |

- ログインの応答にも名前・期生・自己紹介を入れる。画面が自分の情報の欄に今の値を入れておくため、上の帯に操作する人を出すため（USR-9。process/screens-user.md#overview）、覚えた端末で名前などをそのつどサーバから得るため（USR-8）。名前・期生・自己紹介はどのみち予約状況で全員に見える（VIW-2）ので、学籍番号を知っている人に新しく漏れるものはない。4つの応答を同じ形にすると、画面は利用者の変数を1つの書き方で作れる。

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
- ログイン、変更・自己紹介の保存の `unchanged`、断った要求では書かない（反映した自動の変化は記録する。data-model.md#events）。

#### `POST /api/me/register`（登録。USR-3〜USR-7） {#register}

登録の画面で決定したときに呼ぶ。利用者がいなければ作る。いれば断り、名前・期生には触れない。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `role` | 文字列 | できない | `student`（生徒）か `teacher`（教員） |
| `student_id` | 文字列 | できない | 学籍番号。全角・大文字で送っても、そろえて引く（#input） |
| `name` | 文字列 | できない | 名前（USR-5）。前後の空白を除いて保存する |
| `cohort` | 数値 | 生徒はできない。教員は読まない | 期生（USR-6）。型も段 1 で確かめる（#input） |

処理（#common の形のうち、この API のもの）：

1. 共4：本文が JSON のオブジェクトで、`role`・`student_id`・`name` が文字列であること。`cohort` の型はここでは見ない。
2. 段 1：`validateRole` → `validateStudentId` → `validateName` → `validateCohort` の順に確かめる（process/admins.md#input, #input）。画面の入力欄の並びと同じにする。
3. `transactionSync` の中で、行を引いて `checkUserRegister(行)`（#register-login-change）で判定する。
   - 断ったら `RULE_USER_DUPLICATE`（段 8）を返す。行は変えない。
   - 通ったら `users` に1行足し（`created_at` は `clock()` の時刻、`intro` は `NULL`）、記録 `user_created` を書く。応答は足した行（`intro` は `null`）。

- すでにいる利用者は、送られた名前・期生が同じでも違っても断る（USR-3「すでにいる利用者は登録できない」）。同じなら成功にする案は採らない。成功と同じ文を出すと、学籍番号が他の利用者と同じことに気づけない。断った後は、画面がログインへ案内する（process/screens-user.md#account）。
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

#### `POST /api/me/login`（ログイン。USR-3, USR-4） {#login}

ログインの画面で決定したときに呼ぶ。利用者を引いて返す。利用者の表には何も書かず、記録もしない（external.md#acting-user）。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `role` | 文字列 | できない | #register と同じ |
| `student_id` | 文字列 | できない | #register と同じ |

処理（#common の形のうち、この API のもの）：

1. 共4：本文が JSON のオブジェクトで、`role`・`student_id` が文字列であること。
2. 段 1：`validateRole` → `validateStudentId`（#input）。
3. `transactionSync` の中で、行を引いて `checkUserLogin(行)`（#register-login-change）で判定する。
   - 断ったら `NOT_FOUND_USER`（段 2）を返す（USR-3「登録していない利用者はログインできない」）。
   - 通ったら、その行を応答にする。

- `transactionSync` の中で行う。書くのは自動の変化だけだが、反映と引くことを1つの区間にまとめるのは、ほかの API と同じ（process/rules.md#auto-transitions）。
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

#### `POST /api/me/change`（名前・期生の変更。USR-5〜USR-7） {#change}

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
3. `transactionSync` の中で、行を引いて `decideUserChange(行, { name, cohort })`（#register-login-change）で判定する。
   - 断ったら `NOT_FOUND_USER`（段 2）を返す。
   - `rename`：その行の `name`・`cohort` を上書きし、記録 `user_renamed` を書く。応答は上書きした後の行。
   - `unchanged`：何も書かない。応答はその行。

- 識別の組は、ログインしている利用者のものを送る。画面にほかの利用者を選ぶ欄を置かないことで、「変更できるのは自分の分だけとする」（USR-7）を満たす（external.md#acting-user）。台帳は、送られた組がその端末でログインした利用者のものかを見分けない（端末ごとに覚えないため。#common）。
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

#### `POST /api/me/intro`（自己紹介の保存。USR-10, USR-11, LOG-1） {#intro}

自分の情報の画面で、自己紹介のフォームを決定したときに呼ぶ。本文が空でなければ保存し（登録・変更）、前後の空白を除いて空なら削除する。自己紹介を変えるのはこの API と管理者による削除（#delete-intro）だけ。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `role` | 文字列 | できない | ログインしている利用者の生徒か教員か（#change と同じ） |
| `student_id` | 文字列 | できない | ログインしている利用者の学籍番号（#change と同じ） |
| `intro` | 文字列 | できない | 自己紹介の本文。改行（LF・CR LF・CR）を含めてよい。削除するときは空の文字列（空白・改行だけでもよい）を送る |

処理（#common の形のうち、この API のもの）：

1. 共4：本文が JSON のオブジェクトで、`role`・`student_id`・`intro` が文字列であること。
2. 段 1：`validateRole` → `validateStudentId` → `validateIntro`（#input, #intro-input）。
3. `transactionSync` の中で、行を引いて `decideIntroChange(行, 段 1 の intro の value)`（#intro-rules）で判定する。
   - 断ったら `NOT_FOUND_USER`（段 2）を返す。
   - `register`・`change`：その行の `intro` を段 1 の値で上書きし、記録を書く（#common の表）。
   - `delete`：その行の `intro` を `NULL` にし、記録 `user_intro_deleted` を書く。
   - `unchanged`：何も書かない。
   - 応答は書いた後の行（`unchanged` ならその行）。

決めたことと理由：

- 確かめる順は、名前・期生の変更（#change）と同じにする。識別の組を先に、その API の項目（ここでは `intro`）を後に確かめる（#acting-user の 2）。
- 削除は空の文字列で送る。`null` を送ると共4 の `INPUT_BODY` になる。画面は入力欄の値をそのまま送るので、欄を空にして決定すれば削除になる（USR-11「前後の空白を除いて空になったものは、削除として扱う」）。削除のための別の API を作らない。
- 本文の上限は 16 KiB（process/ledger.md#request）なので、200文字（日本語で約600バイト）を大きく超えて貼り付けた本文も、16 KiB までなら読んで `INPUT_INTRO` で断る。16 KiB を超えれば `INPUT_BODY`。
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

### 利用者の操作の API に共通の利用者の引き方（USR-3, USR-4, USR-7） {#acting-user}

予約の確保・予約なしの利用・自分の予約・取消・時間帯の変更・利用開始・利用終了の API（登録・ログイン・名前と期生の変更・自己紹介の保存（#endpoints）と予約状況・機器の一覧を除く利用者の API）は、すべて次のように利用者を引く。

要求の本文に、識別の組を必ず入れる。

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `role` | 文字列 | できない | #register と同じ |
| `student_id` | 文字列 | できない | 画面は登録・ログイン・変更の応答の値を送る。全角・大文字のままでも、そろえて引く |

1. 共4 で、`role`・`student_id` が文字列であることを確かめる。
2. 段 1 の最初に `validateRole` → `validateStudentId`（#input）を確かめる。その API のほかの項目（時刻など）は、その後に確かめる。
3. store が `(role, そろえた学籍番号)` で `users` の行を引き（なければ `null`）、操作ごとの関数に渡す。操作ごとの関数は段 2 の最初で、`null` なら `NOT_FOUND_USER` を返す（process/rules.md#two-steps）。予約が本人のものかどうかは、その後に確かめる。

- 名前・期生は読まない。送られても、知らない項目として無視する（process/ledger.md#request）。置き換えるのは名前・期生の変更だけ（USR-7、external.md#acting-user）。
- 記録の `user_id` は、ここで引いた利用者の番号にする。予約の出来事では、予約の `user_id` と同じになる（本人の予約しか操作できないため。tables.md#events）。
- 操作ごとの関数での確かめ方は、それぞれの機能の設計で process/rules.md#rule-docs に書く。

### `GET /api/admin/users`（自己紹介を持つ利用者の一覧。USR-11） {#list}

管理者の画面の「利用者の自己紹介」で、本文を確かめ、消す相手を選ぶのに使う。経路の表では、認証の種類は「管理者」、包むかは「包まない」。

処理：準備（process/admin-auth.md#proof の 1）→ `clock()` で `now` を取り、`nowMin = floorMinute(now)` → 共3（process/admin-auth.md#proof の 2）→ `transactionSync` の中で自動の変化を反映し、store が `users` の全件を引き、`usersWithIntro(利用者)`（#intro-rules）で選んで並べる → 成功を返す（`Set-Cookie` で期限を延ばす。process/admin-auth.md#proof）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `users` | 自己紹介を持つ利用者の配列。利用者の番号の順。1つは下の表。だれも持たなければ空の配列 |

`users` の1つ：

| 項目 | 内容 |
|---|---|
| `id` | 利用者の内部の番号。削除の API（#delete-intro）のパスに使う |
| `role` | 生徒か教員か |
| `student_id` | そろえた学籍番号 |
| `name` | 現在の名前 |
| `cohort` | 現在の期生。教員は `null` |
| `intro` | 現在の自己紹介の本文（改行は LF） |

- 学籍番号を入れる（external.md#api-list）。名前は重複しうるので、管理者が消す相手を見分けるのに要る。予約の管理（process/admin-reservations.md#list）と同じく管理者の API にだけ入れる。VIW-2 が学籍番号を含めないとしているのは、一般の利用者への応答。
- 自己紹介を持たない利用者は出さない（USR-11「自己紹介を持つ利用者の一覧」）。選ぶのは rules（#intro-rules）。
- 並びは利用者の番号の順（登録した順）にする。管理者が見分けるのは学籍番号と名前で、並びの要件はない。番号の順なら、取り直しても行の並びが変わらない。
- 件数は利用者の目標の480人まで（NFR-3）で、1回で全件を返す。

返しうるコード（確かめる順）：`NOT_FOUND_API` → `AUTH_REQUIRED` → `AUTH_REVOKED`。`GET` なので `Origin` と本文は確かめない。

記録：読むだけなので書かない。反映した自動の変化は記録する（data-model.md#events）。

### `POST /api/admin/users/{id}/intro/delete`（管理者による自己紹介の削除。USR-11, LOG-4） {#delete-intro}

管理者の画面の「利用者の自己紹介」で、行の「消す」を押したときに呼ぶ。経路の表では、認証の種類は「管理者」、包むかは「包まない」。

要求：

| もの | 内容 |
|---|---|
| パスの `{id}` | 利用者の内部の番号。正の整数の形でなければ `NOT_FOUND_API`（process/ledger.md#request） |
| 本文 | 項目なし。画面は `{}` を送る（process/devices.md#delete と同じ） |

処理：

1. 準備：本文を読む。管理者の Cookie の値のハッシュを求める（process/admin-auth.md#proof の 1）。
2. `clock()` で現在時刻 `now` を取り、`nowMin = floorMinute(now)`。
3. 共2（`Origin`）→ 共3（process/admin-auth.md#proof の 2）→ 共4（本文が JSON のオブジェクトであること）。段 1 に当たるものはない。
4. `transactionSync` の中で：
   1. 自動の変化を反映する（process/rules.md#auto-transitions）。
   2. store が `{id}` の利用者の行を引く（なければ `null`）。
   3. `decideAdminIntroDelete(行)`（#intro-rules）。断られたら、そのコードを返す（反映した自動の変化は残る。process/devices.md#create）。
   4. `action` が `delete` なら、その行の `intro` を `NULL` にし、記録を書く。`unchanged` なら何も書かない。
5. 成功を返す（`Set-Cookie` で期限を延ばす。process/admin-auth.md#proof）。

決めたことと理由：

- 確かめる順は、ほかの管理者の API（process/admin-reservations.md#cancel の管理者による取消など）と同じにする。対象を番号だけで指し、段 2 で対象があるかだけを確かめる。
- もともと持たないときは成功にし、何も書かない（#intro-rules）。2人の管理者がほぼ同時に消したとき、後の管理者を断らない。
- ほぼ同時の操作（RSV-23）では、3 の後から 4 の終わりまでに `await` がないので、割り込まれない。利用者の自己紹介の保存（#intro）と同時なら、先に処理された方の後に、もう一方が行われる（管理者の削除が後なら消え、利用者の保存が後なら保存した本文が残る）。どちらも記録に残る。
- 利用者の名前・期生には触れない。USR-11 で管理者が消せるのは自己紹介だけ。
- 時刻は秒を切り捨てない（TIM-5）。記録の `at` は `now`。

応答の `data`：#list の `users` の1つと同じ形（`id`・`role`・`student_id`・`name`・`cohort`・`intro`）。`intro` は `null`。画面は成功したら一覧を取り直す。

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API`（`{id}` が正の整数の形でないときも） | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `AUTH_REQUIRED`・`AUTH_REVOKED` | 共3 |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `NOT_FOUND_USER` | 2 |

記録（`events`。USR-11, LOG-4）：`delete` のときだけ、`at = now`、`actor_kind = 'admin'`、`actor_admin_id` は操作した管理者の番号、`kind = 'user_intro_deleted'`、`user_id` は対象の利用者の番号、`reservation_id`・`device_id`・`admin_id` は `NULL`、`detail` は `{"before": 消した本文, "after": null}`（利用者による削除と同じ形。tables.md#events）。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 期生を文字列で受け取り、全角をそろえて整数に直す | `"007"` を受け付けるかなど、読み方を別に決めることになる。画面が数値に直せば足りる（#endpoints、#input） |
| 教員から期生が送られたら `INPUT_COHORT` で断る | 画面で生徒から教員に切り替えたときに残った値で断られる。教員の意図は `role` で読める（#endpoints） |
| 学籍番号の前後の空白を台帳で除く | 要件は名前（USR-5）にだけ前後の空白を除くとしている。管理者の ID と扱いをそろえる。画面で除くかは process/screens.md で決める（#input） |
| 置き換えの記録に、変わった項目だけを入れる | 1件だけでその時点の名前・期生がわからない（#common） |
| 名前と期生の変更で、名前・期生の比べ方を `api/` に書く | 判定が `api/` に入る。`decideUserChange` にする（#register-login-change） |
| 登録で、すでにいる利用者の名前・期生が送られた値と同じなら成功にする | 学籍番号が他の利用者と同じことに気づけない（#register） |
| 自己紹介の削除を、自己紹介の保存とは別の利用者の API（`…/intro/delete`）にする | USR-11 は前後の空白を除いて空なら削除として扱うとしており、保存の API で空を送れば足りる（#intro） |
| 自己紹介の削除の本文を `intro: null` で送らせる | 空の文字列と `null` の2通りの削除の送り方ができ、画面の入力欄の値（文字列）をそのまま送る形とそろわない（#intro） |
| 管理者による自己紹介の削除で、もともと持たないときに断る | 2人の管理者がほぼ同時に消したときに、後の管理者が断られる（#delete-intro） |
| 自己紹介を持つ利用者の一覧を、名前の順や学籍番号の順に並べる | 並びの要件はなく、番号の順なら取り直しても行の並びが変わらない（#list） |
| 自己紹介の制御文字を、前後の空白を除く前に確かめる（名前と同じ順） | 貼り付けたときに末尾に付くタブなどで断られる。自己紹介は改行を含められるので、名前のように末尾の改行を断る理由がない（#intro-input） |
| 自己紹介の U+2028・U+2029 を改行として受け付ける | 改行の表し方が LF と2通りになる。名前で断っている文字とそろわない（#intro-input） |
| 自己紹介を持たないのに空を保存したとき、削除として記録する | 何も変わっていないのに記録が増える。名前・期生の変更の `unchanged` とそろわない（#intro-rules） |
| 管理者による削除で、もともと持たないときは `NOT_FOUND_USER` などで断る | 2人の管理者がほぼ同時に消したときに、後の管理者が断られる。結果は同じ「持たない」（#intro-rules） |
| 自己紹介を持つ利用者を store の SQL で選ぶ（`WHERE intro IS NOT NULL`） | 表示する利用者の選び方が SQL に入り、DB なしで確かめられない（process/rules.md#store-and-rules。#intro-rules） |
| 名前・期生の変更の欄を空から始める | 期生だけ変えたいときも名前を打ち直すことになる。ログインの応答に名前・期生を入れる（#common） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 利用者の入力の検証（#input） | USR-3、USR-4、USR-5、USR-6 | data-model.md#users、external.md#api-list |
| 登録・ログイン・名前と期生の変更（#register-login-change） | USR-3、USR-7 | data-model.md#users、external.md#api-list |
| 自己紹介の検証（#intro-input） | USR-11 | data-model.md#users、external.md#api-list |
| 自己紹介の保存・管理者による削除・自己紹介を持つ利用者の一覧（#intro-rules） | USR-11 | data-model.md#users、external.md#api-list |
| 登録・ログイン・名前と期生の変更・自己紹介の保存（#endpoints） | USR-3、USR-4、USR-5、USR-6、USR-7、USR-8、USR-9、USR-10、USR-11、LOG-1 | data-model.md#users、external.md#api-list |
| `POST /api/me/register`（#register） | USR-3、USR-4、USR-5、USR-6、USR-7 | data-model.md#users、external.md#api-list |
| `POST /api/me/login`（#login） | USR-3、USR-4 | data-model.md#users、external.md#api-list |
| `POST /api/me/change`（#change） | USR-5、USR-6、USR-7 | data-model.md#users、external.md#api-list |
| `POST /api/me/intro`（#intro） | USR-10、USR-11、LOG-1 | data-model.md#users、external.md#api-list |
| 利用者の操作の API に共通の利用者の引き方（#acting-user） | USR-3、USR-4、USR-7 | data-model.md#users、external.md#api-list |
| `GET /api/admin/users`（#list） | USR-11 | data-model.md#users、external.md#api-list |
| `POST /api/admin/users/{id}/intro/delete`（#delete-intro） | USR-11、LOG-4 | data-model.md#users、external.md#api-list |
