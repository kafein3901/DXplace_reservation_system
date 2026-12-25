# 自分の予約と取消の API

すべての API に共通のことは api.md にある。

## `POST /api/my/reservations`（自分の予約の一覧。RSV-7, VIW-6, VIW-7, MNG-1, TIM-1） {#list}

利用者の画面の「自分の予約」を開いたとき・「最新にする」を押したとき・操作の後・残りが 0 になったとき・画面が前面に戻ったときに呼ぶ（VIW-3, VIW-7。screens/user.md#my-reservations）。経路の表では、認証の種類は「利用者」、包むかは「包まない」。識別の組を送るので `POST` にする（screens-and-api.md#acting-user）。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `role`・`student_id` | 文字列 | できない | 識別の組（api/me.md#acting-user） |

処理：

1. 準備：本文を読む。利用者の Cookie の値のハッシュを求める（api/session.md#proof の 1）。
2. `clock()` で現在時刻を取り、`nowMin = floorMinute(now)`。
3. 共2（`Origin`）→ 共3（api/session.md#proof の 2）→ 共4（本文が JSON のオブジェクトで、`role`・`student_id` が文字列であること）。
4. 段 1：`validateRole` → `validateStudentId`（api/me.md#acting-user）。
5. `transactionSync` の中で：
   1. 自動の変化を反映する（rules.md#auto-transitions）。
   2. store が引く：識別の組の利用者（api/me.md#acting-user）、数値の履歴の全件、その利用者の予約済・利用中の全件（`reservations_user_status`。schema.md#indexes）に `devices` を結合して機器の `name` を付けたもの。利用者が `null` なら予約は空の配列とする。
   3. `releasedRange(履歴, nowMin)`（rules/view.md#remaining-and-released）で `{ days, since }` を求める。
   4. store が、その利用者の予約を `user_id = ? AND released_at >= since` で引き（`reservations_user_released`。schema.md#indexes）、`devices` を結合して機器の `name` を付ける。状態では絞らない。利用者が `null` なら空の配列とする。
   5. `checkMyReservations({ user, userActive, released, since })`（rules/my-reservations.md#list-and-cancel）。断られたら、そのコードを返す（反映した自動の変化は残る。api/devices.md#create）。
   6. 返された `reservations` の1件ごとに `deadlineAt(予約, 履歴)`（rules/view.md#remaining-and-released）を求める。
6. 成功を返す（`Set-Cookie` で期限を延ばす。api/session.md#proof）。

決めたことと理由：

- `POST` でも `Origin` を確かめる（共2）。読むだけの API だが、`GET` 以外は共2 を当てはめるという決まり（api.md#common-checks）の例外を作らない。
- 段 1 で断るときは何も書かない。自動の変化も反映しない（api/reservations.md#create と同じ）。
- 自動の変化を反映してから引く（RSV-21）。猶予を過ぎた予約済は無断不使用、終了時刻を過ぎた利用中は終了になっていて、確保中の一覧に出ず、確保を解かれた予約の一覧に出る（`released_at` はルール上の時刻）。
- 機器の名前は現在の値を返す（MNG-1）。予約は機器の番号だけを持ち、表示のたびに `devices` から引く。予約済・利用中の予約がある機器は削除されていない（rules/my-reservations.md#list-and-cancel）。確保を解かれた予約の機器は削除されていることがあり、そのときは削除の時点の名前（`devices` の行に残る。MNG-1）になる。
- 予約なしの利用で始めたものも出す（rules/my-reservations.md#list-and-cancel）。確保中の一覧にも、確保を解かれた予約の一覧にも出す（VIW-6）。
- 期間の日数は、その要求の `nowMin` の時点の値を使う（rules.md#setting-history）。数値を変えた後の要求から新しい期間で返す（RSV-25 の表の下の注）。
- `now` と `now_ms` の2つを持つ。`now` は分に切り捨てた文字列で、入力の初期値や操作の出し分けに使い（api/reservations.md#day と同じ形）、`now_ms` は残りの時間を秒の単位で数える基準に使う（VIW-7）。`now` を秒まで含む形に変えると、すでにある画面の使い方が変わる（api.md#version-mismatch の決まり）ので、別の項目として足す。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `now` | 台帳の現在時刻（`formatDateTime(nowMin)`）。画面は、どの操作を出すか（開始時刻の前か、など）をこれと各予約の時刻から決め、端末の時計に頼らない（TIM-1。api/reservations.md#day と同じ） |
| `now_ms` | 台帳がこの要求で `clock()` から1回だけ取った時刻そのもの（1970-01-01 00:00 UTC からのミリ秒の数値。秒以下を切り捨てない）。画面は残りの時間の基準の時刻をこれから作る（VIW-7、screens/user.md#remaining） |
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
| `deadline` | 残りを数える期限（`formatDateTime` の値）。予約済は猶予の終わりと終了時刻のうち早いほう（開始前の予約済にも入れる）、利用中は終了時刻（`deadlineAt`。rules/view.md#remaining-and-released） |

