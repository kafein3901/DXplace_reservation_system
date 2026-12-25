# 利用者の判定

関数の形と、確かめる順、自動の変化は rules.md にある。

## 利用者の入力の検証（`src/lib/`。USR-3〜USR-6） {#input}

rules.md#input-validation の形で返す。登録・ログイン・名前と期生の変更・自己紹介の保存（api/me.md#endpoints）と、利用者の操作の API の識別の組（api/me.md#acting-user）で使う。名前は rules/admins.md#input の `validateName` を使う。

| 関数 | 手順 | `value` | コード |
|---|---|---|---|
| `validateRole(s)` | `'student'` か `'teacher'` のどちらかと完全に一致するか確かめる。大文字・小文字はそろえない（画面が決まった値を送る） | 入力どおりの値 | `INPUT_ROLE` |
| `validateStudentId(role, s)` | `toHalfWidthLower`（rules/admins.md#input）でそろえ、`role` が `'student'` なら `^[0-9]{8}$`、`'teacher'` なら `^[a-z0-9._-]{1,64}$` に合うか確かめる。前後の空白は除かない（空白は形式の誤りになる。`validateLoginId` と同じ） | そろえた学籍番号 | `INPUT_STUDENT_ID` |
| `validateCohort(role, v)` | `role` が `'student'` なら、`v` が数値で `Number.isSafeInteger(v)` が真で、1以上か確かめる（ない、`null`、文字列、小数、0、負の数はどれも断る）。`'teacher'` なら `v` を見ずに受け付ける | 生徒は `v`、教員は `null` | `INPUT_COHORT` |

- `validateStudentId`・`validateCohort` は、先に `validateRole` を通った `role` を受け取る。
- 先頭の0を残す（USR-4）。学籍番号は文字列のまま扱い、数値に直さない。7桁は、先頭の0を省いたものも含めて断る。
- 全角はそろえてから形式を確かめる（USR-4）。`１２３４５６７８` は `12345678` に、全角の `－`・`．`・`＿` は半角になる。長音符の `ー`（U+30FC）は全角の英数字・記号ではないのでそのまま残り、形式の誤りになる。
- 期生は JSON の数値で受け取る。文字列にすると、先頭の0（`"007"`）や全角の数字の読み方を別に決めることになる。画面は入力欄の値を数値に直して送る。上限は要件にないので設けない。`Number.isSafeInteger` の範囲（2^53 − 1 まで）が、JavaScript で正確に扱える整数の上限として事実上の上限になる。
- 期生の型の誤りも `INPUT_COHORT` にする。ほかの項目は型の誤りを `INPUT_BODY`（共4）にするが、期生は要るかどうかが `role` で変わるので、型も含めてここで確かめる（error-codes.md#input）。
- 教員の期生は送られても無視する（USR-6「教員は期生を持たない」）。画面で生徒から教員に切り替えると、前に入れた期生が残りやすい。`role` で意図は曖昧なく読める。

テストの観点（部品の層）：

| ID | 受け付ける | 断る |
|---|---|---|
| USR-3（`validateRole`） | `student`、`teacher` | `Student`、`admin`、空 |
| USR-4（`validateStudentId`、生徒） | `12345678`、`00000001`（先頭の0を残す）、`１２３４５６７８` → `12345678` | 7桁（`0000001` を含む）・9桁、英字を含む、前後に空白、空 |
| USR-4（`validateStudentId`、教員） | 1文字・64文字、数字だけ、`Tanaka.T` → `tanaka.t`、`ａ－ｂ．ｃ＿ｄ` → `a-b.c_d` | 空、65文字、空白・`@`・ひらがな・長音符 `ー` を含む |
| USR-6（`validateCohort`） | 生徒の 1、大きな整数（`Number.MAX_SAFE_INTEGER`）。教員はどんな値（ない、文字列、0）でも `null` | 生徒で、ない、`null`、0、−1、1.5、`"1"`、`Number.MAX_SAFE_INTEGER + 1` |

