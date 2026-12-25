# 利用開始と利用終了の判定

関数の形と、確かめる順、自動の変化は rules.md にある。

## 利用開始（`src/rules/reservations.js`。RSV-14〜RSV-16, RSV-6, TIM-4） {#begin}

要件ごとの関数（rules.md#two-steps）を2つ足す。条件は rules/reservations.md#create の関数と同じで、返すコードが違う（実装では rules/reservations.md#create の関数を呼び、断ったときにコードを置き換えてよい）。

| 関数 | 段 | 確かめること | コード |
|---|---|---|---|
| `checkBeginLength(nowMin, end, limitMinutes)` | 6 | `checkLength(nowMin, end, limitMinutes)` と同じ（RSV-6「開始時刻より前の利用開始（RSV-15）」、RSV-15「変更後の長さにも上限を適用する」） | `RULE_BEGIN_LENGTH` |
| `checkBeginOverlap(deviceActive, nowMin, start, excludeId)` | 8 | `checkOverlap(deviceActive, nowMin, start, excludeId)` と同じ。`[nowMin, 開始)` に、その予約を除く予約済・利用中がない（RSV-15「現在時刻から開始時刻までの間に、同じ機器を確保している他の予約がない」、TIM-2） | `RULE_BEGIN_OVERLAP` |

操作ごとの関数：

| 関数 | 引数 |
|---|---|
| `checkBegin({ user, reservation, nowMin, settings, deviceActive })` | `user`：識別の組で引いた利用者（api/me.md#acting-user。なければ `null`）。`reservation`：store が番号で引いた予約（状態を問わない。なければ `null`）。`settings`：数値の履歴の全件（rules.md#setting-history）。`deviceActive`：その予約の機器の予約済・利用中の全件（その予約自身を含む） |

下の表で、`r` は `reservation`、「前倒し」は `nowMin < r.start_at` をいう。

| 段 | 確かめること | コード |
|---|---|---|
| 1 | （`api/` が先に確かめる）`validateRole` → `validateStudentId` | `INPUT_ROLE`・`INPUT_STUDENT_ID` |
| 2 | `user` が `null` でない → `r` が `null` でなく、`r.user_id` が `user.id` と同じ（rules/my-reservations.md#list-and-cancel の `checkCancel` と同じ） | `NOT_FOUND_USER` → `NOT_FOUND_RESERVATION` |
| 3 | `r.status` が `reserved` | `STATE_NOT_RESERVED` |
| 4・5 | なし（下の注） | ― |
| 6 | 前倒しのときだけ `checkBeginLength(nowMin, r.end_at, settingAt(settings, 'max_length_minutes', nowMin))` | `RULE_BEGIN_LENGTH` |
| 7 | なし（件数は変わらない。予約済も利用中も RSV-4 で数える） | ― |
| 8 | 前倒しのときだけ `checkBeginOverlap(deviceActive, nowMin, r.start_at, r.id)` | `RULE_BEGIN_OVERLAP` |

受け付けるときは `{ ok: true, start }` を返す（rules.md#return-value の「ルールで決まる値」。RSV-15, TIM-4）。`start` は、前倒しなら `nowMin`、そうでなければ `r.start_at`。`api/` はこの `start` をそのまま `start_at` に書く（api/reservation-begin-finish.md#begin）。

