# 保守用の API

すべての API に共通のことは api.md にある。

## `POST /api/maint/admins`（管理者の作成。ADM-2） {#create-admin}

学校のアカウントが、システムの外から管理者のアカウントを作る（最初の管理者と、全員が認証できなくなったときの復旧）。経路の表（api.md#route-table）では、認証の種類は「保守」、包むかは「包む」。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `login_id` | 文字列 | できない | 管理者の ID。全角・大文字で送っても、そろえて保存する（rules/admins.md#input） |
| `display_name` | 文字列 | できない | 表示用の名前（USR-5 と同じ条件）。前後の空白を除いて保存する |
| `password` | 文字列 | できない | パスワード（auth.md#value-rules） |

処理（すべて `blockConcurrencyWhile` の中。例外は中で受け止めて 500 にする。time-and-concurrency.md#exclusion）：

1. 準備：本文を読む。鍵の SHA-256 を求める（api.md#maint-key）。
2. `clock()` で現在時刻を取る。
3. 同期で確かめる（下の「返しうるコード」の順）。`login_id` はそろえた値で、store が同じ ID の行を削除した行も含めて引き、`checkAdminCreate` に渡す（rules/admins.md#decisions-on-admins）。
4. すべて通ったときだけ、新しいソルト（ランダムな16バイト）を作り、PBKDF2-HMAC-SHA256 を設定値の反復回数（100,000回。design-values.md）で計算する（`await`）。断る要求には計算しない（auth.md#attempt-limits）。
5. `transactionSync` の中で、自動の変化を反映し（rules.md#auto-transitions）、`admins` に1行足し（`password_version = 1`、`password_iterations` は使った回数、`created_at` は 2 の時刻）、記録を書く。
6. 成功を返す。

- 断るときは、鍵の失敗を数える（api.md#maint-key）ほかは何も書かない。自動の変化も反映しない。応答に予約の情報を含まず、次の要求で反映されるので RSV-21 に反しない。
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
| 2 | `AUTH_MAINT_DISABLED` | 共3（api.md#maint-key の 1） |
| 3 | `LIMIT_ATTEMPTS` | 共3（api.md#maint-key の 2） |
| 4 | `AUTH_MAINT_KEY_INVALID` | 共3（api.md#maint-key の 3） |
| 5 | `INPUT_BODY`（JSON のオブジェクトでない、項目がない、文字列でない） | 共4 |
| 6 | `INPUT_LOGIN_ID` | 1 |
| 7 | `INPUT_NAME` | 1 |
| 8 | `INPUT_PASSWORD` | 1 |
| 9 | `RULE_ADMIN_ID_DUPLICATE` | 8 |

記録（`events`。schema.md#events）：`at` は 2 の時刻、`actor_kind = 'maint'`、`actor_admin_id = NULL`、`kind = 'admin_created'`、`admin_id` は作った管理者の番号、`detail` は `{"login_id": …, "display_name": …}`。パスワード・ハッシュ・ソルト・鍵は入れない（SEC-4, LOG-4）。ADM-2 によりこの操作は LOG-4 の対象ではないが、追跡のため保守用の API によることを残す（auth.md#school-account）。

## `POST /api/maint/admins/{id}/reset-password`（パスワードの設定し直し。ADM-2） {#reset-password}

学校のアカウントが、管理者のパスワードを設定し直す。ID は変わらない。経路の表では、認証の種類は「保守」、包むかは「包む」。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `password` | 文字列 | できない | 新しいパスワード（auth.md#value-rules） |

処理は #create-admin と同じ流れで、次が違う。

- 3 で、store が `{id}` の管理者の行を削除した行も含めて引き、`checkAdminPasswordReset(行, null)` に渡す（rules/admins.md#decisions-on-admins。操作する管理者がいないので、自分自身の設定し直しの段 8 で断らない）。
- 5 で、その行の `password_hash`・`password_salt`・`password_iterations` を上書きし、`password_version` を1増やす。これでその管理者の認証した状態は、すべての端末で直ちに止まる（次の要求から `AUTH_REVOKED`。ADM-2、auth.md#proof）。

