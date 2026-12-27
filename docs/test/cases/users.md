# テストケース：利用者

## 位置づけ {#position}

process/users.md#processing の処理を確かめるケースを並べる。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。自動テストは `test/lib/validate.test.js`、`test/rules/users.test.js`、`test/ledger/me.test.js`、`test/ledger/intro.test.js` にある。

## テストケース {#cases}

### 部品とルールの層 {#rule-cases}

process/users.md#input のケース。

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-UR-R01 | USR-3（`validateRole`） | `student`、`teacher` | `Student`、`admin`、空 |
| TC-UR-R02 | USR-4（`validateStudentId`、生徒） | `12345678`、`00000001`（先頭の0を残す）、`１２３４５６７８` → `12345678` | 7桁（`0000001` を含む）・9桁、英字を含む、前後に空白、空 |
| TC-UR-R03 | USR-4（`validateStudentId`、教員） | 1文字・64文字、数字だけ、`Tanaka.T` → `tanaka.t`、`ａ－ｂ．ｃ＿ｄ` → `a-b.c_d` | 空、65文字、空白・`@`・ひらがな・長音符 `ー` を含む |
| TC-UR-R04 | USR-6（`validateCohort`） | 生徒の 1、大きな整数（`Number.MAX_SAFE_INTEGER`）。教員はどんな値（ない、文字列、0）でも `null` | 生徒で、ない、`null`、0、−1、1.5、`"1"`、`Number.MAX_SAFE_INTEGER + 1` |

process/users.md#register-login-change のケース。

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-UR-R05 | USR-3（`checkUserRegister`） | `null` | 行がある（`RULE_USER_DUPLICATE`） |
| TC-UR-R06 | USR-3（`checkUserLogin`） | 行がある | `null`（`NOT_FOUND_USER`） |
| TC-UR-R07 | USR-7（`decideUserChange`） | 名前だけ違う、期生だけ違うときはどちらも `rename`。どちらも同じなら `unchanged`。名前の大文字と小文字の違い、全角と半角の違いも `rename` | `null`（`NOT_FOUND_USER`） |

process/users.md#intro-input のケース。

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-UR-R08 | USR-11（`validateIntro`） | 1文字・200文字（コードポイント）。途中に LF を含む。`a\r\nb` → `a\nb`、`a\rb` → `a\nb`（CR LF と CR はどちらも1文字）。前後の空白・全角の空白・改行・タブを除いた値を返す（前後に空白がある 200文字）。絵文字1つを1文字と数える。空・空白だけ・改行だけは `null` | 201文字、改行を LF にそろえて 201文字になるもの、途中のタブ・U+0000・U+0085・U+2028・U+2029・U+007F。どれも `INPUT_INTRO` |

process/users.md#intro-rules のケース。

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-UR-R09 | USR-11（`decideIntroChange`） | 上の表の5つの組み合わせが、それぞれの `action` と `before` を返す。名前の全角と半角の違いは `change` | `existing` が `null`（`NOT_FOUND_USER`）。`intro` が `null` でも同じ |
| TC-UR-R10 | USR-11（`decideAdminIntroDelete`） | 持つ利用者は `delete` で `before` が本文。持たない利用者は `unchanged` | `null`（`NOT_FOUND_USER`） |
| TC-UR-R11 | USR-11（`usersWithIntro`） | 持つ利用者だけを番号の順に返す。だれも持たなければ空の配列。番号の順でない引数でも番号の順に並べる | ― |