- 段 4・5 を確かめない。自動の変化を反映した後のデータ（rules.md#preconditions）では、予約済は必ず `nowMin < min(開始 + 猶予, 終了)` になっている（rules.md#due-transitions）。このため、猶予のうち（RSV-13）であること、猶予より短い予約では終了時刻まで（RSV-16）であること、終了 > `nowMin` は、段 3 を通れば必ず成り立つ。前倒しでも、新しい開始 `nowMin` は今の開始より前なので、終了 > 開始は必ず成り立つ。断る場合をテストで作れない判定を置かない（rules/walk-ins.md#create の段 5、rules/reservation-change.md#change の RSV-11 の終了の条件と同じ考え方）。
- 状態のコードは `STATE_NOT_RESERVED` を使う。利用開始できるのは予約済だけで、意味がそのまま合う。2回目の利用開始（すでに利用中）も成功として返さず、これで断る（rules/my-reservations.md#list-and-cancel の取消と同じ）。
- 前倒しでないとき（開始時刻ちょうど、猶予のうち）は、時刻を変えず段 6・8 を確かめない。時間帯は確保したときのままで、長さも重なりも変わらない。上限を下げた後でも、確保済みの予約は開始時刻を過ぎれば利用開始できる（RSV-25「すでに確保された予約は、数値の変更によって取り消されない」）。
- 前倒しの長さは RSV-12 の緩和を使わない。RSV-6 は前倒し（RSV-15）を、時間帯の変更（「ただし RSV-12 による」）と別に挙げているので、`nowMin` の時点の上限以下であることだけを確かめる。上限ちょうどの予約は前倒しできず、開始時刻まで待てば始められる。
- 前倒しを断るコードを rules/reservations.md#create のものと分ける。確保の `RULE_OVERLAP`・`RULE_LENGTH` は「時刻を直せば通る」ものだが、利用開始には入力がなく、「開始時刻まで待てば始められる」という意味になる。画面がコードだけで文を決められるように分ける（`RULE_DEVICE_BUSY`・`RULE_START_PASSED` と同じ考え方）。重なりと長さで別のコードにし、どちらのルールで断ったかをテストで確かめられるようにする（RSV-27）。
- 前倒しに「何分前から」の制限を置かない。要件にない。長さの上限（段 6）があるので、前倒しできるのは `nowMin` が「終了 − 上限」以降のときに限られる。
- 重なりは `[nowMin, 開始)` だけを見る（RSV-15 の書き方どおり）。`[開始, 終了)` は確保・変更の時点で重ならないことを確かめてあるので、`[nowMin, 終了)` を見ても結果は同じ。同じ人の予約も「他の予約」として断る（RSV-3）。終了時刻がちょうど `nowMin` の予約は、反映した後には解放されていて妨げない（RSV-22）。
- 猶予は書き換えた開始時刻の時点の値になる。利用中になるので猶予はもう使わない（rules.md#due-transitions は利用中を終了時刻で見る）。
- `walk_in` は変えない。予約で始めたものは、利用中になっても件数に数える（RSV-5）。
- 機器は確かめない。予約済の予約の機器は削除されていない（rules/my-reservations.md#list-and-cancel）。

テストの観点（ルールの層）。時刻は例として `nowMin` = 10:00、長さの上限は初期値（1440分）：

| ID | 受け付ける | 断る |
|---|---|---|
| RSV-14（`checkBegin`） | 本人の予約済 [10:00, 11:00)（開始ちょうど）→ `start` は 10:00。[9:50, 11:00)（猶予のうち）→ `start` は 9:50 のまま | `user` が `null`（`NOT_FOUND_USER`）。`r` が `null`、他の利用者の予約（`NOT_FOUND_RESERVATION`） |
| RSV-14（状態） | 予約済 | 利用中（予約なしの利用で始めたものを含む）・取消・無断不使用・終了・管理者による取消・管理者による終了（`STATE_NOT_RESERVED`） |
| RSV-15（`checkBegin`） | 予約済 [10:30, 11:00) → `start` は 10:00。既存 [9:00, 10:00)（ちょうど `nowMin` に終わる）があっても受け付ける。既存 [10:00, 10:30) が取消・無断不使用・終了・管理者による取消・管理者による終了、または別の機器なら受け付ける | 既存 [10:00, 10:30)・[10:10, 10:20) の予約済、[9:00, 10:15) の利用中（どれも `RULE_BEGIN_OVERLAP`）。既存が同じ人の予約でも断る |
| RSV-15（`checkBeginOverlap`） | `[nowMin, 開始)` に重なる予約がない。`excludeId` の予約は除く | 1分でも重なる（[10:29, 10:30) に対して開始 10:30）。`RULE_BEGIN_OVERLAP` |
| RSV-6（`checkBeginLength`） | 予約済 [10:30, 翌 10:00) の前倒し（1440分ちょうど） | [10:30, 翌 10:01) の前倒し（1441分。`RULE_BEGIN_LENGTH`）。上限を 60 に変えた履歴（`effective_at` が `nowMin`）で [10:30, 11:01) の前倒し |
| RSV-6, RSV-25（前倒しでない） | 上限を 60 に変えた履歴で、確保済みの [10:00, 12:00)（120分）を開始ちょうどに利用開始 | ― |
| RSV-16（`checkBegin`） | 猶予 15分で [9:55, 10:05)（猶予より短い）の予約済を 10:00 に利用開始（反映した後のデータとして渡す） | ― |
| RSV-27（`checkBegin` の順） | ― | `user` が `null` で予約も `null` → `NOT_FOUND_USER`。他の利用者の利用中の予約 → `NOT_FOUND_RESERVATION`。本人の利用中で、前倒しなら重なる既存がある → `STATE_NOT_RESERVED`。長さ超えかつ重なり → `RULE_BEGIN_LENGTH` |

