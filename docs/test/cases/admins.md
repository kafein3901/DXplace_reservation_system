# テストケース：管理者のアカウント

## 位置づけ {#position}

process/admins.md#processing の処理を確かめるケースを並べる。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。自動テストは `test/lib/validate.test.js`、`test/rules/admins.test.js`、`test/ledger/admins.test.js` にある。

## テストケース {#cases}

### 部品とルールの層 {#rule-cases}

process/admins.md#decisions-on-admins のケース。

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-AD-R01 | ADM-2（作成） | 同じ ID の行がない | 同じ ID の行がある。その行が削除済みでも断る |
| TC-AD-R02 | ADM-2（設定し直し） | 削除していない管理者で、`actorAdminId` が別の番号。`actorAdminId` が `null`（保守用） | `null`、削除済みの管理者（`NOT_FOUND_ADMIN`）、`actorAdminId` が対象と同じ（`RULE_ADMIN_SELF_RESET`）。削除済みで `actorAdminId` も同じなら `NOT_FOUND_ADMIN`（段 2 が先） |
| TC-AD-R03 | ADM-2（削除） | `activeAdmins` が2件で、対象がその1件（自分自身でも同じ） | `null`、削除済みの管理者（`NOT_FOUND_ADMIN`）、`activeAdmins` が対象の1件だけ（`RULE_ADMIN_LAST`）。削除済みで `activeAdmins` が1件なら `NOT_FOUND_ADMIN` |

process/admins.md#input のケース。

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-AD-R04 | ADM-2（`validateLoginId`） | 3文字・32文字、`ＴＡＮＡＫＡ` → `tanaka`、`Tanaka` → `tanaka`、`a-_1` | 2文字・33文字、先頭が数字・`-`・`_`、`.` や `@` を含む、前後に空白、全角の空白、ひらがな |
| TC-AD-R05 | USR-5（`validateName`） | 1文字・30文字（前後の空白を除いて）、前後の空白・全角の空白を除いた値を返す、絵文字1つを1文字と数える | 空、空白だけ、31文字、途中・末尾の改行（`\n`・`\r`）、タブ、U+0000、U+2028 |
| TC-AD-R06 | SEC-3（`validatePassword`） | 15文字・128文字、記号を含む | 14文字・129文字、空白を含む、全角の文字、ひらがな |
| TC-AD-R07 | SEC-3（`clientKey`） | IPv4 はそのまま。同じ /64 の IPv6 の2つのアドレス（省略した書き方と省略しない書き方）が同じ値になる。違う /64 は違う値。値がなければ `unknown` | ― |

