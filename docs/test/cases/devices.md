# テストケース：機器

## 位置づけ {#position}

process/devices.md#processing の処理を確かめるケースを並べる。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。自動テストは `test/lib/validate.test.js`、`test/rules/devices.test.js`、`test/ledger/devices.test.js` にある。

## テストケース {#cases}

### 部品とルールの層 {#rule-cases}

process/devices.md#name のケース。

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-DV-R01 | MNG-1（`validateDeviceName`） | 1文字・30文字（前後の空白を除いて）、前後の空白・全角の空白を除いた値を返す、全角の英数字をそのまま返す | 空、空白だけ、31文字、途中・末尾の改行、タブ、U+0000。どれも `INPUT_DEVICE_NAME` |

process/devices.md#create-rename-delete のケース。

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-DV-R02 | MNG-1（`checkDeviceCreate`） | `null` | 行がある（`RULE_DEVICE_NAME_DUPLICATE`） |
| TC-DV-R03 | MNG-1（`checkDeviceRename`） | `sameName` が `null` で名前が違う（`rename`）。`sameName` が自分自身（`unchanged`）。大文字と小文字だけ違う名前（`rename`） | `null`・削除済み（`NOT_FOUND_DEVICE`）、`sameName` が別の機器（`RULE_DEVICE_NAME_DUPLICATE`）。削除済みで `sameName` も別の機器なら `NOT_FOUND_DEVICE`（段 2 が先） |
| TC-DV-R04 | MNG-2（`checkDeviceDelete`） | `active` が空（`cancel` は空）。予約済だけ（`cancel` がその番号の一覧） | `null`・削除済み（`NOT_FOUND_DEVICE`）、予約済と利用中が混ざっている（`RULE_DEVICE_IN_USE`）。削除済みで利用中があっても `NOT_FOUND_DEVICE` |