## 登録・ログイン・名前と期生の変更（`src/rules/users.js`。USR-3, USR-7） {#register-login-change}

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
- 登録は、すでにいれば名前・期生を比べずに断る（USR-3「すでにいる利用者は登録できない」。api/me.md#register）。
- `RULE_USER_DUPLICATE` は段 8 で返す。保存してある値（ほかの利用者の組）と比べる重複なので、`RULE_ADMIN_ID_DUPLICATE`・`RULE_DEVICE_NAME_DUPLICATE` と同じ段に置く（rules.md#check-order）。
- 名前は前後の空白を除いた後の値を、そのまま比べる。全角・半角や Unicode の正規化はしない。表示のための値で、利用者が入れたとおりに置き換えるため（USR-7「それまでと異なれば」）。
- 期生は数値か `null` で比べる。教員はどちらも `null` なので、名前だけで決まる。
- 生徒か教員かは識別の組の一部なので、同じ行の中で変わることはない。

テストの観点（ルールの層）：

| ID | 受け付ける | 断る |
|---|---|---|
| USR-3（`checkUserRegister`） | `null` | 行がある（`RULE_USER_DUPLICATE`） |
| USR-3（`checkUserLogin`） | 行がある | `null`（`NOT_FOUND_USER`） |
| USR-7（`decideUserChange`） | 名前だけ違う、期生だけ違うときはどちらも `rename`。どちらも同じなら `unchanged`。名前の大文字と小文字の違い、全角と半角の違いも `rename` | `null`（`NOT_FOUND_USER`） |

## 自己紹介の検証（`src/lib/validate.js`。USR-11） {#intro-input}

rules.md#input-validation の形で返す。引数が文字列でないことはここでは扱わない（`api/` が共4 で `INPUT_BODY` にする。api/me.md#intro）。

| 関数 | 手順 | `value` | コード |
|---|---|---|---|
| `validateIntro(s)` | (1) 改行の CR LF（U+000D U+000A）と、単独の CR（U+000D）を LF（U+000A）にそろえる。(2) 前後の空白（`String.prototype.trim` の対象。改行・全角の空白を含む）を除く。(3) 除いた後の文字列に、LF 以外の制御文字（Unicode の Cc のうち U+000A 以外、U+2028、U+2029）が1つでもあれば断る。(4) 長さをコードポイントで数え、200 を超えれば断る。(5) 空の文字列なら `value` を `null` にする（削除） | 自己紹介の本文（LF にそろえ、前後の空白を除いた文字列）か、`null` | `INPUT_INTRO` |

- 手順の順は、改行をそろえる → 前後を除く → 制御文字 → 長さ → 空にする。前後の空白を除いた後で制御文字を確かめるので、前後にあるタブなど（`trim` の対象）は除かれて受け付ける。途中にあるタブは断る。名前（rules/admins.md#input の `validateName`）は前後を除く前に確かめるが、名前は改行も断るので、末尾の改行も断る必要があった。自己紹介は改行を含められる（USR-11）ので、貼り付けたときに付く前後の空白や改行を除いてから確かめる。
- U+2028・U+2029 は断る。改行として表示されうる文字だが、自己紹介の改行は LF に1つに決める。名前（rules/admins.md#input）で制御文字と同じ扱いにしている文字とそろえる。前後にあるものは `trim` で除かれる。
- 文字はコードポイントで数える（USR-11、design-values.md）。名前と同じ数え方（rules/admins.md#input）。200 は前後の空白を除き、改行を LF にそろえた後の長さなので、CR LF の改行は1文字と数える。
- 空なら削除として扱う（USR-11「前後の空白を除いて空になったものは、削除として扱う」）。空白や改行だけの入力も、手順 (2) で空になって削除になる。
- 全角・半角や Unicode の正規化はしない。書式を解釈しない文字だけの文章として、入れたとおりに持つ（USR-11）。
- コードを `INPUT_NAME` と分ける。画面で「自己紹介は…」と出し分けるため（rules/devices.md#name の `INPUT_DEVICE_NAME` と同じ理由）。

テストの観点（部品の層）：

