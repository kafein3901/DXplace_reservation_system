# テストケース：予約状況と空きの一覧

## 位置づけ {#position}

process/availability.md#processing の処理を確かめるケースを並べる。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。自動テストは `test/rules/view.test.js` にある。

## テストケース {#cases}

### 部品とルールの層 {#rule-cases}

process/availability.md#day-rules のケース。

| ケース ID | 対応要件 | 受け付ける・残す | 断る・残さない |
|---|---|---|---|
| TC-AV-R01 | VIW-1（`checkDeviceActive`） | 削除していない機器 | `null`、削除した機器（`NOT_FOUND_DEVICE`） |
| TC-AV-R02 | VIW-1（`daySlots`、状態） | 予約済・利用中・終了・管理者による終了 | 取消・無断不使用・管理者による取消 |
| TC-AV-R03 | VIW-1（`daySlots`、範囲） | 日の中に収まる。前の日の 23:00〜その日の 1:00（日をまたぐ）。その日の 23:00〜次の日の 1:00。前の日から次の日まで。開始がちょうど日の始まり。長さ0で開始が日の始まりちょうど・23:59 | 終了がちょうど日の始まり（長さが正）。開始がちょうど次の日の始まり。長さ0で開始が次の日の始まり |
| TC-AV-R04 | VIW-1（`daySlots`、並び） | 開始時刻の順。同じ開始時刻なら番号の順 | ― |

process/availability.md#free-devices のケース。

時刻は例として `nowMin` = 10:00、猶予は初期値（15分）とする。

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-AV-R05 | VIW-4（`free`） | 予約がない → `until` は `null`。予約済 [10:30, 11:00) と [12:00, 13:00) → `until` は 10:30。利用中 [9:00, 10:00)（ちょうど `nowMin` に終わる）と予約済 [10:01, 11:00) → `free`、`until` は 10:01。取消・終了などの予約は見ない。次の日の予約だけ → `until` はその開始時刻 |
| TC-AV-R06 | VIW-4（`in_use`） | 利用中 [9:00, 11:00) → `in_use`、`until` は 11:00。予約なしの利用で始めたものも同じ |
| TC-AV-R07 | VIW-4（`reserved`） | 予約済 [9:55, 11:00) → `reserved`、`until` は 10:10。予約済 [10:00, 10:05)（猶予より短い）→ `until` は 10:05。予約済 [10:00, 11:00)（ちょうど `nowMin` に始まる）→ `reserved`、`until` は 10:15。開始時刻の時点で猶予が 5分の履歴なら `until` は 10:05（RSV-26） |
| TC-AV-R08 | RSV-3 | 今の予約が2件ある引数で例外を投げる |

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| RSV-3 | TC-AV-R08 |
| VIW-1 | TC-AV-R01、TC-AV-R02、TC-AV-R03、TC-AV-R04 |
| VIW-4 | TC-AV-R05、TC-AV-R06、TC-AV-R07 |
