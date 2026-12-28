# テスト設計仕様

## 位置づけ {#position}

要件と設計から、確かめる条件を導き、どう網羅するかを決める。具体的な値と期待する結果は `docs/test/cases/` のケースに書き、ここには書かない。

## テスト条件 {#conditions}

| 条件 ID | 確かめる条件 | 対応要件 | 技法 | ケース |
|---|---|---|---|---|
| TCD-01 | 時刻の形式を受け付けるか断り、日本時間と秒の切り捨てを正しく換算する | TIM-1〜TIM-4、TIM-6 | 同値分割、境界値 | TC-RU-T01〜TC-RU-T04 |
| TCD-02 | 自動の変化が、起きる時刻に、決まった順で起きる | RSV-13、RSV-16、RSV-19、RSV-21、RSV-22、RSV-26 | 境界値、状態遷移 | TC-RU-R01〜TC-RU-R04 |
| TCD-03 | 経路、`Origin`、認証、本文を決まった順に確かめ、例外のときに何も書かない | RSV-27、USR-1、RSV-24 | デシジョンテーブル | TC-LG-L01〜TC-LG-L09 |
| TCD-04 | 理由のコードと HTTP の状態コードが対応する | RSV-27 | 同値分割 | TC-EC-L01〜TC-EC-L03 |
| TCD-05 | 確保を、重なり、件数、長さ、過去の時刻で断る | RSV-2〜RSV-6、TIM-6、TIM-7 | 境界値、デシジョンテーブル | TC-RV-R01〜TC-RV-R08、TC-RV-L01〜TC-RV-L19 |
| TCD-06 | 時間帯の変更を、予約済と利用中で違う条件で受け付ける | RSV-9〜RSV-12 | 境界値、状態遷移 | TC-RC-R01〜TC-RC-R11、TC-RC-L01〜TC-RC-L20 |
| TCD-07 | 利用開始と利用終了を、本人と状態と時刻で受け付けるか断る | RSV-14〜RSV-16、RSV-18、RSV-19 | 状態遷移、境界値 | TC-BF-R01〜TC-BF-R12、TC-BF-L01〜TC-BF-L20 |
| TCD-08 | 予約なしの利用を、空いている機器だけで受け付ける | RSV-17、RSV-20 | 境界値、状態遷移 | TC-WK-R01〜TC-WK-R07、TC-WK-L01〜TC-WK-L14 |
| TCD-09 | 自分の予約だけを一覧に出し、予約済のものだけを取り消せる | RSV-7、RSV-8、VIW-6、VIW-7 | 状態遷移、境界値 | TC-MY-R01〜TC-MY-R06、TC-MY-L01〜TC-MY-L21 |
| TCD-10 | 予約状況と空きの一覧に、日と状態の決まりどおりに出る | VIW-1、VIW-2、VIW-4、RSV-20 | 境界値、同値分割 | TC-AV-R01〜TC-AV-R08、TC-DV-L01〜TC-DV-L22、TC-RV-L01〜TC-RV-L19 |
| TCD-11 | 管理者による取消と終了を、状態ごとに受け付けるか断る | MNG-3、TIM-4、TIM-7 | 状態遷移 | TC-AR-R01〜TC-AR-R04、TC-AR-L01〜TC-AR-L18 |
| TCD-12 | 機器を追加、名前の変更、削除し、名前の重なりと利用中の機器の削除を断る | MNG-1、MNG-2、LOG-2 | 同値分割、状態遷移 | TC-DV-R01〜TC-DV-R04、TC-DV-L01〜TC-DV-L22 |
| TCD-13 | 数値の変更が、変えた後だけに当てはまる | RSV-25、RSV-26 | 境界値 | TC-ST-R01〜TC-ST-R04、TC-ST-L01〜TC-ST-L15 |
| TCD-14 | 登録、ログイン、変更、自己紹介の入力を検証し、本人の分だけを変える | USR-3〜USR-7、USR-11 | 同値分割、境界値 | TC-UR-R01〜TC-UR-R11、TC-UR-L01〜TC-UR-L35 |
| TCD-15 | 証明の有効と無効、試行の上限を判定する | USR-2、ADM-2、ADM-3、SEC-3 | デシジョンテーブル、境界値 | TC-CR-R01〜TC-CR-R09 |
| TCD-16 | 利用を始め、共有された情報が変わると止まる | USR-2、ADM-3、SEC-3、SEC-4 | 状態遷移 | TC-SE-L01〜TC-SE-L16、TC-SI-L01〜TC-SI-L11 |
| TCD-17 | 管理者が認証し、認証を解き、失敗が続くと止まる | ADM-2、SEC-3、LOG-4 | 状態遷移、境界値 | TC-AA-L01〜TC-AA-L15 |
| TCD-18 | 管理者を作成、設定し直し、削除し、最後の1人の削除を断る | ADM-2、LOG-2、LOG-4 | 状態遷移、同値分割 | TC-AD-R01〜TC-AD-R07、TC-AD-L01〜TC-AD-L17 |
| TCD-19 | 保守用の API が、鍵が正しいときだけ動く | ADM-2、SEC-3 | デシジョンテーブル | TC-MT-L01〜TC-MT-L12 |
| TCD-20 | 表の版を適用しても、前からある行が残る | LOG-5、NFR-4 | 状態遷移 | TC-TB-L01〜TC-TB-L07 |
| TCD-21 | 画面が結果と断った理由を出し、決まった画面に移る | USR-2〜USR-11、RSV-2〜RSV-20、MNG-1〜MNG-4、VIW-1〜VIW-7、SEC-1 | 操作の流れに沿った確認 | TC-MN-A01〜TC-MN-M06（cases/manual.md#cases） |
| TCD-22 | 対応環境のすべてで、全機能が使える | NFR-1 | 環境ごとの繰り返し | TC-MN-N01〜TC-MN-N04 |
| TCD-23 | 操作の結果が、決められた時間のうちに出る | NFR-2、OPN-1 | 反復測定 | TC-MN-P01〜TC-MN-P03 |

