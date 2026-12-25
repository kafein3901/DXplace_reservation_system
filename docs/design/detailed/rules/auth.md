# 認証と試行の上限の判定

関数の形と、確かめる順、自動の変化は rules.md にある。

## 管理者の認証・管理者の証明・利用の開始・利用者の証明・試行の上限（`src/rules/auth.js`。ADM-2, USR-2, ADM-3, SEC-3） {#auth-and-limits}

認証の判定も、ほかのルールと同じく純粋な関数にし、`api/` は判定しない（architecture.md#code-layout）。ハッシュの計算とバイト列の比べ方は `lib/` が行い、rules には結果（真偽）だけを渡す。

| 関数 | 引数 | 確かめること | 断るときの戻り値 |
|---|---|---|---|
| `checkAttemptLimit(row, limit)` | store が `auth_failures` から、入口・`clientKey`・その10分の区切りで引いた行（なければ `null`）と、入口ごとの上限（共有された情報 200、管理者の認証 10、保守用 5。design-values.md） | `null`、または `failures` が `limit` 未満なら受け付ける | `{ ok: false, code: 'LIMIT_ATTEMPTS' }` |
| `checkAdminLogin(admin, passwordMatches)` | store が、そろえた後の ID で引いた管理者の行（削除した行も含む。ID の形式が合わないときや、ないときは `null`）と、PBKDF2 の結果が保存してあるハッシュと等しかったか | (1) `admin` が `null`、または `deleted_at` が `NULL` でなければ断る。(2) `passwordMatches` が偽なら断る | (1) `{ ok: false, code: 'AUTH_ADMIN_FAILED', failure: 'unknown_id' }`、(2) 同じコードで `failure: 'wrong_password'` |
| `checkAdminSession(session, admin)` | store が Cookie の値のハッシュで引いた `admin_sessions` の行（なければ `null`）と、その行の `admin_id` の管理者の行（`session` が `null` なら `null`） | (1) `session` が `null` なら断る。(2) `ended_at` が入っている、`admin.deleted_at` が入っている、`session.password_version` が `admin.password_version` と違う、のどれかなら断る | (1) `{ ok: false, code: 'AUTH_REQUIRED' }`、(2) `{ ok: false, code: 'AUTH_REVOKED' }` |
| `checkSharedInfo(current, matches)` | store が引いた現在の共有された情報の行（`shared_infos` の `id` の最も大きい行。なければ `null`）と、送られた値の SHA-256 がその行の `hash` と等しかったか（値の形が違う、行がないときは偽。api/session.md#start） | (1) `current` が `null` なら断る。(2) `matches` が偽なら断る | (1) `{ ok: false, code: 'AUTH_SHARED_INFO_UNSET' }`、(2) `{ ok: false, code: 'AUTH_SHARED_INFO_WRONG', failure: 'wrong' }` |
| `checkUserSession(session, currentVersion)` | store が Cookie の値のハッシュで引いた `user_sessions` の行（なければ `null`）と、現在の共有された情報の版（`shared_infos` の最も大きい `id`。なければ `null`） | (1) `session` が `null` なら断る。(2) `session.shared_info_id` が `currentVersion` と違えば断る | (1) `{ ok: false, code: 'AUTH_REQUIRED' }`、(2) `{ ok: false, code: 'AUTH_REVOKED' }` |

- 受け付けるときは `{ ok: true }` だけを返す。
- `checkSharedInfo` の `failure` は、失敗として数えるかの印である。`failure` があるときだけ `api/` が `auth_failures` に数える。未設定は試行にならないので `failure` を付けない（api/session.md#start）。応答には `code` だけを入れる。
- `checkUserSession` で `session` があるのに `currentVersion` が `null` になることはない（`user_sessions.shared_info_id` に `REFERENCES` があり、`shared_infos` の行は消さない）。そうなったらバグとして例外を投げる（rules.md#return-value）。
- `checkUserSession` は、利用者の API の共3（api/session.md#proof）、`GET /api/session`（api/session.md#status）、`POST /api/session` の有効な証明の確認（api/session.md#start）の3か所で使う。
- `failure` は記録のためだけに返す。応答には `code` だけを入れ、`unknown_id` と `wrong_password` を区別しない（auth.md#responses）。`api/` は `failure` を見て、`auth_failures` の `unknown_id_failures` か `wrong_password_failures` のどちらを増やすかを決める（判定ではなく、返された値をそのまま書く）。
- 削除した管理者は「ID がない」に数える。認証できないアカウントで、パスワードが合っていても受け付けないため。(1) を (2) より先に確かめるので、削除した管理者に正しいパスワードを送っても `unknown_id` になる。
- `checkAttemptLimit` は3つの入口で同じ関数を使う。保守用の API（api.md#maint-key の 2）もこの関数で確かめる。
- `checkAdminSession` で `admin` が `null` になることはない（`admin_sessions.admin_id` に `REFERENCES` があり、管理者の行は消さない）。`null` が渡されたらバグとして例外を投げる（rules.md#return-value）。

