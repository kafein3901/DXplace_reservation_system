# 予約なしの利用の API

節の番号は [api.md](../api.md) の続きの番号で、文書の名前を付けない番号の参照は api.md の節を指す。8.x がどの文書にあるかは api.md 8 の表で引く。すべての API に共通のことは api.md にある。

## 8.27 `POST /api/walk-ins`（予約なしの利用。RSV-17, RSV-20, RSV-3, RSV-6, RSV-23, TIM-4, TIM-6, LOG-3）

利用者の画面の「予約なしの利用」で決定したときに呼ぶ。経路の表では、認証の種類は「利用者」、包むかは「包まない」。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `role`・`student_id` | 文字列 | できない | 識別の組（8.16） |
| `device_id` | 数値 | できない | 機器の番号。8.25 と同じ |
| `end` | 文字列 | できない | 終了時刻（`YYYY-MM-DDTHH:mm`、日本時間） |

開始時刻は受け取らない。`start` が送られても、知らない項目として無視する（2）。

処理：

1. 準備：本文を読む。利用者の Cookie の値のハッシュを求める（8.12 の 1）。
2. `clock()` で現在時刻 `now` を取り、`nowMin = floorMinute(now)`。
3. 共2（`Origin`）→ 共3（8.12 の 2）→ 共4（本文が JSON のオブジェクトで、`role`・`student_id`・`end` が文字列、`device_id` が正の安全な整数であること）。
4. 段 1：`validateRole` → `validateStudentId`（8.16）→ `parseDateTime(end)`（rules.md 6.8）。
5. `transactionSync` の中で：
   1. 自動の変化を反映する（rules.md 5）。
   2. store が引く：識別の組の利用者（8.16）、`device_id` の機器（削除した行も含む）、数値の履歴の全件、その機器の予約済・利用中の全件（`reservations_device_status`）。利用者の予約は引かない（件数を数えない。RSV-17）。機器が `null` なら機器の予約は空の配列とする（段 2 で断られるので使われない）。
   3. `checkWalkIn`（rules.md 6.11）。断られたら、そのコードを返す（反映した自動の変化は残る。8.19）。
   4. `reservations` に1行足す：`device_id`、`user_id`、`start_at` は `checkWalkIn` が返した `start`（= `nowMin`）、`end_at` は段 1 で直したミリ秒、`status = 'in_use'`、`cause = NULL`、`walk_in = 1`、`created_at = now`。記録を書く。
6. 成功を返す（`Set-Cookie` で期限を延ばす。8.12）。

決めたことと理由：

- 開始時刻は台帳が決める（RSV-17, TIM-4, RSV-24）。画面から開始を受け取ると、RSV-17 の「現在時刻から」を画面の改ざんで破れる。`api/` は `checkWalkIn` が返した値を書き、自分で時刻を決めない（rules.md 1.1）。
- 段 1 で断るときは何も書かない。自動の変化も反映しない（8.25 と同じ）。
- ほぼ同時の予約なしの利用・確保（RSV-3, RSV-23）では、3 の後から 5 の終わりまでに `await` がないので、包まなくても割り込まれない。同じ機器に2人が同時に送ると、後の要求は先の行（現在時刻を含む利用中）を見て `RULE_DEVICE_BUSY` になる。同じ機器への確保と同時なら、後の方が先の行との重なりで断られる。
- 時刻は、確かめる直前に取る（time-and-concurrency.md 2）。2 で同期の区間の直前に取るので、遅い時刻の自動の変化が反映された後に早い時刻の予約なしの利用が処理されることはない。
- 自動の変化を先に反映する（RSV-22）。終了時刻がちょうど `nowMin` の利用中は終了に、猶予の終わりがちょうど `nowMin` の予約済は無断不使用になり、その分から使い始められる。
- 機器の削除と同時に届いたとき（RSV-23）は、削除の後に処理されれば `NOT_FOUND_DEVICE`。前に処理されれば利用中の予約ができ、削除は `RULE_DEVICE_IN_USE` になる（8.21）。
- 状態の変化の記録は書かない。予約なしの利用は最初から利用中で、状態が移らない（domain-model.md 4 の `[*] --> 利用中`）。`walk_in_started` の1行で足りる（確保の `reservation_created` と同じ）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `id` | 予約の番号 |
| `device_id` | 機器の番号 |
| `start`・`end` | `formatDateTime` の値（`start` は `nowMin`、`end` は送られた値と同じ） |
| `status` | `in_use` |

