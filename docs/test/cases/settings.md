# テストケース：数値の変更

## 位置づけ {#position}

process/settings.md#processing の処理を確かめるケースを並べる。読み方と、どの層で確かめるかは design-spec.md#how-to-read にある。自動テストは `test/lib/validate.test.js`、`test/rules/settings.test.js`、`test/ledger/settings.test.js` にある。

## テストケース {#cases}

### 部品とルールの層 {#rule-cases}

process/settings.md#change-rules のケース。

| ケース ID | 対応要件 | 受け付ける | 断る |
|---|---|---|---|
| TC-ST-R01 | RSV-25（`validateSettingValue`、部品の層） | 1、3、`Number.MAX_SAFE_INTEGER`（`max_count`）、`Math.floor(Number.MAX_SAFE_INTEGER / 60000)`（分の2つ）、`Math.floor(Number.MAX_SAFE_INTEGER / 86400000)`（`released_days`） | 0、−1、1.5、`NaN`、`Infinity`、`Number.MAX_SAFE_INTEGER + 1`（`max_count`）、`Math.floor(Number.MAX_SAFE_INTEGER / 60000) + 1`（分の2つ）、`Math.floor(Number.MAX_SAFE_INTEGER / 86400000) + 1`（`released_days`）。どれも `INPUT_SETTING_VALUE` |
| TC-ST-R02 | RSV-25（`currentSettings`） | 初期データの4行だけなら 3・15・1440・7。変更の行があれば、`nowMin` の時点の値 | ― |
| TC-ST-R03 | RSV-25（`decideSettingChange`） | 違う値は `change` で `before` は今の値。同じ値は `unchanged` | ―（断らない） |
| TC-ST-R04 | RSV-26（`decideSettingChange`） | `effective_at` がちょうど `nowMin` の行があれば、その値を `before` にする。同じ `effective_at` の行が2つなら、番号の大きい行の値 | ― |

### 台帳の層 {#ledger-cases}

時計は例として 10:00:30（`nowMin` = 10:00）。

| ケース ID | 対応要件 | 確かめること |
|---|---|---|
| TC-ST-L01 | RSV-25 | 初期データだけなら GET が `{ max_count: 3, grace_minutes: 15, max_length_minutes: 1440, released_days: 7 }`。`max_count` を 5 にすると、応答と次の GET が 5 で、`settings` に `effective_at` が 10:00 の行が1行足される |
| TC-ST-L02 | RSV-25, LOG-4 | 変更の記録が1行で、`actor_kind = 'admin'`、`actor_admin_id` が操作した管理者、`at` が秒を切り捨てていない時刻、`detail` が `{"key":"max_count","before":3,"after":5,"effective_at":10:00 のミリ秒}`。番号の列はすべて `NULL` |
| TC-ST-L03 | RSV-25 | 今と同じ値への変更は成功し、`settings` と `events` が変わらない |
| TC-ST-L04 | RSV-25 | 3件を確保している利用者がいるとき `max_count` を 1 にしても、3件とも予約済のまま残る。その利用者の新しい確保は `RULE_COUNT`、1件も持たない利用者は1件確保できて2件目が `RULE_COUNT` |
| TC-ST-L05 | RSV-25 | 120分の予約済があるとき `max_length_minutes` を 60 にしても残り、開始時刻ちょうどに利用開始できる。新しい確保は61分で `RULE_LENGTH`、60分は成功 |
| TC-ST-L06 | RSV-26 | 猶予 15分のとき、開始 9:58 の予約済があり、10:00 に猶予を 5分にしても、10:03 では予約済のまま、10:12 でも予約済、10:13 で無断不使用（猶予は開始時刻の時点の 15分。記録は自動・10:13） |
| TC-ST-L07 | RSV-26 | 10:00 に猶予を 5分にすると、開始 10:00 ちょうどの予約済は 10:05 で無断不使用（記録は自動・10:05）。開始 10:01 の予約済は 10:06 で無断不使用 |
| TC-ST-L08 | RSV-22 | 開始 9:45 の予約済（猶予 15分）は、10:00 の数値の変更の前に無断不使用になる（記録は自動・10:00 で、`setting_changed` より番号が小さい） |
| TC-ST-L09 | RSV-26 | 同じ分に 15 → 5 → 20 と変えると、`settings` に `effective_at` が 10:00 の行が2つ足され、GET が 20。開始 10:00 の予約済の猶予は 20分。記録は2行で、2行目の `before` が 5 |
| TC-ST-L10 | RSV-25 | `value` が 0・−1・1.5・`Number.MAX_SAFE_INTEGER + 1` なら `INPUT_SETTING_VALUE`（400）。`grace_minutes` に `Math.floor(Number.MAX_SAFE_INTEGER / 60000) + 1`、`released_days` に `Math.floor(Number.MAX_SAFE_INTEGER / 86400000) + 1` も `INPUT_SETTING_VALUE`。どれも `settings`・`events` が変わらず、自動の変化も反映されない |
| TC-ST-L11 | RSV-25, VIW-6 | `released_days` を 3 にすると、応答と次の GET が 3 で、`settings` に `effective_at` が 10:00 の行が1行足され、記録の `detail` が `{"key":"released_days","before":7,"after":3,…}`。予約の表は変わらず、次の `POST /api/my/reservations` の `released_days` が 3 |
| TC-ST-L12 | API | `key` がない・`"max"` などの知らない名前・数値、`value` がない・`"3"`・`null` なら `INPUT_BODY`。`Origin` がないと `AUTH_ORIGIN`。GET は `Origin` を確かめない |
| TC-ST-L13 | ADM-1 | 2つの API とも、利用者の Cookie だけでは `AUTH_REQUIRED`。管理者の証明を解いた後は `AUTH_REVOKED` |
| TC-ST-L14 | RSV-23 | 2人の管理者が同じ数値を同時に変えると、両方とも成功し、`settings` に2行、`events` に2行。後の記録の `before` が先の値 |
| TC-ST-L15 | RSV-21 | GET でも、反映した自動の変化が残る |

## トレーサビリティ {#traceability}

| 要件 ID | 対応ケース ID |
|---|---|
| ADM-1 | TC-ST-L13 |
| RSV-21 | TC-ST-L15 |
| RSV-22 | TC-ST-L08 |
| RSV-23 | TC-ST-L14 |
| RSV-25 | TC-ST-R01、TC-ST-R02、TC-ST-R03、TC-ST-L01、TC-ST-L02、TC-ST-L03、TC-ST-L04、TC-ST-L05、TC-ST-L10、TC-ST-L11 |
| RSV-26 | TC-ST-R04、TC-ST-L06、TC-ST-L07、TC-ST-L09 |
| VIW-6 | TC-ST-L11 |
| LOG-4 | TC-ST-L02 |
