# 認証の部品と証明

## 位置づけ {#position}

端末に渡す証明の持ち方と止め方、Cookie の属性、秘密の値の持ち方、試行の数え方と、それらを確かめる関数を決める。3つの入口の区別は external.md#entrances に、上限の値と根拠は nonfunctional.md#attempt-limits にある。入口ごとの処理は process/session.md#start、process/admin-auth.md#login、process/maint.md#maint-key に書く。

## モジュール構造 {#modules}

判定は `src/rules/auth.js` の純粋な関数が行い、ハッシュの計算と Cookie の読み書きは `src/lib/` が行う。`src/api/auth.js` が、入口の種類ごとにこれらをつなぐ。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/api/auth.js` | 入口ごとに認証を確かめ、延ばした Cookie を用意する | `api/attempts.js`、`lib/cookie.js`、`lib/hash.js`、`rules/auth.js`、`store/admin-sessions.js`、`store/admins.js`、`store/shared-infos.js`、`store/user-sessions.js` |
| `src/api/attempts.js` | 試行の上限を確かめ、失敗を数える | `lib/client.js`、`lib/time.js`、`rules/auth.js`、`store/auth-failures.js` |
| `src/rules/auth.js` | 試行の上限、管理者の認証、証明の有効と無効の判定 | 使わない |
| `src/lib/hash.js` | SHA-256、PBKDF2、ランダムな値、バイト列の比較 | 使わない |
| `src/lib/cookie.js` | Cookie の値を読み、`Set-Cookie` の値を作る | 使わない |
| `src/lib/client.js` | 接続元の IP から、同じ相手を表す値を作る | 使わない |
| `src/store/user-sessions.js` | `user_sessions` の読み書き | `store/query.js` |
| `src/store/admin-sessions.js` | `admin_sessions` の読み書き | `store/query.js` |
| `src/store/shared-infos.js` | `shared_infos` の読み書き | `store/query.js` |
| `src/store/auth-failures.js` | `auth_failures` の読み書きと、上限を超えた行の削除 | `store/query.js` |

## 処理仕様 {#processing}

### 証明（利用を始めた証明・管理者の認証した状態）の持ち方 {#proof}

どちらも同じ形にする。

1. 認証に成功したら、台帳がランダムな値（32バイト）を作り、Cookie で端末に渡す。
2. 台帳は、その値の SHA-256 だけを「証明」の表に持つ。値そのものは持たない。
3. リクエストのたびに、Cookie の値の SHA-256 を求め、表で引いて有効かを確かめる。

| 証明 | 表に持つもの | 有効の条件 | 止める操作 |
|---|---|---|---|
| 利用を始めた証明 | 値のハッシュ、どの共有された情報（の版）で始めたか、作った時刻 | 始めた版が現在の版と同じ | 共有された情報の設定・変更（ADM-3）で版が変わると、すべて無効 |
| 管理者の認証 | 値のハッシュ、管理者、パスワードの版、作った時刻、解いた時刻 | 管理者が削除されていない、パスワードの版が現在と同じ、解いていない | 認証を解く（その端末）、パスワードの設定し直し・削除（すべての端末。ADM-2） |

理由と補足：

- 表で確かめる。共有された情報の変更や管理者の削除で、すでに渡した証明を「直ちに」止める（ADM-2, ADM-3）には、サーバ側で確かめられる必要がある。署名だけで確かめる方式（JWT など）は止められない。
- 版で止める。共有された情報とパスワードに版（変更のたびに変わる番号）を持ち、証明は作った時点の版を持つ。変更のときに証明を1件ずつ無効にしなくてよい。
- 値はハッシュで持つ。基盤の管理機能でデータを見た人が、その値で利用者や管理者になりすませないように。値は推測できない長さなので、速い SHA-256 で足りる。
- ハッシュは手順 2 の前に求める。SHA-256 も Web Crypto では `await` が要る。データを読む前に求めれば、割り込まれても結果は変わらない（process/ledger.md#exclusion）。新しく渡す証明の値とそのハッシュも、成功するかどうかにかかわらず手順 2 の前に作っておく。共有された情報として送られた値のハッシュも同じ。現在時刻は、これらを求めた後に取る（process/ledger.md#current-time）。
- 期限は付けない。利用を始めた証明は、USR-2「ADM-3 で止められるまで再入力しなくてよい」による。管理者の認証は、要件に期限がなく、管理者は共用 PC で作業しないため。どちらも、ブラウザが Cookie の期限を最長400日程度に切り詰めるので、使われるたびに期限を延ばして渡し直す。

#### Cookie の属性 {#cookie-attributes}

| 属性 | 値 | 理由 |
|---|---|---|
| 名前 | `__Host-dxp_user`、`__Host-dxp_admin` | `__Host-` を付けると、ブラウザが `Secure`・`Path=/`・`Domain` なしを強制する |
| `HttpOnly` | 付ける | 画面の JavaScript から読めないので、仮に SEC-1 が破られても持ち出されにくい |
| `Secure` | 付ける | SEC-2。手元の `http://localhost` でも主要なブラウザは受け付ける |
| `SameSite` | `Strict` | ほかのサイトから送られたリクエストに Cookie が付かない（CSRF の対策） |
| `Max-Age` | 400日（使うたびに延ばす） | 上のとおり |

