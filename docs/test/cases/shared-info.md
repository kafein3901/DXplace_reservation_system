# テストケース：共有された情報の設定

## 位置づけ {#position}

process/shared-info.md#processing の処理を確かめるケースを並べる。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。自動テストは `test/ledger/shared-info.test.js` にある。

## テストケース {#cases}

### 台帳の層 {#ledger-cases}

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-SI-L01 | ADM-3 | 未設定の台帳で呼ぶと `shared_infos` が0行から1行になる。応答の `value` は43文字の base64url で、その SHA-256 が `hash` と等しい |
| TC-SI-L02 | ADM-3 | 2回目を呼ぶと `id` が1つ大きい行が足され、値もハッシュも1回目と違う。1回目の行は残る |
| TC-SI-L03 | ADM-3 | 呼ぶ前後で、予約済・利用中の予約の行（状態・時刻）が変わらない（自動の変化の対象にならない予約で確かめる） |
| TC-SI-L04 | ADM-3 | 呼んだ管理者の Cookie でも、ほかの管理者の Cookie でも、その後の `GET /api/admin/me` が通る。応答に同じ値の `Set-Cookie` が付く |
| TC-SI-L05 | ADM-3 | 古い版で始めた証明が止まること（`AUTH_REVOKED`）は、利用の開始の機能のテスト（cases/session.md#ledger-cases）で確かめる |
| TC-SI-L06 | ADM-2 | Cookie がないと `AUTH_REQUIRED`、解いた証明では `AUTH_REVOKED` で、`shared_infos`・`events` に行が増えない |
| TC-SI-L07 | API | `Origin` がないと `AUTH_ORIGIN`。本文が壊れていて証明もないと `AUTH_REQUIRED`（認証が先）。証明が有効で本文が壊れていると `INPUT_BODY`。どれも行が増えない |
| TC-SI-L08 | LOG-4 | 成功すると `events` に `kind = 'shared_info_set'`・`actor_admin_id` 付きの行が1つでき、`detail` は `version` だけで、足した行の `id` と等しい。`events` のどの列にも値とハッシュが入っていない |
| TC-SI-L09 | SEC-4 | 処理の途中で例外が起きたとき、`console.error` の出力に値が含まれない（テストで出力を受け取って確かめる）。行も増えない |
| TC-SI-L10 | RSV-21 | 開始時刻＋猶予を過ぎた予約済の予約がある台帳で呼ぶと、無断不使用になる |
| TC-SI-L11 | RSV-23 | 2つ同時に送ると、どちらも成功して2行でき、2つの値は違う。`id` の大きい行のハッシュが、後に処理された応答の値の SHA-256 と等しい |

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| ADM-2 | TC-SI-L06 |
| ADM-3 | TC-SI-L01、TC-SI-L02、TC-SI-L03、TC-SI-L04、TC-SI-L05 |
| RSV-21 | TC-SI-L10 |
| RSV-23 | TC-SI-L11 |
| LOG-4 | TC-SI-L08 |
| SEC-4 | TC-SI-L09 |
