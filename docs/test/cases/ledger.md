# テストケース：台帳の共通の処理

## 位置づけ {#position}

process/ledger.md#processing を確かめるケースを並べる。自動テストは `test/ledger/api.test.js`、`test/ledger/auto.test.js`、`test/lib/body.test.js` にある。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。

## テストケース {#cases}

### 台帳の層 {#ledger-cases}

| ケース ID | 観点 | 確かめること |
|---|---|---|
| TC-LG-L01 | 経路 | ない経路、`{id}` が整数でない経路は `NOT_FOUND_API`（404） |
| TC-LG-L02 | `Origin` | `POST` で `Origin` がない、違うときは `AUTH_ORIGIN`。`GET` と保守用の API は確かめない |
| TC-LG-L03 | 順 | 本文が壊れていて証明もないときは `AUTH_REQUIRED`（認証が先）。保守用の API でも、本文が壊れていて鍵が違えば `AUTH_MAINT_KEY_INVALID`。利用の開始・管理者の認証では `INPUT_BODY` が先。上限を超えた相手には `LIMIT_ATTEMPTS` が先 |
| TC-LG-L04 | 本文 | JSON でない、オブジェクトでない、16 KiB を超えるときは `INPUT_BODY`。知らない項目があっても受け付ける |
| TC-LG-L05 | ヘッダ | 成功でも断るときでも `Cache-Control: no-store` が付く |
| TC-LG-L06 | 例外 | 処理の途中で例外が起きると 500 と `{ "ok": false }` を返し、表に何も書かれていない |
| TC-LG-L07 | 時計 | 1つの要求で `clock()` が1回だけ呼ばれる |
| TC-LG-L08 | 失敗の記録の上限（LOG-4, LOG-5） | `auth_failures` に行を足して番号が 10,001 になると番号 1 の行が消え、10,000 のときは消えない。ほかの表の行は変わらない（tables.md#auth-failures） |
| TC-LG-L09 | 自動の変化 | 猶予を過ぎた予約済は `no_show`、終了時刻を過ぎた利用中は `finished` になり、`start_at`・`end_at` は変わらない。`released_at` はルール上の時刻（記録の `at` と同じ値）。記録は `actor_kind = 'auto'`・`at` はルール上の時刻・`detail` は `from`・`to` だけ。同じ時刻の変化は予約の番号の順に書かれる。後で断られた要求でも残る（RSV-21, RSV-22） |

テスト名は関係する要件の ID で始める。要件の ID がない仕組みのテストは `API` で始める（cases/tables.md#ledger-cases の `SCHEMA` と同じ扱い）。

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| USR-1 | TC-LG-L01、TC-LG-L02、TC-LG-L03、TC-LG-L04、TC-LG-L05、TC-LG-L06、TC-LG-L07、TC-LG-L09 |
| RSV-24 | TC-LG-L01、TC-LG-L02、TC-LG-L03、TC-LG-L04、TC-LG-L05、TC-LG-L06、TC-LG-L07、TC-LG-L09 |
| RSV-27 | TC-LG-L01、TC-LG-L02、TC-LG-L03、TC-LG-L04、TC-LG-L05、TC-LG-L06、TC-LG-L07、TC-LG-L09 |
| LOG-4 | TC-LG-L08 |
| LOG-5 | TC-LG-L08 |
