# テストケース：利用の開始

## 位置づけ {#position}

process/session.md#processing の処理を確かめるケースを並べる。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。自動テストは `test/ledger/session.test.js` にある。

## テストケース {#cases}

### 台帳の層 {#ledger-cases}

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-SE-L01 | USR-2 | 共有された情報の設定（process/shared-info.md#set）で返った値で `POST /api/session` を呼ぶと、`user_sessions` に1行でき（`shared_info_id` は現在の版）、`Set-Cookie` に `__Host-dxp_user`・`HttpOnly`・`Secure`・`SameSite=Strict`・`Path=/`・`Max-Age=34560000` が付く。その Cookie で `GET /api/session` が `active: true` |
| TC-SE-L02 | USR-2 | 有効な Cookie を持ったまま、同じ値・違う値・形の違う値・壊れた本文で `POST` しても成功し、行が増えず、失敗も増えない。`Set-Cookie` は受け取った値と同じ |
| TC-SE-L03 | USR-2 | 共有された情報が未設定の台帳では `AUTH_SHARED_INFO_UNSET`（401）で、`auth_failures` に行ができない |
| TC-SE-L04 | ADM-3 | 共有された情報を設定し直すと、前の版で始めた証明で `GET /api/session` が `active: false, reason: AUTH_REVOKED` になり、利用者の API が `AUTH_REVOKED` になる（利用者の API は、登録・ログインの機能ができてから、それらで確かめる。この段では `GET /api/session` と、`checkUserSession` のルールの層のテストで確かめる）。応答に `Set-Cookie` が付かない |
| TC-SE-L05 | ADM-3 | 設定し直した後、前の値で `POST` すると `AUTH_SHARED_INFO_WRONG`、新しい値なら成功して新しい行ができ、前の行は残る。管理者の証明は止まらない（`GET /api/admin/me` が通る） |
| TC-SE-L06 | USR-2 | Cookie がない、形が違う（42文字など）、表にない値は、`GET /api/session` で `active: false, reason: AUTH_REQUIRED`、利用者の API で `AUTH_REQUIRED` |
| TC-SE-L07 | USR-2 | 共3 を通った利用者の API の応答には、同じ値の `Set-Cookie` が付く。共3 で断る応答には付かない |
| TC-SE-L08 | ADM-1 | 利用者の API は管理者の Cookie だけでは `AUTH_REQUIRED`。管理者の API は利用者の Cookie だけでは `AUTH_REQUIRED` |
| TC-SE-L09 | SEC-3 | 値が違う、形の違う `k` は `AUTH_SHARED_INFO_WRONG` で、`entry = 'shared_info'` の行の `failures` が1増える。`INPUT_BODY`（本文が壊れている、`k` がない、文字列でない）・`AUTH_ORIGIN`・`AUTH_SHARED_INFO_UNSET` では増えない |
| TC-SE-L10 | SEC-3 | 200回失敗した後は、正しい値でも `LIMIT_ATTEMPTS`（429）で、行が変わらない。本文が壊れていても `LIMIT_ATTEMPTS`（上限が先）。別の IP（IPv6 は別の /64）は止まらない。次の10分の区切りでは通る |
| TC-SE-L11 | SEC-3 | 上限に達した相手からでも、有効な証明を持つ端末の `POST` は成功する |
| TC-SE-L12 | RSV-23 | 199回失敗した相手から違う値を2つ同時に送ると、1つ目の失敗で上限に達し、2つ目は `LIMIT_ATTEMPTS` になる |
| TC-SE-L13 | SEC-4 | `POST /api/session` の処理の途中で例外が起きたとき、`console.error` の出力に送られた値が含まれない。行も増えない |
| TC-SE-L14 | LOG-4 | 成功しても `events` に行ができない。`auth_failures`・`user_sessions`・`events` のどの列にも、共有された情報の値・証明の値が入っていない（`user_sessions.token_hash` は証明の値の SHA-256） |
| TC-SE-L15 | RSV-21 | 開始時刻＋猶予を過ぎた予約済の予約がある台帳で、利用の開始の成功、有効な証明での `POST`、`active: true` の `GET` を呼ぶと無断不使用になる。失敗と `active: false` では変わらない |
| TC-SE-L16 | VIW-5, TIM-1 | 時計が 10:00:30.123 のとき、利用の開始の成功・有効な証明での `POST`・`active: true` の `GET`・`active: false` の `GET` の `data` の `now_ms` が、その値そのもの（切り捨てない数値）。断る `POST`（`AUTH_SHARED_INFO_WRONG` など）の本文には `data` がない |

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| USR-2 | TC-SE-L01、TC-SE-L02、TC-SE-L03、TC-SE-L06、TC-SE-L07 |
| ADM-1 | TC-SE-L08 |
| ADM-3 | TC-SE-L04、TC-SE-L05 |
| TIM-1 | TC-SE-L16 |
| RSV-21 | TC-SE-L15 |
| RSV-23 | TC-SE-L12 |
| VIW-5 | TC-SE-L16 |
| LOG-4 | TC-SE-L14 |
| SEC-3 | TC-SE-L09、TC-SE-L10、TC-SE-L11 |
| SEC-4 | TC-SE-L13 |
