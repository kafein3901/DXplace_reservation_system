# 台帳の共通の処理

## 位置づけ {#position}

すべての API に共通する、受け渡しの形、1つの要求を処理する順、時刻、自動の変化の書き込み、排他を決める。API ごとの入出力は #api-docs の表にある文書に、判定の関数は process/rules.md#function-shape から始まる文書に書く。構成の方針は architecture.md#request-flow で決めてある。

## モジュール構造 {#modules}

Worker と台帳の共通の部分は、次のモジュールで作る。`src/ledger.js` が全体の順を持ち、機能ごとの処理は経路の表から呼ぶ。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/index.js` | Worker の入口。`/api/*` を台帳に渡し、ほかは「ない」と返す | `api/respond.js`、`ledger.js` |
| `src/ledger.js` | 台帳（Durable Object）。1つの要求を、時刻を取るところから応答まで順に進める | `api/auth.js`、`api/routes.js`、`api/respond.js`、`lib/body.js`、`lib/cookie.js`、`lib/time.js`、`store/migrations.js` |
| `src/api/routes.js` | 経路の表。メソッドとパスから、入口の種類、準備、処理の関数を引く | `api/admin-auth.js`、`api/admin-reservations.js`、`api/admin-users.js`、`api/devices.js`、`api/admins.js`、`api/me.js`、`api/maint.js`、`api/reservations.js`、`api/session.js`、`api/settings.js`、`api/shared-info.js`、`lib/hash.js` |
| `src/api/respond.js` | 応答を作る。理由のコードの頭から HTTP の状態コードを決める | 使わない |
| `src/api/auto.js` | 操作の前に自動の変化を反映し、操作と同じトランザクションで書く | `api/event.js`、`rules/transitions.js`、`store/events.js`、`store/reservations.js`、`store/settings.js` |
| `src/api/event.js` | 記録の1行のうち、操作した者と予約に共通の列を作る | 使わない |
| `src/api/user-input.js` | 利用者の操作に共通の、本文の検証と利用者の引き当てをする | `api/auto.js`、`api/respond.js`、`lib/body.js`、`lib/validate.js`、`store/users.js` |
| `src/lib/body.js` | 本文を読み、大きさと JSON の形を確かめる | 使わない |
| `src/lib/time.js` | 日本時間との換算、秒の切り捨て、10分の区切り | 使わない |
| `src/store/events.js` | `events` への書き込み | 使わない |
| `src/store/query.js` | 1行だけを引く共通の関数 | 使わない |

## 処理仕様 {#processing}

### 受け渡しの形 {#exchange}

#### 応答の形 {#response}

形は external.md#response-format のとおり。

| もの | 内容 |
|---|---|
| 成功 | HTTP 200、`{ "ok": true, "data": { … } }`。作成でも 201 などに分けない |
| 断る | コードの頭で決まる HTTP（process/error-codes.md#rules）、`{ "ok": false, "error": { "code": "…" } }` |
| 想定していない例外 | HTTP 500、`{ "ok": false }`（process/error-codes.md#rules） |
| ヘッダ | すべての応答に `Content-Type: application/json; charset=utf-8` と `Cache-Control: no-store`。証明を渡す・延ばす応答には `Set-Cookie`（process/credentials.md#proof） |

- `Cache-Control: no-store` を付けるのは、予約状況をいつも最新で返すため（VIW-3）と、名前などの個人の情報をブラウザや途中のキャッシュに残さないため。
- 例外は `handle` の一番外で受け止めて 500 に変える。`transactionSync` の中で起きた例外は、その前にトランザクションを取り消している（#exclusion）。`blockConcurrencyWhile` の中では、包んだ処理の中で受け止める（#exclusion の注意）。例外の中身は `console.error` に出すが、要求と応答の本文・Cookie・ヘッダの値は出さない（LOG-4, SEC-4。応答の本文には共有された情報の値が入ることがある。process/shared-info.md#set）。

#### 要求の形 {#request}

| もの | 決まり |
|---|---|
| `GET` | 本文を持たない。送られても読まない |
| `POST` | 本文は JSON のオブジェクト。16 KiB を超える本文は読まずに `INPUT_BODY`（external.md） |
| 知らない項目 | 無視する（断らない）。#version-mismatch の版の食い違いに備えるため |
| パスの `{id}` | 正の整数の形（先頭が0でない数字の並び）でなければ、その経路はないものとする（`NOT_FOUND_API`） |
| 識別の組・秘密の値 | 本文に入れ、URL（`?` の後ろ）に入れない（external.md#acting-user、external.md#shared-info-qr） |

- `Content-Type` は確かめない。本文を JSON として読めるかどうかだけを見る。CSRF の対策は `Origin` で行う（#common-checks）。
- 本文を読むときは、長さを確かめてから JSON に直す。16 KiB は、名前などの項目がいちばん長いときでも十分に収まり、大きな本文で台帳の処理を長引かせないための値。

### Worker と台帳の受け渡し {#worker-and-ledger}

#### Worker（`src/index.js`） {#worker}

1. パスが `/api/` で始まらなければ、`NOT_FOUND_API` を返す（静的ファイルは基盤が先に返している。architecture.md#components）。
2. `env.LEDGER.idFromName("ledger")` で台帳を引き、`stub.fetch(request)` に要求を手を加えずに渡し、応答をそのまま返す。

Worker はこれ以外に何もしない。版の食い違い（#version-mismatch）の影響を受けないようにするため。

#### 台帳（`src/ledger.js`） {#ledger}

- constructor で、版の適用を `blockConcurrencyWhile` に包んで行う（tables.md#migrations）。
- `handle(request, clock, routes = ROUTES)` も `ledger.js` に置く。#route-table の共通の流れを組み、経路は `routes`（既定は `src/api/routes.js` の表 `ROUTES`）から引く（architecture.md#code-layout）。
- `fetch(request)` は `handle(request, Date.now)` を呼ぶだけ。テストは `runInDurableObject` で `handle` を任意の時計で呼ぶ（#current-time, strategy.md#test-clock）。
- `routes` を差し替えられるのは、テストのためである。共通の流れ（cases/ledger.md#ledger-cases の経路・`Origin`・本文・ヘッダ・例外・時計・自動の変化）を、特定の API に頼らずに確かめるため、テストは自分で作った経路の表を渡す（例：書き込んだ後に例外を投げる処理）。`fetch` は表を渡さないので、本番の台帳にテスト用の経路は入らない（strategy.md#test-clock）。採らなかった案：共通の流れのテストを、最初の API（保守用の API）を通して書く。骨組みの作業の中で確かめられず、例外のテストには書き込んでから例外を投げる経路が要る。

#### 経路の表（`src/api/routes.js`） {#route-table}

API は1つの表に並べる。1行が1つの API。

| 列 | 内容 |
|---|---|
| メソッド・パス | `POST /api/reservations/{id}/cancel` など |
| 認証の種類 | 誰でも／利用者／管理者／保守（external.md#entrances） |
| 包むか | 処理全体を `blockConcurrencyWhile` で包むか（PBKDF2 を使う操作だけ。#exclusion）。省略は偽 |
| 処理 | `src/api/` の関数 |
| 本文を自分で確かめるか | #common-checks の例外（利用の開始・管理者の認証）だけ真。真なら `handle` は共4 を確かめず、読んだ結果（壊れていたかの印を含む）をそのまま処理に渡し、処理が上限 → 本文 → 認証の値の順に確かめる |
| API ごとの準備 | 省略できる。`await` が要る、その API だけの準備（管理者の認証の新しい証明とダミーのソルト。process/admin-auth.md#login の 1）。下の手順の 2 で、要求と読んだ本文（壊れていたかの印を含む）を渡して呼び、結果を処理に渡す（利用の開始の `k` のハッシュは本文から求めるため。process/session.md#start の 1） |

- 後の2列を置くのは、共通の流れ（共2 → 共3 → 共4）のまま、#common-checks の例外の順（上限 → 本文 → 認証の値）を処理の関数に任せるため。採らなかった案：認証の種類に「管理者の認証」を足し、共3 で上限だけを確かめる。利用の開始の「有効な証明があれば上限より先に成功」（process/session.md#start）が入らず、そのときにまた別の仕組みが要る。
- 管理者の API の期限を延ばすのも `handle` で行う（process/admin-auth.md#proof）。認証の種類が「管理者」で共3 を通った応答に、`Set-Cookie: adminCookie(受け取った値)` を付ける。処理がすでに `Set-Cookie` を付けた応答（認証を解く・自分自身の削除の `clearAdminCookie()`）と 500 には付けない。API ごとに書き忘れないよう1か所にまとめる。

`handle` はこの表を引き、すべての API に共通の流れを組む。API ごとの関数は、共通の流れの後の部分（process/rules.md#check-order の段 1〜8 と書き込み）だけを書く。

1. 経路を引く。なければ `NOT_FOUND_API`。
2. `await` が要る準備（architecture.md#request-flow の手順 1）：本文を読む（壊れていても、ここでは断らずに印を付ける）、Cookie の値の SHA-256、新しく渡す証明の値とそのハッシュ、共有された情報・保守用の鍵のハッシュ（process/credentials.md#proof、process/maint.md#maint-key）。パスワードを新しく設定する操作のソルトは、`crypto.getRandomValues` が同期の関数なので準備では作らず、判定がすべて通った後、PBKDF2 の直前に作る（process/maint.md#create-admin。断る要求にソルトを作らない）。
3. 現在時刻を `clock()` で1回だけ取る。包む API は、包んだ中で 2 の後に取る。
4. 同期の区間に入り、#common-checks の共通の順で確かめる。
5. API ごとの関数を呼ぶ（手順 4〜6 は `transactionSync` の中。#exclusion）。

API ごとの関数が共通に使う部品は、`src/api/` の次のファイルに置く。

| ファイル | 役割 |
|---|---|
| `auto.js` | `withAutoTransitions` が `transactionSync` を始め、自動の変化を反映してから、渡された処理を動かす（#auto-transition-writes） |
| `user-input.js` | `handleUserInput` が、識別の組を受け取る利用者の API の流れ（共4 → 段 1 → 反映 → 利用者を引く → 判定と書き込み）を組む（process/users.md#common・process/users.md#acting-user） |
| `attempts.js` | 認証の試行の上限を確かめ、失敗を数える（process/maint.md#maint-key・process/admin-auth.md#login・process/session.md#start） |
| `event.js` | 出来事の記録の、だれが・どの予約に、の列を組み立てる（tables.md#events） |
| `respond.js` | 応答を作る（#response）。判定の結果 `{ ok: true, data }` か `{ ok: false, code }` も応答に直す |
| `admin-accounts.js` | 保守用の API と管理者の API に共通の、管理者の作成と設定し直し（process/maint.md#create-admin・process/maint.md#reset-password） |

#### 実装で確かめること {#implementation-checks}

- `stub.fetch(request)` で、`CF-Connecting-IP` と `Origin` のヘッダが台帳にそのまま届くこと（台帳の層のテストでは、テストがヘッダを付けて呼ぶ）。
- Worker から台帳に渡した要求の本文を、台帳で読めること。

基盤で次のことを確かめた（2026-11-19、spike の `/headers`）。Worker が受けた要求をそのまま `stub.fetch(request)` で渡すと、台帳で `Origin`・`Cookie` のヘッダと本文が読めた。`CF-Connecting-IP` は、本番の基盤では送り元の IP の値が入り、手元の `wrangler dev` では `127.0.0.1` だった。台帳の層のテストでは、引き続きテストがヘッダを付けて呼ぶ。

#### 自動の変化の書き込み（RSV-13, RSV-16, RSV-19, RSV-21, LOG-3） {#auto-transition-writes}

各 API の「自動の変化を反映する（process/rules.md#auto-transitions）」は、`withAutoTransitions`（`src/api/auto.js`）が `transactionSync` の中で次を行う。

1. store が、予約済・利用中のうち開始時刻が `nowMin` 以下の予約を引く（`reservations_status_start`。process/rules.md#reservations-from-store、tables.md#indexes）。数値の履歴の全件も引く。
2. `dueTransitions(予約, 履歴, nowMin)`（process/rules.md#due-transitions）を呼ぶ。
3. 返された順に1件ずつ、予約の `status` を移る先（`no_show`・`finished`）にし、同じ `UPDATE` で `released_at` を起きる時刻（ルール上の時刻。下の手順の 4 の `at` と同じ値。tables.md#reservations）にする。`start_at`・`end_at`・`cause`・`walk_in` は変えない（RSV-16 の無断不使用も、RSV-19 の終了も、終了時刻はもとのまま）。
4. 1件ごとに `events` に1行書く。`at` は起きる時刻（ルール上の時刻。RSV-21）、`actor_kind = 'auto'`、`kind = 'reservation_status'`、`reservation_id`・`device_id`・`user_id` はその予約の値、`actor_admin_id`・`admin_id` は `NULL`、`detail` は `{"from": 前の状態, "to": 移る先}`（時刻を書き換えないので `start_at`・`end_at` は入れない。tables.md#events）。

- 反映した結果は、その要求が後で断られても残る（各 API の「反映した自動の変化は残る」）。例外が起きたときだけ、`transactionSync` が取り消す（#exclusion）。
- 読むだけの API でも書く（data-model.md#events）。

### 共通の確かめる順 {#common-checks}

process/rules.md#check-order の段 1 より前に、すべての API で次の順に確かめる。コードは process/error-codes.md の「共1〜共4」。

| 順 | 確かめること | コード | 当てはめない API |
|---|---|---|---|
| 共1 | 経路があるか | `NOT_FOUND_API` | ― |
| 共2 | `GET` 以外で、`Origin` が自分のサイトと一致するか | `AUTH_ORIGIN` | 保守用の API |
| 共3 | 認証（利用者・管理者の API は証明が有効か。利用の開始・管理者の認証・保守用の API は試行の上限と、送られた値） | `AUTH_*`、`LIMIT_ATTEMPTS` | `GET /api/session`（証明が有効かどうかを返すだけで、断らない） |
| 共4 | 本文を読めたか | `INPUT_BODY` | `GET` |

- 本文の誤りは、認証が通ってから返す。本文は #route-table の 2 で読んでおくが、壊れていたことは共3 の後に返す。認証されていない相手に、入力の形について何も教えないため。
- 利用の開始（`POST /api/session`）と管理者の認証（`POST /api/admin/login`）は例外にする。認証の値が本文に入っているので、本文が読めなければ認証を確かめられない。これらは共4 を共3 の前に確かめる。試行の上限（`LIMIT_ATTEMPTS`）は共4 より前に確かめ、上限を超えた相手には本文の誤りも教えない。利用の開始では、さらに上限より前に、すでに有効な証明を持つかを確かめ、持っていれば成功を返す（process/session.md#start）。
- 保守用の API は例外にしない。鍵は本文ではなくヘッダで送る（process/maint.md#calling）ので、ほかの API と同じく、鍵が通ってから本文の誤りを返す。
- 保守用の API で `Origin` を確かめない理由は次のとおり。`curl` は `Origin` を送らない。保守用の鍵はヘッダで送り、Cookie を使わないので、ほかのサイトから送らせる攻撃（CSRF）が成り立たない。
- `Origin` は完全に一致するかで比べる。要求の URL のオリジン（`new URL(request.url).origin`）と、`Origin` ヘッダの値が完全に一致すること。ヘッダがなければ断る。主要なブラウザは、同じサイトへの `fetch` の `POST` にも `Origin` を付ける。

### デプロイの直後の版の食い違い {#version-mismatch}

基盤の実測で、送り直した直後に新しい Worker が古い台帳を呼んだような応答が1回だけ返った（progress.md「基盤の実測で決めたこと」）。静的ファイル（画面）、Worker、台帳は、デプロイの直後の少しの間、別々の版で動くことがあるものとして扱う。

| 組み合わせ | 備え |
|---|---|
| Worker と台帳 | Worker は要求を手を加えずに渡すだけ（#worker）なので、どちらの版でも結果が変わらない。Worker のコードはふだん変えない |
| 画面と台帳 | API は足す形でだけ変える（下の決まり）。古い台帳は新しい項目を無視し（#request）、古い画面は応答の新しい項目を無視する。新しい API を古い台帳に送ると `NOT_FOUND_API` が返るので、画面は「再読み込みしてください」と出す |
| 台帳のコードと表 | 版の適用は台帳の constructor で行う（tables.md#migrations）ので、1つの台帳の中でコードと表が食い違うことはない。前の版のコードに戻すときは tables.md#change-rules による |

API を変えるときの決まり：

- 既存の API の、項目の名前・意味・値の形を変えない。消さない。
- 項目を足すときは、ない場合でも前と同じに動くようにする（要求に足す項目は省略できるものにする）。
- 返すコードを足すことはできる。画面は知らないコードに汎用の文を出す（process/error-codes.md#rules）。
- 意味を変えたいときは、新しい API を足す。

採らなかった案：画面と台帳が版の番号をヘッダで送り合い、食い違えば断る。仕組みが増えるわりに、食い違うのはデプロイの直後の短い間だけで、v0.1.0（公開しないベータ版）では得るものが小さい。

### 時刻の表し方 {#time-representation}

| 決まり | 内容 | 要件 |
|---|---|---|
| 持ち方 | すべての時刻を、1970-01-01 00:00 UTC からのミリ秒（整数）で持つ。JavaScript の `Date.now()` と同じ値 | ― |
| 境界の時刻 | 予約の開始・終了、数値の有効になる時刻は、60000（1分）の倍数だけを持つ | TIM-3 |
| 記録の時刻 | 実際の時刻（ミリ秒）のまま持つ。ただし自動の変化はルール上の時刻（分の倍数）になる | TIM-5, RSV-21 |
| 秒の切り捨て | `Math.floor(ms / 60000) * 60000` | TIM-4, TIM-6 |
| 日本時間 | 9時間（固定）を足して日付・時刻にする。日本に夏時間はないので、時期による違いはない | TIM-1 |
| 日の区切り | 日本時間の D 日は、[D 日 0:00, D+1 日 0:00) をミリ秒に直した範囲 | VIW-1, TIM-2 |

日本時間との差が時間単位なので、UTC で秒を切り捨てても日本時間で切り捨てても同じ結果になる。

日本時間との換算は `src/lib/time.js` だけで行う。API で時刻をどの形で受け渡すかは external.md で決める。受け取った境界の時刻に秒以下があれば断る（TIM-3）。

画面に表示するときは、端末のタイムゾーンによらず日本時間で表示する（`timeZone: 'Asia/Tokyo'` を指定する）。画面は、端末の時計の時刻を判定にも表示にも使わない（TIM-1）。現在時刻に関わる表示（残りの時間など）は、応答に入るサーバの時刻から数える（external.md#user-screens・external.md#time-format）。

### 現在時刻 {#current-time}

- 現在時刻は、`await` が要る準備（本文の読み取り、Cookie や共有された情報の SHA-256。process/credentials.md#proof）をすべて済ませた後、同期の区間（architecture.md 手順 2〜6）に入る直前に1回だけ取る。同じリクエストの中では、以後すべてこの値を使う。`blockConcurrencyWhile` で包む操作（#exclusion）は、包んだ中で取る。
  - 理由：リクエストを受けた時点で取ると、その後の `await` の間に、後から来たリクエストが先に処理されうる。すると、遅い時刻の自動の変化が反映された後に、早い時刻の操作が処理される（RSV-22 に反する）。例：A が 10:14:59 に時刻を取って `await` し、B が 10:15:00 に来て先に処理され、10:15 に終わる利用中の予約を「終了」にする。その後 A が `nowMin` = 10:14 で予約なしの利用を始めると、10:14 にはまだ利用中だった機器に重ねて確保できてしまう。同期の区間の直前で取れば、処理の順と時刻の順がそろう。
- この値から2つを作る。
  - `now`：実際の時刻。記録の時刻と、操作した時刻に使う（TIM-5）。
  - `nowMin`：`now` の秒を切り捨てたもの。判定と、境界の時刻を決めるのに使う（TIM-4, TIM-6）。
- 台帳の処理の本体は、時計（現在時刻を返す関数）を引数で受け取る形にする（`handle(request, clock)`）。本体は、上の位置で `clock()` を1回だけ呼ぶ。本番では `fetch` が `Date.now` を渡し、テストは任意の時刻を返す関数（`() => t`）を渡す（strategy.md#test-clock）。時刻の値そのものを渡す形にしないのは、取る位置を本体の中で決めるため。

### 自動で起きる変化の反映 {#auto-transitions}

台帳は、どのリクエストでも、認証と入力の形式を確かめた後に（architecture.md 手順 4）、`nowMin` までに起きるはずの変化をすべて反映する。読むだけのリクエストでも行う。

| 対象 | 起きる時刻（ルール上の時刻） | 変化 | 要件 |
|---|---|---|---|
| 予約済の予約 | 開始時刻＋猶予と終了時刻の、早いほう | 無断不使用 | RSV-13, RSV-16 |
| 利用中の予約 | 終了時刻 | 終了 | RSV-19 |

手順：

1. 予約済・利用中の予約のうち、起きる時刻が `nowMin` 以下のものを集める。
2. 起きる時刻の順（同じなら予約の番号の順）に並べ、1件ずつ状態を変え、ルール上の時刻で記録する（RSV-21）。
3. 1〜2 は、その後の操作と同じトランザクションで行う。

決めたことと理由：

- 「以下」で比べる。起きる時刻と同じ分に届いた操作は、変化の後に処理される。「自動の変化と操作が同じ時刻のときは、自動の変化が先に起きる」（RSV-22）を満たす。例：猶予が 10:15 に終わる予約に、10:15:30 に利用開始の操作が届いたら、先に無断不使用になり、操作は断られる。
- 猶予は開始時刻の時点の値を使う。猶予の長さは、数値の履歴のうち、有効になる時刻が開始時刻以下で最も新しいものを使う（RSV-26、data-model.md#setting-history）。数値の変更は `nowMin` から有効になり、`nowMin` 以下に起きる変化はすでに反映済みなので、変更がそれより前の変化を変えることはない（RSV-22, RSV-25）。
- 反映した結果は書き込む。読むだけのリクエストでも状態を書き換え、記録を足す。書き込まずに、読むたびに見かけの状態を計算する案は、計算が2か所に分かれ、自動の変化の記録（LOG-3）も別に書く必要があるので採らない。
- 順に並べる。v0.1.0 では、ある予約の変化がほかの予約の変化に影響しないので、順序は結果を変えない。それでも時刻順に並べて1件ずつ処理する形にしておく。FUT-5 でメンテナンスの開始・終了が加わると、順序が結果を左右するため（同じ時刻では時間帯の解放がメンテナンスの開始より先、メンテナンスの終了から猶予を数える、など）。そのときは、この並びに変化の種類と同じ時刻での優先順を足す。

6週間誰も使わなかった後でも、最初のリクエストでまとめて反映される（NFR-5）。

### 排他（RSV-23） {#exclusion}

#### 基本：`await` を挟まない {#no-await}

台帳はリクエストを1つずつ受けるが、処理の途中で `await` すると、その間に次のリクエストの処理が始まりうる。そこで、手順 2〜6（認証の確認から書き込みまで）を、`await` を挟まない同期的な処理として書く。DO の SQLite の API は同期的なので、これで書ける。

さらに手順 4〜6 を `ctx.storage.transactionSync()` の中で行う。途中で例外が起きたら、それまでの書き込み（自動の変化の反映を含む）がすべて取り消され、状態と記録が食い違わない。

#### 例外：ハッシュの計算 {#hashing-exception}

PBKDF2 は Web Crypto の非同期 API でしか計算できず、`await` が要る。しかも、データを確かめてからでないと計算できない。認証では、保存してあるソルトを読んでから計算する。アカウントの作成とパスワードの設定し直しではソルトを新しく作るので、値の上ではデータを読む前に計算できるが、試行の数と鍵（管理者の画面からなら管理者の認証）を確かめてから計算する。認証されていない相手に PBKDF2 の CPU を使わせないため（nonfunctional.md#attempt-limits）。確かめてから書き込むまでの間に割り込まれないように、どの操作も包む。対象は、管理者のパスワードを扱う操作（認証、アカウントの作成、パスワードの設定し直し。ADM-2）だけ。共有された情報は SHA-256 で、データを読む前に計算できるので対象にならない（process/credentials.md#secret-storage）。

これらの操作は、処理全体を `ctx.blockConcurrencyWhile()` で包む。包んでいる間、台帳はほかのリクエストを受けないので、ハッシュの計算の前後でデータが変わらない。現在時刻も包んだ中で取る（#current-time）。

- 理由：ほかの操作と同じく「1つずつ順に」と考えればよく、読む人が割り込みを気にしなくて済む（PRE-5）。
- 代償：ハッシュの計算のあいだ（約30ms、最大44ms。process/credentials.md#secret-storage）、ほかのリクエストが待たされる。NFR-3 の規模なら問題にならない。外部からの大量の試行で待ちが増える場合は、試行の制限（SEC-3）を、ハッシュを計算する前に確かめて減らす（process/credentials.md）。
- 注意：包んだ処理が例外を投げると、台帳が作り直される。包んだ処理の中では例外を必ず受け止め、断る応答に変えて返す。

採らなかった案：ハッシュの計算の前と後で別々に同期的な処理を行い、後で「前に読んだ値が変わっていないか」を確かめ直す。待たせずに済むが、確かめ直す項目を操作ごとに漏れなく挙げる必要があり、誤りやすい。`blockConcurrencyWhile` で困ることが実測でわかったら、この案に替える。

### API ごとの入出力 {#api-docs}

API ごとの入出力は、機能ごとの文書に分けて書く。どの文書も、API ごとに次を書く。

- 要求の項目（名前・型・省略できるか）
- 応答の `data` の項目
- 返しうるコード（確かめる順に）
- 記録に書くこと（LOG-1〜LOG-4）

| API | 機能 | 文書 |
|---|---|---|
| `POST /api/maint/admins`、`POST /api/maint/admins/{id}/reset-password` | 保守用の API（ADM-2） | [process/maint.md](maint.md) |
| `POST /api/admin/login`、`GET /api/admin/me`、`POST /api/admin/logout`、管理者の API に共通の証明の確かめ方 | 管理者の認証（ADM-2） | [process/admin-auth.md](admin-auth.md) |
| `POST /api/admin/shared-info` | 共有された情報の設定・変更（ADM-3） | [process/shared-info.md](shared-info.md) |
| `POST /api/session`、`GET /api/session`、利用者の API に共通の証明の確かめ方 | 利用の開始（USR-2） | [process/session.md](session.md) |
| `POST /api/me/register`、`POST /api/me/login`、`POST /api/me/change`、`POST /api/me/intro`、利用者の操作の API に共通の利用者の引き方 | 登録・ログイン・名前と期生の変更・自己紹介の保存（USR-3〜USR-11, LOG-1） | [process/users.md](users.md) |
| `GET /api/admin/devices`、`POST /api/admin/devices`、`POST /api/admin/devices/{id}/rename`、`…/delete`、`GET /api/devices` | 機器（MNG-1, MNG-2, VIW-1 の機器の一覧、VIW-4 の空きの一覧） | [process/devices.md](devices.md) |
| `GET /api/devices/{id}/day`、`POST /api/reservations` | 予約状況・確保（VIW-1, VIW-2, RSV-2〜RSV-6） | [process/reservations.md](reservations.md) |
| `POST /api/walk-ins` | 予約なしの利用（RSV-17, RSV-20） | [process/walk-ins.md](walk-ins.md) |
| `POST /api/my/reservations`、`POST /api/reservations/{id}/cancel` | 自分の予約・取消（RSV-7, RSV-8, VIW-6, VIW-7） | [process/my-reservations.md](my-reservations.md) |
| `POST /api/reservations/{id}/change` | 時間帯の変更（RSV-9〜RSV-12） | [process/reservation-change.md](reservation-change.md) |
| `POST /api/reservations/{id}/begin`、`…/finish` | 利用開始・利用終了（RSV-13〜RSV-16, RSV-18, RSV-19） | [process/reservation-begin-finish.md](reservation-begin-finish.md) |
| `GET /api/admin/devices/{id}/reservations`、`POST /api/admin/reservations/{id}/cancel`、`…/finish` | 予約の管理（MNG-3） | [process/admin-reservations.md](admin-reservations.md) |
| `GET /api/admin/settings`、`POST /api/admin/settings` | 数値の変更（RSV-25, RSV-26） | [process/settings.md](settings.md) |
| `GET /api/admin/admins`、`POST /api/admin/admins`、`POST /api/admin/admins/{id}/reset-password`、`…/delete` | 管理者のアカウント（ADM-2） | [process/admins.md](admins.md) |
| `GET /api/admin/users`、`POST /api/admin/users/{id}/intro/delete` | 利用者の自己紹介の管理（USR-11, LOG-4） | [process/users.md](users.md) |

## 基盤で確認したこと {#verified}

- `blockConcurrencyWhile` は、台帳を作るとき以外（リクエストの処理の中）で使っても、文書どおりに動く（2026-11-18 に Cloudflare 上で実測。architecture.md 実測の結果）。台帳の中で1.5秒待つ間に、ほかの書き込みを5本送って確かめた。包まないと5本とも割り込み、包むと割り込みは0本で、ほかのリクエストは包んだ処理が終わるまで待った。
- 同じ実測で、PBKDF2 は `await` を書いても途中でほかのリクエストに順番を譲らなかった。ただ、これは仕様として書かれていないので、頼らずに `blockConcurrencyWhile` で包む。

## 採らなかった案 {#rejected}

時刻と自動の変化については、次の案を採らなかった。

| 案 | 理由 |
|---|---|
| 時刻を「分」（整数）で持つ | 記録の時刻（TIM-5）はミリ秒が要り、単位が2つ混ざって取り違えやすい |
| 時刻を文字列（`2026-11-16T10:00+09:00` など）で持つ | 基盤の管理機能で読みやすいが、足し算・比較のたびに変換が要る。管理機能で見るときは SQL で日本時間に直せる（`datetime(列 / 1000, 'unixepoch', '+9 hours')`） |
| 日本時間の換算に `Intl` のタイムゾーン計算を使う | 日本は差が固定なので、足し算で足りる。読む人が `Intl` の仕様を知らなくてよい |
| 自動の変化を定期処理（Cron Triggers）で反映する | 定期処理の間の時刻に見た人には、反映されていない状態が見える（RSV-21）。見た時点の反映はどのみち要る |
| テスト用に時刻を差し替える API を本番に置く | RSV-24 |

API の共通の部分については、次の案を採らなかった。

| 案 | 理由 |
|---|---|
| 作成の成功を 201、本文なしを 204 などに分ける | 画面の扱いが増えるだけで、v0.1.0 の画面は `ok` を見れば足りる |
| 知らない項目があれば断る | デプロイの直後に、新しい画面が古い台帳に項目を足して送ると断られる |
| 本文の誤りを認証より先に返す（どの API でも） | 認証されていない相手に入力の形を教えることになる |
| `Content-Type: application/json` を必須にする | CSRF の対策は `Origin` で足りる。確かめる項目が増えるだけ |
| Worker でも経路や認証を確かめる | 処理が2か所に分かれ（architecture.md#rejected）、版の食い違いの影響も受ける |
| 画面と台帳で版の番号を突き合わせる | #version-mismatch |
| 保守用の鍵を本文や URL に入れる | process/maint.md#calling |
| 保守用の API でも、本文の誤りを鍵より先に返す | 鍵はヘッダにあり、本文がなくても確かめられる。鍵を知らない相手に入力の形を教えることになる（#common-checks） |
| `MAINT_KEY` の未設定と鍵の誤りを同じコードにする | 学校のアカウントが、シークレットの設定し忘れに気づけない（process/maint.md#maint-key） |
| PBKDF2 を、ソルトが手元にあるので準備（#route-table の 2）で計算する | 鍵を確かめる前に計算すると、鍵を知らない相手に CPU を使わせる（nonfunctional.md#attempt-limits） |
| 認証に成功したら、その相手の失敗の数を戻す | 仕組みが増える。固定の区切りで足りる（nonfunctional.md#attempt-limits） |
| 登録とログインを1つの API にし、名前の有無で分ける（`POST /api/me` を残す） | 断る理由と記録の有無が中身の組み合わせで変わる（external.md#acting-user） |
| 自己紹介を名前・期生の変更（`change`）の本文に足す | 名前・期生の置き換えと、自己紹介の記録・断る理由が1つの API に混ざる（external.md#acting-user） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 応答と要求の形（#response、#request） | RSV-27、VIW-3、SEC-4、LOG-4、PRE-5 | external.md#response-format |
| 台帳と経路の表（#ledger、#route-table） | USR-1、RSV-23、RSV-24、NFR-4 | architecture.md#request-flow |
| 共通の確かめる順（#common-checks） | USR-1、USR-2、ADM-1、ADM-2、SEC-3 | external.md#entrances |
| 版の食い違い（#version-mismatch） | NFR-4、PRE-5 | architecture.md#components |
| 時刻の表し方と現在時刻（#time-representation、#current-time） | TIM-1、TIM-2、TIM-3、TIM-4、TIM-5、TIM-6、VIW-7 | architecture.md#cross-cutting |
| 自動の変化の反映と書き込み（#auto-transitions、#auto-transition-writes） | RSV-13、RSV-16、RSV-19、RSV-21、RSV-22、RSV-26、LOG-3、NFR-5、FUT-5 | data-model.md#state-transitions |
| 排他（#exclusion） | RSV-23、ADM-2、ADM-3 | architecture.md#single-ledger |
