# テストケース：管理者の認証

## 位置づけ {#position}

process/admin-auth.md#processing の処理を確かめるケースを並べる。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。自動テストは `test/ledger/admin-auth.test.js` にある。

## テストケース {#cases}

### 台帳の層 {#ledger-cases}

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-AA-L01 | ADM-2 | 保守用の API で作った管理者の ID とパスワードで認証すると、`admin_sessions` に1行でき（版は管理者の現在の版）、`Set-Cookie` に `__Host-dxp_admin`・`HttpOnly`・`Secure`・`SameSite=Strict`・`Path=/`・`Max-Age=34560000` が付く。その Cookie で `GET /api/admin/me` が通り、`data` が管理者の値になる |
| TC-AA-L02 | ADM-2 | `TANAKA` や全角の `ＴＡＮＡＫＡ` で認証しても通る。パスワードは大文字・小文字を区別する |
| TC-AA-L03 | ADM-2 | ID がない、形式に合わない、削除した管理者（正しいパスワードでも）、パスワードが違う、パスワードが14文字や空白入り、のどれも `AUTH_ADMIN_FAILED`（401）で、応答の本文が同じ |
| TC-AA-L04 | ADM-2 | ID がないときも、ある ID と同じく PBKDF2 が1回呼ばれる（テストで計算の関数を差し替えて数える）。`INPUT_BODY`・`LIMIT_ATTEMPTS`・`AUTH_ORIGIN` では呼ばれない |
| TC-AA-L05 | ADM-2 | `logout` の後、同じ Cookie の値で `me` を呼ぶと `AUTH_REVOKED`。応答に `Max-Age=0` の `Set-Cookie` が付く。同じ管理者のほかの証明は止まらない |
| TC-AA-L06 | ADM-2 | 保守用の API でパスワードを設定し直すと、その管理者のすべての証明が `AUTH_REVOKED` になる。`deleted_at` をテストが入れても同じ。ほかの管理者の証明は止まらない |
| TC-AA-L07 | ADM-2 | Cookie がない、形が違う（42文字など）、表にない値は `AUTH_REQUIRED` |
| TC-AA-L08 | ADM-2 | 共3 を通った管理者の API の応答には、同じ値の `Set-Cookie` が付く（`logout` の成功と自分自身の削除の成功を除く。cases/admins.md#ledger-cases）。共3 で断る応答には付かない |
| TC-AA-L09 | SEC-3 | 失敗すると `auth_failures` の `entry = 'admin_login'` の行が1増え、ID がないなら `unknown_id_failures`、パスワードが違えば `wrong_password_failures` が増える。`last_login_id` はそろえた ID、形式に合わなければ `'(invalid)'` |
| TC-AA-L10 | SEC-3 | 10回失敗した後は、正しい ID とパスワードでも `LIMIT_ATTEMPTS`（429）で、行が変わらない。別の IP は止まらない。次の10分の区切りでは通る。成功しても失敗の数は戻らない |
| TC-AA-L11 | SEC-3 | 上限を超えた相手には、本文が壊れていても `LIMIT_ATTEMPTS`（上限が先）。上限の前なら、本文が壊れていると `INPUT_BODY` で、失敗は増えない |
| TC-AA-L12 | SEC-3 | `logout` で `Origin` がないと `AUTH_ORIGIN`。`login` も同じ。`me`（`GET`）は確かめない |
| TC-AA-L13 | RSV-23 | 9回失敗した相手から認証を2つ同時に送ると、1つ目の失敗で上限に達し、2つ目は `LIMIT_ATTEMPTS` になる（包んでいるので割り込まない） |
| TC-AA-L14 | LOG-4 | 成功すると `admin_login`、`logout` で `admin_logout` が `actor_admin_id` 付きで1行でき、`detail` は `ip` だけ。`events`・`auth_failures` のどの列にも、パスワード・証明の値・そのハッシュが入っていない |
| TC-AA-L15 | RSV-21 | 開始時刻＋猶予を過ぎた予約済の予約がある台帳で、認証の成功や `me` を呼ぶと無断不使用になる。認証の失敗では変わらない |

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| ADM-2 | TC-AA-L01、TC-AA-L02、TC-AA-L03、TC-AA-L04、TC-AA-L05、TC-AA-L06、TC-AA-L07、TC-AA-L08 |
| RSV-21 | TC-AA-L15 |
| RSV-23 | TC-AA-L13 |
| LOG-4 | TC-AA-L14 |
| SEC-3 | TC-AA-L09、TC-AA-L10、TC-AA-L11、TC-AA-L12 |