### 台帳の層 {#ledger-cases}

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-UR-L01 | USR-3 | 登録：生徒で呼ぶと `users` に1行でき、応答の `data` が `id`・`role`・そろえた `student_id`・前後の空白を除いた `name`・`cohort`・`intro`（`null`）になる。教員では `cohort` が `null`。本文に `intro` を入れても読まず、`users.intro` は `NULL` |
| TC-UR-L02 | USR-8, USR-11 | ログイン・変更の応答の `intro` が、保存してある自己紹介の本文（なければ `null`）。ログイン・変更の本文に `intro` を入れても読まず、行が変わらない |
| TC-UR-L03 | USR-11 | 自己紹介の保存：持たない利用者が保存すると `users.intro` が本文になり、`user_intro_registered` が1行でき、`detail` が `{"before":null,"after":本文}`。別の本文で保存すると `user_intro_changed`（`before` が前の本文）。空の文字列・空白と改行だけで保存すると `users.intro` が `NULL` になり、`user_intro_deleted`（`after` が `null`）。応答の `intro` がそれぞれ本文・本文・`null` |
| TC-UR-L04 | USR-11 | 自己紹介の保存：同じ本文で保存すると、行も `events` も変わらない。前後に空白を足した本文、改行を CR LF にした本文も同じ本文として変わらない。持たない利用者が空を保存しても変わらない |
| TC-UR-L05 | USR-11 | 自己紹介の保存：`a\r\nb` は `a\nb` で保存される。前後の空白・改行は除かれる。200文字（コードポイント）は成功、201文字・途中のタブは `INPUT_INTRO`（400）で、行も `events` も変わらず、自動の変化も反映されない |
| TC-UR-L06 | USR-11 | 自己紹介の保存：`intro` がない・数値・`null` なら `INPUT_BODY`。登録していない組では `NOT_FOUND_USER`。名前・期生を本文に入れても読まず、名前・期生は変わらない |
| TC-UR-L07 | LOG-1 | 自己紹介の記録は `actor_kind = 'user'`、`user_id` は対象の利用者、`at` は秒を切り捨てていない時刻、`detail` に学籍番号が入っていない |
| TC-UR-L08 | RSV-23 | 同じ利用者の自己紹介を違う本文で2つ同時に保存すると、残る本文は後に処理された要求の値で、記録は2行（2行目の `before` が1行目の `after`） |
| TC-UR-L09 | USR-3 | 登録：すでにいる組で呼ぶと、名前・期生が同じでも違っても `RULE_USER_DUPLICATE`（409）で、行も `events` も変わらない |
| TC-UR-L10 | USR-3 | ログイン：登録した組で呼ぶと、応答の `data` が登録の応答と同じ値になる。`users` も `events` も変わらない。本文に `name`・`cohort` を入れても読まず、行が変わらない |
| TC-UR-L11 | USR-3 | ログイン：登録していない組では `NOT_FOUND_USER`（404）で、`users` も `events` も変わらない |
| TC-UR-L12 | USR-4 | `１２３４５６７８` で登録した後に `12345678` で登録すると `RULE_USER_DUPLICATE`、ログイン・変更は同じ行を引く。教員の `Tanaka.T` と `tanaka.t` も同じ |
| TC-UR-L13 | USR-4 | `00000001` は受け付け、`0000001`（7桁）は3つとも `INPUT_STUDENT_ID`。生徒と教員で同じ `12345678` を登録すると別の行になる。生徒で英字を含む値は `INPUT_STUDENT_ID` |
| TC-UR-L14 | USR-5 | 登録・変更で、名前が空白だけ、31文字、改行入りなら `INPUT_NAME` で、表が変わらない |
| TC-UR-L15 | USR-6 | 登録・変更で、生徒で `cohort` がない、0、1.5、`"1"` なら `INPUT_COHORT`。教員で `cohort` に 5 や `"abc"` を送っても受け付け、`NULL` で保存される |
| TC-UR-L16 | USR-7 | 変更：同じ値で呼ぶと、行も `events` も変わらず、応答はその行。名前だけ・期生だけを変えると行が上書きされ、`user_renamed` が1行でき、`detail` の `before`・`after` が前後の値になり、応答は新しい値 |
| TC-UR-L17 | USR-7 | 変更：登録していない組では `NOT_FOUND_USER` で、行ができない |
| TC-UR-L18 | USR-7 | 変更：段 1 で断った要求（名前は正しく期生が誤りなど）では、名前も置き換わらない |
| TC-UR-L19 | LOG-1 | 登録の記録は `user_created`、変更の記録は `user_renamed`。どちらも `actor_kind` は `user`、`user_id` は対象の利用者、`at` は秒を切り捨てていない時刻。`detail` に学籍番号が入っていない |
| TC-UR-L20 | ADM-3 | 共有された情報を設定し直すと、前の版で始めた証明で4つとも `AUTH_REVOKED` になる（cases/session.md#ledger-cases から回したもの）。`Set-Cookie` が付かず、表が変わらない |
| TC-UR-L21 | USR-2 | Cookie がないと `AUTH_REQUIRED`。本文が壊れていて Cookie もないと `AUTH_REQUIRED`（認証が先）。`Origin` がないと `AUTH_ORIGIN` |
| TC-UR-L22 | USR-2 | 段 1・段 2・段 8 で断る応答（`INPUT_*`・`NOT_FOUND_USER`・`RULE_USER_DUPLICATE`）にも、受け取った値と同じ `Set-Cookie` が付く |
| TC-UR-L23 | RSV-23 | 同じ組で2つ同時に登録すると、行は1つで、片方が成功し、もう片方は `RULE_USER_DUPLICATE`。`user_created` は1行 |
| TC-UR-L24 | RSV-23 | 同じ組で違う名前の変更を2つ同時に送ると、`user_renamed` が2行でき、残る名前は後に処理された要求の値 |
| TC-UR-L25 | RSV-21 | 開始時刻＋猶予を過ぎた予約済の予約がある台帳で、登録・ログイン・変更・自己紹介の保存（`unchanged` を含む）が成功すると無断不使用になる。`NOT_FOUND_USER`・`RULE_USER_DUPLICATE` で断ったときもなる。段 1 で断ったときは変わらない |

