# テストケース：理由のコード

## 位置づけ {#position}

process/error-codes.md#processing を確かめるケースを並べる。共通のコードを返す場面のケースは cases/ledger.md#ledger-cases にある。自動テストは、コードを返すそれぞれの機能のテストの中にある。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。

## テストケース {#cases}

### コードと応答 {#code-cases}

| ケース ID | 観点 | 確かめること |
|---|---|---|
| TC-EC-L01 | 頭と HTTP | 応答の HTTP が、コードの頭から決まる値と一致する（台帳の層で、代表的なコードごとに） |
| TC-EC-L02 | 断る理由 | ルールのテストは `code` の文字列を確かめる（文は確かめない） |
| TC-EC-L03 | 例外 | 例外のときは 500 で `{ "ok": false }` だけを返し、`error` を含まない |

共通のコードを返す場面のテストは cases/ledger.md#ledger-cases に書く。

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| RSV-27 | TC-EC-L01、TC-EC-L02、TC-EC-L03 |
