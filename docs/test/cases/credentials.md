# テストケース：認証の部品と証明

## 位置づけ {#position}

process/credentials.md#processing の部品と判定の関数を確かめるケースを並べる。入口ごとのケースは cases/session.md#cases、cases/admin-auth.md#cases、cases/maint.md#cases にある。自動テストは `test/rules/auth.test.js`、`test/lib/client.test.js`、`test/lib/cookie.test.js`、`test/lib/hash.test.js` にある。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。

## テストケース {#cases}

### 部品とルールの層 {#rule-cases}

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-CR-R01 | SEC-3（`checkAttemptLimit`） | `null`、`failures` が上限 − 1 | `failures` が上限ちょうど（`LIMIT_ATTEMPTS`） |
| TC-CR-R02 | ADM-2（`checkAdminLogin`） | 削除していない管理者でパスワードが等しい | `null`（`unknown_id`）、削除した管理者（パスワードが等しくても `unknown_id`）、パスワードが違う（`wrong_password`）。どれも `code` は `AUTH_ADMIN_FAILED` |
| TC-CR-R03 | ADM-2（`checkAdminSession`） | 解いていない・削除されていない・版が同じ | `null`（`AUTH_REQUIRED`）、`ended_at` がある、管理者が削除されている、版が違う（どれも `AUTH_REVOKED`） |
| TC-CR-R04 | USR-2（`checkSharedInfo`） | 行があり `matches` が真 | `null`（`AUTH_SHARED_INFO_UNSET`、`failure` なし）、`matches` が偽（`AUTH_SHARED_INFO_WRONG`、`failure: 'wrong'`）。`null` で `matches` も偽なら `UNSET` |
| TC-CR-R05 | ADM-3（`checkUserSession`） | `shared_info_id` が `currentVersion` と同じ | `null`（`AUTH_REQUIRED`）、版が小さい（`AUTH_REVOKED`）。`session` があり `currentVersion` が `null` なら例外 |
| TC-CR-R06 | USR-2（`userCookie`） | 値と属性が上のとおり。`readCookie(…, '__Host-dxp_user')` で、管理者の Cookie と並んでいても利用者の値だけを取り出せる | ― |
| TC-CR-R07 | SEC-3（`windowStart`） | 10:09:59.999 と 10:00 が同じ区切り、10:10 は次の区切り（TIM-2 と同じく始まりを含む） | ― |
| TC-CR-R08 | ADM-2（`readCookie`・`isTokenFormat`） | ほかの Cookie と並んでいても取り出せる。43文字の base64url | 42文字・44文字、`=` や `+` を含む値、ヘッダがない |
| TC-CR-R09 | ADM-3（`newToken`） | `value` が43文字で `isTokenFormat` を通る。`hash` が `value` の SHA-256（32バイト）と等しい。2回呼ぶと違う値になる | ― |

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| USR-2 | TC-CR-R04、TC-CR-R06 |
| ADM-2 | TC-CR-R02、TC-CR-R03、TC-CR-R08 |
| ADM-3 | TC-CR-R05、TC-CR-R09 |
| SEC-3 | TC-CR-R01、TC-CR-R07 |
