# 管理者のアカウントの API

すべての API に共通のことは api.md にある。

## `GET /api/admin/admins`（管理者の一覧。ADM-2） {#list}

管理者の画面の「管理者」で、一覧と、削除・パスワードの設定し直しの対象を選ぶのに使う。経路の表では、認証の種類は「管理者」、包むかは「包まない」。

処理：準備（api/admin-auth.md#proof の 1）→ `clock()` → 共3（api/admin-auth.md#proof の 2）→ `transactionSync` の中で自動の変化を反映し、store が削除していない管理者を番号の順に引く → 成功を返す（`Set-Cookie` で期限を延ばす。api/admin-auth.md#proof）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `admins` | 削除していない管理者の配列。番号の順（作った順）。1つは `{ id, login_id, display_name }` |

- 削除した管理者は出さない。削除した管理者の ID と名前は、記録（`admin_deleted`）と `admins` の行に残る（LOG-2）。api/devices.md#admin-list の機器の一覧と同じ扱い。
- 自分の行の印は入れない。画面は `GET /api/admin/me` の `id` と比べて見分ける。
- 作った日時・パスワードの版は返さない。ADM-2 の一覧に要る項目ではない。
- 認証が通っている間は自分が必ずいるので、空の配列になることはない。

返しうるコード（確かめる順）：`NOT_FOUND_API` → `AUTH_REQUIRED` → `AUTH_REVOKED`。`GET` なので `Origin` と本文は確かめない。

記録：読むだけなので書かない。反映した自動の変化は記録する（logging.md#events）。

## `POST /api/admin/admins`（管理者の作成。ADM-2, LOG-4） {#create}

管理者が、管理者の画面から別の管理者のアカウントを作る。経路の表では、認証の種類は「管理者」、包むかは「包む」（PBKDF2 を使うため。time-and-concurrency.md#exclusion）。

要求の本文：api/maint.md#create-admin と同じ（`login_id`・`display_name`・`password`）。

処理（すべて `blockConcurrencyWhile` の中。例外は中で受け止めて 500 にする）：

1. 準備：本文を読む。管理者の Cookie の値のハッシュを求める（api/admin-auth.md#proof の 1）。
2. `clock()` で現在時刻を取る。
3. 同期で確かめる。共2（`Origin`）→ 共3（api/admin-auth.md#proof の 2）→ 共4（本文が JSON のオブジェクトで、3つの項目がどれも文字列であること）→ 段 1（`validateLoginId` → `validateName` → `validatePassword`。rules/admins.md#input）→ store がそろえた ID で管理者の行を削除した行も含めて引き、`checkAdminCreate`（rules/admins.md#decisions-on-admins）。
4. すべて通ったときだけ、新しいソルトを作り、PBKDF2 を計算する（`await`。api/maint.md#create-admin の 4 と同じ）。
5. `transactionSync` の中で、自動の変化を反映し、`admins` に1行足し（api/maint.md#create-admin の 5 と同じ値）、記録を書く。
6. 成功を返す（`Set-Cookie` で期限を延ばす。api/admin-auth.md#proof）。

- api/maint.md#create-admin と同じ判定・同じ値で作る。違うのは、認証が管理者の証明であること（試行の上限はない）と、記録の `actor_kind` だけ。作った管理者は、作った管理者と同じ権限を持つ（管理者に種類はない。ADM-1）。
- 断るときは何も書かない。自動の変化も反映しない。段 8 の判定は PBKDF2 の前に行い（断る要求に計算しないため）、反映は PBKDF2 の後の `transactionSync` で行うので、api/devices.md#create と違い、段 8 で断っても反映しない。管理者の行の判定は予約の状態によらず、応答に予約の情報を含まないので、次の要求で反映されれば足りる（RSV-21。api/maint.md#create-admin と同じ）。
- ほぼ同時の操作（RSV-23）では、3 から 5 まで包んだ中で割り込まれないので、同じ ID の作成が、管理者の画面からと保守用の API からほぼ同時に届いても、後の要求は 3 で `RULE_ADMIN_ID_DUPLICATE` になる。作成した管理者の削除（#delete）が、作成の 3 と 5 の間に割り込むこともない。
- 作成した管理者の証明は作らない。作った側の管理者の認証した状態はそのまま。作られた管理者は、自分で ID とパスワードを入れて認証する（api/admin-auth.md#login）。

