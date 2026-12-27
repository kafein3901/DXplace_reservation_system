# 保守用の API

## 位置づけ {#position}

学校のアカウントが、管理者のいない状態から管理者を作り直すための処理を決める。経路と共通の確かめる順は process/ledger.md#common-checks にある。理由のコードの意味は process/error-codes.md#list にある。

## モジュール構造 {#modules}

関係するモジュールと、それぞれが使う先は次のとおり。依存は `api/` から `rules/`・`store/`・`lib/` への一方向で、`rules/` は `store/` と `api/` を使わない。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/api/maint.js` | 保守用の API の入口。中身は `api/admin-accounts.js` に任せる | `api/admin-accounts.js` |
| `src/api/admin-accounts.js` | 管理者の作成とパスワードの設定し直し。管理者の画面と保守用の API で共用する | `api/auto.js`、`api/event.js`、`api/respond.js`、`lib/body.js`、`lib/hash.js`、`lib/validate.js`、`rules/admins.js`、`store/admins.js`、`store/events.js` |
| `src/api/auth.js` | 入口ごとに認証を確かめ、延ばした Cookie を用意する | `api/attempts.js`、`lib/cookie.js`、`lib/hash.js`、`rules/auth.js`、`store/admin-sessions.js`、`store/admins.js`、`store/shared-infos.js`、`store/user-sessions.js` |
| `src/api/attempts.js` | 試行の上限を確かめ、失敗を数える | `lib/client.js`、`lib/time.js`、`rules/auth.js`、`store/auth-failures.js` |
| `src/rules/admins.js` | 管理者の作成、設定し直し、削除の判定 | 使わない |
| `src/store/admins.js` | `admins` の読み書き | `store/query.js` |

## 処理仕様 {#processing}

### 保守用の API の鍵と手順 {#calling}

保守用の API（external.md#school-account）は画面を作らず、`curl` で呼ぶ。

#### 鍵の確かめ方（共3。ADM-2, SEC-3） {#maint-key}

鍵は `Authorization: Bearer 鍵` のヘッダで送る。

- 鍵をヘッダで送るのは、URL に入れると基盤のアクセスの記録に残り、本文に入れると API ごとの本文の形に鍵が混ざるため。`Authorization` は Web の一般的な書き方（PRE-5）。

準備（process/ledger.md#route-table の 2）で、`env.MAINT_KEY` と、ヘッダの `Bearer ` の後ろの値の SHA-256（UTF-8 のバイト列に対して）を求めておく。ヘッダがない、または `Bearer` と空白1つで始まらない（大文字・小文字も区別する）ときは、値がないものとして印を付ける。同期の区間で、次の順に確かめる。

| 順 | 確かめること | 断るとき | 失敗として数えるか |
|---|---|---|---|
| 1 | `MAINT_KEY` が設定されていて、43文字以上か（external.md） | `AUTH_MAINT_DISABLED` | 数えない（表に何も書かない） |
| 2 | 試行の上限：`auth_failures` の、`entry = 'maint'`・`client = clientKey(CF-Connecting-IP)`（process/admins.md#input）・その10分の区切りの行の `failures` が5未満か（`checkAttemptLimit`。process/credentials.md#auth-and-limits） | `LIMIT_ATTEMPTS` | 数えない（上限後は書かない。data-model.md#auth-failures） |
| 3 | ヘッダの値があり、その SHA-256 と `MAINT_KEY` の SHA-256 が `crypto.subtle.timingSafeEqual` で等しいか | `AUTH_MAINT_KEY_INVALID` | 数える |

- 両方の SHA-256 を比べる。`timingSafeEqual` は同じ長さのバイト列しか比べられない。ハッシュにすれば長さがそろい、比べる時間から鍵の長さもわからない。鍵は256ビットのランダムな値なので、速い SHA-256 で足りる（process/credentials.md#secret-storage の共有された情報と同じ考え方）。
- 未設定を先に確かめ、数えない。比べる鍵がないので試行にならない。数えないので、未設定の間に何度呼ばれても書き込みが起きない。学校のアカウントには、試行の上限より先に本当の原因（未設定）が見える。
- 43文字より短い鍵は未設定とみなす。試しに `test` などを入れたまま忘れても、保守用の API が開かないようにする。43文字は32バイトを base64url にした長さ（external.md#school-account「32バイト以上のランダムな値」）。
- 鍵の値は前後の空白も除かずに比べる。#maint-steps の手順で作る値には空白が入らない。なお、ヘッダの値の前後の空白は Fetch の仕様（ヘッダの値の正規化）で除かれて台帳に届くので、鍵の後ろに空白を付けて送っても通る（2026-11-19 に保守用の API の実装で確かめた）。`Bearer` の後の空白が2つのときは、鍵の頭に空白が付くので通らない。
- 失敗を数えるときは、`transactionSync` の中で、行がなければ `failures = 1` で足し（`first_at`・`last_at` は実際の時刻。秒を切り捨てない）、あれば `failures` を1増やして `last_at` を書く。足したときは 10,000行を超えた古い行を消す（tables.md#auth-failures）。`unknown_id_failures`・`wrong_password_failures` は 0、`last_login_id` は `NULL`。
- 鍵が通った後の誤り（本文、入力の形式、対象がない、重複）は失敗として数えない。鍵を知っている人の操作の誤りで、試行ではない。

#### 手順（PowerShell） {#maint-steps}

学校のアカウントが行う手順は [maint-api.md](../../../guides/maint-api.md) に書く。

### `POST /api/maint/admins`（管理者の作成。ADM-2） {#create-admin}

学校のアカウントが、システムの外から管理者のアカウントを作る（最初の管理者と、全員が認証できなくなったときの復旧）。経路の表（process/ledger.md#route-table）では、認証の種類は「保守」、包むかは「包む」。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `login_id` | 文字列 | できない | 管理者の ID。全角・大文字で送っても、そろえて保存する（process/admins.md#input） |
| `display_name` | 文字列 | できない | 表示用の名前（USR-5 と同じ条件）。前後の空白を除いて保存する |
| `password` | 文字列 | できない | パスワード（external.md#value-rules） |

処理（すべて `blockConcurrencyWhile` の中。例外は中で受け止めて 500 にする。process/ledger.md#exclusion）：

1. 準備：本文を読む。鍵の SHA-256 を求める（#maint-key）。
2. `clock()` で現在時刻を取る。
3. 同期で確かめる（下の「返しうるコード」の順）。`login_id` はそろえた値で、store が同じ ID の行を削除した行も含めて引き、`checkAdminCreate` に渡す（process/admins.md#decisions-on-admins）。
4. すべて通ったときだけ、新しいソルト（ランダムな16バイト）を作り、PBKDF2-HMAC-SHA256 を設定値の反復回数（100,000回。external.md）で計算する（`await`）。断る要求には計算しない（nonfunctional.md#attempt-limits）。
5. `transactionSync` の中で、自動の変化を反映し（process/rules.md#auto-transitions）、`admins` に1行足し（`password_version = 1`、`password_iterations` は使った回数、`created_at` は 2 の時刻）、記録を書く。
6. 成功を返す。

- 断るときは、鍵の失敗を数える（#maint-key）ほかは何も書かない。自動の変化も反映しない。応答に予約の情報を含まず、次の要求で反映されるので RSV-21 に反しない。
- 包んだ中で 3 から 5 まで割り込まれないので、同じ ID の作成がほぼ同時に届いても、後の要求は 3 で `RULE_ADMIN_ID_DUPLICATE` になる（RSV-23）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `id` | 管理者の番号（`admins.id`）。パスワードの設定し直し（#reset-password）で使う |
| `login_id` | そろえた後の ID。管理者はこの値で認証する |
| `display_name` | 前後の空白を除いた名前 |

パスワードとハッシュは返さない。

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API` | 共1 |
| 2 | `AUTH_MAINT_DISABLED` | 共3（#maint-key の 1） |
| 3 | `LIMIT_ATTEMPTS` | 共3（#maint-key の 2） |
| 4 | `AUTH_MAINT_KEY_INVALID` | 共3（#maint-key の 3） |
| 5 | `INPUT_BODY`（JSON のオブジェクトでない、項目がない、文字列でない） | 共4 |
| 6 | `INPUT_LOGIN_ID` | 1 |
| 7 | `INPUT_NAME` | 1 |
| 8 | `INPUT_PASSWORD` | 1 |
| 9 | `RULE_ADMIN_ID_DUPLICATE` | 8 |

