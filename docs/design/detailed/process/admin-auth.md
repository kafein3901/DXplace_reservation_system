# 管理者の認証

## 位置づけ {#position}

管理者がログイン ID とパスワードで認証し、認証を解くまでの処理を決める。証明そのものの形は process/credentials.md#proof にある。経路、共通の確かめる順、自動の変化の反映は process/ledger.md#common-checks と process/ledger.md#auto-transition-writes にある。理由のコードの意味は process/error-codes.md#list にある。

## モジュール構造 {#modules}

関係するモジュールと、それぞれが使う先は次のとおり。依存は `api/` から `rules/`・`store/`・`lib/` への一方向で、`rules/` は `store/` と `api/` を使わない。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/api/admin-auth.js` | 管理者の認証、認証の状態、認証を解く操作 | `api/admin-accounts.js`、`api/attempts.js`、`api/auto.js`、`api/event.js`、`api/respond.js`、`lib/body.js`、`lib/cookie.js`、`lib/hash.js`、`lib/validate.js`、`rules/auth.js`、`store/admin-sessions.js`、`store/admins.js`、`store/events.js` |
| `src/api/auth.js` | 入口ごとに認証を確かめ、延ばした Cookie を用意する | `api/attempts.js`、`lib/cookie.js`、`lib/hash.js`、`rules/auth.js`、`store/admin-sessions.js`、`store/admins.js`、`store/shared-infos.js`、`store/user-sessions.js` |
| `src/api/attempts.js` | 試行の上限を確かめ、失敗を数える | `lib/client.js`、`lib/time.js`、`rules/auth.js`、`store/auth-failures.js` |
| `src/rules/auth.js` | 試行の上限、管理者の認証、証明の有効と無効の判定 | 使わない |
| `src/store/admin-sessions.js` | `admin_sessions` の読み書き | `store/query.js` |
| `src/store/admins.js` | `admins` の読み書き | `store/query.js` |

## 処理仕様 {#processing}

### `POST /api/admin/login`（管理者の認証。ADM-2, SEC-3） {#login}

管理者が ID とパスワードで認証し、管理者の認証した状態（証明）を受け取る。経路の表（process/ledger.md#route-table）では、認証の種類は「誰でも」、包むかは「包む」。確かめる順は process/ledger.md#common-checks の例外（上限 → 本文 → ID とパスワード）。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `login_id` | 文字列 | できない | 管理者の ID。全角・大文字で送っても、そろえて引く（process/admins.md#input） |
| `password` | 文字列 | できない | パスワード。そろえずに使う |

処理（すべて `blockConcurrencyWhile` の中。例外は中で受け止めて 500 にする）：

1. 準備：本文を読む。新しい証明の値とその SHA-256 を `newToken()`（process/credentials.md#auth-and-limits。ランダムな32バイトを base64url にした43文字）で作る。ダミーのソルト（ランダムな16バイト）を作る。
2. `clock()` で現在時刻を取る。
3. 同期で確かめる。
   - `Origin`（共2）。
   - 試行の上限：`auth_failures` の、`entry = 'admin_login'`・`client = clientKey(CF-Connecting-IP)`・`windowStart(now)` の行を引き、`checkAttemptLimit(行, 10)`（process/credentials.md#auth-and-limits）。
   - 本文（共4）：JSON のオブジェクトで、`login_id`・`password` がどちらも文字列であること。
   - `validateLoginId(login_id)`。通れば、store がそろえた ID で管理者の行を引く（削除した行も含む）。通らなければ管理者は `null` とする。`INPUT_LOGIN_ID` は返さない。
4. PBKDF2-HMAC-SHA256 を必ず1回計算する（`await`）。入力は `password` の UTF-8 のバイト列。使える管理者（行があり、削除していない）がいればその行の `password_salt`・`password_iterations` で計算する。いなければダミーのソルトと設定値の反復回数（100,000回）で計算する。
5. 使える管理者がいれば `equalBytes(結果, password_hash)` を求め、いなければ偽とする。`checkAdminLogin(管理者, 結果)` で判定する（process/credentials.md#auth-and-limits）。
6. `transactionSync` の中で書く。
   - 成功のとき：自動の変化を反映する（process/rules.md#auto-transitions）。`admin_sessions` に1行足す（`token_hash` は 1 のハッシュ、`admin_id`、`password_version` はその管理者の現在の値、`created_at` は 2 の時刻、`ended_at` は `NULL`）。記録を書く。
   - 失敗のとき：失敗を数える（process/maint.md#maint-key と同じ書き方）。あわせて、`failure` が `unknown_id` なら `unknown_id_failures` を、`wrong_password` なら `wrong_password_failures` を1増やす。`last_login_id` には、3 で形式が通ればそろえた ID を、通らなければ `'(invalid)'` を書く。自動の変化は反映しない（process/maint.md#create-admin と同じ）。
7. 応答を返す。成功なら `Set-Cookie: adminCookie(1 の値)`（process/credentials.md#auth-and-limits）を付ける。

決めたことと理由：

- ID がないときも PBKDF2 を計算する。計算しないと、ID がないときだけ応答が約30ms速くなり、ID の有無が時間からわかる（external.md#auth-responses の趣旨に反する）。形式が合わない、ない、削除した、のどれでも、ある ID と同じ1回の計算をする。CPU の負担は試行の上限（10分ごとに10回）で抑えられる。上限を超えた相手と本文が読めない要求には計算しない（nonfunctional.md#attempt-limits）。
- 形式の誤りも `AUTH_ADMIN_FAILED` にして、失敗として数える。`INPUT_LOGIN_ID`・`INPUT_PASSWORD` を返すと、ID やパスワードの条件を外から確かめられる。パスワードの形式（`validatePassword`）は確かめない。条件に合わない値は保存してあるハッシュと一致しないので、確かめなくても結果は同じになる。本文の長さは 16 KiB までなので、PBKDF2 の入力が長くなりすぎることはない。
- 本文が読めないとき（`INPUT_BODY`）は数えない。ID もパスワードも試していないので、試行にならない。PBKDF2 も計算しない。
- 形式に合わない ID は `'(invalid)'` と書き、そのまま残さない。ID の欄にパスワードを打ち間違えた値などが記録に残らないようにする（SEC-4）。列の長さも32文字までに収まる。
- 有効な Cookie を持ったまま呼ばれても、ふつうに処理する。古い証明の行はそのまま残る。新しい `Set-Cookie` でブラウザの値が上書きされるので、古い値はもう送られない。画面は、`GET /api/admin/me` で認証していないとわかったときだけ認証の画面を出すので、ふだんはこの場合が起きない。
- 成功しても、その相手の失敗の数を戻さない。固定の10分の区切りのまま、仕組みを単純にする（nonfunctional.md#attempt-limits）。
- 同時に届いた試行も上限をすり抜けない。処理全体を包むので、3 で上限を確かめてから 6 で数えるまでの間に、ほかの試行が割り込まない（nonfunctional.md#attempt-limits）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `id` | 管理者の番号 |
| `login_id` | そろえた後の ID |
| `display_name` | 表示用の名前 |

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API` | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `LIMIT_ATTEMPTS` | 共3（上限） |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `AUTH_ADMIN_FAILED` | 共3（ID とパスワード） |

