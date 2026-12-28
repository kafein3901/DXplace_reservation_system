# テストケース：保守用の API

## 位置づけ {#position}

process/maint.md#processing の処理を確かめるケースを並べる。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。自動テストは `test/ledger/maint.test.js` にある。

## テストケース {#cases}

### 台帳の層 {#ledger-cases}

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-MT-L01 | ADM-2 | 作成すると `admins` に1行でき（版 1、反復回数 100,000、ID はそろえた値、名前は前後の空白を除いた値）、応答の `data` がその値になる。設定し直すと版が1増え、ハッシュとソルトが変わる |
| TC-MT-L02 | ADM-2 | 設定し直すと、その管理者の前の版の証明（`admin_sessions` にテストが直接入れた行）で管理者の API を呼ぶと `AUTH_REVOKED` になる。ほかの管理者の証明は止まらない（管理者の認証の機能ができてから、その機能のテストに含めてもよい） |
| TC-MT-L03 | ADM-2 | `Tanaka` で作った後に `tanaka` や `ＴＡＮＡＫＡ` で作ると `RULE_ADMIN_ID_DUPLICATE`。削除した管理者の ID でも同じ（`deleted_at` をテストが入れる） |
| TC-MT-L04 | ADM-2 | ない番号、削除した管理者の番号への設定し直しは `NOT_FOUND_ADMIN`。`{id}` が `0`・`01`・`abc` なら `NOT_FOUND_API` |
| TC-MT-L05 | ADM-2 | `MAINT_KEY` がない、42文字のときは `AUTH_MAINT_DISABLED` で、`auth_failures` に行が増えない |
| TC-MT-L06 | SEC-3 | 鍵が違う、ヘッダがない、`Bearer` の形でないときは `AUTH_MAINT_KEY_INVALID` で、失敗が1増える。5回失敗した後は、正しい鍵でも `LIMIT_ATTEMPTS`。別の IP（IPv6 は別の /64）は止まらない。次の10分の区切りでは通る。上限後の試行で失敗の行が変わらない |
| TC-MT-L07 | SEC-3 | 鍵が通った後の誤り（`INPUT_*`、`NOT_FOUND_ADMIN`、`RULE_ADMIN_ID_DUPLICATE`）では失敗が増えない |
| TC-MT-L08 | SEC-3 | 本文が壊れていて鍵も違うときは `AUTH_MAINT_KEY_INVALID`（鍵が先）。`Origin` がなくても、違っても断らない |
| TC-MT-L09 | RSV-23 | 同じ ID の作成を2つ同時に送ると、片方が成功し、もう片方が `RULE_ADMIN_ID_DUPLICATE` |
| TC-MT-L10 | LOG-4 | 成功すると `events` に `actor_kind = 'maint'` の行が1つでき、`detail` に `login_id`・`display_name` だけがある。`events`・`auth_failures` のどの列にも、パスワード・鍵の値が入っていない |
| TC-MT-L11 | API | 先頭に BOM の付いた UTF-8 の本文を読める。断る要求では `admins`・`events` に何も書かれていない |
| TC-MT-L12 | API | PBKDF2 は、断る要求では呼ばれない（テストで計算の関数を差し替えて数える） |

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| ADM-2 | TC-MT-L01、TC-MT-L02、TC-MT-L03、TC-MT-L04、TC-MT-L05 |
| RSV-23 | TC-MT-L09 |
| LOG-4 | TC-MT-L10 |
| SEC-3 | TC-MT-L06、TC-MT-L07、TC-MT-L08 |