応答の `data`：api/maint.md#create-admin と同じ（`id`・`login_id`・`display_name`）。パスワードとハッシュは返さない。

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

記録（`events`。LOG-4）：`at` は 2 の時刻、`actor_kind = 'admin'`、`actor_admin_id` は操作した管理者の番号、`kind = 'admin_created'`、`admin_id` は作った管理者の番号、ほかの番号の列は `NULL`、`detail` は `{"login_id": …, "display_name": …}`（api/maint.md#create-admin と同じ形）。パスワード・ハッシュ・ソルトは入れない（SEC-4, LOG-4）。

## `POST /api/admin/admins/{id}/reset-password`（パスワードの設定し直し。ADM-2, LOG-4） {#reset-password}

管理者が、パスワードを忘れたほかの管理者のパスワードを設定し直す。ID は変わらない。経路の表では、認証の種類は「管理者」、包むかは「包む」。

要求の本文：api/maint.md#reset-password と同じ（`password`）。

処理は #create と同じ流れで、次が違う。

- 3 の段 1 は `validatePassword` だけ。その後、store が `{id}` の管理者の行を削除した行も含めて引き、`checkAdminPasswordReset(行, 操作した管理者の番号)` に渡す（rules/admins.md#decisions-on-admins）。
- 5 は api/maint.md#reset-password の 5 と同じ（ハッシュ・ソルト・反復回数を上書きし、`password_version` を1増やす）。これで対象の管理者の認証した状態は、すべての端末で直ちに止まる（次の要求から `AUTH_REVOKED`。ADM-2、auth.md#proof）。

決めたことと理由：

- 自分自身のパスワードは設定し直せない（`RULE_ADMIN_SELF_RESET`）。ADM-2 は設定し直しを「他の管理者が設定し直せる」とし、「v0.1.0 には、管理者が自分のパスワード…を変更する機能がない」を承知のうえの制約としている。自分を対象に認めると、requirements.md#out-of-scope で除かれている「管理者自身のパスワードの変更」が、今のパスワードを確かめない形で入ることになる。自分のパスワードを戻したいときは、ほかの管理者に頼むか、保守用の API（api/maint.md#reset-password）を使う。保守用の API にはこの制限はない（操作する管理者がいない）。
- ほぼ同時の操作（RSV-23）では、包んだ中で割り込まれないので、対象の管理者の削除（#delete）が、3 の判定と 5 の書き込みの間に入ることはない。削除が先なら 3 で `NOT_FOUND_ADMIN` になる。

応答の `data`：api/maint.md#create-admin と同じ（`id`・`login_id`・`display_name`。対象の管理者の値）。

返しうるコード（確かめる順）：`NOT_FOUND_API`（`{id}` が正の整数の形でないときも）→ `AUTH_ORIGIN` → `AUTH_REQUIRED`・`AUTH_REVOKED` → `INPUT_BODY` → `INPUT_PASSWORD`（段 1）→ `NOT_FOUND_ADMIN`（段 2。いない、または削除済み）→ `RULE_ADMIN_SELF_RESET`（段 8）。

記録：#create と同じ形で、`kind = 'admin_password_reset'`、`admin_id` は対象の管理者、`detail` は `{"login_id": …, "display_name": …}`（対象の管理者の値）。

## `POST /api/admin/admins/{id}/delete`（管理者の削除。ADM-2, LOG-2, LOG-4） {#delete}

経路の表では、認証の種類は「管理者」、包むかは「包まない」（PBKDF2 を使わない）。

要求の本文：項目なし。画面は `{}` を送る（api/admin-auth.md#logout と同じ）。

処理：

