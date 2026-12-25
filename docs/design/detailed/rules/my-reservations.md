# 自分の予約と取消の判定

関数の形と、確かめる順、自動の変化は rules.md にある。

## 自分の予約・取消（`src/rules/reservations.js`。RSV-7, RSV-8, VIW-6） {#list-and-cancel}

操作ごとの関数：

| 関数 | 引数 |
|---|---|
| `checkMyReservations({ user, userActive, released, since })` | `user`：識別の組で引いた利用者（api/me.md#acting-user。なければ `null`）。`userActive`：その利用者の予約済・利用中の全件（全機器。機器の名前を付けたもの。api/my-reservations.md#list）。`released`：store が `user_id = ? AND released_at >= since` で引いたその利用者の予約（機器の名前を付けたもの。状態では絞らない）。`since`：rules/view.md#remaining-and-released の `releasedRange` が返した期間の始まり |
| `checkCancel({ user, reservation })` | `user`：同じ。`reservation`：store が番号で引いた予約（状態を問わない。なければ `null`） |

`checkMyReservations`：

| 段 | 確かめること・すること | コード |
|---|---|---|
| 1 | （`api/` が先に確かめる）`validateRole` → `validateStudentId` | `INPUT_ROLE`・`INPUT_STUDENT_ID` |
| 2 | `user` が `null` でない | `NOT_FOUND_USER` |
| ― | `userActive` のうち、状態が `reserved`・`in_use` のものを、開始時刻の順（同じなら番号の順）に並べる | ― |
| ― | `released` のうち、状態が `cancelled`・`no_show`・`admin_cancelled`・`finished`・`admin_finished` のどれかで、`released_at` が `null` でなく `since` 以上のものを、`released_at` の新しい順（同じなら番号の大きい順）に並べる | ― |

受け付けるときは `{ ok: true, reservations, released }` を返す。どちらも引数の要素をそのまま並べた配列（rules/view.md#day の `daySlots` と同じく、項目は選ばない）。

`checkCancel`：

| 段 | 確かめること | コード |
|---|---|---|
| 1 | （`api/` が先に確かめる）`validateRole` → `validateStudentId` | `INPUT_ROLE`・`INPUT_STUDENT_ID` |
| 2 | `user` が `null` でない → `reservation` が `null` でなく、`reservation.user_id` が `user.id` と同じ | `NOT_FOUND_USER` → `NOT_FOUND_RESERVATION` |
| 3 | `reservation.status` が `reserved` | `STATE_NOT_RESERVED` |
| 4〜8 | なし（時間帯を解放するだけで、時刻・長さ・件数・重なりに関わらない） | ― |

受け付けるときは `{ ok: true }` を返す（rules.md#return-value の「ルールで決まる値」はない）。

- 予約なしの利用で始めたものも一覧に出す（RSV-7, VIW-6）。RSV-1 で予約は予約なしの利用を含む。利用終了（RSV-18）と終了時刻の変更（RSV-10）をこの一覧から行うので、除くとその入口がなくなる。確保を解かれた予約も、VIW-6 が予約なしの利用を含めるとしている。
- 一覧でも状態を rules で確かめる。store は予約済・利用中だけを引くが、一覧に出す状態（RSV-7「予約済・利用中」）は rules が決める（rules.md#store-and-rules、rules/reservations.md#create と同じ）。確保を解かれた予約も、store は期間で引くだけで、出す状態と期間の境界は rules が決める。
- 期間の境界を含む（VIW-6、screens-and-api.md#requirement-notes）。`released_at` がちょうど `since` の予約は出す。store の条件（`released_at >= since`）は rules と同じ境界にし、rules が残すものを落とさない（rules.md#store-and-rules）。
- 同じ `released_at` は番号の大きい順に並べる。機器の削除で同じ時刻に取り消された予約などの並びを1つに決める。新しい順に合わせ、後に作った予約を先に出す。
- `released_at` が `null` の解かれた予約は出さない。版 2 の前に解かれ、記録から埋められなかったもの（schema.md#version-2）。store の条件にも入らない。
- 本人の予約でないときは、ないときと同じコードにする（rules.md#two-steps）。他の利用者の予約の番号を送っても、その予約があるかどうか・状態はわからない。状態の段 3 は本人の予約だとわかった後にだけ確かめる。
- 猶予の中の予約済は取り消せる（RSV-8）。開始時刻を過ぎていても、状態が予約済なら受け付ける（domain-model.md#requirement-notes）。猶予を過ぎた予約は反映した後には無断不使用なので、段 3 で断る（rules.md#preconditions、RSV-22。猶予の終わりがちょうど `nowMin` なら無断不使用が先）。
- すでに取消の予約、利用中の予約も `STATE_NOT_RESERVED` にする。2回目の取消を成功として返さない。結果の状態が取消とは限らず（無断不使用・管理者による取消もある）、何が起きたかが曖昧になるため。利用中の予約は利用終了（RSV-18）で終える。
- 削除した機器の予約は考えない。機器を削除すると予約済は管理者による取消になり、利用中があれば削除を断る（rules/devices.md#create-rename-delete）ので、予約済・利用中の予約の機器は必ず削除されていない。

テストの観点（ルールの層）：

| ID | 受け付ける | 断る |
|---|---|---|
| RSV-7（`checkMyReservations`） | 予約済・利用中（予約なしの利用で始めたものを含む）を開始時刻の順に返す。同じ開始時刻なら番号の順。別の機器の予約も合わせて返す。`userActive` が空なら空の配列。取消・無断不使用・終了などが混ざっていても落とす | `user` が `null`（`NOT_FOUND_USER`） |
| VIW-6（`checkMyReservations` の `released`） | 5つの終わりの状態（予約なしの利用で始めたものを含む）を `released_at` の新しい順に返す。同じ `released_at` なら番号の大きい順。`released_at` がちょうど `since` のものを返す（境界を含む）。秒を含む `released_at`（操作によるもの）と分の倍数のもの（自動の変化）が混ざっていても時刻の順。`released` が空なら空の配列 | `released_at` が `since` の1ミリ秒前のもの、`null` のもの、予約済・利用中のもの（store の誤りで混ざったとき）を落とす |
| RSV-8（`checkCancel`） | 本人の予約済。開始時刻を過ぎた予約済（猶予の中） | `user` が `null`（`NOT_FOUND_USER`）。`reservation` が `null`、他の利用者の予約（`NOT_FOUND_RESERVATION`）。本人の利用中・取消・無断不使用・終了・管理者による取消・管理者による終了（`STATE_NOT_RESERVED`） |
| RSV-27（`checkCancel` の順） | ― | `user` が `null` で予約も `null` → `NOT_FOUND_USER`。他の利用者の取消済みの予約 → `NOT_FOUND_RESERVATION`（`STATE_` にならない） |