記録：

- 成功（`events`）：`at` は 2 の時刻、`actor_kind = 'admin'`、`actor_admin_id` と `admin_id` は認証した管理者の番号、`kind = 'admin_login'`、`detail` は `{"ip": …}`。`ip` は `CF-Connecting-IP` の値をそのまま入れる（ないときは `"unknown"`）。IPv6 を /64 にまとめない。追跡に使うので、細かいほうがよい。
- 失敗（`auth_failures`）：上の 6。LOG-4 の「失敗の記録」にあたる。上限に達した後の試行は書かない（data-model.md#auth-failures）。
- どちらにも、パスワード・ハッシュ・証明の値を入れない（SEC-4, LOG-4）。

### 管理者の API に共通の証明の確かめ方（共3。ADM-2） {#proof}

`GET /api/admin/me`・`POST /api/admin/logout` と、これから足す管理者の API（機器・予約の管理・数値・管理者のアカウント・共有された情報）は、すべて次のように確かめる。

1. 準備（process/ledger.md#route-table の 2）：`readCookie(Cookie, '__Host-dxp_admin')` で値を取り出す。`isTokenFormat` を通れば、その SHA-256 を求める。通らなければ、Cookie がないものとする（process/credentials.md#auth-and-limits）。
2. 共3：store がハッシュで `admin_sessions` の行を引き、あればその `admin_id` の管理者の行も引く（削除した行も含む）。`checkAdminSession(行, 管理者)` で判定する。Cookie がないときは行を `null` として渡す。
3. 通ったら、API ごとの関数に、管理者の番号と証明の行の番号を渡す。記録の `actor_admin_id` はこの管理者の番号にする（LOG-4）。