応答の `data` は #create-admin と同じ（`id`・`login_id`・`display_name`）。

返しうるコード（確かめる順）：`NOT_FOUND_API`（`{id}` が正の整数の形でないときも）→ `AUTH_MAINT_DISABLED` → `LIMIT_ATTEMPTS` → `AUTH_MAINT_KEY_INVALID` → `INPUT_BODY` → `INPUT_PASSWORD`（段 1）→ `NOT_FOUND_ADMIN`（段 2。いない、または削除済み）。

記録：#create-admin と同じ形で、`kind = 'admin_password_reset'`、`admin_id` は対象の管理者、`detail` は `{"login_id": …, "display_name": …}`。

番号は、次のように調べる。作成したときの応答の `id` を控えておく。わからなければ、Cloudflare の管理画面の Data Studio（logging.md#viewing）で次の SQL を実行する。Data Studio を使える権限は、`MAINT_KEY` を設定できる権限と同じ（PRE-11）。

```sql
SELECT id, login_id, display_name, deleted_at FROM admins ORDER BY id;
```

削除した管理者（`deleted_at` が入っている）のパスワードは設定し直せない。その人を戻したいときは、別の ID で作り直す（ADM-2「削除したアカウントの ID は再び使えない」）。

## 台帳の層のテストの観点（保守用の API） {#test-points}

| ID | 確かめること |
|---|---|
| ADM-2 | 作成すると `admins` に1行でき（版 1、反復回数 100,000、ID はそろえた値、名前は前後の空白を除いた値）、応答の `data` がその値になる。設定し直すと版が1増え、ハッシュとソルトが変わる |
| ADM-2 | 設定し直すと、その管理者の前の版の証明（`admin_sessions` にテストが直接入れた行）で管理者の API を呼ぶと `AUTH_REVOKED` になる。ほかの管理者の証明は止まらない（管理者の認証の機能ができてから、その機能のテストに含めてもよい） |
| ADM-2 | `Tanaka` で作った後に `tanaka` や `ＴＡＮＡＫＡ` で作ると `RULE_ADMIN_ID_DUPLICATE`。削除した管理者の ID でも同じ（`deleted_at` をテストが入れる） |
| ADM-2 | ない番号、削除した管理者の番号への設定し直しは `NOT_FOUND_ADMIN`。`{id}` が `0`・`01`・`abc` なら `NOT_FOUND_API` |
| ADM-2 | `MAINT_KEY` がない、42文字のときは `AUTH_MAINT_DISABLED` で、`auth_failures` に行が増えない |
| SEC-3 | 鍵が違う、ヘッダがない、`Bearer` の形でないときは `AUTH_MAINT_KEY_INVALID` で、失敗が1増える。5回失敗した後は、正しい鍵でも `LIMIT_ATTEMPTS`。別の IP（IPv6 は別の /64）は止まらない。次の10分の区切りでは通る。上限後の試行で失敗の行が変わらない |
| SEC-3 | 鍵が通った後の誤り（`INPUT_*`、`NOT_FOUND_ADMIN`、`RULE_ADMIN_ID_DUPLICATE`）では失敗が増えない |
| SEC-3 | 本文が壊れていて鍵も違うときは `AUTH_MAINT_KEY_INVALID`（鍵が先）。`Origin` がなくても、違っても断らない |
| RSV-23 | 同じ ID の作成を2つ同時に送ると、片方が成功し、もう片方が `RULE_ADMIN_ID_DUPLICATE` |
| LOG-4 | 成功すると `events` に `actor_kind = 'maint'` の行が1つでき、`detail` に `login_id`・`display_name` だけがある。`events`・`auth_failures` のどの列にも、パスワード・鍵の値が入っていない |
| API | 先頭に BOM の付いた UTF-8 の本文を読める。断る要求では `admins`・`events` に何も書かれていない |
| API | PBKDF2 は、断る要求では呼ばれない（テストで計算の関数を差し替えて数える） |