1. 準備：本文を読む。管理者の Cookie の値のハッシュを求める。
2. `clock()` で現在時刻を取る。
3. 共2 → 共3 → 共4。段 1 に当たるものはない。
4. `transactionSync` の中で：
   1. 自動の変化を反映する。
   2. store が `{id}` の管理者の行を削除した行も含めて引き（なければ `null`）、削除していない管理者を全件引く。
   3. `checkAdminDelete(行, 削除していない管理者の一覧)`（rules/admins.md#decisions-on-admins）。断られたら、そのコードを返す（反映した自動の変化は残る。api/devices.md#create と同じ）。
   4. その行の `deleted_at` に 2 の時刻を書き、記録を書く。
5. 成功を返す。対象が操作した管理者自身なら `Set-Cookie: clearAdminCookie()`、そうでなければ `Set-Cookie: adminCookie(受け取った値)`（期限を延ばす。api/admin-auth.md#proof）。

決めたことと理由：

- 自分自身も削除できる（ADM-2）。最後の1人でなければ断らない。削除した管理者は、その端末も含めてすべての端末で次の要求から `AUTH_REVOKED` になる。成功の応答で端末の Cookie を消す（api/admin-auth.md#logout の `logout` と同じ）。消さなくても止まっているが、使えない Cookie を延ばして渡し直さないため。画面は認証の画面に移る（screens.md に回す）。
- 最後の1人は削除できない（`RULE_ADMIN_LAST`）。削除していない管理者が対象1人だけなら断る。管理者が0人になると、保守用の API でしか戻せなくなる（ADM-2）。
- 認証した状態を止める仕組みを別に持たない。`deleted_at` が入ると `checkAdminSession` が `AUTH_REVOKED` を返す（rules/auth.md#auth-and-limits、auth.md#proof）。`admin_sessions` の行は書き換えない。
- ほぼ同時の削除（RSV-23）では、3 の後から 4 の終わりまでに `await` がないので、残り2人を2人の管理者がほぼ同時に削除しても、後の要求は先の削除を見て `RULE_ADMIN_LAST` になる。2人が互いを、または自分自身を同時に削除しても同じ。後の要求を送った管理者がすでに削除されていれば、共3 で `AUTH_REVOKED` になる。包む操作（#create・#reset-password・api/maint.md#create-admin・api/maint.md#reset-password）とは、`blockConcurrencyWhile` の間はほかの要求が届かないので、間に入らない。
- ID は再び使えない。行を消さず `deleted_at` を入れるだけなので、`login_id` の `UNIQUE` と `checkAdminCreate` が削除した ID も断る（ADM-2、LOG-2）。
- 時刻は秒を切り捨てない（TIM-5）。`deleted_at` と記録の `at` は 2 の時刻のまま。
- 削除した管理者の過去の記録は変えない。`events.actor_admin_id` は削除した管理者の行を指したまま残る（LOG-2）。

応答の `data`：api/maint.md#create-admin と同じ（`id`・`login_id`・`display_name`。削除した管理者の値）。

返しうるコード（確かめる順）：`NOT_FOUND_API`（`{id}` が正の整数の形でないときも）→ `AUTH_ORIGIN` → `AUTH_REQUIRED`・`AUTH_REVOKED` → `INPUT_BODY` → `NOT_FOUND_ADMIN`（段 2。いない、またはすでに削除済み）→ `RULE_ADMIN_LAST`（段 8）。

記録（`events`。LOG-2, LOG-4）：#create と同じ形で、`kind = 'admin_deleted'`、`admin_id` は削除した管理者、`detail` は `{"login_id": …, "display_name": …}`（削除した管理者の値）。自分自身を削除したときは、`actor_admin_id` と `admin_id` が同じ番号になる。

## 台帳の層のテストの観点（管理者のアカウント） {#test-points}

