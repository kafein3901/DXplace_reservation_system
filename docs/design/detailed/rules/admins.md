# 管理者のアカウントの判定

節の番号は [rules.md](../rules.md) の続きの番号で、文書の名前を付けない番号の参照は rules.md の節を指す。6.x がどの文書にあるかは rules.md 6 の表で引く。関数の形と、確かめる順、自動の変化は rules.md にある。

## 6.1 管理者の作成・パスワードの設定し直し・削除（`src/rules/admins.js`。ADM-2）

| 関数 | 引数 | 段 | 確かめること | コード |
|---|---|---|---|---|
| `checkAdminCreate(sameIdAdmin)` | store が、そろえた後の ID で引いた管理者の行（削除した行も含む）。なければ `null` | 8 | `null` でなければ断る（ADM-2「削除したアカウントの ID は再び使えない」） | `RULE_ADMIN_ID_DUPLICATE` |
| `checkAdminPasswordReset(admin, actorAdminId)` | `admin`：store が番号で引いた管理者の行（削除した行も含む）。なければ `null`。`actorAdminId`：操作した管理者の番号。保守用の API（api.md 8.2）は `null` を渡す | 2 | `null`、または `deleted_at` が `NULL` でなければ断る | `NOT_FOUND_ADMIN` |
| | | 8 | `actorAdminId` が `admin.id` と同じなら断る（自分自身の設定し直し） | `RULE_ADMIN_SELF_RESET` |
| `checkAdminDelete(admin, activeAdmins)` | `admin`：`checkAdminPasswordReset` と同じ。`activeAdmins`：store が引いた、削除していない管理者の全件 | 2 | `checkAdminPasswordReset` の段 2 と同じ | `NOT_FOUND_ADMIN` |
| | | 8 | `activeAdmins` が1件以下なら断る（最後の1人） | `RULE_ADMIN_LAST` |

- どれも受け付けるときは `{ ok: true }` だけを返す（1.1 の「ルールで決まる値」はない）。
- 段 1（入力の形式）は `api/` が 6.2 の関数で先に確かめる。作成では段 2〜7 に当たるものがない。設定し直し・削除では段 3〜7 に当たるものがない。
- 自分自身のパスワードは設定し直せない。ADM-2 は「他の管理者が設定し直せる」とし、自分のパスワードを変える機能は10章で除かれている（api.md 8.46）。保守用の API は `actorAdminId` に `null` を渡すので、この段 8 で断らない。段 8 に置くのは、段 3〜7 に当たらず、対象がいることを確かめた後にするため。
- 自分自身は削除できる（ADM-2）。`checkAdminDelete` は操作した管理者を受け取らない。
- 最後の1人の数え方は rules が持つ（3）。store は削除していない管理者を全件渡し（数人なので小さい）、件数を SQL で数えない。段 2 を通った `admin` は削除していないので必ず `activeAdmins` に入っており、1件以下なら対象が最後の1人。
- 同時の削除（RSV-23）は、判定から書き込みまでの間に `await` がないので割り込まれない（api.md 8.47）。
- 重なりを段 8 に置くのは、ほかの人の行しだいで変わるものを最後にする考え方（4）による。
- `admins.login_id` の `UNIQUE`（schema.md 2.5）は最後の守り。判定とコードはこの関数が持つ（3）。
- 同時に同じ ID で作ったとき（RSV-23）は、処理全体が `blockConcurrencyWhile` の中なので、後の方がこの関数で断られる（api.md 8.1）。

テストの観点（ルールの層）：

| ID | 受け付ける | 断る |
|---|---|---|
| ADM-2（作成） | 同じ ID の行がない | 同じ ID の行がある。その行が削除済みでも断る |
| ADM-2（設定し直し） | 削除していない管理者で、`actorAdminId` が別の番号。`actorAdminId` が `null`（保守用） | `null`、削除済みの管理者（`NOT_FOUND_ADMIN`）、`actorAdminId` が対象と同じ（`RULE_ADMIN_SELF_RESET`）。削除済みで `actorAdminId` も同じなら `NOT_FOUND_ADMIN`（段 2 が先） |
| ADM-2（削除） | `activeAdmins` が2件で、対象がその1件（自分自身でも同じ） | `null`、削除済みの管理者（`NOT_FOUND_ADMIN`）、`activeAdmins` が対象の1件だけ（`RULE_ADMIN_LAST`）。削除済みで `activeAdmins` が1件なら `NOT_FOUND_ADMIN` |