`released` の1つ：

| 項目 | 内容 |
|---|---|
| `id`・`device_id`・`device_name`・`start`・`end` | `reservations` と同じ。`device_name` は削除した機器なら削除の時点の名前。`end` は利用した時間帯の終わり（終了・管理者による終了。schema.md#reservations） |
| `status` | `cancelled`・`no_show`・`admin_cancelled`・`finished`・`admin_finished` のどれか |
| `cause` | `admin_cancelled`・`admin_finished` のときは `admin_action`・`device_deleted` のどちらか（LOG-3）。ほかの状態では `null` |
| `released_at` | 確保を解かれた時刻（`formatDateTime(released_at)`。秒以下は出さない） |

- 名前・期生・学籍番号・`walk_in` は入れない。本人のもので、要件の表示に要らない（api/reservations.md#day と同じ考え方）。
- `released_at` は分までの文字列で返す。画面は分まで出す（screens-and-api.md#requirement-notes）。並びは台帳が秒を含む値で決めて返すので、画面は並べ直さない。ほかの時刻と同じ形にし、画面の表示の関数を使い回す。
- `deadline` も境界の時刻の形（分まで）で返す。期限は分の倍数（猶予の終わりと終了時刻はどちらも分の倍数。time-and-concurrency.md#time-representation）なので、分までの形で失うものがない。

返しうるコード（確かめる順）：`NOT_FOUND_API` → `AUTH_ORIGIN` → `AUTH_REQUIRED`・`AUTH_REVOKED` → `INPUT_BODY` → `INPUT_ROLE` → `INPUT_STUDENT_ID`（段 1）→ `NOT_FOUND_USER`（段 2）。

記録：読むだけなので書かない。反映した自動の変化は記録する（logging.md#events）。

## `POST /api/reservations/{id}/cancel`（取消。RSV-8, RSV-23, LOG-3） {#cancel}

利用者の画面の「自分の予約」で、予約済の予約の「取消」を押したときに呼ぶ。経路の表では、認証の種類は「利用者」、包むかは「包まない」。

要求：

| もの | 内容 |
|---|---|
| パスの `{id}` | 予約の番号。正の整数の形でなければ `NOT_FOUND_API`（api.md#request） |
| 本文の `role`・`student_id` | 識別の組（api/me.md#acting-user）。文字列で、省略できない |

処理：

1. 準備：本文を読む。利用者の Cookie の値のハッシュを求める（api/session.md#proof の 1）。
2. `clock()` で現在時刻 `now` を取り、`nowMin = floorMinute(now)`。
3. 共2（`Origin`）→ 共3（api/session.md#proof の 2）→ 共4（本文が JSON のオブジェクトで、`role`・`student_id` が文字列であること）。
4. 段 1：`validateRole` → `validateStudentId`（api/me.md#acting-user）。
5. `transactionSync` の中で：
   1. 自動の変化を反映する（rules.md#auto-transitions）。
   2. store が引く：識別の組の利用者（api/me.md#acting-user）、`{id}` の予約（状態を問わない。なければ `null`）。
   3. `checkCancel`（rules/my-reservations.md#list-and-cancel）。断られたら、そのコードを返す（反映した自動の変化は残る。api/devices.md#create）。
   4. 予約の `status` を `cancelled`、`released_at` を `now`（記録の `at` と同じ。schema.md#reservations）にする。`cause` は `NULL` のまま、`start_at`・`end_at` は変えない。記録を書く。