`lib/` に置く部品：

| 関数 | 置き場所 | 内容 |
|---|---|---|
| `windowStart(now)` | `lib/time.js` | `Math.floor(now / 600000) * 600000`（10分の区切りの始まり。auth.md#attempt-limits） |
| `readCookie(header, name)` | `lib/cookie.js` | `Cookie` ヘッダから名前の値を取り出す。ヘッダがない、名前がないときは `null` |
| `isTokenFormat(s)` | `lib/cookie.js` | 証明の値の形（43文字の base64url。`A-Z`・`a-z`・`0-9`・`-`・`_`）か。形が違う値はハッシュを求めず、Cookie がないものとして扱う |
| `adminCookie(value)`・`clearAdminCookie()` | `lib/cookie.js` | `Set-Cookie` の値を作る。`__Host-dxp_admin=値; Max-Age=34560000; Path=/; Secure; HttpOnly; SameSite=Strict`（400日。auth.md#proof）。消すときは値を空にして `Max-Age=0` |
| `userCookie(value)` | `lib/cookie.js` | `__Host-dxp_user=値; Max-Age=34560000; Path=/; Secure; HttpOnly; SameSite=Strict`（属性は `adminCookie` と同じ）。利用者には認証を解く操作がないので、消す関数は作らない |
| `equalBytes(a, b)` | `lib/hash.js` | 同じ長さのバイト列を `crypto.subtle.timingSafeEqual` で比べる。長さが違えば偽（PBKDF2 の結果は常に32バイトなので、ふつうは起きない） |
| `newToken()` | `lib/hash.js` | `{ value, hash }` を返す（`await` が要る）。`value` は `crypto.getRandomValues` で作った32バイトを base64url（`=` なし）にした43文字、`hash` は `value` の UTF-8 のバイト列の SHA-256。管理者の認証の証明（api/admin-auth.md#login）、共有された情報の値（api/shared-info.md#set）、利用を始めた証明で同じ部品を使う。`value` は `isTokenFormat` を必ず通る |

テストの観点（ルールの層・部品の層）：

| ID | 受け付ける | 断る |
|---|---|---|
| SEC-3（`checkAttemptLimit`） | `null`、`failures` が上限 − 1 | `failures` が上限ちょうど（`LIMIT_ATTEMPTS`） |
| ADM-2（`checkAdminLogin`） | 削除していない管理者でパスワードが等しい | `null`（`unknown_id`）、削除した管理者（パスワードが等しくても `unknown_id`）、パスワードが違う（`wrong_password`）。どれも `code` は `AUTH_ADMIN_FAILED` |
| ADM-2（`checkAdminSession`） | 解いていない・削除されていない・版が同じ | `null`（`AUTH_REQUIRED`）、`ended_at` がある、管理者が削除されている、版が違う（どれも `AUTH_REVOKED`） |
| USR-2（`checkSharedInfo`） | 行があり `matches` が真 | `null`（`AUTH_SHARED_INFO_UNSET`、`failure` なし）、`matches` が偽（`AUTH_SHARED_INFO_WRONG`、`failure: 'wrong'`）。`null` で `matches` も偽なら `UNSET` |
| ADM-3（`checkUserSession`） | `shared_info_id` が `currentVersion` と同じ | `null`（`AUTH_REQUIRED`）、版が小さい（`AUTH_REVOKED`）。`session` があり `currentVersion` が `null` なら例外 |
| USR-2（`userCookie`） | 値と属性が上のとおり。`readCookie(…, '__Host-dxp_user')` で、管理者の Cookie と並んでいても利用者の値だけを取り出せる | ― |
| SEC-3（`windowStart`） | 10:09:59.999 と 10:00 が同じ区切り、10:10 は次の区切り（TIM-2 と同じく始まりを含む） | ― |
| ADM-2（`readCookie`・`isTokenFormat`） | ほかの Cookie と並んでいても取り出せる。43文字の base64url | 42文字・44文字、`=` や `+` を含む値、ヘッダがない |
| ADM-3（`newToken`） | `value` が43文字で `isTokenFormat` を通る。`hash` が `value` の SHA-256（32バイト）と等しい。2回呼ぶと違う値になる | ― |
