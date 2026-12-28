# ルールの判定の共通の決まり

## 位置づけ {#position}

`src/rules/` と `src/lib/` の関数の形、確かめる順、自動の変化の計算を決める。関数は純粋な関数にし、データと時刻を引数で受け取る（architecture.md#code-layout）。操作ごとの判定は #rule-docs の表にある文書に書く。

## モジュール構造 {#modules}

操作ごとの判定は、`src/rules/` の機能ごとのファイルに置く。共通に使うものは次のとおり。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/rules/transitions.js` | 起きるはずの自動の変化と、猶予の終わりの計算 | `lib/time.js`、`rules/settings.js` |
| `src/rules/settings.js` | ある時刻に有効な数値を引く。数値の変更の判定 | 使わない |
| `src/rules/reservations.js` | 要件ごとの判定と、それを順に呼ぶ操作ごとの判定 | `lib/time.js`、`rules/devices.js`、`rules/settings.js` |
| `src/rules/view.js` | 予約状況、空き、残りの期限、表示する期間の計算 | `lib/time.js`、`rules/reservations.js`、`rules/settings.js`、`rules/transitions.js` |
| `src/rules/devices.js` | 機器があるか、名前が重ならないか、削除できるかの判定 | 使わない |
| `src/lib/time.js` | 日本時間との換算、秒の切り捨て、10分の区切り | 使わない |
| `src/lib/validate.js` | 入力の形式の検証と正規化 | `lib/time.js` |

## 処理仕様 {#processing}

### 関数の形 {#function-shape}

#### 戻り値 {#return-value}

| 結果 | 形 |
|---|---|
| 受け付ける | `{ ok: true, ... }`。ルールで決まる値があれば一緒に返す（下の表） |
| 断る | `{ ok: false, code }`。`code` は理由のコード（process/error-codes.md） |

- ルールに反しても例外は投げない。例外はバグ（想定していないデータ）のときだけに使う。
- 理由：断る経路が戻り値に見えるので、どこで断ったかをコードから追える（RSV-27）。台帳では例外が `transactionSync` を取り消し、`blockConcurrencyWhile` の中では台帳を作り直すので（process/ledger.md#exclusion）、ふつうの断りを例外にしないほうが安全。

ルールで決まる値：

| 操作 | 返す値 | 要件 |
|---|---|---|
| 予約なしの利用 | 開始時刻 = `nowMin` | RSV-17, TIM-4 |
| 利用開始 | 開始時刻（開始時刻より前なら `nowMin`、そうでなければ変えない） | RSV-15, TIM-4 |
| 利用終了（本人・管理者） | 終了時刻 = `nowMin` | RSV-18, MNG-3, TIM-4 |

`api/` は返された値をそのまま store に渡して書き込む。自分で時刻を決めない。

#### `lib/` の入力の検証 {#input-validation}

入力の検証（学籍番号、名前、期生、時刻の形式など）も同じ形にする。正しい入力なら `{ ok: true, value }` を返し、`value` は正規化した値（半角・小文字にした学籍番号、ミリ秒に直した時刻など）とする。断るときは `{ ok: false, code }`（頭は `INPUT_`）。

#### 引数 {#arguments}

- 時刻はすべてミリ秒の整数（process/ledger.md#time-representation）。判定に使う現在時刻は `nowMin`（秒を切り捨てたもの）だけを受け取る。`rules/` は `Date.now()` を呼ばない。
- データは store が返した素のオブジェクト（予約、機器、利用者、数値の履歴）で受け取る。予約は少なくとも次を持つ：番号、機器の番号、利用者の番号、開始時刻、終了時刻、状態、予約なしの利用で始めたか。列の名前と状態の値は tables.md で決める。
- 引数は書き換えない。

### 2段の関数 {#two-steps}

| 段 | 役割 | 例 | テスト |
|---|---|---|---|
| 要件ごとの関数 | 1つのルールだけを判定する | 重なり（RSV-3）、件数（RSV-4）、長さ（RSV-6, RSV-12）、過去の時刻（TIM-6）、最後の1人の管理者（ADM-2） | 要件の ID ごとに、受け付ける場合と断る場合 |
| 操作ごとの関数 | 要件ごとの関数を#check-order の順で呼び、最初に断ったコードを返す。受け付けたら #return-value の値を返す | 確保、予約なしの利用、時間帯の変更、取消、利用開始、利用終了、管理者による取消・終了、機器の追加・名前の変更・削除、管理者の作成・削除 | 確かめる順（複数のルールに反するとき、どのコードを返すか） |

- 対象の存在と、本人の予約かどうかも操作ごとの関数で確かめる。`api/` は store から引いた結果を、見つからなければ `null` のまま渡す。こうして `api/` は判定をしない（architecture.md#code-layout）。
- 本人の予約でないときは、存在しないときと同じコードを返す（external.md#response-format）。

### store と rules の分担 {#store-and-rules}

- store は条件を緩めて多めに返し、正確な判定は rules が行う。例：確保なら、store はその機器の予約済・利用中の全件と、その利用者の予約済・利用中の全件を返し、時間帯の重なりや件数の数え方は rules が決める。
- 理由：判定を SQL と JavaScript の2か所に分けない。SQL の条件に判定を入れると、DB なしのテストで確かめられない（NFR-4）。
- 「多め」が NFR-3 の規模で困るほど大きくなる箇所は、機能ごとの設計で絞り方を書く。絞り方は必ず「rules が受け付けるものを落とさない」条件にする。

#### 数値の履歴 {#setting-history}

`settingAt(履歴, 項目, 時刻)`（`src/rules/settings.js`。process/settings.md#change-rules の `SETTING_KEYS` と同じファイル）は、その項目の行のうち「有効になる時刻が 時刻 以下」で最も新しいものの値を返す（data-model.md#setting-history）。同じ有効になる時刻の行が複数あれば、後に足した行（番号が大きいほう）を使う。

| 数値 | 引く時刻 | 要件 |
|---|---|---|
| 件数の上限 | `nowMin` | RSV-4 |
| 長さの上限 | `nowMin` | RSV-6 |
| 猶予 | その予約の開始時刻 | RSV-26 |
| 確保を解かれた自分の予約を表示する期間 | `nowMin`（表示する時点。process/my-reservations.md#remaining-and-released） | VIW-6, RSV-25 |

store は数値の履歴を全件渡す（変更のたびに1行なので小さい）。

### 確かめる順 {#check-order}

1つの操作が複数のルールに反するときは、次の順で確かめ、最初に反したものだけを返す（external.md#response-format）。

| 順 | 確かめること | コードの頭 | 例 |
|---|---|---|---|
| 1 | 入力の形式（`lib/`） | `INPUT_` | 学籍番号の形式（USR-4）、時刻の形式・秒（TIM-3） |
| 2 | 対象の存在・本人のものか | `NOT_FOUND_` | 予約、機器、利用者 |
| 3 | 状態 | `STATE_` | 予約済でない（RSV-8）、利用中でない（RSV-18） |
| 4 | 時刻の条件 | `RULE_` | 開始は `nowMin` 以降・終了は `nowMin` より後（TIM-6）、変更前の時刻になる前か（RSV-11） |
| 5 | 終了 > 開始 | `RULE_TIME_ORDER`（process/error-codes.md） | TIM-7, RSV-5 |
| 6 | 長さ | `RULE_` | RSV-6, RSV-12 |
| 7 | 件数 | `RULE_` | RSV-4 |
| 8 | 重なり | `RULE_` | RSV-3、RSV-15（開始時刻までに他の予約がない）、RSV-20 |

- 考え方：その入力だけで決まるもの、利用者が自分で直せるものを先にする。他の利用者の予約しだいで変わる重なりは最後にする。
- 1 は `api/` が `lib/` を呼んで確かめ、2〜8 は操作ごとの関数が確かめる。1 は architecture.md#request-flow の手順 3、2〜8 は手順 5 に当たる。認証（手順 2）は 1 より前に、自動の変化の反映（手順 4）は 1 と 2 の間に済んでいる（1 で断れば反映しない。process/reservations.md#create）。
- 5 は、変更では変えない側の時刻と合わせて比べる。利用終了には当てはめない（TIM-7。長さ0を認める）。
- 重なりは、予約済・利用中の予約だけを対象にし（RSV-1）、`[開始, 終了)` どうしで比べる（TIM-2）。時間帯の変更と利用開始では、その予約自身を除く。
- RSV-20（空いている）は、`[nowMin, 終了)` の重なりの判定に含まれるが、別のコード `RULE_DEVICE_BUSY` にし、重なりより先に確かめる（process/walk-ins.md#create-rules）。
- 操作によって当てはまらない段は飛ばす（例：取消には 4〜8 がない）。操作ごとに、どの段で何を確かめるかを#rule-docs に書く。

### 自動の変化 {#auto-transitions}

#### `dueTransitions(予約の一覧, 数値の履歴, nowMin)` {#due-transitions}

`src/rules/transitions.js` に置く。`nowMin` までに起きるはずの変化を、起きる時刻の順（同じ時刻なら予約の番号の順）に並べて返す（process/ledger.md#auto-transitions）。

| 対象 | 起きる時刻 | 移る先 | 要件 |
|---|---|---|---|
| 予約済 | `graceEndAt(予約, 履歴)`（#grace-end） | 無断不使用 | RSV-13, RSV-16 |
| 利用中 | 終了時刻 | 終了 | RSV-19 |

- 起きる時刻が `nowMin` 以下のものだけを返す（「以下」で同じ時刻の操作より先になる。RSV-22）。
- 返す1件は `{ 予約の番号, 移る先, 起きる時刻 }`。台帳はこの順に1件ずつ状態を変え、起きる時刻で記録する（RSV-21）。
- 予約の状態だけを見て決め、他の予約には左右されない。FUT-5 でメンテナンスが加わったら、ここに変化の種類と同じ時刻での優先順を足す。

##### `graceEndAt(予約, 数値の履歴)` {#grace-end}

`src/rules/transitions.js` に置く。予約済の予約の猶予の終わり（猶予の終わりと終了時刻のうち早いほう）を返す。

- 値は `min(start_at + settingAt(履歴, 'grace_minutes', start_at) × MINUTE_MS, end_at)`（RSV-13, RSV-16, RSV-26）。
- 予約の状態は見ない。予約済に使うのは呼ぶ側が決める。
- 使う場所は3つ：自動の変化（上の `dueTransitions`）、空きの一覧の `until`（process/availability.md#free-devices の `deviceState`）、自分の予約の `deadline`（process/my-reservations.md#remaining-and-released の `deadlineAt`）。猶予の終わりの式を1か所にだけ書き、表示と自動の変化が食い違わないようにする（#preconditions の理由と同じ）。
- FUT-5 で猶予をメンテナンスの終了から数える場合が加わったら、この関数に足す。3つの使う場所はそのまま変わる。

#### store が渡す予約 {#reservations-from-store}

予約済・利用中のうち、開始時刻が `nowMin` 以下のもの。

- 猶予は1分以上で、予約済の予約は終了 > 開始なので、起きる時刻は開始時刻より後になる。開始時刻が `nowMin` より後の予約は、起きる時刻も `nowMin` より後で、漏れない。
- 利用中の予約は開始時刻が必ず `nowMin` 以下（利用開始は開始時刻を `nowMin` 以前にする）。
- 長い休みの後でも、読むのは開始時刻を過ぎた確保中の予約だけになる。

#### 前提条件 {#preconditions}

操作ごとの関数は、自動の変化を反映した後のデータを受け取るものとする（architecture.md 手順 4 の後）。

- 例：猶予を過ぎた予約はすでに無断不使用になっているので、利用開始の関数は猶予の終わりと `nowMin` を比べず、状態で断る（`STATE_`）。
- 理由：同じ時刻の比べ方を2か所に書くと、食い違ったときにどちらが正しいかわからない。
- テストでは、操作ごとの関数に渡すデータを、反映した後の形で作る。反映と操作を合わせた動きは、台帳の層のテストで確かめる（operations.md）。

### 時刻の形式と日本時間（`src/lib/time.js`。TIM-1〜TIM-4, TIM-6） {#formats}

日本時間との換算はこのファイルだけで行う（process/ledger.md#time-representation）。受け渡しの形は external.md#time-format。検証の関数は #input-validation の形で返す。引数が文字列でないことはここでは扱わない（`api/` が共4 で `INPUT_BODY` にする。日はクエリなので必ず文字列か `null`）。

| 関数・定数 | 手順 | `value` | コード |
|---|---|---|---|
| `MINUTE_MS`・`DAY_MS`・`JST_OFFSET_MS` | 60000、86400000、32400000（9時間） | ― | ― |
| `floorMinute(ms)` | `Math.floor(ms / 60000) * 60000`（TIM-4, TIM-6。`nowMin` を作る） | ― | ― |
| `parseDateTime(s)` | (1) `^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$` に合うか確かめる（`u` を付けないので `\d` は半角の数字だけ）。(2) `Date.UTC(年, 月 − 1, 日, 時, 分) − JST_OFFSET_MS` でミリ秒に直す。(3) その値を `formatDateTime` で戻し、`s` と同じか確かめる | 日本時間のその時刻のミリ秒（分の倍数） | `INPUT_TIME` |
| `parseDate(s)` | `s` が `null` なら断る。`^(\d{4})-(\d{2})-(\d{2})$` に合うか確かめ、`Date.UTC(年, 月 − 1, 日) − JST_OFFSET_MS` に直し、`formatDate` で戻して `s` と同じか確かめる | 日本時間のその日の 0:00 のミリ秒 | `INPUT_DATE` |
| `formatDateTime(ms)` | `ms + JST_OFFSET_MS` を `Date` の UTC の値として読み、`YYYY-MM-DDTHH:mm` にする（秒以下は書かない） | ― | ― |
| `formatDate(ms)` | 同じく `YYYY-MM-DD` にする | ― | ― |

- 戻して比べる。`02-30`・`13` 月・`24:00`・`10:60` などは `Date.UTC` が繰り上げてしまうので、形だけでは断れない。戻した文字列が違えば断る。0〜99年は `Date.UTC` が1900年代に読み替えるが、これも戻すと違うので断られる。
- 秒は書けない形にする（TIM-3）。`10:00:00`・`10:00:00.000`・`Z` や `+09:00` の付いた値は (1) で断る。`<input type="datetime-local">` は既定の刻み（60秒）では秒を返さない。
- 年は4桁にする。確保できるのは 9999-12-31T23:59 まで。RSV-5「どれだけ先の時間帯でも確保できる」は、この範囲で満たすとする。過去の年は形式としては受け付け、確保では段 4（`RULE_PAST`）で断る。予約状況は過去の日も見られる。
- 日の範囲は `[parseDate(s), parseDate(s) + DAY_MS)` とする（process/ledger.md#time-representation、TIM-2）。日本に夏時間はないので、どの日も24時間。
- `INPUT_DATE` を `INPUT_TIME` と分ける。予約状況の日と確保の時刻は別の入力欄で、画面の文を出し分けるため。

### ルールごとの判定 {#rule-docs}

操作ごとの判定は、文書に分けて書く。どの文書も、操作ごとに次を書く。

- 関数の名前・引数・戻り値
- #check-order の各段で確かめること、返すコード
- テストの観点（要件の ID ごとの、受け付ける場合と断る場合。境界の時刻 TIM-2）

| 操作 | 要件 | 書いてある節 |
|---|---|---|
| 時刻の形式と日本時間（`lib/time.js`） | TIM-1〜TIM-4, TIM-6 | #formats |
| 予約状況 | VIW-1, VIW-2 | process/availability.md#day-rules。process/availability.md#day |
| 確保 | RSV-2〜RSV-6 | process/reservations.md#create-rules。process/reservations.md#create |
| 予約なしの利用 | RSV-17, RSV-20 | process/walk-ins.md#create-rules。process/walk-ins.md#create |
| 自分の予約（確保を解かれた予約を含む） | RSV-7, VIW-6 | process/my-reservations.md#list-and-cancel。process/my-reservations.md#list |
| 自分の予約の残りの期限・確保を解かれた予約の期間 | VIW-6, VIW-7 | process/my-reservations.md#remaining-and-released。process/my-reservations.md#list |
| 空きの一覧 | VIW-4, RSV-20 | process/availability.md#free-devices。process/availability.md#user-list |
| 自己紹介の入力の検証（`lib/`） | USR-11 | process/users.md#intro-input |
| 自己紹介の保存・管理者による削除・自己紹介を持つ利用者の一覧 | USR-11 | process/users.md#intro-rules。process/users.md#intro・process/users.md#list・process/users.md#delete-intro |
| 時間帯の変更 | RSV-9〜RSV-12 | process/reservation-change.md#change-rules。process/reservation-change.md#change |
| 取消 | RSV-8 | process/my-reservations.md#list-and-cancel。process/my-reservations.md#cancel |
| 利用開始 | RSV-14〜RSV-16 | process/reservation-begin-finish.md#begin-rules。process/reservation-begin-finish.md#begin |
| 利用終了 | RSV-18 | process/reservation-begin-finish.md#finish-rules。process/reservation-begin-finish.md#finish |
| 管理者による取消・終了（と、その対象を選ぶ機器ごとの一覧） | MNG-3 | process/admin-reservations.md#cancel-and-finish。process/admin-reservations.md |
| 機器の追加・名前の変更・削除 | MNG-1, MNG-2 | 名前の検証は process/devices.md#name、判定は process/devices.md#create-rename-delete。process/devices.md |
| 管理者の作成・パスワードの設定し直し | ADM-2 | process/admins.md#decisions-on-admins。保守用の API の設計で決め、管理者の画面からの操作も同じ関数を使う。process/maint.md#create-admin・process/maint.md#reset-password・process/admins.md#create・process/admins.md#reset-password |
| 管理者の削除 | ADM-2 | process/admins.md#decisions-on-admins。process/admins.md#delete |
| 数値の変更 | RSV-25, RSV-26, VIW-6 | process/settings.md#change-rules。process/settings.md |
| 管理者の入力の検証（`lib/`） | ADM-2, USR-5, SEC-3 | process/admins.md#input |
| 登録・ログイン・名前と期生の変更の入力の検証（`lib/`） | USR-3〜USR-6 | 名前 USR-5 と全角・大小のそろえ方は process/admins.md#input、生徒か教員か・学籍番号・期生は process/users.md#input |
| 登録・ログイン・名前と期生の変更（いるか、置き換えるか） | USR-3, USR-7 | process/users.md#register-login-change。process/users.md#endpoints |
| 管理者の認証・管理者の証明・試行の上限 | ADM-2, SEC-3 | process/credentials.md#auth-and-limits。試行の上限は利用の開始・保守用の API も同じ関数を使う |
| 利用の開始・利用者の証明 | USR-2, ADM-3, SEC-3 | process/credentials.md#auth-and-limits の `checkSharedInfo`・`checkUserSession`・`userCookie`。process/session.md |
| 共有された情報の設定・変更 | ADM-3 | 判定なし。管理者の証明（process/credentials.md#auth-and-limits の `checkAdminSession`）を通れば必ず受け付けるので、関数を作らない。値は process/credentials.md#auth-and-limits の `newToken`。process/shared-info.md#set |

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| ルールに反したら例外を投げる | どこで断ったかがコードから追いにくい（RSV-27）。台帳では例外がトランザクションの取り消しや台帳の作り直しにつながる |
| 要件ごとの関数だけを作り、呼ぶ順は `api/` が持つ | 判定の順が `api/` に散らばり、`api/` が判定することになる |
| 操作ごとの関数だけを作る | 要件の ID 単位でテストしにくい |
| store が SQL で正確に絞り込み、rules は結果を受け取るだけ | 判定が SQL と JavaScript に分かれ、DB なしで確かめられない |
| 操作ごとの関数でも猶予・終了時刻を比べ直す | 自動の変化の判定と2か所に分かれる |
| 数値を `nowMin` の時点の値に直してから渡す | 猶予は開始時刻の時点の値が要る（RSV-26）。引き方を1つの関数にまとめる |
| 時刻の形式を正規表現だけで確かめる | `02-30` や `24:00` を `Date.UTC` が繰り上げて受け付けてしまう（#formats） |
| 日の誤りも `INPUT_TIME` にまとめる | 予約状況の日と確保の時刻は別の欄で、画面の文を出し分けられない（#formats） |
| 猶予の終わりの式を、自動の変化・空きの一覧・自分の予約の期限のそれぞれに書く | 式が3か所に分かれ、食い違うと残りが 0 になっても状態が変わらない、などが起きる（#grace-end） |

## 要件の読み方（確認済み） {#requirement-notes}

- RSV-11・TIM-6 の「変更する時刻」は、値が変わる側の時刻と読む。時間帯の変更の API は開始と終了の両方を受け取る。今と同じ値を送った側は「変更しない時刻」とみなし、TIM-6・RSV-11 を当てはめない。このため、開始時刻を過ぎた予約済の予約でも、終了時刻だけを変えられる。採らなかった読み方：変える側だけを送らせ、送られた時刻にはすべて当てはめる（画面が変えた欄を見分ける必要があり、API の入力の形が変わる）。

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 戻り値と2段の関数（#return-value、#two-steps） | RSV-27、NFR-4、RSV-24 | architecture.md#code-layout |
| 数値の履歴（#setting-history） | RSV-25、RSV-26 | data-model.md#setting-history |
| 確かめる順（#check-order） | RSV-27、RSV-24 | external.md#response-format |
| 自動の変化の計算（#due-transitions、#grace-end） | RSV-13、RSV-16、RSV-19、RSV-21、RSV-22、RSV-26 | data-model.md#state-transitions |
| 時刻の形式と日本時間（#formats） | TIM-1、TIM-2、TIM-3、TIM-4、TIM-6 | external.md#time-format |
