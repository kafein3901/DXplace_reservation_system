# 利用者の自己紹介の管理の API

すべての API に共通のことは api.md にある。

## `GET /api/admin/users`（自己紹介を持つ利用者の一覧。USR-11） {#list}

管理者の画面の「利用者の自己紹介」で、本文を確かめ、消す相手を選ぶのに使う。経路の表では、認証の種類は「管理者」、包むかは「包まない」。

処理：準備（api/admin-auth.md#proof の 1）→ `clock()` で `now` を取り、`nowMin = floorMinute(now)` → 共3（api/admin-auth.md#proof の 2）→ `transactionSync` の中で自動の変化を反映し、store が `users` の全件を引き、`usersWithIntro(利用者)`（rules/users.md#intro）で選んで並べる → 成功を返す（`Set-Cookie` で期限を延ばす。api/admin-auth.md#proof）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `users` | 自己紹介を持つ利用者の配列。利用者の番号の順。1つは下の表。だれも持たなければ空の配列 |

`users` の1つ：

| 項目 | 内容 |
|---|---|
| `id` | 利用者の内部の番号。削除の API（#delete-intro）のパスに使う |
| `role` | 生徒か教員か |
| `student_id` | そろえた学籍番号 |
| `name` | 現在の名前 |
| `cohort` | 現在の期生。教員は `null` |
| `intro` | 現在の自己紹介の本文（改行は LF） |

- 学籍番号を入れる（screens-and-api.md#api-list）。名前は重複しうるので、管理者が消す相手を見分けるのに要る。予約の管理（api/admin-reservations.md#list）と同じく管理者の API にだけ入れる。VIW-2 が学籍番号を含めないとしているのは、一般の利用者への応答。
- 自己紹介を持たない利用者は出さない（USR-11「自己紹介を持つ利用者の一覧」）。選ぶのは rules（rules/users.md#intro）。
- 並びは利用者の番号の順（登録した順）にする。管理者が見分けるのは学籍番号と名前で、並びの要件はない。番号の順なら、取り直しても行の並びが変わらない。
- 件数は利用者の目標の480人まで（NFR-3）で、1回で全件を返す。

返しうるコード（確かめる順）：`NOT_FOUND_API` → `AUTH_REQUIRED` → `AUTH_REVOKED`。`GET` なので `Origin` と本文は確かめない。

記録：読むだけなので書かない。反映した自動の変化は記録する（logging.md#events）。

## `POST /api/admin/users/{id}/intro/delete`（管理者による自己紹介の削除。USR-11, LOG-4） {#delete-intro}

管理者の画面の「利用者の自己紹介」で、行の「消す」を押したときに呼ぶ。経路の表では、認証の種類は「管理者」、包むかは「包まない」。

要求：

| もの | 内容 |
|---|---|
| パスの `{id}` | 利用者の内部の番号。正の整数の形でなければ `NOT_FOUND_API`（api.md#request） |
| 本文 | 項目なし。画面は `{}` を送る（api/devices.md#delete と同じ） |

処理：

1. 準備：本文を読む。管理者の Cookie の値のハッシュを求める（api/admin-auth.md#proof の 1）。
2. `clock()` で現在時刻 `now` を取り、`nowMin = floorMinute(now)`。
3. 共2（`Origin`）→ 共3（api/admin-auth.md#proof の 2）→ 共4（本文が JSON のオブジェクトであること）。段 1 に当たるものはない。
4. `transactionSync` の中で：
   1. 自動の変化を反映する（rules.md#auto-transitions）。
   2. store が `{id}` の利用者の行を引く（なければ `null`）。
   3. `decideAdminIntroDelete(行)`（rules/users.md#intro）。断られたら、そのコードを返す（反映した自動の変化は残る。api/devices.md#create）。
   4. `action` が `delete` なら、その行の `intro` を `NULL` にし、記録を書く。`unchanged` なら何も書かない。
