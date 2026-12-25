# 予約状況・空き・残りの期限の計算

関数の形と、確かめる順、自動の変化は rules.md にある。

## 予約状況（`src/rules/devices.js`・`src/rules/view.js`。VIW-1, VIW-2） {#day}

| 関数 | 引数 | 段 | 確かめること・すること | 戻り値 |
|---|---|---|---|---|
| `checkDeviceActive(device)` | store が番号で引いた機器の行（削除した行も含む。なければ `null`） | 2 | `null`、または `deleted_at` が `NULL` でなければ断る | `{ ok: true }` か `{ ok: false, code: 'NOT_FOUND_DEVICE' }` |
| `daySlots(reservations, dayStart, dayEnd)` | `reservations`：store が引いた、その機器の予約（状態で絞らない。api/reservations.md#day）。`dayStart`・`dayEnd`：日の範囲 | ― | 下の条件に合う予約を、開始時刻の順（同じなら番号の順）に並べて返す | 予約の配列（引数の要素をそのまま並べたもの） |

`daySlots` が残す予約：

| 条件 | 内容 | 要件 |
|---|---|---|
| 状態 | `reserved`・`in_use`（確保済み）、`finished`・`admin_finished`（利用があった）。`cancelled`・`no_show`・`admin_cancelled` は残さない | VIW-1 |
| 日にかかる | 長さが正なら `start_at < dayEnd かつ end_at > dayStart`（`[開始, 終了)` と日の範囲が重なる。TIM-2）。長さが0なら `dayStart <= start_at < dayEnd`（開始時刻を含む日に出す） | VIW-1, TIM-2, TIM-7 |

- `checkDeviceActive` は、予約状況・確保・予約なしの利用で使う。`checkDeviceRename`・`checkDeviceDelete` の段 2 も同じ判定なので、実装ではこの関数を呼んでよい。
- 長さ0の利用（TIM-7）は開始時刻を含む日に出す。`[s, s)` は TIM-2 の読み方ではどの日とも重ならないが、VIW-1 は利用があった予約を表示するとしている。0:00 ちょうどに始めて終えた利用は、重なりの式だけではどの日にも出ない。
- 日をまたぐ予約は、かかるすべての日に出る。開始・終了は切らずにそのまま返し、画面がその日の範囲に切って描く。終了時刻がちょうど日の始まりの予約（長さが正）は、その日には出ない（TIM-2）。
- 空きは返さない。空きは、確保済み（予約済・利用中）の時間帯のすき間として画面が描く（screens.md）。表示のためのもので、確保できるかの判定は確保の段 8 が行う（RSV-24）。
- 予約状況は自動の変化を反映した後のデータで作る（rules.md#preconditions）。猶予を過ぎた予約済はすでに無断不使用で、出ない。終了時刻を過ぎた利用中はすでに終了で、利用があった時間帯として出る。
- 学籍番号を返さないのは `api/` が応答を作るときに省くことで満たす（api/reservations.md#day）。`daySlots` は予約を選ぶだけで、項目を選ばない。

テストの観点（ルールの層）：

| ID | 受け付ける・残す | 断る・残さない |
|---|---|---|
| VIW-1（`checkDeviceActive`） | 削除していない機器 | `null`、削除した機器（`NOT_FOUND_DEVICE`） |
| VIW-1（`daySlots`、状態） | 予約済・利用中・終了・管理者による終了 | 取消・無断不使用・管理者による取消 |
| VIW-1（`daySlots`、範囲） | 日の中に収まる。前の日の 23:00〜その日の 1:00（日をまたぐ）。その日の 23:00〜次の日の 1:00。前の日から次の日まで。開始がちょうど日の始まり。長さ0で開始が日の始まりちょうど・23:59 | 終了がちょうど日の始まり（長さが正）。開始がちょうど次の日の始まり。長さ0で開始が次の日の始まり |
| VIW-1（`daySlots`、並び） | 開始時刻の順。同じ開始時刻なら番号の順 | ― |

## 空きの一覧（`src/rules/view.js`。VIW-4, RSV-20） {#free-devices}

| 関数 | 引数 | 戻り値 |
|---|---|---|
| `deviceState(deviceActive, nowMin, settings)` | `deviceActive`：1つの機器の確保中（予約済・利用中）の予約の全件。`settings`：数値の履歴の全件（rules.md#setting-history） | `{ state, until }`。下の表。`until` はミリ秒か `null`。判定はなく、`{ ok }` の形にしない |

`deviceActive` のうち、状態が `reserved`・`in_use` で `start_at <= nowMin < end_at` のもの（現在時刻を含む確保。RSV-20、TIM-2）を「今の予約」とする。

| 今の予約 | `state` | `until` |
|---|---|---|
| ない | `free` | 状態が `reserved`・`in_use` で `start_at > nowMin` の予約のうち、最も早い `start_at`。なければ `null` |
| 利用中が1件 | `in_use` | その予約の `end_at` |
| 予約済が1件 | `reserved` | `graceEndAt(その予約, settings)`（rules.md#grace-end） |
| 2件以上 | ― | バグとして例外を投げる（rules.md#return-value。RSV-3 で同じ機器の確保中の予約は重ならない） |

