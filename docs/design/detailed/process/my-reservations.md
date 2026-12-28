# 自分の予約と取消

## 位置づけ {#position}

本人の予約の一覧、確保を解かれた予約の表示、取消の処理を決める。経路、共通の確かめる順、自動の変化の反映は process/ledger.md#common-checks と process/ledger.md#auto-transition-writes にある。判定の関数の形と確かめる順は process/rules.md#function-shape と process/rules.md#check-order にある。理由のコードの意味は process/error-codes.md#list にある。

## モジュール構造 {#modules}

関係するモジュールと、それぞれが使う先は次のとおり。依存は `api/` から `rules/`・`store/`・`lib/` への一方向で、`rules/` は `store/` と `api/` を使わない。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/api/reservations.js` | 確保、予約なしの利用、自分の予約の一覧、取消、変更、利用開始、利用終了 | `api/event.js`、`api/user-input.js`、`lib/time.js`、`rules/reservations.js`、`rules/view.js`、`store/devices.js`、`store/events.js`、`store/reservations.js`、`store/settings.js` |
| `src/rules/reservations.js` | 要件ごとの判定と、それを順に呼ぶ操作ごとの判定 | `lib/time.js`、`rules/devices.js`、`rules/settings.js` |
| `src/rules/view.js` | 予約状況、空き、残りの期限、表示する期間の計算 | `lib/time.js`、`rules/reservations.js`、`rules/settings.js`、`rules/transitions.js` |
| `src/store/reservations.js` | `reservations` の読み書き | `store/query.js` |
| `src/store/settings.js` | `settings` の読み書き | 使わない |

## 処理仕様 {#processing}

### 自分の予約・取消（`src/rules/reservations.js`。RSV-7, RSV-8, VIW-6） {#list-and-cancel}

操作ごとの関数：

| 関数 | 引数 |
|---|---|
| `checkMyReservations({ user, userActive, released, since })` | `user`：識別の組で引いた利用者（process/users.md#acting-user。なければ `null`）。`userActive`：その利用者の予約済・利用中の全件（全機器。機器の名前を付けたもの。#list）。`released`：store が `user_id = ? AND released_at >= since` で引いたその利用者の予約（機器の名前を付けたもの。状態では絞らない）。`since`：#remaining-and-released の `releasedRange` が返した期間の始まり |
| `checkCancel({ user, reservation })` | `user`：同じ。`reservation`：store が番号で引いた予約（状態を問わない。なければ `null`） |

`checkMyReservations`：

| 段 | 確かめること・すること | コード |
|---|---|---|
| 1 | （`api/` が先に確かめる）`validateRole` → `validateStudentId` | `INPUT_ROLE`・`INPUT_STUDENT_ID` |
| 2 | `user` が `null` でない | `NOT_FOUND_USER` |
| ― | `userActive` のうち、状態が `reserved`・`in_use` のものを、開始時刻の順（同じなら番号の順）に並べる | ― |
| ― | `released` のうち、状態が `cancelled`・`no_show`・`admin_cancelled`・`finished`・`admin_finished` のどれかで、`released_at` が `null` でなく `since` 以上のものを、`released_at` の新しい順（同じなら番号の大きい順）に並べる | ― |

受け付けるときは `{ ok: true, reservations, released }` を返す。どちらも引数の要素をそのまま並べた配列（process/availability.md#day-rules の `daySlots` と同じく、項目は選ばない）。

`checkCancel`：

| 段 | 確かめること | コード |
|---|---|---|
| 1 | （`api/` が先に確かめる）`validateRole` → `validateStudentId` | `INPUT_ROLE`・`INPUT_STUDENT_ID` |
| 2 | `user` が `null` でない → `reservation` が `null` でなく、`reservation.user_id` が `user.id` と同じ | `NOT_FOUND_USER` → `NOT_FOUND_RESERVATION` |
| 3 | `reservation.status` が `reserved` | `STATE_NOT_RESERVED` |
| 4〜8 | なし（時間帯を解放するだけで、時刻・長さ・件数・重なりに関わらない） | ― |

受け付けるときは `{ ok: true }` を返す（process/rules.md#return-value の「ルールで決まる値」はない）。

- 予約なしの利用で始めたものも一覧に出す（RSV-7, VIW-6）。RSV-1 で予約は予約なしの利用を含む。利用終了（RSV-18）と終了時刻の変更（RSV-10）をこの一覧から行うので、除くとその入口がなくなる。確保を解かれた予約も、VIW-6 が予約なしの利用を含めるとしている。
- 一覧でも状態を rules で確かめる。store は予約済・利用中だけを引くが、一覧に出す状態（RSV-7「予約済・利用中」）は rules が決める（process/rules.md#store-and-rules、process/reservations.md#create-rules と同じ）。確保を解かれた予約も、store は期間で引くだけで、出す状態と期間の境界は rules が決める。
- 期間の境界を含む（VIW-6、external.md#requirement-notes）。`released_at` がちょうど `since` の予約は出す。store の条件（`released_at >= since`）は rules と同じ境界にし、rules が残すものを落とさない（process/rules.md#store-and-rules）。
- 同じ `released_at` は番号の大きい順に並べる。機器の削除で同じ時刻に取り消された予約などの並びを1つに決める。新しい順に合わせ、後に作った予約を先に出す。
- `released_at` が `null` の解かれた予約は出さない。版 2 の前に解かれ、記録から埋められなかったもの（tables.md#version-2）。store の条件にも入らない。
- 本人の予約でないときは、ないときと同じコードにする（process/rules.md#two-steps）。他の利用者の予約の番号を送っても、その予約があるかどうか・状態はわからない。状態の段 3 は本人の予約だとわかった後にだけ確かめる。
- 猶予の中の予約済は取り消せる（RSV-8）。開始時刻を過ぎていても、状態が予約済なら受け付ける（data-model.md#requirement-notes）。猶予を過ぎた予約は反映した後には無断不使用なので、段 3 で断る（process/rules.md#preconditions、RSV-22。猶予の終わりがちょうど `nowMin` なら無断不使用が先）。
- すでに取消の予約、利用中の予約も `STATE_NOT_RESERVED` にする。2回目の取消を成功として返さない。結果の状態が取消とは限らず（無断不使用・管理者による取消もある）、何が起きたかが曖昧になるため。利用中の予約は利用終了（RSV-18）で終える。
- 削除した機器の予約は考えない。機器を削除すると予約済は管理者による取消になり、利用中があれば削除を断る（process/devices.md#create-rename-delete）ので、予約済・利用中の予約の機器は必ず削除されていない。

### 自分の予約の残りの期限・確保を解かれた予約の期間（`src/rules/view.js`。VIW-6, VIW-7） {#remaining-and-released}

| 関数 | 引数 | 戻り値 |
|---|---|---|
| `deadlineAt(reservation, settings)` | `reservation`：確保中の予約。`settings`：数値の履歴の全件 | 状態が `reserved` なら `graceEndAt(reservation, settings)`（process/rules.md#grace-end）、`in_use` なら `reservation.end_at`。ほかの状態ならバグとして例外を投げる |
| `releasedRange(settings, nowMin)` | `settings`：同じ | `{ days, since }`。`days` は `settingAt(settings, 'released_days', nowMin)`、`since` は `nowMin − days × DAY_MS` |

- `deadline` は予約済でも開始前のものにも返す。値は「猶予の終わりと終了時刻のうち早いほう」で開始時刻によらず決まる（external.md#api-list）。猶予の残りを出すのは開始時刻を過ぎたものだけで、それを決めるのは画面（process/screens-user.md#remaining）。
- `deadline` は自動の変化の起きる時刻と同じにする。予約済は `dueTransitions`（process/rules.md#due-transitions）の無断不使用の時刻、利用中は自動の終了の時刻と同じ値になる。残りが 0 になった時点で状態が変わる（VIW-7）ことが、この式の共有で守られる。
- 期間は、秒を切り捨てた現在時刻から `日数 × 24時間` さかのぼった時刻以降（VIW-6、TIM-6、external.md#requirement-notes）。境界の `since` を含む（#list-and-cancel）。日本に夏時間はないので、`日数 × DAY_MS` で日数分の24時間になる（process/ledger.md#time-representation）。日の区切り（0:00）にはそろえない。
- 日数は表示する時点（`nowMin`）の値を使う（process/rules.md#setting-history、RSV-25 の表の下の注）。変更した後の表示から使われる。
- `days` は応答の `released_days` に入る（#list）。画面は見出しの「N日以内」に使う。

### `POST /api/my/reservations`（自分の予約の一覧。RSV-7, VIW-6, VIW-7, MNG-1, TIM-1） {#list}

利用者の画面の「自分の予約」を開いたとき・「最新にする」を押したとき・操作の後・残りが 0 になったとき・画面が前面に戻ったときに呼ぶ（VIW-3, VIW-7。process/screens-user.md#my-reservations）。経路の表では、認証の種類は「利用者」、包むかは「包まない」。識別の組を送るので `POST` にする（external.md#acting-user）。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `role`・`student_id` | 文字列 | できない | 識別の組（process/users.md#acting-user） |

処理：

1. 準備：本文を読む。利用者の Cookie の値のハッシュを求める（process/session.md#proof の 1）。
2. `clock()` で現在時刻を取り、`nowMin = floorMinute(now)`。
3. 共2（`Origin`）→ 共3（process/session.md#proof の 2）→ 共4（本文が JSON のオブジェクトで、`role`・`student_id` が文字列であること）。
4. 段 1：`validateRole` → `validateStudentId`（process/users.md#acting-user）。
5. `transactionSync` の中で：
   1. 自動の変化を反映する（process/rules.md#auto-transitions）。
   2. store が引く：識別の組の利用者（process/users.md#acting-user）、数値の履歴の全件、その利用者の予約済・利用中の全件（`reservations_user_status`。tables.md#indexes）に `devices` を結合して機器の `name` を付けたもの。利用者が `null` なら予約は空の配列とする。
   3. `releasedRange(履歴, nowMin)`（#remaining-and-released）で `{ days, since }` を求める。
   4. store が、その利用者の予約を `user_id = ? AND released_at >= since` で引き（`reservations_user_released`。tables.md#indexes）、`devices` を結合して機器の `name` を付ける。状態では絞らない。利用者が `null` なら空の配列とする。
   5. `checkMyReservations({ user, userActive, released, since })`（#list-and-cancel）。断られたら、そのコードを返す（反映した自動の変化は残る。process/devices.md#create）。
   6. 返された `reservations` の1件ごとに `deadlineAt(予約, 履歴)`（#remaining-and-released）を求める。
6. 成功を返す（`Set-Cookie` で期限を延ばす。process/session.md#proof）。

決めたことと理由：

- `POST` でも `Origin` を確かめる（共2）。読むだけの API だが、`GET` 以外は共2 を当てはめるという決まり（process/ledger.md#common-checks）の例外を作らない。
- 段 1 で断るときは何も書かない。自動の変化も反映しない（process/reservations.md#create と同じ）。
- 自動の変化を反映してから引く（RSV-21）。猶予を過ぎた予約済は無断不使用、終了時刻を過ぎた利用中は終了になっていて、確保中の一覧に出ず、確保を解かれた予約の一覧に出る（`released_at` はルール上の時刻）。
- 機器の名前は現在の値を返す（MNG-1）。予約は機器の番号だけを持ち、表示のたびに `devices` から引く。予約済・利用中の予約がある機器は削除されていない（#list-and-cancel）。確保を解かれた予約の機器は削除されていることがあり、そのときは削除の時点の名前（`devices` の行に残る。MNG-1）になる。
- 予約なしの利用で始めたものも出す（#list-and-cancel）。確保中の一覧にも、確保を解かれた予約の一覧にも出す（VIW-6）。
- 期間の日数は、その要求の `nowMin` の時点の値を使う（process/rules.md#setting-history）。数値を変えた後の要求から新しい期間で返す（RSV-25 の表の下の注）。
- `now` と `now_ms` の2つを持つ。`now` は分に切り捨てた文字列で、入力の初期値や操作の出し分けに使い（process/availability.md#day と同じ形）、`now_ms` は残りの時間を秒の単位で数える基準に使う（VIW-7）。`now` を秒まで含む形に変えると、すでにある画面の使い方が変わる（process/ledger.md#version-mismatch の決まり）ので、別の項目として足す。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `now` | 台帳の現在時刻（`formatDateTime(nowMin)`）。画面は、どの操作を出すか（開始時刻の前か、など）をこれと各予約の時刻から決め、端末の時計に頼らない（TIM-1。process/availability.md#day と同じ） |
| `now_ms` | 台帳がこの要求で `clock()` から1回だけ取った時刻そのもの（1970-01-01 00:00 UTC からのミリ秒の数値。秒以下を切り捨てない）。画面は残りの時間の基準の時刻をこれから作る（VIW-7、process/screens-user.md#remaining） |
| `reservations` | `checkMyReservations` が返した順の配列。1つは下の表。なければ空の配列 |
| `released` | 確保を解かれた自分の予約。`checkMyReservations` が返した順（解かれた時刻の新しい順、同じなら予約の番号の大きい順）の配列。1つは下の表。なければ空の配列 |
| `released_days` | `released` の期間を決めた日数（`releasedRange` の `days`）。画面は見出しの「確保を解かれた予約（N日以内）」の N に使う |

`reservations` の1つ：

| 項目 | 内容 |
|---|---|
| `id` | 予約の番号。取消などの API のパスに使う |
| `device_id` | 機器の番号 |
| `device_name` | 機器の現在の名前 |
| `start`・`end` | `formatDateTime` の値 |
| `status` | `reserved`・`in_use` のどちらか |
| `deadline` | 残りを数える期限（`formatDateTime` の値）。予約済は猶予の終わりと終了時刻のうち早いほう（開始前の予約済にも入れる）、利用中は終了時刻（`deadlineAt`。#remaining-and-released） |

`released` の1つ：

| 項目 | 内容 |
|---|---|
| `id`・`device_id`・`device_name`・`start`・`end` | `reservations` と同じ。`device_name` は削除した機器なら削除の時点の名前。`end` は利用した時間帯の終わり（終了・管理者による終了。tables.md#reservations） |
| `status` | `cancelled`・`no_show`・`admin_cancelled`・`finished`・`admin_finished` のどれか |
| `cause` | `admin_cancelled`・`admin_finished` のときは `admin_action`・`device_deleted` のどちらか（LOG-3）。ほかの状態では `null` |
| `released_at` | 確保を解かれた時刻（`formatDateTime(released_at)`。秒以下は出さない） |

- 名前・期生・学籍番号・`walk_in` は入れない。本人のもので、要件の表示に要らない（process/availability.md#day と同じ考え方）。
- `released_at` は分までの文字列で返す。画面は分まで出す（external.md#requirement-notes）。並びは台帳が秒を含む値で決めて返すので、画面は並べ直さない。ほかの時刻と同じ形にし、画面の表示の関数を使い回す。
- `deadline` も境界の時刻の形（分まで）で返す。期限は分の倍数（猶予の終わりと終了時刻はどちらも分の倍数。process/ledger.md#time-representation）なので、分までの形で失うものがない。

返しうるコード（確かめる順）：`NOT_FOUND_API` → `AUTH_ORIGIN` → `AUTH_REQUIRED`・`AUTH_REVOKED` → `INPUT_BODY` → `INPUT_ROLE` → `INPUT_STUDENT_ID`（段 1）→ `NOT_FOUND_USER`（段 2）。

記録：読むだけなので書かない。反映した自動の変化は記録する（data-model.md#events）。

### `POST /api/reservations/{id}/cancel`（取消。RSV-8, RSV-23, LOG-3） {#cancel}

利用者の画面の「自分の予約」で、予約済の予約の「取消」を押したときに呼ぶ。経路の表では、認証の種類は「利用者」、包むかは「包まない」。

要求：

| もの | 内容 |
|---|---|
| パスの `{id}` | 予約の番号。正の整数の形でなければ `NOT_FOUND_API`（process/ledger.md#request） |
| 本文の `role`・`student_id` | 識別の組（process/users.md#acting-user）。文字列で、省略できない |

処理：

1. 準備：本文を読む。利用者の Cookie の値のハッシュを求める（process/session.md#proof の 1）。
2. `clock()` で現在時刻 `now` を取り、`nowMin = floorMinute(now)`。
3. 共2（`Origin`）→ 共3（process/session.md#proof の 2）→ 共4（本文が JSON のオブジェクトで、`role`・`student_id` が文字列であること）。
4. 段 1：`validateRole` → `validateStudentId`（process/users.md#acting-user）。
5. `transactionSync` の中で：
   1. 自動の変化を反映する（process/rules.md#auto-transitions）。
   2. store が引く：識別の組の利用者（process/users.md#acting-user）、`{id}` の予約（状態を問わない。なければ `null`）。
   3. `checkCancel`（#list-and-cancel）。断られたら、そのコードを返す（反映した自動の変化は残る。process/devices.md#create）。
   4. 予約の `status` を `cancelled`、`released_at` を `now`（記録の `at` と同じ。tables.md#reservations）にする。`cause` は `NULL` のまま、`start_at`・`end_at` は変えない。記録を書く。
6. 成功を返す（`Set-Cookie` で期限を延ばす。process/session.md#proof）。

決めたことと理由：

- 予約は番号だけで引き、本人のものかは rules が確かめる（process/rules.md#two-steps）。SQL に `user_id = ?` を入れると、判定が SQL に入る（process/rules.md#store-and-rules）。
- 段 1 で断るときは何も書かない。自動の変化も反映しない（process/reservations.md#create と同じ）。
- 自動の変化を先に反映する（RSV-22）。猶予の終わりがちょうど `nowMin` の予約済は 手順 5.1 で無断不使用になり、取消は `STATE_NOT_RESERVED` になる。猶予の中なら開始時刻を過ぎていても取り消せる。
- 直ちに解放する（RSV-8）。状態を `cancelled` にした時点で重なり・件数の対象から外れる（process/reservations.md#create-rules は状態で数える）。同じ時間帯を続けて確保できる。
- ほぼ同時の操作（RSV-23）では、3 の後から 5 の終わりまでに `await` がないので、包まなくても割り込まれない。同じ予約への取消を2つ同時に送ると、後の要求は `STATE_NOT_RESERVED`。取消と利用開始・機器の削除・管理者による取消が同時なら、先に処理された方の結果の状態を見て、後の方が断られる。
- 時刻は秒を切り捨てない（TIM-5）。取消は時間帯の境界を決めないので、記録の `at` は `now` のまま。

応答の `data`：process/reservations.md#create と同じ形（`id`・`device_id`・`start`・`end`・`status`）。`status` は `cancelled`。画面は成功したら自分の予約と予約状況を取り直す（VIW-3）。

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API`（`{id}` が正の整数の形でないときも） | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `AUTH_REQUIRED`・`AUTH_REVOKED` | 共3 |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `INPUT_ROLE` → `INPUT_STUDENT_ID` | 1 |
| 6 | `NOT_FOUND_USER` → `NOT_FOUND_RESERVATION` | 2 |
| 7 | `STATE_NOT_RESERVED` | 3 |