6. 成功を返す（`Set-Cookie` で期限を延ばす。api/session.md#proof）。

決めたことと理由：

- 予約は番号だけで引き、本人のものかは rules が確かめる（rules.md#two-steps）。SQL に `user_id = ?` を入れると、判定が SQL に入る（rules.md#store-and-rules）。
- 段 1 で断るときは何も書かない。自動の変化も反映しない（api/reservations.md#create と同じ）。
- 自動の変化を先に反映する（RSV-22）。猶予の終わりがちょうど `nowMin` の予約済は 手順 5.1 で無断不使用になり、取消は `STATE_NOT_RESERVED` になる。猶予の中なら開始時刻を過ぎていても取り消せる。
- 直ちに解放する（RSV-8）。状態を `cancelled` にした時点で重なり・件数の対象から外れる（rules/reservations.md#create は状態で数える）。同じ時間帯を続けて確保できる。
- ほぼ同時の操作（RSV-23）では、3 の後から 5 の終わりまでに `await` がないので、包まなくても割り込まれない。同じ予約への取消を2つ同時に送ると、後の要求は `STATE_NOT_RESERVED`。取消と利用開始・機器の削除・管理者による取消が同時なら、先に処理された方の結果の状態を見て、後の方が断られる。
- 時刻は秒を切り捨てない（TIM-5）。取消は時間帯の境界を決めないので、記録の `at` は `now` のまま。

応答の `data`：api/reservations.md#create と同じ形（`id`・`device_id`・`start`・`end`・`status`）。`status` は `cancelled`。画面は成功したら自分の予約と予約状況を取り直す（VIW-3）。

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

記録（`events`。LOG-1, LOG-3）：`at = now`、`actor_kind = 'user'`、`kind = 'reservation_status'`、`reservation_id`・`device_id`・`user_id` はその予約の値、`actor_admin_id`・`admin_id` は `NULL`、`detail` は `{"from": "reserved", "to": "cancelled"}`（時刻を書き換えないので `start_at`・`end_at` は入れない。schema.md#events）。断ったときは書かない（反映した自動の変化の記録を除く）。

## 台帳の層のテストの観点（自分の予約・取消） {#test-points}

