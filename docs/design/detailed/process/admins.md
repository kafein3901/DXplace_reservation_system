# 管理者のアカウント

## 位置づけ {#position}

管理者の作成、パスワードの設定し直し、削除の判定と、管理者の画面から呼ぶ処理を決める。経路、共通の確かめる順、自動の変化の反映は process/ledger.md#common-checks と process/ledger.md#auto-transition-writes にある。判定の関数の形と確かめる順は process/rules.md#function-shape と process/rules.md#check-order にある。理由のコードの意味は process/error-codes.md#list にある。

## モジュール構造 {#modules}

関係するモジュールと、それぞれが使う先は次のとおり。依存は `api/` から `rules/`・`store/`・`lib/` への一方向で、`rules/` は `store/` と `api/` を使わない。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/api/admins.js` | 管理者の画面からの、管理者の一覧、作成、設定し直し、削除 | `api/admin-accounts.js`、`api/auto.js`、`api/respond.js`、`lib/cookie.js`、`rules/admins.js`、`store/admins.js` |
| `src/api/admin-accounts.js` | 管理者の作成とパスワードの設定し直し。管理者の画面と保守用の API で共用する | `api/auto.js`、`api/event.js`、`api/respond.js`、`lib/body.js`、`lib/hash.js`、`lib/validate.js`、`rules/admins.js`、`store/admins.js`、`store/events.js` |
| `src/rules/admins.js` | 管理者の作成、設定し直し、削除の判定 | 使わない |
| `src/lib/validate.js` | 入力の形式の検証と正規化 | `lib/time.js` |
| `src/store/admins.js` | `admins` の読み書き | `store/query.js` |

## 処理仕様 {#processing}

### 管理者の作成・パスワードの設定し直し・削除（`src/rules/admins.js`。ADM-2） {#decisions-on-admins}

| 関数 | 引数 | 段 | 確かめること | コード |
|---|---|---|---|---|
| `checkAdminCreate(sameIdAdmin)` | store が、そろえた後の ID で引いた管理者の行（削除した行も含む）。なければ `null` | 8 | `null` でなければ断る（ADM-2「削除したアカウントの ID は再び使えない」） | `RULE_ADMIN_ID_DUPLICATE` |
| `checkAdminPasswordReset(admin, actorAdminId)` | `admin`：store が番号で引いた管理者の行（削除した行も含む）。なければ `null`。`actorAdminId`：操作した管理者の番号。保守用の API（process/maint.md#reset-password）は `null` を渡す | 2 | `null`、または `deleted_at` が `NULL` でなければ断る | `NOT_FOUND_ADMIN` |
| | | 8 | `actorAdminId` が `admin.id` と同じなら断る（自分自身の設定し直し） | `RULE_ADMIN_SELF_RESET` |
| `checkAdminDelete(admin, activeAdmins)` | `admin`：`checkAdminPasswordReset` と同じ。`activeAdmins`：store が引いた、削除していない管理者の全件 | 2 | `checkAdminPasswordReset` の段 2 と同じ | `NOT_FOUND_ADMIN` |
| | | 8 | `activeAdmins` が1件以下なら断る（最後の1人） | `RULE_ADMIN_LAST` |

- どれも受け付けるときは `{ ok: true }` だけを返す（process/rules.md#return-value の「ルールで決まる値」はない）。
- 段 1（入力の形式）は `api/` が #input の関数で先に確かめる。作成では段 2〜7 に当たるものがない。設定し直し・削除では段 3〜7 に当たるものがない。
- 自分自身のパスワードは設定し直せない。ADM-2 は「他の管理者が設定し直せる」とし、自分のパスワードを変える機能は requirements.md#out-of-scope で除かれている（#reset-password）。保守用の API は `actorAdminId` に `null` を渡すので、この段 8 で断らない。段 8 に置くのは、段 3〜7 に当たらず、対象がいることを確かめた後にするため。
- 自分自身は削除できる（ADM-2）。`checkAdminDelete` は操作した管理者を受け取らない。
- 最後の1人の数え方は rules が持つ（process/rules.md#store-and-rules）。store は削除していない管理者を全件渡し（数人なので小さい）、件数を SQL で数えない。段 2 を通った `admin` は削除していないので必ず `activeAdmins` に入っており、1件以下なら対象が最後の1人。
- 同時の削除（RSV-23）は、判定から書き込みまでの間に `await` がないので割り込まれない（#delete）。
- 重なりを段 8 に置くのは、ほかの人の行しだいで変わるものを最後にする考え方（process/rules.md#check-order）による。
- `admins.login_id` の `UNIQUE`（tables.md#admins）は最後の守り。判定とコードはこの関数が持つ（process/rules.md#store-and-rules）。
- 同時に同じ ID で作ったとき（RSV-23）は、処理全体が `blockConcurrencyWhile` の中なので、後の方がこの関数で断られる（process/maint.md#create-admin）。

### 管理者の入力の検証（`src/lib/`） {#input}

process/rules.md#input-validation の形（`{ ok: true, value }` か `{ ok: false, code }`）で返す。`value` はそろえた後の値。引数が文字列でないことはここでは扱わない（`api/` が本文の型を確かめ、`INPUT_BODY` にする。process/error-codes.md#input）。

| 関数 | 手順 | `value` | コード |
|---|---|---|---|
| `toHalfWidthLower(s)` | 全角の英数字と記号（U+FF01〜U+FF5E）を半角（U+0021〜U+007E）に直し、英字の A〜Z を小文字にする。ほかの文字（全角の空白 U+3000 を含む）は変えない | ― | ― |
| `validateLoginId(s)` | `toHalfWidthLower` でそろえ、3〜32文字で、すべて `a-z`・`0-9`・`-`・`_` で、先頭が `a-z` か確かめる。前後の空白は除かない（空白は形式の誤りになる） | そろえた ID | `INPUT_LOGIN_ID` |
| `validateName(s)` | (1) 改行と制御文字（Unicode の Cc、U+2028、U+2029）を1つでも含めば断る。前後の空白を除く前の値で確かめる。(2) 前後の空白（`String.prototype.trim` の対象。全角の空白を含む）を除く。(3) 除いた後の長さがコードポイントで1以上30以下か確かめる | 前後の空白を除いた名前 | `INPUT_NAME` |
| `validatePassword(s)` | 長さが15以上128以下で、すべての文字が U+0021〜U+007E（空白を除く表示できる ASCII）か確かめる。そろえない | 入力どおりの値 | `INPUT_PASSWORD` |
| `clientKey(ip)` | 試行を数える相手（nonfunctional.md#attempt-limits）。IPv4 はそのまま。IPv6 は先頭64ビット（4つの組）を省略せずに書き、`/64` を付ける（例：`2001:0db8:0001:0002::/64`）。値がない、読めないときは `unknown` | 相手の文字列 | ― |

- `toHalfWidthLower` は、学籍番号の正規化（USR-4）にも使う。管理者の ID と学籍番号で、全角・大小のそろえ方を1つにする。
- `validateName` は、利用者の名前（USR-5）と管理者の表示用の名前（ADM-2「条件は USR-5 と同じ」）の両方に使う。文字数をコードポイントで数えるのは、絵文字などのサロゲートペアを2文字と数えないため。結合文字（濁点を分けて書いたものなど）は別の文字として数える。要件の「文字」を厳密に決める手段がなく、30文字の上限に近い名前はまれなので、これで足りるとする。
- 改行と制御文字を前後の空白を除く前に確かめる。USR-5 は「含むもの」を断るとしているので、末尾の改行も、除いて受け付けるのではなく断る。
- `clientKey` の値は、失敗の表（tables.md#auth-failures の `client`）に入れる。手元の `wrangler dev` では `127.0.0.1`、台帳の層のテストではテストが `CF-Connecting-IP` を付ける（process/ledger.md#implementation-checks）。

### `GET /api/admin/admins`（管理者の一覧。ADM-2） {#list}

管理者の画面の「管理者」で、一覧と、削除・パスワードの設定し直しの対象を選ぶのに使う。経路の表では、認証の種類は「管理者」、包むかは「包まない」。

処理：準備（process/admin-auth.md#proof の 1）→ `clock()` → 共3（process/admin-auth.md#proof の 2）→ `transactionSync` の中で自動の変化を反映し、store が削除していない管理者を番号の順に引く → 成功を返す（`Set-Cookie` で期限を延ばす。process/admin-auth.md#proof）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `admins` | 削除していない管理者の配列。番号の順（作った順）。1つは `{ id, login_id, display_name }` |

- 削除した管理者は出さない。削除した管理者の ID と名前は、記録（`admin_deleted`）と `admins` の行に残る（LOG-2）。process/devices.md#admin-list の機器の一覧と同じ扱い。
- 自分の行の印は入れない。画面は `GET /api/admin/me` の `id` と比べて見分ける。
- 作った日時・パスワードの版は返さない。ADM-2 の一覧に要る項目ではない。
- 認証が通っている間は自分が必ずいるので、空の配列になることはない。

返しうるコード（確かめる順）：`NOT_FOUND_API` → `AUTH_REQUIRED` → `AUTH_REVOKED`。`GET` なので `Origin` と本文は確かめない。

記録：読むだけなので書かない。反映した自動の変化は記録する（data-model.md#events）。

### `POST /api/admin/admins`（管理者の作成。ADM-2, LOG-4） {#create}

管理者が、管理者の画面から別の管理者のアカウントを作る。経路の表では、認証の種類は「管理者」、包むかは「包む」（PBKDF2 を使うため。process/ledger.md#exclusion）。

要求の本文：process/maint.md#create-admin と同じ（`login_id`・`display_name`・`password`）。

処理（すべて `blockConcurrencyWhile` の中。例外は中で受け止めて 500 にする）：

1. 準備：本文を読む。管理者の Cookie の値のハッシュを求める（process/admin-auth.md#proof の 1）。
2. `clock()` で現在時刻を取る。
3. 同期で確かめる。共2（`Origin`）→ 共3（process/admin-auth.md#proof の 2）→ 共4（本文が JSON のオブジェクトで、3つの項目がどれも文字列であること）→ 段 1（`validateLoginId` → `validateName` → `validatePassword`。#input）→ store がそろえた ID で管理者の行を削除した行も含めて引き、`checkAdminCreate`（#decisions-on-admins）。
4. すべて通ったときだけ、新しいソルトを作り、PBKDF2 を計算する（`await`。process/maint.md#create-admin の 4 と同じ）。
5. `transactionSync` の中で、自動の変化を反映し、`admins` に1行足し（process/maint.md#create-admin の 5 と同じ値）、記録を書く。
6. 成功を返す（`Set-Cookie` で期限を延ばす。process/admin-auth.md#proof）。

- process/maint.md#create-admin と同じ判定・同じ値で作る。違うのは、認証が管理者の証明であること（試行の上限はない）と、記録の `actor_kind` だけ。作った管理者は、作った管理者と同じ権限を持つ（管理者に種類はない。ADM-1）。
- 断るときは何も書かない。自動の変化も反映しない。段 8 の判定は PBKDF2 の前に行い（断る要求に計算しないため）、反映は PBKDF2 の後の `transactionSync` で行うので、process/devices.md#create と違い、段 8 で断っても反映しない。管理者の行の判定は予約の状態によらず、応答に予約の情報を含まないので、次の要求で反映されれば足りる（RSV-21。process/maint.md#create-admin と同じ）。
- ほぼ同時の操作（RSV-23）では、3 から 5 まで包んだ中で割り込まれないので、同じ ID の作成が、管理者の画面からと保守用の API からほぼ同時に届いても、後の要求は 3 で `RULE_ADMIN_ID_DUPLICATE` になる。作成した管理者の削除（#delete）が、作成の 3 と 5 の間に割り込むこともない。
- 作成した管理者の証明は作らない。作った側の管理者の認証した状態はそのまま。作られた管理者は、自分で ID とパスワードを入れて認証する（process/admin-auth.md#login）。

応答の `data`：process/maint.md#create-admin と同じ（`id`・`login_id`・`display_name`）。パスワードとハッシュは返さない。

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API` | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `AUTH_REQUIRED`・`AUTH_REVOKED` | 共3 |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `INPUT_LOGIN_ID` | 1 |
| 6 | `INPUT_NAME` | 1 |
| 7 | `INPUT_PASSWORD` | 1 |
| 8 | `RULE_ADMIN_ID_DUPLICATE` | 8 |