## 網羅方針 {#coverage-policy}

- 要件の ID ごとに、受け付ける場合と断る場合をそれぞれ1件以上持つ。断る理由が複数あるときは、理由のコードごとに1件以上持つ。
- 時刻と長さの比較は、ちょうどの値と、その前後の1分を確かめる（TIM-2、TIM-3）。
- 予約の状態は、7つの状態のそれぞれについて、操作を受け付けるか断るかを確かめる（data-model.md#state-transitions）。
- 2つ以上のルールに反する入力で、先に確かめるルールのコードが返ることを、操作ごとに確かめる（process/rules.md#check-order）。
- 同時の操作は、要求を待たずに続けて送り、通るのが一方だけであることを、守る条件ごとに確かめる（RSV-23）。
- コードの行や分岐の網羅率は測らない。目標にすると、要件に関係しないテストが増えるためである。

## ケースの読み方 {#how-to-read}

ケースの ID は `TC-（文書の略号）-（層）（連番）` とする。層は、`R` がルールと部品、`T` が時刻の部品、`L` が台帳である。手で確かめるケースは、段ごとに `A` から `P` の文字を付ける。

| 表の列 | 読み方 |
|---|---|
| 受け付ける | 入力と、そのとき返る値。何も書かれていなければ `{ ok: true }` が返る |
| 断る | 入力と、返る理由のコード |
| 確かめること | 台帳に送る要求と、応答、その後の表の中身 |
| 操作、期待する結果 | 画面での操作と、見えるもの |

- 自動テストのケースの事前条件は、空の台帳に、ケースに書かれた行だけを入れた状態である。時刻は、表の前に書いた値を時計に入れる。
- ルールと部品の層は関数を直接呼び、台帳の層は `handle(request, clock)` を呼ぶ（strategy.md#test-clock）。
- テストの名前は要件の ID で始める（strategy.md#test-names）。ケースの ID は文書の中でケースを指すためのもので、テストの名前には入れない。

## トレーサビリティ {#traceability}

| テスト条件 | 対応 設計 |
|---|---|
| TCD-01、TCD-02 | process/rules.md#processing |
| TCD-03、TCD-04 | process/ledger.md#processing、process/error-codes.md#processing |
| TCD-05〜TCD-09 | process/reservations.md#processing、process/reservation-change.md#processing、process/reservation-begin-finish.md#processing、process/walk-ins.md#processing、process/my-reservations.md#processing |
| TCD-10 | process/availability.md#processing |
| TCD-11〜TCD-14 | process/admin-reservations.md#processing、process/devices.md#processing、process/settings.md#processing、process/users.md#processing |
| TCD-15〜TCD-19 | process/credentials.md#processing、process/session.md#processing、process/shared-info.md#processing、process/admin-auth.md#processing、process/admins.md#processing、process/maint.md#processing |
| TCD-20 | tables.md#migrations |
| TCD-21 | process/screens.md#processing、process/screens-user.md#processing、process/screens-admin.md#processing、process/screen-messages.md#processing |
| TCD-22、TCD-23 | nonfunctional.md#system-environment、nonfunctional.md#performance |