| ID | 確かめること |
|---|---|
| RSV-7 | 予約済2件（別の機器）と予約なしの利用の利用中1件がある利用者で呼ぶと、3件が開始時刻の順で出る。取消・無断不使用・終了・管理者による取消・管理者による終了の予約、他の利用者の予約は出ない。予約がなければ `reservations` は空の配列 |
| RSV-7 | `now` が `formatDateTime(nowMin)`。`reservations` の1つの項目が `id`・`device_id`・`device_name`・`start`・`end`・`status`・`deadline` だけで、学籍番号・名前を含まない |
| VIW-7 | 時計が 10:00:30.123 のとき、`now_ms` がその値そのもの（切り捨てない数値）で、`now` は `…T10:00`。`deadline` は、予約済 [9:55, 11:00) が `…T10:10`、予約済 [9:58, 10:05) が `…T10:05`、開始前の予約済 [13:00, 14:00) が `…T13:15`、利用中 [9:00, 11:00) が `…T11:00`。猶予を変えた後も、開始時刻の時点の猶予で求める（RSV-26） |
| VIW-7, RSV-21 | `deadline` が `…T10:10` の予約済は、時計を 10:10:00 にして呼ぶと `reservations` から消え、`released` に `no_show`・`released_at` が `…T10:10` で出る |
| VIW-6 | `released` に、取消・無断不使用・終了・管理者による取消・管理者による終了（予約なしの利用で始めたものを含む）が `released_at` の新しい順で出る。同じ `released_at`（機器の削除で同時に取り消された2件）なら番号の大きい順。他の利用者の予約、予約済・利用中は出ない。予約がなければ空の配列 |
| VIW-6 | `released_days` が 7 のとき、`released_at` が `nowMin − 7日` ちょうどの予約は出て、その1ミリ秒前のものは出ない。`released_days` を 1 に変えると、次の要求から `released_days` が 1 で、1日より前に解かれた予約が出ない |
| VIW-6, LOG-3 | `released` の `cause` は、管理者による取消が `admin_action`、機器の削除が `device_deleted`、管理者による終了が `admin_action`、ほかは `null`。削除した機器の予約の `device_name` は削除の時点の名前。1つの項目が `id`・`device_id`・`device_name`・`start`・`end`・`status`・`cause`・`released_at` だけ |
| VIW-6 | `released_at` が経路ごとに正しい（schema.md#reservations）：自動の無断不使用と自動の終了はルール上の時刻（分の倍数）、取消・利用終了・管理者による取消・管理者による終了・機器の削除は秒を含む操作の時刻で、どれも記録の `at` と同じ値。利用開始・時間帯の変更では `NULL` のまま |
| VIW-6 | 確保を解かれた自分の予約の SQL を `EXPLAIN QUERY PLAN` で見ると `reservations_user_released` を使う（schema.md#indexes） |
| MNG-1 | 機器の名前を変えた後の一覧では、`device_name` が新しい名前 |
| RSV-21 | 開始時刻＋猶予を過ぎた予約済、終了時刻を過ぎた利用中は一覧に出ず、それぞれ無断不使用・終了になっている（記録は自動・ルール上の時刻）。段 1 で断ったときは変わらない |
| RSV-8 | 本人の予約済を取り消すと `status` が `cancelled`（`cause` は `NULL`、`start_at`・`end_at` は変わらない）になり、応答の `status` が `cancelled`。`reservation_status` が1行でき、`detail` が `{"from":"reserved","to":"cancelled"}`、`actor_kind = 'user'`、`at` は秒を切り捨てていない時刻 |
| RSV-8 | 取り消した直後に、同じ人が同じ機器の同じ時間帯を確保できる（解放）。件数の上限に達していた人が、1件取り消すと確保できる |
| RSV-8 | 開始時刻を過ぎて猶予の中の予約済は取り消せる。開始時刻＋猶予がちょうど `nowMin` の予約済は無断不使用になり（記録は自動）、取消は `STATE_NOT_RESERVED`（409） |
| RSV-8 | 2回目の取消、利用中（予約なしの利用で始めたものを含む）の取消は `STATE_NOT_RESERVED` で、表と `events` が変わらない |
| RSV-8 | 他の利用者の予約（予約済でも取消済みでも）、ない番号は `NOT_FOUND_RESERVATION`（404）で、表が変わらない |
| USR-4 | 識別の組の利用者がいなければ、一覧・取消とも `NOT_FOUND_USER` |
| RSV-23 | 同じ予約への取消を2つ同時に送ると、1つが成功し、もう1つが `STATE_NOT_RESERVED`。記録の `reservation_status` は1行 |
| USR-2 | 一覧・取消とも、Cookie がないと `AUTH_REQUIRED`、`Origin` がないと `AUTH_ORIGIN`。管理者の Cookie だけでも `AUTH_REQUIRED`（ADM-1） |
| API | 取消の `{id}` が `0`・`01`・`abc` なら `NOT_FOUND_API`。証明が有効で本文に `role` がないと `INPUT_BODY` |
| RSV-7 | 自分の予約の SQL を `EXPLAIN QUERY PLAN` で見ると `reservations_user_status` を使う（schema.md#indexes） |