記録（`events`。LOG-4）：`at` は 2 の時刻、`actor_kind = 'admin'`、`actor_admin_id` は操作した管理者の番号、`kind = 'admin_created'`、`admin_id` は作った管理者の番号、ほかの番号の列は `NULL`、`detail` は `{"login_id": …, "display_name": …}`（process/maint.md#create-admin と同じ形）。パスワード・ハッシュ・ソルトは入れない（SEC-4, LOG-4）。

### `POST /api/admin/admins/{id}/reset-password`（パスワードの設定し直し。ADM-2, LOG-4） {#reset-password}

管理者が、パスワードを忘れたほかの管理者のパスワードを設定し直す。ID は変わらない。経路の表では、認証の種類は「管理者」、包むかは「包む」。

要求の本文：process/maint.md#reset-password と同じ（`password`）。

処理は #create と同じ流れで、次が違う。

- 3 の段 1 は `validatePassword` だけ。その後、store が `{id}` の管理者の行を削除した行も含めて引き、`checkAdminPasswordReset(行, 操作した管理者の番号)` に渡す（#decisions-on-admins）。
- 5 は process/maint.md#reset-password の 5 と同じ（ハッシュ・ソルト・反復回数を上書きし、`password_version` を1増やす）。これで対象の管理者の認証した状態は、すべての端末で直ちに止まる（次の要求から `AUTH_REVOKED`。ADM-2、process/credentials.md#proof）。

