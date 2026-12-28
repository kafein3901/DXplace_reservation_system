# テストケース：表の定義

## 位置づけ {#position}

tables.md#tables と tables.md#migrations を確かめるケースを並べる。自動テストは `test/ledger/schema.test.js` にある。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。

## テストケース {#cases}

### 台帳の層 {#ledger-cases}

| ケース ID | 観点 | 確かめること |
|---|---|---|
| TC-TB-L01 | 空の台帳から最新の版まで | すべての表と索引ができ、`settings` に初期値の4行が入り、`schema_migrations` に全部の版（1 と 2）がある |
| TC-TB-L02 | 1つ前の版から最新の版まで | 版 1 だけを適用し、利用者・機器・予約・記録の行をテストが入れた台帳に版 2 を適用すると、前の行が残ったまま版 2 だけが適用される。`users.intro` はすべて `NULL`。`reservations.released_at` は、予約済・利用中なら `NULL`、取消・無断不使用・終了・管理者による取消・管理者による終了なら、その状態へ移った `reservation_status` の行の `at`（自動の変化はルール上の時刻、操作は秒を含む時刻）。記録の行がない終わりの状態の予約は `NULL`。`settings` に `released_days` の行が1行足される |
| TC-TB-L03 | 版 2 の取り消し | 版 2 の SQL の途中で例外が起きる版の一覧（テストが作る）を渡すと、列も索引も行も足されず、`schema_migrations` に版 2 がない |
| TC-TB-L04 | 2回目の起動 | 何も適用しない（行が増えない） |
| TC-TB-L05 | 外部キー | 存在しない機器・利用者の番号で予約を入れると断られる |
| TC-TB-L06 | 索引 | tables.md#indexes の最後の行のとおり |
| TC-TB-L07 | 確保を解かれた時刻（VIW-6） | 版 2 の後、状態を移す6つの経路（tables.md#reservations の `released_at`）のそれぞれで `released_at` が記録の `at` と同じ値になり、利用開始では `NULL` のまま。台帳の層のテスト（cases/my-reservations.md#ledger-cases）で経路ごとに確かめる |

テスト名は、関係する要件の ID か `SCHEMA` で始める（要件の ID がない仕組みのテストのため）。

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| VIW-6 | TC-TB-L07 |
| LOG-5 | TC-TB-L01、TC-TB-L02、TC-TB-L03、TC-TB-L04、TC-TB-L05、TC-TB-L06 |
| NFR-4 | TC-TB-L01、TC-TB-L02、TC-TB-L03、TC-TB-L04、TC-TB-L05、TC-TB-L06 |