CSRF の対策として、状態を変える API（`GET` 以外）では、`Origin` ヘッダが自分のサイトと一致することも確かめる。

### 秘密の値の持ち方（SEC-4） {#secret-storage}

| 値 | 方式 | 理由 |
|---|---|---|
| 共有された情報 | SHA-256 | 台帳が作る256ビットのランダムな値なので、速いハッシュでも総当たりできない。PBKDF2 を使わないので、CPU の上限（architecture.md）にも響かない |
| 管理者のパスワード | PBKDF2-HMAC-SHA256（Web Crypto）。ソルトは値ごとにランダムな16バイト | 人が考える値なので、総当たりを遅くする必要がある |

- 反復回数はコードの設定値にし、ハッシュと一緒に保存する（後から変えても古いハッシュを確かめられる）。値は **100,000 回**。workerd の PBKDF2 の上限で、台帳の中で計算すると CPU は約30ms（最大44ms）かかる（nonfunctional.md#pbkdf2-iterations）。推奨（60万回）に届かない分は、パスワードの条件（external.md#value-rules）で補う。
- ハッシュは `crypto.subtle.timingSafeEqual` で比べる（比べる時間から値を推測されないように）。
- 値そのものも、ハッシュも記録に書かない（LOG-4）。

### 試行の数え方（SEC-3, LOG-4） {#attempt-counting}

上限を超えたかを、ハッシュを計算する前に確かめる。上限を超えた相手には PBKDF2 を計算しないので、計算の時間を使い切られにくい。

1. 接続元の IP から相手を表す値を作る（`clientKey`。process/admins.md#input）。
2. 入口、相手、10分の区切り（`windowStart`）で、失敗の記録の行を引く。
3. `checkAttemptLimit` で、失敗の数が上限に達していないかを確かめる。達していれば `LIMIT_ATTEMPTS` で断り、何も書かない。
4. 認証の値を確かめる。違っていれば、行がなければ1回目として足し、あれば回数を1増やす。

- 管理者の認証は処理全体を `blockConcurrencyWhile` で包むので、同時に届いた試行が上限をすり抜けない（process/ledger.md#hashing-exception）。
- 利用の開始は、ハッシュを先に求めておき、確かめるところから数えるところまでに `await` を挟まない（process/session.md#start）。
- 数える表は、失敗の記録（LOG-4）を兼ねる。行の持ち方と上限の行数は data-model.md#auth-failures と tables.md#auth-failures にある。