決めたことと理由：

- 自分自身のパスワードは設定し直せない（`RULE_ADMIN_SELF_RESET`）。ADM-2 は設定し直しを「他の管理者が設定し直せる」とし、「v0.1.0 には、管理者が自分のパスワード…を変更する機能がない」を承知のうえの制約としている。自分を対象に認めると、requirements.md#out-of-scope で除かれている「管理者自身のパスワードの変更」が、今のパスワードを確かめない形で入ることになる。自分のパスワードを戻したいときは、ほかの管理者に頼むか、保守用の API（process/maint.md#reset-password）を使う。保守用の API にはこの制限はない（操作する管理者がいない）。
- ほぼ同時の操作（RSV-23）では、包んだ中で割り込まれないので、対象の管理者の削除（#delete）が、3 の判定と 5 の書き込みの間に入ることはない。削除が先なら 3 で `NOT_FOUND_ADMIN` になる。

応答の `data`：process/maint.md#create-admin と同じ（`id`・`login_id`・`display_name`。対象の管理者の値）。

返しうるコード（確かめる順）：`NOT_FOUND_API`（`{id}` が正の整数の形でないときも）→ `AUTH_ORIGIN` → `AUTH_REQUIRED`・`AUTH_REVOKED` → `INPUT_BODY` → `INPUT_PASSWORD`（段 1）→ `NOT_FOUND_ADMIN`（段 2。いない、または削除済み）→ `RULE_ADMIN_SELF_RESET`（段 8）。