- 期限を延ばす。共3 を通った後の応答には、成功でも、後の段で断るとき（`INPUT_`・`RULE_` など）でも、`Set-Cookie: adminCookie(受け取った値)` を付ける（process/credentials.md#proof「使うたびに延ばす」）。表には書かない（tables.md#admin-sessions）。例外の 500 には付けない（付けなくても、それまでの期限が残る）。`logout`（#logout）の成功と、自分自身の削除（process/admins.md#delete）の成功では、延ばさずに `clearAdminCookie()` を付ける。
- 共3 で断るときは `Set-Cookie` を付けない。画面は `AUTH_REQUIRED`・`AUTH_REVOKED` を受けたら認証の画面に移る。`AUTH_REVOKED` では「パスワードが設定し直されたか、アカウントが削除されたため」と案内できる（process/error-codes.md#auth）。
- 自動の変化は、共3 を通った後に反映する。管理者の API はすべて、API ごとの `transactionSync` の最初で反映する（architecture.md 手順 4）。
- パスワードの版で止める。パスワードの設定し直し（process/maint.md#reset-password と process/admins.md#reset-password）で版が増えると、その管理者の証明は次の要求から `AUTH_REVOKED` になる。削除（process/admins.md#delete）も `deleted_at` で同じく止まる（ADM-2「すべての端末で直ちに止める」）。

### `GET /api/admin/me`（認証の状態。ADM-2） {#me}

管理者の画面を開いたときに呼び、認証しているかと、だれとして認証しているかを返す。経路の表では、認証の種類は「管理者」、包むかは「包まない」。

処理：準備（#proof の 1）→ `clock()` → 共3（#proof の 2）→ `transactionSync` の中で自動の変化を反映する → 成功を返す（`Set-Cookie` で期限を延ばす）。

応答の `data` は #login と同じ（`id`・`login_id`・`display_name`）。

返しうるコード（確かめる順）：`NOT_FOUND_API` → `AUTH_REQUIRED` → `AUTH_REVOKED`。`GET` なので `Origin` と本文は確かめない。

記録：読むだけなので書かない。反映した自動の変化は記録する（data-model.md#events）。

### `POST /api/admin/logout`（認証を解く。ADM-2） {#logout}

その端末の管理者の認証した状態を解く。ほかの端末の証明は止めない（ADM-2「認証した状態を解ける」）。経路の表では、認証の種類は「管理者」、包むかは「包まない」。

要求の本文：項目なし。画面は `{}` を送る（共4 を例外にしないため。process/ledger.md#request）。

処理：準備 → `clock()` → 共2 → 共3 → 共4 → `transactionSync` の中で、自動の変化を反映し、その証明の行の `ended_at` に 2 の時刻を書き、記録を書く → 成功を返す。

- 応答の `data` は `{}`。`Set-Cookie: clearAdminCookie()`（process/credentials.md#auth-and-limits）で端末の Cookie を消す。
- 行は消さず、`ended_at` を入れるだけにする（LOG-5）。Cookie が消せなかった端末から同じ値が送られても、次の要求から `AUTH_REVOKED` になる。
- すでに解いた証明で呼ばれたら `AUTH_REVOKED` を返す。画面は、成功と同じく認証の画面に移る。

返しうるコード（確かめる順）：`NOT_FOUND_API` → `AUTH_ORIGIN` → `AUTH_REQUIRED` → `AUTH_REVOKED` → `INPUT_BODY`。

記録（`events`）：`at` は 2 の時刻、`actor_kind = 'admin'`、`actor_admin_id` と `admin_id` はその管理者の番号、`kind = 'admin_logout'`、`detail` は `{"ip": …}`（#login と同じ）。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 管理者の認証で、ID がないときは PBKDF2 を計算しない | 応答の時間から ID の有無がわかる（#login） |
| 管理者の認証で、ID・パスワードの形式の誤りを `INPUT_` で返す | ID とパスワードの条件を外から確かめられる（#login） |
| 有効な Cookie を持ったまま認証したら、古い証明を解く | 古い値はブラウザで上書きされて送られなくなるので、得るものが小さく、分岐が増える（#login） |
| `logout` だけ本文を求めない | 共4 の例外が増える。画面は `{}` を送れば足りる（#logout） |
| 記録の `ip` を `clientKey` でまとめた値にする | 追跡に使うので、細かい値のほうがよい（#login） |
| 共3 で断るときに Cookie を消す | 画面は `AUTH_REQUIRED`・`AUTH_REVOKED` で認証の画面に移るので要らない（#proof） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| `POST /api/admin/login`（#login） | ADM-2、SEC-3 | external.md#entrances、nonfunctional.md#attempt-limits |
| 管理者の API に共通の証明の確かめ方（#proof） | ADM-2 | external.md#entrances、nonfunctional.md#attempt-limits |
| `GET /api/admin/me`（#me） | ADM-2 | external.md#entrances、nonfunctional.md#attempt-limits |
| `POST /api/admin/logout`（#logout） | ADM-2 | external.md#entrances、nonfunctional.md#attempt-limits |