### 管理者の認証・管理者の証明・利用の開始・利用者の証明・試行の上限（`src/rules/auth.js`。ADM-2, USR-2, ADM-3, SEC-3） {#auth-and-limits}

認証の判定も、ほかのルールと同じく純粋な関数にし、`api/` は判定しない（architecture.md#code-layout）。ハッシュの計算とバイト列の比べ方は `lib/` が行い、rules には結果（真偽）だけを渡す。

| 関数 | 引数 | 確かめること | 断るときの戻り値 |
|---|---|---|---|
| `checkAttemptLimit(row, limit)` | store が `auth_failures` から、入口・`clientKey`・その10分の区切りで引いた行（なければ `null`）と、入口ごとの上限（共有された情報 200、管理者の認証 10、保守用 5。external.md） | `null`、または `failures` が `limit` 未満なら受け付ける | `{ ok: false, code: 'LIMIT_ATTEMPTS' }` |
| `checkAdminLogin(admin, passwordMatches)` | store が、そろえた後の ID で引いた管理者の行（削除した行も含む。ID の形式が合わないときや、ないときは `null`）と、PBKDF2 の結果が保存してあるハッシュと等しかったか | (1) `admin` が `null`、または `deleted_at` が `NULL` でなければ断る。(2) `passwordMatches` が偽なら断る | (1) `{ ok: false, code: 'AUTH_ADMIN_FAILED', failure: 'unknown_id' }`、(2) 同じコードで `failure: 'wrong_password'` |
| `checkAdminSession(session, admin)` | store が Cookie の値のハッシュで引いた `admin_sessions` の行（なければ `null`）と、その行の `admin_id` の管理者の行（`session` が `null` なら `null`） | (1) `session` が `null` なら断る。(2) `ended_at` が入っている、`admin.deleted_at` が入っている、`session.password_version` が `admin.password_version` と違う、のどれかなら断る | (1) `{ ok: false, code: 'AUTH_REQUIRED' }`、(2) `{ ok: false, code: 'AUTH_REVOKED' }` |
| `checkSharedInfo(current, matches)` | store が引いた現在の共有された情報の行（`shared_infos` の `id` の最も大きい行。なければ `null`）と、送られた値の SHA-256 がその行の `hash` と等しかったか（値の形が違う、行がないときは偽。process/session.md#start） | (1) `current` が `null` なら断る。(2) `matches` が偽なら断る | (1) `{ ok: false, code: 'AUTH_SHARED_INFO_UNSET' }`、(2) `{ ok: false, code: 'AUTH_SHARED_INFO_WRONG', failure: 'wrong' }` |
| `checkUserSession(session, currentVersion)` | store が Cookie の値のハッシュで引いた `user_sessions` の行（なければ `null`）と、現在の共有された情報の版（`shared_infos` の最も大きい `id`。なければ `null`） | (1) `session` が `null` なら断る。(2) `session.shared_info_id` が `currentVersion` と違えば断る | (1) `{ ok: false, code: 'AUTH_REQUIRED' }`、(2) `{ ok: false, code: 'AUTH_REVOKED' }` |