記録（`events`。tables.md#events）：`at` は 2 の時刻、`actor_kind = 'maint'`、`actor_admin_id = NULL`、`kind = 'admin_created'`、`admin_id` は作った管理者の番号、`detail` は `{"login_id": …, "display_name": …}`。パスワード・ハッシュ・ソルト・鍵は入れない（SEC-4, LOG-4）。ADM-2 によりこの操作は LOG-4 の対象ではないが、追跡のため保守用の API によることを残す（external.md#school-account）。

### `POST /api/maint/admins/{id}/reset-password`（パスワードの設定し直し。ADM-2） {#reset-password}

学校のアカウントが、管理者のパスワードを設定し直す。ID は変わらない。経路の表では、認証の種類は「保守」、包むかは「包む」。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `password` | 文字列 | できない | 新しいパスワード（external.md#value-rules） |

処理は #create-admin と同じ流れで、次が違う。

- 3 で、store が `{id}` の管理者の行を削除した行も含めて引き、`checkAdminPasswordReset(行, null)` に渡す（process/admins.md#decisions-on-admins。操作する管理者がいないので、自分自身の設定し直しの段 8 で断らない）。
- 5 で、その行の `password_hash`・`password_salt`・`password_iterations` を上書きし、`password_version` を1増やす。これでその管理者の認証した状態は、すべての端末で直ちに止まる（次の要求から `AUTH_REVOKED`。ADM-2、process/credentials.md#proof）。

