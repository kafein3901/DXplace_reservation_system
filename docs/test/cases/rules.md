# テストケース：ルールの判定の共通の決まり

## 位置づけ {#position}

process/rules.md#processing を確かめるケースを並べる。操作ごとのケースは、process/rules.md#rule-docs の表の文書と同じ名前の、`docs/test/cases/` の文書にある。自動テストは `test/rules/transitions.test.js`、`test/rules/settings.test.js`、`test/lib/time.test.js` にある。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。

## テストケース {#cases}

### 時刻の形式と日本時間 {#time-cases}

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-RU-T01 | TIM-3（`parseDateTime`） | `2026-11-20T10:00` が `Date.UTC(2026, 10, 20, 1, 0)` と等しい。`2026-11-20T00:00` が前の日の 15:00 UTC になる。`2028-02-29T23:59`（うるう年）。`9999-12-31T23:59` | `2026-11-20T10:00:00`、`2026-11-20 10:00`、`2026-11-20T10:00+09:00`、`2026-02-30T10:00`、`2027-02-29T10:00`、`2026-11-20T24:00`、`2026-11-20T10:60`、`2026-1-2T3:04`、全角の数字、`0099-01-01T00:00`、空。どれも `INPUT_TIME` |
| TC-RU-T02 | VIW-1（`parseDate`） | `2026-11-20` が `Date.UTC(2026, 10, 19, 15, 0)` と等しい | `null`、`2026-11-31`、`2026-11-20T00:00`、`20261120`、空。どれも `INPUT_DATE` |
| TC-RU-T03 | TIM-1（`formatDateTime`・`formatDate`） | `parseDateTime`・`parseDate` で直した値を戻すと元の文字列になる。UTC の 14:59 と 15:00 で日本時間の日付が変わる。秒のある `ms` を渡しても秒は出ない | ― |
| TC-RU-T04 | TIM-4（`floorMinute`） | 10:00:59.999 → 10:00、10:01:00.000 → 10:01 | ― |

### 自動の変化と数値の履歴 {#rule-cases}

| ケース ID | 対象 | 観点 |
|---|---|---|
| TC-RU-R01 | `settingAt` | 有効になる時刻がちょうど 時刻 の行を使う（RSV-26 の「同じ時刻なら変更後」）。直前の行を使う。同じ時刻の行が2つなら後の行 |
| TC-RU-R02 | `dueTransitions` | 起きる時刻がちょうど `nowMin` なら返す、1分後なら返さない（RSV-22）。猶予が長さより長いときは終了時刻（RSV-16）。猶予は開始時刻の時点の値（RSV-26）。並びは時刻順、同じ時刻なら番号順 |
| TC-RU-R03 | `graceEndAt` | 開始 + 猶予が終了より前なら開始 + 猶予、後なら終了時刻、同じならその時刻（RSV-13, RSV-16）。猶予は開始時刻の時点の値で、開始時刻より後に変えた値は使わない（RSV-26）。予約済の予約について、`dueTransitions` の無断不使用の時刻・`deviceState` の `until`・`deadlineAt` の値が同じになる |
| TC-RU-R04 | 操作ごとの関数 | 2つ以上のルールに反する入力で、process/rules.md#check-order の順で先のコードを返す |

テスト名は要件の ID で始める（strategy.md#test-layers「テストの名前」）。

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| TIM-1 | TC-RU-T03 |
| TIM-3 | TC-RU-T01 |
| TIM-4 | TC-RU-T04 |
| RSV-27 | TC-RU-R01、TC-RU-R02、TC-RU-R03、TC-RU-R04 |
| VIW-1 | TC-RU-T02 |