- 受け付けるときは `{ ok: true }` だけを返す。
- `checkSharedInfo` の `failure` は、失敗として数えるかの印である。`failure` があるときだけ `api/` が `auth_failures` に数える。未設定は試行にならないので `failure` を付けない（process/session.md#start）。応答には `code` だけを入れる。
- `checkUserSession` で `session` があるのに `currentVersion` が `null` になることはない（`user_sessions.shared_info_id` に `REFERENCES` があり、`shared_infos` の行は消さない）。そうなったらバグとして例外を投げる（process/rules.md#return-value）。
- `checkUserSession` は、利用者の API の共3（process/session.md#proof）、`GET /api/session`（process/session.md#status）、`POST /api/session` の有効な証明の確認（process/session.md#start）の3か所で使う。
- `failure` は記録のためだけに返す。応答には `code` だけを入れ、`unknown_id` と `wrong_password` を区別しない（external.md#auth-responses）。`api/` は `failure` を見て、`auth_failures` の `unknown_id_failures` か `wrong_password_failures` のどちらを増やすかを決める（判定ではなく、返された値をそのまま書く）。
- 削除した管理者は「ID がない」に数える。認証できないアカウントで、パスワードが合っていても受け付けないため。(1) を (2) より先に確かめるので、削除した管理者に正しいパスワードを送っても `unknown_id` になる。
- `checkAttemptLimit` は3つの入口で同じ関数を使う。保守用の API（process/maint.md#maint-key の 2）もこの関数で確かめる。
- `checkAdminSession` で `admin` が `null` になることはない（`admin_sessions.admin_id` に `REFERENCES` があり、管理者の行は消さない）。`null` が渡されたらバグとして例外を投げる（process/rules.md#return-value）。

`lib/` に置く部品：

| 関数 | 置き場所 | 内容 |
|---|---|---|
| `windowStart(now)` | `lib/time.js` | `Math.floor(now / 600000) * 600000`（10分の区切りの始まり。nonfunctional.md#attempt-limits） |
| `readCookie(header, name)` | `lib/cookie.js` | `Cookie` ヘッダから名前の値を取り出す。ヘッダがない、名前がないときは `null` |
| `isTokenFormat(s)` | `lib/cookie.js` | 証明の値の形（43文字の base64url。`A-Z`・`a-z`・`0-9`・`-`・`_`）か。形が違う値はハッシュを求めず、Cookie がないものとして扱う |
| `adminCookie(value)`・`clearAdminCookie()` | `lib/cookie.js` | `Set-Cookie` の値を作る。`__Host-dxp_admin=値; Max-Age=34560000; Path=/; Secure; HttpOnly; SameSite=Strict`（400日。#proof）。消すときは値を空にして `Max-Age=0` |
| `userCookie(value)` | `lib/cookie.js` | `__Host-dxp_user=値; Max-Age=34560000; Path=/; Secure; HttpOnly; SameSite=Strict`（属性は `adminCookie` と同じ）。利用者には認証を解く操作がないので、消す関数は作らない |
| `equalBytes(a, b)` | `lib/hash.js` | 同じ長さのバイト列を `crypto.subtle.timingSafeEqual` で比べる。長さが違えば偽（PBKDF2 の結果は常に32バイトなので、ふつうは起きない） |
| `newToken()` | `lib/hash.js` | `{ value, hash }` を返す（`await` が要る）。`value` は `crypto.getRandomValues` で作った32バイトを base64url（`=` なし）にした43文字、`hash` は `value` の UTF-8 のバイト列の SHA-256。管理者の認証の証明（process/admin-auth.md#login）、共有された情報の値（process/shared-info.md#set）、利用を始めた証明で同じ部品を使う。`value` は `isTokenFormat` を必ず通る |

## 採らなかった案 {#rejected}

利用の開始と認証の方式で採らなかった案は external.md#rejected に、入口ごとの処理で採らなかった案は process/session.md#rejected、process/admin-auth.md#rejected、process/maint.md#rejected にまとめてある。

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 証明の持ち方と止め方（#proof） | USR-2、ADM-2、ADM-3 | external.md#entrances、data-model.md#auth-entities |
| Cookie の属性（#cookie-attributes） | USR-2、ADM-2、SEC-2 | architecture.md#client-storage |
| 秘密の値の持ち方（#secret-storage） | SEC-3、SEC-4、LOG-4 | nonfunctional.md#security |
| 試行の数え方（#attempt-counting） | SEC-3、LOG-4 | nonfunctional.md#attempt-limits |
| 認証の判定の関数（#auth-and-limits） | ADM-2、USR-2、ADM-3、SEC-3 | external.md#entrances |