- 空いているかの判定は、`checkVacant`（rules/walk-ins.md#create）と同じ条件にする。現在時刻を含む確保中の予約がないことを空き（RSV-20）とする。予約なしの利用の判定と表示が食い違わないように、条件を同じにする（実装では、今の予約を選ぶ内部の関数を `checkVacant` と共通にしてよい）。
- 自動の変化を反映した後のデータで作る（rules.md#preconditions）。今の予約が予約済なら、必ず猶予のうち（`nowMin < graceEndAt`）にある。猶予を過ぎた予約済はすでに無断不使用になっていて、今の予約にならない。このため `reserved` の `until` は必ず `nowMin` より後になる。
- `free` の `until` は次の確保の開始時刻にする（VIW-4）。日が違っても同じ値を返し、日付を付けるかは画面が決める（screens/user.md#free-devices）。予約済も利用中も「確保されている時間帯」なので両方を見る。
- FUT-5 でメンテナンスが加わったら、 `state` に `maintenance` を足し、`free` の `until` を次の確保の開始と次のメンテナンスの開始のうち早いほうにする（screens-and-api.md#api-list）。
- 機器ごとの予約に分けるのは `api/`（api/devices.md#user-list）。番号で分けるだけで、判定ではない。

テストの観点（ルールの層）。時刻は例として `nowMin` = 10:00、猶予は初期値（15分）：

| ID | 確かめること |
|---|---|
| VIW-4（`free`） | 予約がない → `until` は `null`。予約済 [10:30, 11:00) と [12:00, 13:00) → `until` は 10:30。利用中 [9:00, 10:00)（ちょうど `nowMin` に終わる）と予約済 [10:01, 11:00) → `free`、`until` は 10:01。取消・終了などの予約は見ない。次の日の予約だけ → `until` はその開始時刻 |
| VIW-4（`in_use`） | 利用中 [9:00, 11:00) → `in_use`、`until` は 11:00。予約なしの利用で始めたものも同じ |
| VIW-4（`reserved`） | 予約済 [9:55, 11:00) → `reserved`、`until` は 10:10。予約済 [10:00, 10:05)（猶予より短い）→ `until` は 10:05。予約済 [10:00, 11:00)（ちょうど `nowMin` に始まる）→ `reserved`、`until` は 10:15。開始時刻の時点で猶予が 5分の履歴なら `until` は 10:05（RSV-26） |
| RSV-3 | 今の予約が2件ある引数で例外を投げる |

## 自分の予約の残りの期限・確保を解かれた予約の期間（`src/rules/view.js`。VIW-6, VIW-7） {#remaining-and-released}

| 関数 | 引数 | 戻り値 |
|---|---|---|
| `deadlineAt(reservation, settings)` | `reservation`：確保中の予約。`settings`：数値の履歴の全件 | 状態が `reserved` なら `graceEndAt(reservation, settings)`（rules.md#grace-end）、`in_use` なら `reservation.end_at`。ほかの状態ならバグとして例外を投げる |
| `releasedRange(settings, nowMin)` | `settings`：同じ | `{ days, since }`。`days` は `settingAt(settings, 'released_days', nowMin)`、`since` は `nowMin − days × DAY_MS` |

- `deadline` は予約済でも開始前のものにも返す。値は「猶予の終わりと終了時刻のうち早いほう」で開始時刻によらず決まる（screens-and-api.md#api-list）。猶予の残りを出すのは開始時刻を過ぎたものだけで、それを決めるのは画面（screens/user.md#remaining）。
- `deadline` は自動の変化の起きる時刻と同じにする。予約済は `dueTransitions`（rules.md#due-transitions）の無断不使用の時刻、利用中は自動の終了の時刻と同じ値になる。残りが 0 になった時点で状態が変わる（VIW-7）ことが、この式の共有で守られる。
- 期間は、秒を切り捨てた現在時刻から `日数 × 24時間` さかのぼった時刻以降（VIW-6、TIM-6、screens-and-api.md#requirement-notes）。境界の `since` を含む（rules/my-reservations.md#list-and-cancel）。日本に夏時間はないので、`日数 × DAY_MS` で日数分の24時間になる（time-and-concurrency.md#time-representation）。日の区切り（0:00）にはそろえない。
- 日数は表示する時点（`nowMin`）の値を使う（rules.md#setting-history、RSV-25 の表の下の注）。変更した後の表示から使われる。
- `days` は応答の `released_days` に入る（api/my-reservations.md#list）。画面は見出しの「N日以内」に使う。

テストの観点（ルールの層）：

| ID | 確かめること |
|---|---|
| VIW-7（`deadlineAt`） | 予約済 [10:00, 11:00) は 10:15（猶予 15分）。予約済 [10:00, 10:05) は 10:05。利用中 [9:00, 11:00) は 11:00。開始前の予約済 [13:00, 14:00) は 13:15。取消の予約で例外を投げる |
| VIW-6（`releasedRange`） | 初期データだけなら `days` は 7、`since` は `nowMin − 7 × 86400000`。`released_days` を 1 に変えた履歴（`effective_at` が `nowMin` ちょうど）なら `days` は 1（「以下」で引く） |