process/users.md#acting-user の共通の引き方での `NOT_FOUND_USER` は、それを使う最初の API（予約の確保）のテストで確かめる（cases/reservations.md#ledger-cases）。ログイン・変更の `NOT_FOUND_USER` は上の表で確かめる。

### 台帳の層（管理者による管理） {#ledger-cases-admin}

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-UR-L26 | USR-11 | 自己紹介を持つ利用者2人と持たない利用者1人がいるとき、一覧は持つ2人だけを番号の順に返し、1つの項目が `id`・`role`・`student_id`（そろえた値）・`name`・`cohort`・`intro` だけ |
| TC-UR-L27 | USR-11 | 一覧の `name`・`intro` は現在の値（名前の変更・自己紹介の変更の後は新しい値）。だれも持たなければ `users` は空の配列 |
| TC-UR-L28 | USR-11, LOG-4 | 削除すると `users.intro` が `NULL` になり、応答の `intro` が `null`。`user_intro_deleted` が1行でき、`actor_kind = 'admin'`、`actor_admin_id` が操作した管理者、`user_id` が対象、`detail` が `{"before":本文,"after":null}`、`at` は秒を切り捨てていない時刻。名前・期生は変わらない |
| TC-UR-L29 | USR-11 | 削除した後、一覧に出ず、予約状況の `intro` とログインの応答の `intro` が `null` |
| TC-UR-L30 | USR-11 | 持たない利用者の削除は成功し、`users`・`events` が変わらない。同じ利用者を2回続けて削除すると、2回目も成功して記録は1行 |
| TC-UR-L31 | USR-11 | ない番号の削除は `NOT_FOUND_USER`（404）。`{id}` が `0`・`01`・`abc` なら `NOT_FOUND_API` |
| TC-UR-L32 | ADM-1 | 2つの API とも、利用者の Cookie だけでは `AUTH_REQUIRED`。管理者の証明を解いた後は `AUTH_REVOKED` |
| TC-UR-L33 | API | 削除で `Origin` がないと `AUTH_ORIGIN`、本文が壊れていると `INPUT_BODY`。一覧（`GET`）は `Origin` を確かめない |
| TC-UR-L34 | RSV-23 | 同じ利用者の自己紹介への管理者の削除を2つ同時に送ると、両方とも成功し、記録は1行 |
| TC-UR-L35 | RSV-21 | 一覧・削除（`unchanged` と `NOT_FOUND_USER` を含む）で、反映した自動の変化が残る |

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| USR-2 | TC-UR-L21、TC-UR-L22 |
| USR-3 | TC-UR-R01、TC-UR-R05、TC-UR-R06、TC-UR-L01、TC-UR-L09、TC-UR-L10、TC-UR-L11 |
| USR-4 | TC-UR-R02、TC-UR-R03、TC-UR-L12、TC-UR-L13 |
| USR-5 | TC-UR-L14 |
| USR-6 | TC-UR-R04、TC-UR-L15 |
| USR-7 | TC-UR-R07、TC-UR-L16、TC-UR-L17、TC-UR-L18 |
| USR-8 | TC-UR-L02 |
| USR-11 | TC-UR-R08、TC-UR-R09、TC-UR-R10、TC-UR-R11、TC-UR-L02、TC-UR-L03、TC-UR-L04、TC-UR-L05、TC-UR-L06、TC-UR-L26、TC-UR-L27、TC-UR-L28、TC-UR-L29、TC-UR-L30、TC-UR-L31 |
| ADM-1 | TC-UR-L32 |
| ADM-3 | TC-UR-L20 |
| RSV-21 | TC-UR-L25、TC-UR-L35 |
| RSV-23 | TC-UR-L08、TC-UR-L23、TC-UR-L24、TC-UR-L34 |
| LOG-1 | TC-UR-L07、TC-UR-L19 |
| LOG-4 | TC-UR-L28 |