### 台帳の層 {#ledger-cases}

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-DV-L01 | MNG-1 | 追加すると `devices` に1行でき（名前は前後の空白を除いた値、`deleted_at` は `NULL`）、応答の `data` がその値になる。`GET /api/admin/devices`・`GET /api/devices` に番号の順で出る |
| TC-DV-L02 | TIM-1 | `GET /api/devices` の `now` が、差し替えた時計の時刻の秒を切り捨てた日本時間の `YYYY-MM-DDTHH:mm`（例：UTC 15:00:59 → 翌日の `00:00`） |
| TC-DV-L03 | VIW-4 | 時計 10:00:30 で、予約のない機器は `state: "free"`・`until: null`。10:30 に始まる予約済だけがある機器は `free`・`until` が `…T10:30`。次の日の予約だけがある機器は、`until` がその日の開始時刻 |
| TC-DV-L04 | VIW-4 | 利用中 [9:00, 11:00) の機器は `in_use`・`until` が `…T11:00`。予約済 [9:55, 11:00) の機器は `reserved`・`until` が `…T10:10`（猶予 15分）。予約済 [10:00, 10:05) は `until` が `…T10:05` |
| TC-DV-L05 | VIW-4, RSV-22 | 予約済 [9:45, 11:00) の機器は、10:00 に呼ぶと無断不使用を反映した後なので `free`（次の予約がなければ `until: null`）。終了時刻がちょうど 10:00 の利用中の機器も `free` |
| TC-DV-L06 | VIW-4 | 機器の並びは番号の順。1つの項目が `id`・`name`・`state`・`until` だけで、利用者の番号・名前・学籍番号を含まない。削除した機器は出ない |
| TC-DV-L07 | MNG-1 | 同じ名前（前後の空白だけ違うものを含む）の追加は `RULE_DEVICE_NAME_DUPLICATE`（409）で、行が増えない。大文字と小文字、全角と半角だけが違う名前は追加できる |
| TC-DV-L08 | MNG-1 | 削除した機器と同じ名前は追加できる。名前の変更でも、削除した機器の名前に変えられる |
| TC-DV-L09 | MNG-1 | 名前を変えると行が上書きされ、`device_renamed` の `before`・`after` が前後の名前。ほかの機器の名前への変更は `RULE_DEVICE_NAME_DUPLICATE`。今と同じ名前への変更は成功し、`events` が増えない |
| TC-DV-L10 | MNG-1 | 名前が空白だけ、31文字、改行入りなら `INPUT_DEVICE_NAME`（400）で、表が変わらない |
| TC-DV-L11 | MNG-1 | ない番号、削除した機器の名前の変更・削除は `NOT_FOUND_DEVICE`（404） |
| TC-DV-L12 | MNG-1 | 削除した機器は2つの一覧に出ない。`devices` の行は残り、`name` は削除の時点の名前 |
| TC-DV-L13 | MNG-2 | 予約済の予約が2件ある機器を削除すると、2件とも `admin_cancelled`・`cause = 'device_deleted'`・`released_at` が削除の時刻（秒を切り捨てない）になり、`start_at`・`end_at` は変わらない。ほかの機器の予約は変わらない。終了・取消などの予約は変わらない |
| TC-DV-L14 | MNG-2 | 利用中の予約がある機器の削除は `RULE_DEVICE_IN_USE`（409）で、機器も予約済の予約も変わらず、`events` が増えない（反映した自動の変化の記録を除く） |
| TC-DV-L15 | MNG-2 | 終了時刻がちょうど `nowMin` の利用中の予約は、削除の前に終了になり（記録は自動・終了時刻）、削除できる（RSV-22） |
| TC-DV-L16 | MNG-2 | 開始時刻＋猶予を過ぎた予約済の予約は、削除の前に無断不使用になり、管理者による取消にならない |
| TC-DV-L17 | LOG-3 | 削除の記録は `device_deleted` が1行、取消ごとに `reservation_status`（`from`・`to`・`cause`）が1行で、`device_deleted` の `id` が最も小さい。取消の行に予約・機器・利用者の番号が入っている |
| TC-DV-L18 | LOG-4 | 追加・名前の変更・削除の記録に `actor_kind = 'admin'` と `actor_admin_id` が入り、`at` は秒を切り捨てていない時刻 |
| TC-DV-L19 | RSV-23 | 同じ名前の追加を2つ同時に送ると、1つは成功し、もう1つは `RULE_DEVICE_NAME_DUPLICATE`。行は1つ |
| TC-DV-L20 | ADM-1 | `GET /api/devices` は管理者の Cookie だけでは `AUTH_REQUIRED`。機器の管理者の API は利用者の Cookie だけでは `AUTH_REQUIRED` |
| TC-DV-L21 | API | 追加・名前の変更・削除で `Origin` がないと `AUTH_ORIGIN`。証明が有効で本文が壊れていると `INPUT_BODY`。本文に `name` がない、文字列でないときも `INPUT_BODY`。2つの一覧（`GET`）は `Origin` を確かめない |
| TC-DV-L22 | RSV-21 | 開始時刻＋猶予を過ぎた予約済の予約がある台帳で、2つの一覧、追加の成功、`RULE_DEVICE_NAME_DUPLICATE` で断った追加を呼ぶと無断不使用になる。`INPUT_DEVICE_NAME` で断ったときは変わらない |

テストの予約の行は、予約の操作の API ができるまでは、テストが `runInDurableObject` で表に直接入れる。

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| ADM-1 | TC-DV-L20 |
| TIM-1 | TC-DV-L02 |
| RSV-21 | TC-DV-L22 |
| RSV-22 | TC-DV-L05 |
| RSV-23 | TC-DV-L19 |
| VIW-4 | TC-DV-L03、TC-DV-L04、TC-DV-L05、TC-DV-L06 |
| MNG-1 | TC-DV-R01、TC-DV-R02、TC-DV-R03、TC-DV-L01、TC-DV-L07、TC-DV-L08、TC-DV-L09、TC-DV-L10、TC-DV-L11、TC-DV-L12 |
| MNG-2 | TC-DV-R04、TC-DV-L13、TC-DV-L14、TC-DV-L15、TC-DV-L16 |
| LOG-3 | TC-DV-L17 |
| LOG-4 | TC-DV-L18 |