| ID | 受け付ける | 断る |
|---|---|---|
| USR-11（`validateIntro`） | 1文字・200文字（コードポイント）。途中に LF を含む。`a\r\nb` → `a\nb`、`a\rb` → `a\nb`（CR LF と CR はどちらも1文字）。前後の空白・全角の空白・改行・タブを除いた値を返す（前後に空白がある 200文字）。絵文字1つを1文字と数える。空・空白だけ・改行だけは `null` | 201文字、改行を LF にそろえて 201文字になるもの、途中のタブ・U+0000・U+0085・U+2028・U+2029・U+007F。どれも `INPUT_INTRO` |

## 自己紹介の保存・管理者による削除・自己紹介を持つ利用者の一覧（`src/rules/users.js`。USR-11） {#intro}

| 関数 | 引数 | 戻り値 |
|---|---|---|
| `decideIntroChange(existing, intro)` | `existing`：store が `(role, そろえた学籍番号)` で引いた `users` の行（なければ `null`）。`intro`：#intro-input の `validateIntro` を通った値（文字列か `null`） | `existing` が `null` なら `NOT_FOUND_USER`（段 2）。でなければ `{ ok: true, action, before }`。`before` は `existing.intro`、`action` は下の表 |
| `decideAdminIntroDelete(user)` | `user`：store がパスの `{id}` で引いた `users` の行（なければ `null`） | `user` が `null` なら `NOT_FOUND_USER`（段 2）。`user.intro` が `null` なら `{ ok: true, action: 'unchanged', before: null }`。でなければ `{ ok: true, action: 'delete', before: user.intro }` |
| `usersWithIntro(users)` | `users`：store が引いた `users` の全件 | `intro` が `null` でない行を、番号の順に並べた配列（引数の要素をそのまま並べたもの）。判定はなく、`{ ok }` の形にしない |

`decideIntroChange` の `action`：

| `existing.intro` | `intro` | `action` | 記録（api/me.md#intro） |
|---|---|---|---|
| `null` | `null` | `unchanged` | 書かない |
| `null` | 文字列 | `register` | `user_intro_registered` |
| 文字列 | 同じ文字列 | `unchanged` | 書かない |
| 文字列 | 違う文字列 | `change` | `user_intro_changed` |
| 文字列 | `null` | `delete` | `user_intro_deleted` |

- 比べるのは、`validateIntro` を通った後の値どうしにする。保存してある本文も同じ関数を通った値なので、改行の CR LF と LF の違いや前後の空白の違いは、同じ本文として `unchanged` になる。全角・半角の違いは別の本文（#register-login-change の名前と同じく、入れたとおりに置き換える）。
- 持たないのに空を保存したときは `unchanged` にする。記録も書かない（名前・期生の変更の `unchanged` と同じ。#register-login-change）。
- 管理者による削除で、もともと持たないときも成功にする（`unchanged`）。何も書かず、記録もしない。同じ利用者の自己紹介を2人の管理者がほぼ同時に消したとき、後の管理者を断らないため（結果はどちらも「持たない」で同じ）。
- 自己紹介を持つ利用者は、rules が選ぶ。store は `users` を全件渡す（480人までで小さい。NFR-3）。表示する利用者の選び方を SQL に入れない（rules.md#store-and-rules、rules/view.md#day の `daySlots` と同じ考え方）。
- 本人の自己紹介かどうかは確かめない。識別の組は認証ではなく（PRE-1）、画面がログインしている利用者の組だけを送ることで「自分の分だけ」を満たす（screens-and-api.md#acting-user、api/me.md#change と同じ）。

テストの観点（ルールの層）：

| ID | 受け付ける | 断る |
|---|---|---|
| USR-11（`decideIntroChange`） | 上の表の5つの組み合わせが、それぞれの `action` と `before` を返す。名前の全角と半角の違いは `change` | `existing` が `null`（`NOT_FOUND_USER`）。`intro` が `null` でも同じ |
| USR-11（`decideAdminIntroDelete`） | 持つ利用者は `delete` で `before` が本文。持たない利用者は `unchanged` | `null`（`NOT_FOUND_USER`） |
| USR-11（`usersWithIntro`） | 持つ利用者だけを番号の順に返す。だれも持たなければ空の配列。番号の順でない引数でも番号の順に並べる | ― |