記録（`events`。LOG-1, LOG-3）：`at = now`、`actor_kind = 'user'`、`kind = 'reservation_status'`、`reservation_id`・`device_id`・`user_id` はその予約の値、`actor_admin_id`・`admin_id` は `NULL`、`detail` は `{"from": "reserved", "to": "cancelled"}`（時刻を書き換えないので `start_at`・`end_at` は入れない。tables.md#events）。断ったときは書かない（反映した自動の変化の記録を除く）。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 自分の予約で、利用者がいなければ空の一覧を返す | ほかの利用者の操作の API（process/users.md#acting-user）と扱いがそろわない（#list） |
| 自分の予約の項目に `walk_in` を入れる | 要件の表示に要らない（#list） |
| 自分の予約に `now` を入れない | 画面がどの操作を出すかを端末の時計で決めることになる（TIM-1。#list） |
| 取消で、予約を `id = ? AND user_id = ?` で引く | 本人のものかの判定が SQL に入る（process/rules.md#store-and-rules。#cancel） |
| 自分の予約の `now` を秒まで含む形に変え、`now_ms` を足さない | すでにある画面が `now` を入力の初期値に使っており、秒が入ると `INPUT_TIME` で断られる。項目の意味を変えない決まり（process/ledger.md#version-mismatch）に反する（#list） |
| 残りの時間を、台帳が `remaining_seconds` などの残りの値で返す | 画面はどのみち受け取ってからの経過時間を足す必要があり、期限と基準の時刻を返すほうが、1分ごとに計算し直す形（process/screens-user.md#remaining）にそのまま使える（#list） |
| 確保を解かれた予約の `released_at` を秒まで含む形やミリ秒の数値で返す | 画面は分まで出し、並びは台帳が決めて返すので、秒は使わない。ほかの時刻と同じ形のほうが表示の関数を使い回せる（#list） |
| 自分の予約の一覧から予約なしの利用で始めたものを除く | RSV-10・RSV-18 の操作の入口がなくなる（#list-and-cancel） |
| すでに取消の予約への取消を成功として返す | 結果の状態が取消とは限らず、何が起きたかが曖昧になる（#list-and-cancel） |
| 確保を解かれた予約の期間を、日の区切り（0:00）から数える | 要件の読み方は「現在から日数×24時間さかのぼった時刻以降」（external.md#requirement-notes。#remaining-and-released） |
| 確保を解かれた予約を store の SQL で並べ、期間でも絞って rules は受け取るだけにする | 期間の境界と並びの判定が SQL に入る。store は期間で多めに引き、rules が同じ境界で確かめて並べる（process/rules.md#store-and-rules。#list-and-cancel） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 自分の予約・取消（#list-and-cancel） | RSV-7、RSV-8、VIW-6 | data-model.md#reservations、external.md#api-list |
| 自分の予約の残りの期限・確保を解かれた予約の期間（#remaining-and-released） | VIW-6、VIW-7 | data-model.md#reservations、external.md#api-list |
| `POST /api/my/reservations`（#list） | RSV-7、VIW-6、VIW-7、MNG-1、TIM-1 | data-model.md#reservations、external.md#api-list |
| `POST /api/reservations/{id}/cancel`（#cancel） | RSV-8、RSV-23、LOG-3 | data-model.md#reservations、external.md#api-list |