## 利用終了（`src/rules/reservations.js`。RSV-18, RSV-19, TIM-4, TIM-7） {#finish}

操作ごとの関数だけを足す（要件ごとの関数は状態の確かめだけで、段 3 に書く）。

| 関数 | 引数 |
|---|---|
| `checkFinish({ user, reservation, nowMin })` | `user`・`reservation`：`checkBegin`（#begin）と同じ |

| 段 | 確かめること | コード |
|---|---|---|
| 1 | （`api/` が先に確かめる）`validateRole` → `validateStudentId` | `INPUT_ROLE`・`INPUT_STUDENT_ID` |
| 2 | `user` が `null` でない → `r` が `null` でなく、`r.user_id` が `user.id` と同じ（rules/my-reservations.md#list-and-cancel の `checkCancel` と同じ） | `NOT_FOUND_USER` → `NOT_FOUND_RESERVATION` |
| 3 | `r.status` が `in_use` | `STATE_NOT_IN_USE` |
| 4〜8 | なし（下の注） | ― |

受け付けるときは `{ ok: true, end: nowMin }` を返す（rules.md#return-value の「ルールで決まる値」。RSV-18, TIM-4）。`api/` はこの `end` をそのまま `end_at` に書く（api/reservation-begin-finish.md#finish）。

- 段 4 を確かめない。反映した後のデータ（rules.md#preconditions）では、終了時刻が `nowMin` 以下の利用中はすでに終了になっている（RSV-19）。段 3 を通った利用中は必ず `nowMin < r.end_at` で、新しい終了 `nowMin` は今の終了より前になる。
- 段 5 を当てはめない（TIM-7、rules.md#check-order の注）。利用中の開始は必ず `nowMin` 以下なので、新しい終了 `nowMin` は開始以上になる。開始と同じ分に終えたら長さ0（開始 = 終了）になり、それを認める。
- 段 6〜8 はない。時間帯を縮めるだけで、長さ・件数・重なりは悪くならない。
- 予約なしの利用で始めたものも同じに扱う（RSV-17「利用中の予約として扱う」）。
- 状態のコードは新しく `STATE_NOT_IN_USE` にする。基本設計（screens-and-api.md#response-format）で例に挙げた名前。予約済の利用終了、2回目の利用終了（すでに終了）もこれで断る。
- 管理者による終了（MNG-3）は別の関数にする。本人のものかの確かめ（段 2）がなく、`cause` を書く（rules/admin-reservations.md#cancel-and-finish の `checkAdminFinish`）。

テストの観点（ルールの層）。時刻は例として `nowMin` = 10:00：

| ID | 受け付ける | 断る |
|---|---|---|
| RSV-18（`checkFinish`） | 本人の利用中 [9:00, 11:00) → `end` は 10:00。予約なしの利用で始めたもの（`walk_in = 1`）も同じ | `user` が `null`（`NOT_FOUND_USER`）。`r` が `null`、他の利用者の予約（`NOT_FOUND_RESERVATION`） |
| TIM-7（`checkFinish`） | 利用中 [10:00, 11:00)（同じ分に始めた）→ `end` は 10:00（長さ0） | ― |
| RSV-18（状態） | 利用中 | 予約済・取消・無断不使用・終了・管理者による取消・管理者による終了（`STATE_NOT_IN_USE`） |
| RSV-27（`checkFinish` の順） | ― | `user` が `null` で予約も `null` → `NOT_FOUND_USER`。他の利用者の終了済みの予約 → `NOT_FOUND_RESERVATION`（`STATE_` にならない） |
