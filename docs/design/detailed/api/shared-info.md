# 共有された情報の API

すべての API に共通のことは api.md にある。

## `POST /api/admin/shared-info`（共有された情報の設定・変更。ADM-3, SEC-3, SEC-4, LOG-4） {#set}

管理者が共有された情報を設定・変更する。最初の設定も変更も同じ操作で行う（ADM-3）。値は台帳が作り、この応答で1回だけ返す（auth.md#shared-info-qr）。経路の表（api.md#route-table）では、認証の種類は「管理者」、包むかは「包まない」（ハッシュは SHA-256 だけで、準備で求められる。time-and-concurrency.md#exclusion）。

要求の本文：項目なし。画面は `{}` を送る（api/admin-auth.md#logout と同じく、共4 を例外にしないため）。

処理：

1. 準備：Cookie の値のハッシュを求める（api/admin-auth.md#proof の 1）。新しい共有された情報の値とその SHA-256 を `newToken()`（rules/auth.md#auth-and-limits）で作る。成功するかどうかにかかわらず、ここで作る（auth.md#proof）。
2. `clock()` で現在時刻を取る。
3. 共2（`Origin`）→ 共3（api/admin-auth.md#proof の 2）→ 共4（本文）の順に確かめる。
4. `transactionSync` の中で、自動の変化を反映し（rules.md#auto-transitions）、`shared_infos` に1行足し（`hash` は 1 のハッシュ、`created_at` は 2 の時刻）、記録を書く。足した行の `id` が新しい版になる（schema.md#shared-infos）。
5. 成功を返す（`Set-Cookie` で管理者の Cookie の期限を延ばす。api/admin-auth.md#proof）。

- 判定はない。共3 を通れば必ず受け付ける。`src/rules/` に新しい関数は作らない（rules.md#rule-docs の表）。
- 確保済みの予約は変えない（ADM-3）。この API は予約の表に触れない（自動の変化の反映はほかの API と同じく行う）。
- 管理者の認証は止めない（ADM-3）。`admin_sessions` に触れない。
- 利用を始めた端末は版で止まる。`user_sessions` の行は消さず、書き換えもしない。始めた版が現在の版と違う証明は、利用者の API で `AUTH_REVOKED` になる（auth.md#proof。確かめ方は api/session.md#proof）。
- 値の扱い（SEC-4）。台帳はハッシュだけを保存する。値は応答の本文にだけ入れ、記録・`console` に出さない（api.md#response）。応答には、ほかの応答と同じく `Cache-Control: no-store` が付く。応答が届かなかった（通信の断など）ときも行は足されているので、値はもうどこからも取り出せない。管理者はもう一度この操作をする（ADM-3「わからなくなったら設定し直す」）。
- URL は画面が作る。利用者の画面の URL の後ろに `#k=値` を付ける（auth.md#shared-info-qr）。台帳は利用者の画面のパスを知らなくてよい。QR コードの描き方と、押す前の確かめを置くかは screens.md で決める（影響範囲の事前表示は requirements.md#out-of-scope で除かれている）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `value` | 新しい共有された情報の値（43文字の base64url） |

版の番号は返さない（画面で使わない。テストは表で確かめる）。

返しうるコード（確かめる順）：`NOT_FOUND_API` → `AUTH_ORIGIN` → `AUTH_REQUIRED` → `AUTH_REVOKED` → `INPUT_BODY`。新しいコードはない。

記録（`events`）：`at` は 2 の時刻、`actor_kind = 'admin'`、`actor_admin_id` は操作した管理者の番号、`kind = 'shared_info_set'`、`admin_id`・`reservation_id`・`device_id`・`user_id` は `NULL`、`detail` は `{"version": 足した行の id}`。値もハッシュも入れない（SEC-4、logging.md#never-recorded）。

同時に押したとき（RSV-23）は、2人の管理者がほぼ同時に操作すると、1つずつ処理されて2行でき、どちらにも成功と値が返る。後の行が現在の値になるので、先の管理者が表示している QR コードはすでに使えない。要件の範囲では扱わず、残るリスクとする（[decisions.md](decisions.md)）。

## 台帳の層のテストの観点（共有された情報の設定） {#test-points}

| ID | 確かめること |
|---|---|
| ADM-3 | 未設定の台帳で呼ぶと `shared_infos` が0行から1行になる。応答の `value` は43文字の base64url で、その SHA-256 が `hash` と等しい |
| ADM-3 | 2回目を呼ぶと `id` が1つ大きい行が足され、値もハッシュも1回目と違う。1回目の行は残る |
| ADM-3 | 呼ぶ前後で、予約済・利用中の予約の行（状態・時刻）が変わらない（自動の変化の対象にならない予約で確かめる） |
| ADM-3 | 呼んだ管理者の Cookie でも、ほかの管理者の Cookie でも、その後の `GET /api/admin/me` が通る。応答に同じ値の `Set-Cookie` が付く |
| ADM-3 | 古い版で始めた証明が止まること（`AUTH_REVOKED`）は、利用の開始の機能のテスト（api/session.md#test-points）で確かめる |
| ADM-2 | Cookie がないと `AUTH_REQUIRED`、解いた証明では `AUTH_REVOKED` で、`shared_infos`・`events` に行が増えない |
| API | `Origin` がないと `AUTH_ORIGIN`。本文が壊れていて証明もないと `AUTH_REQUIRED`（認証が先）。証明が有効で本文が壊れていると `INPUT_BODY`。どれも行が増えない |
| LOG-4 | 成功すると `events` に `kind = 'shared_info_set'`・`actor_admin_id` 付きの行が1つでき、`detail` は `version` だけで、足した行の `id` と等しい。`events` のどの列にも値とハッシュが入っていない |
| SEC-4 | 処理の途中で例外が起きたとき、`console.error` の出力に値が含まれない（テストで出力を受け取って確かめる）。行も増えない |
| RSV-21 | 開始時刻＋猶予を過ぎた予約済の予約がある台帳で呼ぶと、無断不使用になる |
| RSV-23 | 2つ同時に送ると、どちらも成功して2行でき、2つの値は違う。`id` の大きい行のハッシュが、後に処理された応答の値の SHA-256 と等しい |