記録：#create と同じ形で、`kind = 'admin_password_reset'`、`admin_id` は対象の管理者、`detail` は `{"login_id": …, "display_name": …}`（対象の管理者の値）。

### `POST /api/admin/admins/{id}/delete`（管理者の削除。ADM-2, LOG-2, LOG-4） {#delete}

経路の表では、認証の種類は「管理者」、包むかは「包まない」（PBKDF2 を使わない）。

要求の本文：項目なし。画面は `{}` を送る（process/admin-auth.md#logout と同じ）。

処理：

1. 準備：本文を読む。管理者の Cookie の値のハッシュを求める。
2. `clock()` で現在時刻を取る。
3. 共2 → 共3 → 共4。段 1 に当たるものはない。
4. `transactionSync` の中で：
   1. 自動の変化を反映する。
   2. store が `{id}` の管理者の行を削除した行も含めて引き（なければ `null`）、削除していない管理者を全件引く。
   3. `checkAdminDelete(行, 削除していない管理者の一覧)`（#decisions-on-admins）。断られたら、そのコードを返す（反映した自動の変化は残る。process/devices.md#create と同じ）。
   4. その行の `deleted_at` に 2 の時刻を書き、記録を書く。
5. 成功を返す。対象が操作した管理者自身なら `Set-Cookie: clearAdminCookie()`、そうでなければ `Set-Cookie: adminCookie(受け取った値)`（期限を延ばす。process/admin-auth.md#proof）。

決めたことと理由：

