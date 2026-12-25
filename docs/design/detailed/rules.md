# ルールの判定

- 関係する要件：USR-2〜USR-7, USR-11, ADM-2, ADM-3, TIM-1〜TIM-4, TIM-6〜TIM-8, RSV-1〜RSV-27, VIW-1, VIW-2, VIW-4, VIW-6, VIW-7, MNG-1〜MNG-3, LOG-1, LOG-4, SEC-3, NFR-3, NFR-4, FUT-5
- 前提：[architecture.md](../basic/architecture.md)（手順 1〜7、`rules/` は純粋な関数）、[time-and-concurrency.md](../basic/time-and-concurrency.md)（`nowMin`、自動の変化の反映）、[domain-model.md](../basic/domain-model.md)（状態の移り方、数値の履歴）、[screens-and-api.md#response-format](../basic/screens-and-api.md)（コードは1つだけ返す）

ここでは、`src/rules/` と `src/lib/`（入力の検証）の関数の形、確かめる順、自動の変化を反映する手順を決める。コードは書かず、関数の名前・引数・戻り値と判定の手順を文章と表で書く。

## 関数の形 {#function-shape}

### 戻り値 {#return-value}

| 結果 | 形 |
|---|---|
| 受け付ける | `{ ok: true, ... }`。ルールで決まる値があれば一緒に返す（下の表） |
| 断る | `{ ok: false, code }`。`code` は理由のコード（error-codes.md） |

- ルールに反しても例外は投げない。例外はバグ（想定していないデータ）のときだけに使う。
- 理由：断る経路が戻り値に見えるので、どこで断ったかをコードから追える（RSV-27）。台帳では例外が `transactionSync` を取り消し、`blockConcurrencyWhile` の中では台帳を作り直すので（time-and-concurrency.md#exclusion）、ふつうの断りを例外にしないほうが安全。

ルールで決まる値：

| 操作 | 返す値 | 要件 |
|---|---|---|
| 予約なしの利用 | 開始時刻 = `nowMin` | RSV-17, TIM-4 |
| 利用開始 | 開始時刻（開始時刻より前なら `nowMin`、そうでなければ変えない） | RSV-15, TIM-4 |
| 利用終了（本人・管理者） | 終了時刻 = `nowMin` | RSV-18, MNG-3, TIM-4 |

`api/` は返された値をそのまま store に渡して書き込む。自分で時刻を決めない。

### `lib/` の入力の検証 {#input-validation}

入力の検証（学籍番号、名前、期生、時刻の形式など）も同じ形にする。正しい入力なら `{ ok: true, value }` を返し、`value` は正規化した値（半角・小文字にした学籍番号、ミリ秒に直した時刻など）とする。断るときは `{ ok: false, code }`（頭は `INPUT_`）。

### 引数 {#arguments}

- 時刻はすべてミリ秒の整数（time-and-concurrency.md#time-representation）。判定に使う現在時刻は `nowMin`（秒を切り捨てたもの）だけを受け取る。`rules/` は `Date.now()` を呼ばない。
- データは store が返した素のオブジェクト（予約、機器、利用者、数値の履歴）で受け取る。予約は少なくとも次を持つ：番号、機器の番号、利用者の番号、開始時刻、終了時刻、状態、予約なしの利用で始めたか。列の名前と状態の値は schema.md で決める。
- 引数は書き換えない。

## 2段の関数 {#two-steps}

| 段 | 役割 | 例 | テスト |
|---|---|---|---|
| 要件ごとの関数 | 1つのルールだけを判定する | 重なり（RSV-3）、件数（RSV-4）、長さ（RSV-6, RSV-12）、過去の時刻（TIM-6）、最後の1人の管理者（ADM-2） | 要件の ID ごとに、受け付ける場合と断る場合 |
| 操作ごとの関数 | 要件ごとの関数を#check-order の順で呼び、最初に断ったコードを返す。受け付けたら #return-value の値を返す | 確保、予約なしの利用、時間帯の変更、取消、利用開始、利用終了、管理者による取消・終了、機器の追加・名前の変更・削除、管理者の作成・削除 | 確かめる順（複数のルールに反するとき、どのコードを返すか） |

- 対象の存在と、本人の予約かどうかも操作ごとの関数で確かめる。`api/` は store から引いた結果を、見つからなければ `null` のまま渡す。こうして `api/` は判定をしない（architecture.md#code-layout）。
- 本人の予約でないときは、存在しないときと同じコードを返す（screens-and-api.md#response-format）。

## store と rules の分担 {#store-and-rules}

- store は条件を緩めて多めに返し、正確な判定は rules が行う。例：確保なら、store はその機器の予約済・利用中の全件と、その利用者の予約済・利用中の全件を返し、時間帯の重なりや件数の数え方は rules が決める。
- 理由：判定を SQL と JavaScript の2か所に分けない。SQL の条件に判定を入れると、DB なしのテストで確かめられない（NFR-4）。
- 「多め」が NFR-3 の規模で困るほど大きくなる箇所は、機能ごとの設計で絞り方を書く。絞り方は必ず「rules が受け付けるものを落とさない」条件にする。

### 数値の履歴 {#setting-history}

`settingAt(履歴, 項目, 時刻)`（`src/rules/settings.js`。rules/settings.md#change の `SETTING_KEYS` と同じファイル）は、その項目の行のうち「有効になる時刻が 時刻 以下」で最も新しいものの値を返す（domain-model.md#setting-history）。同じ有効になる時刻の行が複数あれば、後に足した行（番号が大きいほう）を使う。

| 数値 | 引く時刻 | 要件 |
|---|---|---|
| 件数の上限 | `nowMin` | RSV-4 |
| 長さの上限 | `nowMin` | RSV-6 |
| 猶予 | その予約の開始時刻 | RSV-26 |
| 確保を解かれた自分の予約を表示する期間 | `nowMin`（表示する時点。rules/view.md#remaining-and-released） | VIW-6, RSV-25 |

store は数値の履歴を全件渡す（変更のたびに1行なので小さい）。

## 確かめる順 {#check-order}

1つの操作が複数のルールに反するときは、次の順で確かめ、最初に反したものだけを返す（screens-and-api.md#response-format）。

| 順 | 確かめること | コードの頭 | 例 |
|---|---|---|---|
| 1 | 入力の形式（`lib/`） | `INPUT_` | 学籍番号の形式（USR-4）、時刻の形式・秒（TIM-3） |
| 2 | 対象の存在・本人のものか | `NOT_FOUND_` | 予約、機器、利用者 |
| 3 | 状態 | `STATE_` | 予約済でない（RSV-8）、利用中でない（RSV-18） |
| 4 | 時刻の条件 | `RULE_` | 開始は `nowMin` 以降・終了は `nowMin` より後（TIM-6）、変更前の時刻になる前か（RSV-11） |
| 5 | 終了 > 開始 | `RULE_TIME_ORDER`（error-codes.md） | TIM-7, RSV-5 |
| 6 | 長さ | `RULE_` | RSV-6, RSV-12 |
| 7 | 件数 | `RULE_` | RSV-4 |
| 8 | 重なり | `RULE_` | RSV-3、RSV-15（開始時刻までに他の予約がない）、RSV-20 |

- 考え方：その入力だけで決まるもの、利用者が自分で直せるものを先にする。他の利用者の予約しだいで変わる重なりは最後にする。
- 1 は `api/` が `lib/` を呼んで確かめ、2〜8 は操作ごとの関数が確かめる。1 は architecture.md#request-flow の手順 3、2〜8 は手順 5 に当たる。認証（手順 2）は 1 より前に、自動の変化の反映（手順 4）は 1 と 2 の間に済んでいる（1 で断れば反映しない。api/reservations.md#create）。
- 5 は、変更では変えない側の時刻と合わせて比べる。利用終了には当てはめない（TIM-7。長さ0を認める）。
- 重なりは、予約済・利用中の予約だけを対象にし（RSV-1）、`[開始, 終了)` どうしで比べる（TIM-2）。時間帯の変更と利用開始では、その予約自身を除く。
- RSV-20（空いている）は、`[nowMin, 終了)` の重なりの判定に含まれるが、別のコード `RULE_DEVICE_BUSY` にし、重なりより先に確かめる（rules/walk-ins.md#create）。
- 操作によって当てはまらない段は飛ばす（例：取消には 4〜8 がない）。操作ごとに、どの段で何を確かめるかを#rule-docs に書く。

## 自動の変化 {#auto-transitions}

### `dueTransitions(予約の一覧, 数値の履歴, nowMin)` {#due-transitions}

`src/rules/transitions.js` に置く。`nowMin` までに起きるはずの変化を、起きる時刻の順（同じ時刻なら予約の番号の順）に並べて返す（time-and-concurrency.md#auto-transitions）。

| 対象 | 起きる時刻 | 移る先 | 要件 |
|---|---|---|---|
| 予約済 | `graceEndAt(予約, 履歴)`（#grace-end） | 無断不使用 | RSV-13, RSV-16 |
| 利用中 | 終了時刻 | 終了 | RSV-19 |

- 起きる時刻が `nowMin` 以下のものだけを返す（「以下」で同じ時刻の操作より先になる。RSV-22）。
- 返す1件は `{ 予約の番号, 移る先, 起きる時刻 }`。台帳はこの順に1件ずつ状態を変え、起きる時刻で記録する（RSV-21）。
- 予約の状態だけを見て決め、他の予約には左右されない。FUT-5 でメンテナンスが加わったら、ここに変化の種類と同じ時刻での優先順を足す。

#### `graceEndAt(予約, 数値の履歴)` {#grace-end}

`src/rules/transitions.js` に置く。予約済の予約の猶予の終わり（猶予の終わりと終了時刻のうち早いほう）を返す。

- 値は `min(start_at + settingAt(履歴, 'grace_minutes', start_at) × MINUTE_MS, end_at)`（RSV-13, RSV-16, RSV-26）。
- 予約の状態は見ない。予約済に使うのは呼ぶ側が決める。
- 使う場所は3つ：自動の変化（上の `dueTransitions`）、空きの一覧の `until`（rules/view.md#free-devices の `deviceState`）、自分の予約の `deadline`（rules/view.md#remaining-and-released の `deadlineAt`）。猶予の終わりの式を1か所にだけ書き、表示と自動の変化が食い違わないようにする（#preconditions の理由と同じ）。
- FUT-5 で猶予をメンテナンスの終了から数える場合が加わったら、この関数に足す。3つの使う場所はそのまま変わる。

### store が渡す予約 {#reservations-from-store}

予約済・利用中のうち、開始時刻が `nowMin` 以下のもの。

- 猶予は1分以上で、予約済の予約は終了 > 開始なので、起きる時刻は開始時刻より後になる。開始時刻が `nowMin` より後の予約は、起きる時刻も `nowMin` より後で、漏れない。
- 利用中の予約は開始時刻が必ず `nowMin` 以下（利用開始は開始時刻を `nowMin` 以前にする）。
- 長い休みの後でも、読むのは開始時刻を過ぎた確保中の予約だけになる。

### 前提条件 {#preconditions}

操作ごとの関数は、自動の変化を反映した後のデータを受け取るものとする（architecture.md 手順 4 の後）。

- 例：猶予を過ぎた予約はすでに無断不使用になっているので、利用開始の関数は猶予の終わりと `nowMin` を比べず、状態で断る（`STATE_`）。
- 理由：同じ時刻の比べ方を2か所に書くと、食い違ったときにどちらが正しいかわからない。
- テストでは、操作ごとの関数に渡すデータを、反映した後の形で作る。反映と操作を合わせた動きは、台帳の層のテストで確かめる（testing-and-deploy.md）。

## ルールごとの判定 {#rule-docs}

操作ごとの判定は、文書に分けて書く。どの文書も、操作ごとに次を書く。

- 関数の名前・引数・戻り値
- #check-order の各段で確かめること、返すコード
- テストの観点（要件の ID ごとの、受け付ける場合と断る場合。境界の時刻 TIM-2）

| 操作 | 要件 | 書いてある節 |
|---|---|---|
| 時刻の形式と日本時間（`lib/time.js`） | TIM-1〜TIM-4, TIM-6 | rules/time.md#formats |
| 予約状況 | VIW-1, VIW-2 | rules/view.md#day。api/reservations.md#day |
| 確保 | RSV-2〜RSV-6 | rules/reservations.md#create。api/reservations.md#create |
| 予約なしの利用 | RSV-17, RSV-20 | rules/walk-ins.md#create。api/walk-ins.md#create |
| 自分の予約（確保を解かれた予約を含む） | RSV-7, VIW-6 | rules/my-reservations.md#list-and-cancel。api/my-reservations.md#list |
| 自分の予約の残りの期限・確保を解かれた予約の期間 | VIW-6, VIW-7 | rules/view.md#remaining-and-released。api/my-reservations.md#list |
| 空きの一覧 | VIW-4, RSV-20 | rules/view.md#free-devices。api/devices.md#user-list |
| 自己紹介の入力の検証（`lib/`） | USR-11 | rules/users.md#intro-input |
| 自己紹介の保存・管理者による削除・自己紹介を持つ利用者の一覧 | USR-11 | rules/users.md#intro。api/me.md#intro・api/users.md#list・api/users.md#delete-intro |
| 時間帯の変更 | RSV-9〜RSV-12 | rules/reservation-change.md#change。api/reservation-change.md#change |
| 取消 | RSV-8 | rules/my-reservations.md#list-and-cancel。api/my-reservations.md#cancel |
| 利用開始 | RSV-14〜RSV-16 | rules/reservation-begin-finish.md#begin。api/reservation-begin-finish.md#begin |
| 利用終了 | RSV-18 | rules/reservation-begin-finish.md#finish。api/reservation-begin-finish.md#finish |
| 管理者による取消・終了（と、その対象を選ぶ機器ごとの一覧） | MNG-3 | rules/admin-reservations.md#cancel-and-finish。api/admin-reservations.md |
| 機器の追加・名前の変更・削除 | MNG-1, MNG-2 | 名前の検証は rules/devices.md#name、判定は rules/devices.md#create-rename-delete。api/devices.md |
| 管理者の作成・パスワードの設定し直し | ADM-2 | rules/admins.md#decisions-on-admins。保守用の API の設計で決め、管理者の画面からの操作も同じ関数を使う。api/maint.md#create-admin・api/maint.md#reset-password・api/admins.md#create・api/admins.md#reset-password |
| 管理者の削除 | ADM-2 | rules/admins.md#decisions-on-admins。api/admins.md#delete |
| 数値の変更 | RSV-25, RSV-26, VIW-6 | rules/settings.md#change。api/settings.md |
| 管理者の入力の検証（`lib/`） | ADM-2, USR-5, SEC-3 | rules/admins.md#input |
| 登録・ログイン・名前と期生の変更の入力の検証（`lib/`） | USR-3〜USR-6 | 名前 USR-5 と全角・大小のそろえ方は rules/admins.md#input、生徒か教員か・学籍番号・期生は rules/users.md#input |
| 登録・ログイン・名前と期生の変更（いるか、置き換えるか） | USR-3, USR-7 | rules/users.md#register-login-change。api/me.md#endpoints |
| 管理者の認証・管理者の証明・試行の上限 | ADM-2, SEC-3 | rules/auth.md#auth-and-limits。試行の上限は利用の開始・保守用の API も同じ関数を使う |
| 利用の開始・利用者の証明 | USR-2, ADM-3, SEC-3 | rules/auth.md#auth-and-limits の `checkSharedInfo`・`checkUserSession`・`userCookie`。api/session.md |
| 共有された情報の設定・変更 | ADM-3 | 判定なし。管理者の証明（rules/auth.md#auth-and-limits の `checkAdminSession`）を通れば必ず受け付けるので、関数を作らない。値は rules/auth.md#auth-and-limits の `newToken`。api/shared-info.md#set |

## 共通のテストの観点 {#test-points}

| 対象 | 観点 |
|---|---|
| `settingAt` | 有効になる時刻がちょうど 時刻 の行を使う（RSV-26 の「同じ時刻なら変更後」）。直前の行を使う。同じ時刻の行が2つなら後の行 |
| `dueTransitions` | 起きる時刻がちょうど `nowMin` なら返す、1分後なら返さない（RSV-22）。猶予が長さより長いときは終了時刻（RSV-16）。猶予は開始時刻の時点の値（RSV-26）。並びは時刻順、同じ時刻なら番号順 |
| `graceEndAt` | 開始 + 猶予が終了より前なら開始 + 猶予、後なら終了時刻、同じならその時刻（RSV-13, RSV-16）。猶予は開始時刻の時点の値で、開始時刻より後に変えた値は使わない（RSV-26）。予約済の予約について、`dueTransitions` の無断不使用の時刻・`deviceState` の `until`・`deadlineAt` の値が同じになる |
| 操作ごとの関数 | 2つ以上のルールに反する入力で、#check-order の順で先のコードを返す |

テスト名は要件の ID で始める（testing-and-deploy.md#test-layers「テストの名前」）。

## 採らなかった案と要件の読み方 {#rejected}

案と採らなかった理由、要件の読み方は [rules/decisions.md](rules/decisions.md) に書く。