応答の `data` は #create-admin と同じ（`id`・`login_id`・`display_name`）。

返しうるコード（確かめる順）：`NOT_FOUND_API`（`{id}` が正の整数の形でないときも）→ `AUTH_MAINT_DISABLED` → `LIMIT_ATTEMPTS` → `AUTH_MAINT_KEY_INVALID` → `INPUT_BODY` → `INPUT_PASSWORD`（段 1）→ `NOT_FOUND_ADMIN`（段 2。いない、または削除済み）。

記録：#create-admin と同じ形で、`kind = 'admin_password_reset'`、`admin_id` は対象の管理者、`detail` は `{"login_id": …, "display_name": …}`。

番号は、次のように調べる。作成したときの応答の `id` を控えておく。わからなければ、Cloudflare の管理画面の Data Studio（operations.md#viewing）で次の SQL を実行する。Data Studio を使える権限は、`MAINT_KEY` を設定できる権限と同じ（PRE-11）。

```sql
SELECT id, login_id, display_name, deleted_at FROM admins ORDER BY id;
```

削除した管理者（`deleted_at` が入っている）のパスワードは設定し直せない。その人を戻したいときは、別の ID で作り直す（ADM-2「削除したアカウントの ID は再び使えない」）。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| パスワードの設定し直しの相手をパスの login_id で指す | 基本設計の経路（`{id}`）が変わり、管理者の画面からの設定し直しと形がそろわない。番号は応答と Data Studio でわかる（#reset-password） |
| 保守用に管理者の一覧の API を足す | 要件にない。Data Studio で足りる（#reset-password） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 鍵の確かめ方（#maint-key） | ADM-2、SEC-3 | external.md#school-account |
| `POST /api/maint/admins`（#create-admin） | ADM-2 | external.md#school-account |
| `POST /api/maint/admins/{id}/reset-password`（#reset-password） | ADM-2 | external.md#school-account |