### 台帳の層 {#ledger-cases}

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-AD-L01 | ADM-2 | 管理者の画面から作成すると `admins` に1行でき（版 1、反復回数 100,000、ID はそろえた値、名前は前後の空白を除いた値）、応答の `data` がその値になる。作った管理者の ID とパスワードで認証できる。作った側の証明はそのまま使える |
| TC-AD-L02 | ADM-2 | 一覧に削除していない管理者だけが番号の順に出る。削除した管理者は出ない |
| TC-AD-L03 | ADM-2 | 削除した管理者の ID（全角・大文字で送ったものを含む）での作成は `RULE_ADMIN_ID_DUPLICATE`（409）で、行が増えない |
| TC-AD-L04 | ADM-2 | ID・名前・パスワードの形式の誤りは、それぞれ `INPUT_LOGIN_ID`・`INPUT_NAME`・`INPUT_PASSWORD`（400）。複数に誤りがあれば ID → 名前 → パスワードの順で最初のもの |
| TC-AD-L05 | ADM-2 | ほかの管理者のパスワードを設定し直すと版が1増え、ハッシュとソルトが変わる。新しいパスワードで認証でき、古いパスワードでは `AUTH_ADMIN_FAILED`。対象の管理者の証明はすべて `AUTH_REVOKED` になり、操作した管理者とほかの管理者の証明は止まらない |
| TC-AD-L06 | ADM-2 | 自分自身のパスワードの設定し直しは `RULE_ADMIN_SELF_RESET`（409）で、版もハッシュも変わらず、自分の証明も止まらない。保守用の API（process/maint.md#reset-password）では同じ管理者を設定し直せる |
| TC-AD-L07 | ADM-2 | ない番号・削除した管理者への設定し直しと削除は `NOT_FOUND_ADMIN`（404）。`{id}` が `0`・`01`・`abc` なら `NOT_FOUND_API` |
| TC-AD-L08 | ADM-2 | ほかの管理者を削除すると `deleted_at` が入り（秒を切り捨てない時刻）、行は残る。削除した管理者の証明はすべて `AUTH_REVOKED`、その ID とパスワードでの認証は `AUTH_ADMIN_FAILED`。応答には期限を延ばす `Set-Cookie` が付く |
| TC-AD-L09 | ADM-2 | 自分自身を削除すると成功し、応答に `Max-Age=0` の `Set-Cookie` が付く。同じ値の Cookie と、自分のほかの端末の証明で呼ぶと `AUTH_REVOKED` |
| TC-AD-L10 | ADM-2 | 管理者が1人のとき、その管理者の自分自身の削除は `RULE_ADMIN_LAST`（409）で、`deleted_at` が入らず、`events` が増えない（反映した自動の変化の記録を除く）。2人のうち1人を削除した後、残った1人の削除も `RULE_ADMIN_LAST` |
| TC-AD-L11 | RSV-23 | 管理者が2人のとき、2人がそれぞれ相手を削除する要求をほぼ同時に送ると、1つは成功し、もう1つは `AUTH_REVOKED`（先に削除された側）。削除していない管理者は必ず1人以上残る。2人が同時に自分自身を削除しても、1つは成功し、もう1つは `RULE_ADMIN_LAST` |
| TC-AD-L12 | RSV-23 | 同じ ID の作成を、管理者の画面と保守用の API からほぼ同時に送ると、片方が成功し、もう片方が `RULE_ADMIN_ID_DUPLICATE` |
| TC-AD-L13 | LOG-4 | 作成・設定し直し・削除の記録に、`actor_kind = 'admin'`、`actor_admin_id`（操作した管理者）、`admin_id`（対象）が入り、`detail` は `login_id`・`display_name` だけ。自分自身の削除では `actor_admin_id` と `admin_id` が同じ。`events` のどの列にも、パスワード・ハッシュ・ソルトが入っていない |
| TC-AD-L14 | ADM-1 | 4つの API とも、利用者の Cookie だけでは `AUTH_REQUIRED` |
| TC-AD-L15 | API | 作成・設定し直し・削除で `Origin` がないと `AUTH_ORIGIN`。証明が有効で本文が壊れていると `INPUT_BODY`。本文の項目がない、文字列でないときも `INPUT_BODY`。一覧（`GET`）は `Origin` を確かめない |
| TC-AD-L16 | API | PBKDF2 は、作成・設定し直しで断る要求（`INPUT_*`、`NOT_FOUND_ADMIN`、`RULE_ADMIN_ID_DUPLICATE`、`RULE_ADMIN_SELF_RESET`、共1〜共4）では呼ばれない（テストで計算の関数を差し替えて数える） |
| TC-AD-L17 | RSV-21 | 開始時刻＋猶予を過ぎた予約済の予約がある台帳で、一覧・作成の成功・削除の成功・`RULE_ADMIN_LAST` で断った削除を呼ぶと無断不使用になる。作成・設定し直しを段 1・段 2・段 8 で断ったときは変わらない |

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| USR-5 | TC-AD-R05 |
| ADM-1 | TC-AD-L14 |
| ADM-2 | TC-AD-R01、TC-AD-R02、TC-AD-R03、TC-AD-R04、TC-AD-L01、TC-AD-L02、TC-AD-L03、TC-AD-L04、TC-AD-L05、TC-AD-L06、TC-AD-L07、TC-AD-L08、TC-AD-L09、TC-AD-L10 |
| RSV-21 | TC-AD-L17 |
| RSV-23 | TC-AD-L11、TC-AD-L12 |
| LOG-4 | TC-AD-L13 |
| SEC-3 | TC-AD-R06、TC-AD-R07 |