| ID | 確かめること |
|---|---|
| ADM-2 | 管理者の画面から作成すると `admins` に1行でき（版 1、反復回数 100,000、ID はそろえた値、名前は前後の空白を除いた値）、応答の `data` がその値になる。作った管理者の ID とパスワードで認証できる。作った側の証明はそのまま使える |
| ADM-2 | 一覧に削除していない管理者だけが番号の順に出る。削除した管理者は出ない |
| ADM-2 | 削除した管理者の ID（全角・大文字で送ったものを含む）での作成は `RULE_ADMIN_ID_DUPLICATE`（409）で、行が増えない |
| ADM-2 | ID・名前・パスワードの形式の誤りは、それぞれ `INPUT_LOGIN_ID`・`INPUT_NAME`・`INPUT_PASSWORD`（400）。複数に誤りがあれば ID → 名前 → パスワードの順で最初のもの |
| ADM-2 | ほかの管理者のパスワードを設定し直すと版が1増え、ハッシュとソルトが変わる。新しいパスワードで認証でき、古いパスワードでは `AUTH_ADMIN_FAILED`。対象の管理者の証明はすべて `AUTH_REVOKED` になり、操作した管理者とほかの管理者の証明は止まらない |
| ADM-2 | 自分自身のパスワードの設定し直しは `RULE_ADMIN_SELF_RESET`（409）で、版もハッシュも変わらず、自分の証明も止まらない。保守用の API（api/maint.md#reset-password）では同じ管理者を設定し直せる |
| ADM-2 | ない番号・削除した管理者への設定し直しと削除は `NOT_FOUND_ADMIN`（404）。`{id}` が `0`・`01`・`abc` なら `NOT_FOUND_API` |
| ADM-2 | ほかの管理者を削除すると `deleted_at` が入り（秒を切り捨てない時刻）、行は残る。削除した管理者の証明はすべて `AUTH_REVOKED`、その ID とパスワードでの認証は `AUTH_ADMIN_FAILED`。応答には期限を延ばす `Set-Cookie` が付く |
| ADM-2 | 自分自身を削除すると成功し、応答に `Max-Age=0` の `Set-Cookie` が付く。同じ値の Cookie と、自分のほかの端末の証明で呼ぶと `AUTH_REVOKED` |
| ADM-2 | 管理者が1人のとき、その管理者の自分自身の削除は `RULE_ADMIN_LAST`（409）で、`deleted_at` が入らず、`events` が増えない（反映した自動の変化の記録を除く）。2人のうち1人を削除した後、残った1人の削除も `RULE_ADMIN_LAST` |
| RSV-23 | 管理者が2人のとき、2人がそれぞれ相手を削除する要求をほぼ同時に送ると、1つは成功し、もう1つは `AUTH_REVOKED`（先に削除された側）。削除していない管理者は必ず1人以上残る。2人が同時に自分自身を削除しても、1つは成功し、もう1つは `RULE_ADMIN_LAST` |
| RSV-23 | 同じ ID の作成を、管理者の画面と保守用の API からほぼ同時に送ると、片方が成功し、もう片方が `RULE_ADMIN_ID_DUPLICATE` |
| LOG-4 | 作成・設定し直し・削除の記録に、`actor_kind = 'admin'`、`actor_admin_id`（操作した管理者）、`admin_id`（対象）が入り、`detail` は `login_id`・`display_name` だけ。自分自身の削除では `actor_admin_id` と `admin_id` が同じ。`events` のどの列にも、パスワード・ハッシュ・ソルトが入っていない |
| ADM-1 | 4つの API とも、利用者の Cookie だけでは `AUTH_REQUIRED` |
| API | 作成・設定し直し・削除で `Origin` がないと `AUTH_ORIGIN`。証明が有効で本文が壊れていると `INPUT_BODY`。本文の項目がない、文字列でないときも `INPUT_BODY`。一覧（`GET`）は `Origin` を確かめない |
| API | PBKDF2 は、作成・設定し直しで断る要求（`INPUT_*`、`NOT_FOUND_ADMIN`、`RULE_ADMIN_ID_DUPLICATE`、`RULE_ADMIN_SELF_RESET`、共1〜共4）では呼ばれない（テストで計算の関数を差し替えて数える） |
| RSV-21 | 開始時刻＋猶予を過ぎた予約済の予約がある台帳で、一覧・作成の成功・削除の成功・`RULE_ADMIN_LAST` で断った削除を呼ぶと無断不使用になる。作成・設定し直しを段 1・段 2・段 8 で断ったときは変わらない |
