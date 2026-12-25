# ルールの判定で採らなかった案と要件の読み方

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| ルールに反したら例外を投げる | どこで断ったかがコードから追いにくい（RSV-27）。台帳では例外がトランザクションの取り消しや台帳の作り直しにつながる |
| 要件ごとの関数だけを作り、呼ぶ順は `api/` が持つ | 判定の順が `api/` に散らばり、`api/` が判定することになる |
| 操作ごとの関数だけを作る | 要件の ID 単位でテストしにくい |
| store が SQL で正確に絞り込み、rules は結果を受け取るだけ | 判定が SQL と JavaScript に分かれ、DB なしで確かめられない |
| 操作ごとの関数でも猶予・終了時刻を比べ直す | 自動の変化の判定と2か所に分かれる |
| 数値を `nowMin` の時点の値に直してから渡す | 猶予は開始時刻の時点の値が要る（RSV-26）。引き方を1つの関数にまとめる |
| 機器の名前を `toHalfWidthLower` でそろえて比べる（比べる列を足す） | どこまでを同じとみなすかを新しく決めることになり、機器を足すのは管理者だけで得るものが小さい（rules/devices.md#create-rename-delete） |
| 機器の名前の上限を50などにする | 名前（USR-5）と別の値になり、画面の幅も考え直すことになる（rules/devices.md#name） |
| 機器の名前は前後の空白を除くことと長さだけを確かめる | 改行や制御文字が選択肢・記録に入り、表示が崩れる（rules/devices.md#name） |
| 削除で取り消す予約を `api/` が選ぶ | MNG-2 の判定が `api/` に入る（rules/devices.md#create-rename-delete） |
| 時刻の形式を正規表現だけで確かめる | `02-30` や `24:00` を `Date.UTC` が繰り上げて受け付けてしまう（rules/time.md#formats） |
| 日の誤りも `INPUT_TIME` にまとめる | 予約状況の日と確保の時刻は別の欄で、画面の文を出し分けられない（rules/time.md#formats） |
| 予約状況で、表示する状態を store の SQL で絞る | VIW-1 の判定が SQL に入り、DB なしで確かめられない（rules.md#store-and-rules、rules/view.md#day） |
| 長さ0の利用を重なりの式どおりどの日にも出さない | 0:00 ちょうどに始めて終えた利用が表示されず、VIW-1「利用があった予約も表示する」に反する（rules/view.md#day） |
| 台帳が空きの時間帯も計算して返す | 表示のためだけの値で、確保できるかは段 8 で決まる。画面がすき間から描けば足りる（rules/view.md#day） |
| `RULE_PAST` を開始と終了で分ける | 画面は入力と `now` からどちらの欄かわかる。コードが増えるだけ（rules/reservations.md#create） |
| RSV-20 を `RULE_OVERLAP` にまとめる | 利用者が、今は使えないのか、終了時刻を早めれば使えるのかを見分けられない（rules/walk-ins.md#create） |
| 予約なしの利用でも段 5（`RULE_TIME_ORDER`）を確かめる | 段 4 を通れば必ず成り立ち、断る場合をテストで作れない（rules/walk-ins.md#create） |
| 自分の予約の一覧から予約なしの利用で始めたものを除く | RSV-10・RSV-18 の操作の入口がなくなる（rules/my-reservations.md#list-and-cancel） |
| すでに取消の予約への取消を成功として返す | 結果の状態が取消とは限らず、何が起きたかが曖昧になる（rules/my-reservations.md#list-and-cancel） |
| 利用中の予約の開始の変更を、段 3 で別のコード（`STATE_IN_USE` など）で断る | 利用中の開始は必ず `nowMin` 以下なので、RSV-11 の開始の条件で断れる。判定が RSV-10 と RSV-11 の2か所に分かれる（rules/reservation-change.md#change） |
| 変更前の開始時刻を過ぎているときも `RULE_PAST` にまとめる | 入力を直せば通るのか、開始そのものを変えられないのかを利用者が見分けられない（rules/reservation-change.md#change） |
| 時間帯の変更の状態の誤りに `STATE_NOT_RESERVED` を使う | 利用中も受け付けるので、「予約済でない」という意味と合わない（rules/reservation-change.md#change） |
| RSV-11 の終了の条件（変更前の終了時刻になる前）も段 4 で確かめる | 自動の変化を反映した後には必ず成り立ち、断る場合をテストで作れない（rules/reservation-change.md#change） |
| 両方とも変えないときは段 3 以降を確かめずに `unchanged` を返す | 今の時間帯は段 4〜8 を必ず通るので、分岐を足しても結果が変わらない（rules/reservation-change.md#change） |
| 前倒しの利用開始で断るときに `RULE_OVERLAP`・`RULE_LENGTH` を使う | 確保では「時刻を直せば通る」、利用開始では「開始時刻まで待てば始められる」と、同じコードで直し方が変わる。画面がコードだけで文を決められず、操作とコードの組で文を引く仕組みが要る（rules/reservation-begin-finish.md#begin） |
| 前倒しの利用開始で断るときのコードを1つにまとめる | 重なりと長さのどちらで断ったかをコードで見分けられず、RSV-27 のテストで確かめられない（rules/reservation-begin-finish.md#begin） |
| 前倒しの利用開始の長さに RSV-12 の緩和（変更前の長さ以下なら受け付ける）を当てはめる | RSV-6 は前倒し（RSV-15）を時間帯の変更（RSV-12 による）と別に挙げている（rules/reservation-begin-finish.md#begin） |
| 前倒しの利用開始に「何分前から」の制限を置く | 要件にない。長さの上限があるので、前倒しは終了時刻の上限の長さ前までに収まる（rules/reservation-begin-finish.md#begin） |
| 2回目の利用開始を成功として返す | 取消と同じく、何が起きたかが曖昧になる（rules/my-reservations.md#list-and-cancel、rules/reservation-begin-finish.md#begin） |
| 利用終了で段 4（終了時刻を過ぎていないか）を確かめる | 反映した後には、終了時刻が `nowMin` 以下の利用中は残っていない。断る場合をテストで作れない（rules/reservation-begin-finish.md#finish） |
| 管理者による取消・終了の状態の誤りに、新しいコード（`STATE_ADMIN_*` など）を使う | 利用者の操作と意味が同じで、コードが増えるだけ（rules/admin-reservations.md#cancel-and-finish） |
| 管理者による取消・終了を、利用者の `checkCancel`・`checkFinish` に「管理者なら段 2 を飛ばす」引数を足して兼ねる | 本人の確かめの有無が引数の値しだいになり、テストで両方の組み合わせを確かめることになる。関数が短いので分けたほうが読みやすい（rules/admin-reservations.md#cancel-and-finish） |
| 数値に実用上の上限（猶予は1440分までなど）を置く | 要件の条件は「1以上の整数」だけで、要件にない条件になる（rules/settings.md#change） |
| 数値の値の型の誤り（文字列など）も `INPUT_SETTING_VALUE` にする | 値はどの項目でも必ず数値で、型の誤りは `INPUT_BODY` という決まり（error-codes.md#input）とそろえる。期生は要るかどうかが変わるので例外にした（rules/users.md#input）が、ここでは当たらない（rules/settings.md#change） |
| 猶予の終わりの式を、自動の変化・空きの一覧・自分の予約の期限のそれぞれに書く | 式が3か所に分かれ、食い違うと残りが 0 になっても状態が変わらない、などが起きる（rules.md#grace-end） |
| 自己紹介の制御文字を、前後の空白を除く前に確かめる（名前と同じ順） | 貼り付けたときに末尾に付くタブなどで断られる。自己紹介は改行を含められるので、名前のように末尾の改行を断る理由がない（rules/users.md#intro-input） |
| 自己紹介の U+2028・U+2029 を改行として受け付ける | 改行の表し方が LF と2通りになる。名前で断っている文字とそろわない（rules/users.md#intro-input） |
| 自己紹介を持たないのに空を保存したとき、削除として記録する | 何も変わっていないのに記録が増える。名前・期生の変更の `unchanged` とそろわない（rules/users.md#intro） |
| 管理者による削除で、もともと持たないときは `NOT_FOUND_USER` などで断る | 2人の管理者がほぼ同時に消したときに、後の管理者が断られる。結果は同じ「持たない」（rules/users.md#intro） |
| 自己紹介を持つ利用者を store の SQL で選ぶ（`WHERE intro IS NOT NULL`） | 表示する利用者の選び方が SQL に入り、DB なしで確かめられない（rules.md#store-and-rules。rules/users.md#intro） |
| 空きの一覧で、今の予約が2件あるときは利用中を優先する | RSV-3 により起きないデータで、起きたら別の誤りがある。黙って1件を選ぶと気づけない（rules/view.md#free-devices） |
| 確保を解かれた予約の期間を、日の区切り（0:00）から数える | 要件の読み方は「現在から日数×24時間さかのぼった時刻以降」（screens-and-api.md#requirement-notes。rules/view.md#remaining-and-released） |
| 確保を解かれた予約を store の SQL で並べ、期間でも絞って rules は受け取るだけにする | 期間の境界と並びの判定が SQL に入る。store は期間で多めに引き、rules が同じ境界で確かめて並べる（rules.md#store-and-rules。rules/my-reservations.md#list-and-cancel） |

## 要件の読み方（確認済み） {#requirement-notes}

- RSV-11・TIM-6 の「変更する時刻」は、値が変わる側の時刻と読む。時間帯の変更の API は開始と終了の両方を受け取る。今と同じ値を送った側は「変更しない時刻」とみなし、TIM-6・RSV-11 を当てはめない。このため、開始時刻を過ぎた予約済の予約でも、終了時刻だけを変えられる。採らなかった読み方：変える側だけを送らせ、送られた時刻にはすべて当てはめる（画面が変えた欄を見分ける必要があり、API の入力の形が変わる）。