5. 成功を返す（`Set-Cookie` で期限を延ばす。api/admin-auth.md#proof）。

決めたことと理由：

- 確かめる順は、ほかの管理者の API（api/admin-reservations.md#cancel の管理者による取消など）と同じにする。対象を番号だけで指し、段 2 で対象があるかだけを確かめる。
- もともと持たないときは成功にし、何も書かない（rules/users.md#intro）。2人の管理者がほぼ同時に消したとき、後の管理者を断らない。
- ほぼ同時の操作（RSV-23）では、3 の後から 4 の終わりまでに `await` がないので、割り込まれない。利用者の自己紹介の保存（api/me.md#intro）と同時なら、先に処理された方の後に、もう一方が行われる（管理者の削除が後なら消え、利用者の保存が後なら保存した本文が残る）。どちらも記録に残る。
- 利用者の名前・期生には触れない。USR-11 で管理者が消せるのは自己紹介だけ。
- 時刻は秒を切り捨てない（TIM-5）。記録の `at` は `now`。

応答の `data`：#list の `users` の1つと同じ形（`id`・`role`・`student_id`・`name`・`cohort`・`intro`）。`intro` は `null`。画面は成功したら一覧を取り直す。

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API`（`{id}` が正の整数の形でないときも） | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `AUTH_REQUIRED`・`AUTH_REVOKED` | 共3 |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `NOT_FOUND_USER` | 2 |

記録（`events`。USR-11, LOG-4）：`delete` のときだけ、`at = now`、`actor_kind = 'admin'`、`actor_admin_id` は操作した管理者の番号、`kind = 'user_intro_deleted'`、`user_id` は対象の利用者の番号、`reservation_id`・`device_id`・`admin_id` は `NULL`、`detail` は `{"before": 消した本文, "after": null}`（利用者による削除と同じ形。schema.md#events）。

## 台帳の層のテストの観点（利用者の自己紹介の管理） {#test-points}

| ID | 確かめること |
|---|---|
| USR-11 | 自己紹介を持つ利用者2人と持たない利用者1人がいるとき、一覧は持つ2人だけを番号の順に返し、1つの項目が `id`・`role`・`student_id`（そろえた値）・`name`・`cohort`・`intro` だけ |
| USR-11 | 一覧の `name`・`intro` は現在の値（名前の変更・自己紹介の変更の後は新しい値）。だれも持たなければ `users` は空の配列 |
| USR-11, LOG-4 | 削除すると `users.intro` が `NULL` になり、応答の `intro` が `null`。`user_intro_deleted` が1行でき、`actor_kind = 'admin'`、`actor_admin_id` が操作した管理者、`user_id` が対象、`detail` が `{"before":本文,"after":null}`、`at` は秒を切り捨てていない時刻。名前・期生は変わらない |
| USR-11 | 削除した後、一覧に出ず、予約状況の `intro` とログインの応答の `intro` が `null` |
| USR-11 | 持たない利用者の削除は成功し、`users`・`events` が変わらない。同じ利用者を2回続けて削除すると、2回目も成功して記録は1行 |
| USR-11 | ない番号の削除は `NOT_FOUND_USER`（404）。`{id}` が `0`・`01`・`abc` なら `NOT_FOUND_API` |
| ADM-1 | 2つの API とも、利用者の Cookie だけでは `AUTH_REQUIRED`。管理者の証明を解いた後は `AUTH_REVOKED` |
| API | 削除で `Origin` がないと `AUTH_ORIGIN`、本文が壊れていると `INPUT_BODY`。一覧（`GET`）は `Origin` を確かめない |
| RSV-23 | 同じ利用者の自己紹介への管理者の削除を2つ同時に送ると、両方とも成功し、記録は1行 |
| RSV-21 | 一覧・削除（`unchanged` と `NOT_FOUND_USER` を含む）で、反映した自動の変化が残る |