- 自分自身も削除できる（ADM-2）。最後の1人でなければ断らない。削除した管理者は、その端末も含めてすべての端末で次の要求から `AUTH_REVOKED` になる。成功の応答で端末の Cookie を消す（process/admin-auth.md#logout の `logout` と同じ）。消さなくても止まっているが、使えない Cookie を延ばして渡し直さないため。画面は認証の画面に移る（process/screens.md に回す）。
- 最後の1人は削除できない（`RULE_ADMIN_LAST`）。削除していない管理者が対象1人だけなら断る。管理者が0人になると、保守用の API でしか戻せなくなる（ADM-2）。
- 認証した状態を止める仕組みを別に持たない。`deleted_at` が入ると `checkAdminSession` が `AUTH_REVOKED` を返す（process/credentials.md#auth-and-limits、process/credentials.md#proof）。`admin_sessions` の行は書き換えない。
- ほぼ同時の削除（RSV-23）では、3 の後から 4 の終わりまでに `await` がないので、残り2人を2人の管理者がほぼ同時に削除しても、後の要求は先の削除を見て `RULE_ADMIN_LAST` になる。2人が互いを、または自分自身を同時に削除しても同じ。後の要求を送った管理者がすでに削除されていれば、共3 で `AUTH_REVOKED` になる。包む操作（#create・#reset-password・process/maint.md#create-admin・process/maint.md#reset-password）とは、`blockConcurrencyWhile` の間はほかの要求が届かないので、間に入らない。
- ID は再び使えない。行を消さず `deleted_at` を入れるだけなので、`login_id` の `UNIQUE` と `checkAdminCreate` が削除した ID も断る（ADM-2、LOG-2）。
- 時刻は秒を切り捨てない（TIM-5）。`deleted_at` と記録の `at` は 2 の時刻のまま。
- 削除した管理者の過去の記録は変えない。`events.actor_admin_id` は削除した管理者の行を指したまま残る（LOG-2）。

応答の `data`：process/maint.md#create-admin と同じ（`id`・`login_id`・`display_name`。削除した管理者の値）。

返しうるコード（確かめる順）：`NOT_FOUND_API`（`{id}` が正の整数の形でないときも）→ `AUTH_ORIGIN` → `AUTH_REQUIRED`・`AUTH_REVOKED` → `INPUT_BODY` → `NOT_FOUND_ADMIN`（段 2。いない、またはすでに削除済み）→ `RULE_ADMIN_LAST`（段 8）。

記録（`events`。LOG-2, LOG-4）：#create と同じ形で、`kind = 'admin_deleted'`、`admin_id` は削除した管理者、`detail` は `{"login_id": …, "display_name": …}`（削除した管理者の値）。自分自身を削除したときは、`actor_admin_id` と `admin_id` が同じ番号になる。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 管理者の画面から、自分自身のパスワードも設定し直せるようにする | requirements.md#out-of-scope で除かれている「管理者自身のパスワードの変更」が、今のパスワードを確かめない形で入る。ADM-2 は「他の管理者が設定し直せる」としている（#reset-password） |
| 管理者の一覧に、自分の行の印を入れる | 画面が `GET /api/admin/me` の `id` と比べれば足りる（#list） |
| 管理者の削除で、その管理者の `admin_sessions` の行に `ended_at` を入れる | `deleted_at` で止まる（process/credentials.md#proof）。認証を解いた時刻と削除で止まったことが区別できなくなる（#delete） |
| 自分自身の削除の成功でも、Cookie の期限を延ばす | 使えなくなった Cookie を渡し直すことになる。`logout` と同じく消す（#delete） |
| 管理者の作成・設定し直しの段 8 の判定を、PBKDF2 の後の `transactionSync` の中で自動の変化の反映の後に行う | 断る要求にも PBKDF2 を計算することになる。判定は予約の状態によらない（#create） |
| 名前の欄に `maxlength="30"` を付ける | `maxlength` は UTF-16 の単位で数え、台帳のコードポイントの数え方（#input）と食い違う |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 管理者の作成・パスワードの設定し直し・削除（#decisions-on-admins） | ADM-2 | external.md#entrances、external.md#api-list |
| `GET /api/admin/admins`（#list） | ADM-2 | external.md#entrances、external.md#api-list |
| `POST /api/admin/admins`（#create） | ADM-2、LOG-4 | external.md#entrances、external.md#api-list |
| `POST /api/admin/admins/{id}/reset-password`（#reset-password） | ADM-2、LOG-4 | external.md#entrances、external.md#api-list |
| `POST /api/admin/admins/{id}/delete`（#delete） | ADM-2、LOG-2、LOG-4 | external.md#entrances、external.md#api-list |