## 6.2 管理者の入力の検証（`src/lib/`）

1.2 の形（`{ ok: true, value }` か `{ ok: false, code }`）で返す。`value` はそろえた後の値。引数が文字列でないことはここでは扱わない（`api/` が本文の型を確かめ、`INPUT_BODY` にする。error-codes.md 3.1）。

| 関数 | 手順 | `value` | コード |
|---|---|---|---|
| `toHalfWidthLower(s)` | 全角の英数字と記号（U+FF01〜U+FF5E）を半角（U+0021〜U+007E）に直し、英字の A〜Z を小文字にする。ほかの文字（全角の空白 U+3000 を含む）は変えない | ― | ― |
| `validateLoginId(s)` | `toHalfWidthLower` でそろえ、3〜32文字で、すべて `a-z`・`0-9`・`-`・`_` で、先頭が `a-z` か確かめる。前後の空白は除かない（空白は形式の誤りになる） | そろえた ID | `INPUT_LOGIN_ID` |
| `validateName(s)` | (1) 改行と制御文字（Unicode の Cc、U+2028、U+2029）を1つでも含めば断る。前後の空白を除く前の値で確かめる。(2) 前後の空白（`String.prototype.trim` の対象。全角の空白を含む）を除く。(3) 除いた後の長さがコードポイントで1以上30以下か確かめる | 前後の空白を除いた名前 | `INPUT_NAME` |
| `validatePassword(s)` | 長さが15以上128以下で、すべての文字が U+0021〜U+007E（空白を除く表示できる ASCII）か確かめる。そろえない | 入力どおりの値 | `INPUT_PASSWORD` |
| `clientKey(ip)` | 試行を数える相手（auth.md 7）。IPv4 はそのまま。IPv6 は先頭64ビット（4つの組）を省略せずに書き、`/64` を付ける（例：`2001:0db8:0001:0002::/64`）。値がない、読めないときは `unknown` | 相手の文字列 | ― |

- `toHalfWidthLower` は、学籍番号の正規化（USR-4）にも使う。管理者の ID と学籍番号で、全角・大小のそろえ方を1つにする。
- `validateName` は、利用者の名前（USR-5）と管理者の表示用の名前（ADM-2「条件は USR-5 と同じ」）の両方に使う。文字数をコードポイントで数えるのは、絵文字などのサロゲートペアを2文字と数えないため。結合文字（濁点を分けて書いたものなど）は別の文字として数える。要件の「文字」を厳密に決める手段がなく、30文字の上限に近い名前はまれなので、これで足りるとする。
- 改行と制御文字を前後の空白を除く前に確かめる。USR-5 は「含むもの」を断るとしているので、末尾の改行も、除いて受け付けるのではなく断る。
- `clientKey` の値は、失敗の表（schema.md 2.10 の `client`）に入れる。手元の `wrangler dev` では `127.0.0.1`、台帳の層のテストではテストが `CF-Connecting-IP` を付ける（api.md 3.4）。

テストの観点（部品の層）：

| ID | 受け付ける | 断る |
|---|---|---|
| ADM-2（`validateLoginId`） | 3文字・32文字、`ＴＡＮＡＫＡ` → `tanaka`、`Tanaka` → `tanaka`、`a-_1` | 2文字・33文字、先頭が数字・`-`・`_`、`.` や `@` を含む、前後に空白、全角の空白、ひらがな |
| USR-5（`validateName`） | 1文字・30文字（前後の空白を除いて）、前後の空白・全角の空白を除いた値を返す、絵文字1つを1文字と数える | 空、空白だけ、31文字、途中・末尾の改行（`\n`・`\r`）、タブ、U+0000、U+2028 |
| SEC-3（`validatePassword`） | 15文字・128文字、記号を含む | 14文字・129文字、空白を含む、全角の文字、ひらがな |
| SEC-3（`clientKey`） | IPv4 はそのまま。同じ /64 の IPv6 の2つのアドレス（省略した書き方と省略しない書き方）が同じ値になる。違う /64 は違う値。値がなければ `unknown` | ― |