8.25 と同じ形にする。画面は成功したら予約状況を取り直す（VIW-3）。

返しうるコード（確かめる順）：

| 順 | コード | 段 |
|---|---|---|
| 1 | `NOT_FOUND_API` | 共1 |
| 2 | `AUTH_ORIGIN` | 共2 |
| 3 | `AUTH_REQUIRED`・`AUTH_REVOKED` | 共3 |
| 4 | `INPUT_BODY` | 共4 |
| 5 | `INPUT_ROLE` → `INPUT_STUDENT_ID` → `INPUT_TIME` | 1 |
| 6 | `NOT_FOUND_USER` → `NOT_FOUND_DEVICE` | 2 |
| 7 | `RULE_PAST` | 4 |
| 8 | `RULE_LENGTH` | 6 |
| 9 | `RULE_DEVICE_BUSY` → `RULE_OVERLAP` | 8 |

`RULE_TIME_ORDER`・`RULE_COUNT` は返さない（rules.md 6.11）。

記録（`events`。LOG-1, LOG-3）：`at = now`、`actor_kind = 'user'`、`kind = 'walk_in_started'`、`reservation_id`・`device_id`・`user_id` はその予約の値、`actor_admin_id`・`admin_id` は `NULL`、`detail` は `{"start_at": ミリ秒, "end_at": ミリ秒}`（schema.md 2.9）。断ったときは書かない（反映した自動の変化の記録を除く）。

## 8.28 台帳の層のテストの観点（予約なしの利用）

| ID | 確かめること |
|---|---|
| RSV-17 | 時計が 10:00:30 のとき、`reservations` に1行でき（`in_use`、`walk_in = 1`、`start_at` は 10:00、`end_at` は入力をミリ秒に直した値、`created_at` は秒を切り捨てていない時刻）、応答の `data` の `start` が `…T10:00`。`walk_in_started` が1行でき、`detail` が `start_at`・`end_at`。`reservation_status` は書かれない。本文に `start` を入れても無視される |
| RSV-17（件数） | 予約済が上限（3件）ある利用者でも成功する。その後の確保も、予約なしの利用の行を数えずに判定される（8.26 の RSV-4 と合わせて） |
| RSV-20 | 現在時刻を含む利用中・予約済（猶予の間）がある機器は `RULE_DEVICE_BUSY`（409）で、行が増えない。自分の予約でも断る |
| RSV-3 | 10:30 に始まる予約済がある機器で、終了 10:30 は成功、10:31 は `RULE_OVERLAP` |
| RSV-6 | 1440分は成功、1441分は `RULE_LENGTH` |
| TIM-6 | 終了がちょうど `nowMin` は `RULE_PAST`（`RULE_TIME_ORDER` ではない） |
| TIM-3 | `end` に秒がある、ありえない日時は `INPUT_TIME`。`end` がない・数値なら `INPUT_BODY`。`device_id` が `"1"`・1.5・0 なら `INPUT_BODY` |
| USR-4 | 識別の組の利用者がいなければ `NOT_FOUND_USER` |
| MNG-1 | ない機器・削除した機器は `NOT_FOUND_DEVICE` |
| RSV-23 | 同じ機器に2つ同時に送ると、1つが成功し、もう1つが `RULE_DEVICE_BUSY` |
| RSV-22 | 終了時刻がちょうど `nowMin` の利用中がある機器、猶予の終わりがちょうど `nowMin` の予約済がある機器で成功し、先の予約はそれぞれ終了・無断不使用（記録は自動・ルール上の時刻） |
| RSV-21 | 段 2 以降で断っても、反映した自動の変化が残る。段 1 で断ったときは変わらない |
| VIW-1 | 予約なしの利用が予約状況に利用中として出る |
| USR-2 | Cookie がないと `AUTH_REQUIRED`。`Origin` がないと `AUTH_ORIGIN` |
