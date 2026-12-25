# API

- 関係する要件：PRE-5, PRE-11, USR-1〜USR-11, ADM-1〜ADM-3, TIM-1〜TIM-7, RSV-2〜RSV-27, VIW-1〜VIW-7, MNG-1〜MNG-4, LOG-1〜LOG-5, SEC-2〜SEC-4, NFR-3, NFR-4, FUT-1, FUT-4, FUT-5
- 前提：[architecture.md#components](../basic/architecture.md), [architecture.md#request-flow](../basic/architecture.md), [architecture.md#code-layout](../basic/architecture.md)（Worker は渡すだけ、手順 1〜7）、[screens-and-api.md#acting-user](../basic/screens-and-api.md)・[screens-and-api.md#api-list](../basic/screens-and-api.md)・[screens-and-api.md#time-format](../basic/screens-and-api.md)・[screens-and-api.md#response-format](../basic/screens-and-api.md)（API の一覧、応答の形）、[auth.md#entrances](../basic/auth.md), [auth.md#proof](../basic/auth.md), [auth.md#school-account](../basic/auth.md), [auth.md#attempt-limits](../basic/auth.md)（入口の種類、Cookie と Origin、保守用の鍵、試行の制限）、[time-and-concurrency.md#current-time](../basic/time-and-concurrency.md), [time-and-concurrency.md#exclusion](../basic/time-and-concurrency.md)（時刻を取る位置、`blockConcurrencyWhile`）、[error-codes.md](error-codes.md)、[schema.md#migrations](schema.md)（版の適用）

ここでは、すべての API に共通の受け渡しの形、Worker と台帳の受け渡し、デプロイの直後の版の食い違いへの備え、保守用の API の `curl` 手順の形を決める。API ごとの入出力と返しうるコードは、#api-docs の表にある文書に書く。

## 応答の形 {#response}

形は screens-and-api.md#response-format のとおり。

| もの | 内容 |
|---|---|
| 成功 | HTTP 200、`{ "ok": true, "data": { … } }`。作成でも 201 などに分けない |
| 断る | コードの頭で決まる HTTP（error-codes.md#rules）、`{ "ok": false, "error": { "code": "…" } }` |
| 想定していない例外 | HTTP 500、`{ "ok": false }`（error-codes.md#rules） |
| ヘッダ | すべての応答に `Content-Type: application/json; charset=utf-8` と `Cache-Control: no-store`。証明を渡す・延ばす応答には `Set-Cookie`（auth.md#proof） |

- `Cache-Control: no-store` を付けるのは、予約状況をいつも最新で返すため（VIW-3）と、名前などの個人の情報をブラウザや途中のキャッシュに残さないため。
- 例外は `handle` の一番外で受け止めて 500 に変える。`transactionSync` の中で起きた例外は、その前にトランザクションを取り消している（time-and-concurrency.md#exclusion）。`blockConcurrencyWhile` の中では、包んだ処理の中で受け止める（time-and-concurrency.md#exclusion の注意）。例外の中身は `console.error` に出すが、要求と応答の本文・Cookie・ヘッダの値は出さない（LOG-4, SEC-4。応答の本文には共有された情報の値が入ることがある。api/shared-info.md#set）。

## 要求の形 {#request}

| もの | 決まり |
|---|---|
| `GET` | 本文を持たない。送られても読まない |
| `POST` | 本文は JSON のオブジェクト。16 KiB を超える本文は読まずに `INPUT_BODY`（design-values.md） |
| 知らない項目 | 無視する（断らない）。#version-mismatch の版の食い違いに備えるため |
| パスの `{id}` | 正の整数の形（先頭が0でない数字の並び）でなければ、その経路はないものとする（`NOT_FOUND_API`） |
| 識別の組・秘密の値 | 本文に入れ、URL（`?` の後ろ）に入れない（screens-and-api.md#acting-user、auth.md#shared-info-qr） |

- `Content-Type` は確かめない。本文を JSON として読めるかどうかだけを見る。CSRF の対策は `Origin` で行う（#common-checks）。
- 本文を読むときは、長さを確かめてから JSON に直す。16 KiB は、名前などの項目がいちばん長いときでも十分に収まり、大きな本文で台帳の処理を長引かせないための値。

## Worker と台帳の受け渡し {#worker-and-ledger}

### Worker（`src/index.js`） {#worker}

1. パスが `/api/` で始まらなければ、`NOT_FOUND_API` を返す（静的ファイルは基盤が先に返している。architecture.md#components）。
2. `env.LEDGER.idFromName("ledger")` で台帳を引き、`stub.fetch(request)` に要求を手を加えずに渡し、応答をそのまま返す。

Worker はこれ以外に何もしない。版の食い違い（#version-mismatch）の影響を受けないようにするため。

### 台帳（`src/ledger.js`） {#ledger}

- constructor で、版の適用を `blockConcurrencyWhile` に包んで行う（schema.md#migrations）。
- `handle(request, clock, routes = ROUTES)` も `ledger.js` に置く。#route-table の共通の流れを組み、経路は `routes`（既定は `src/api/routes.js` の表 `ROUTES`）から引く（architecture.md#code-layout）。
- `fetch(request)` は `handle(request, Date.now)` を呼ぶだけ。テストは `runInDurableObject` で `handle` を任意の時計で呼ぶ（time-and-concurrency.md#current-time, time-and-concurrency.md#test-clock）。
- `routes` を差し替えられるのは、テストのためである。共通の流れ（#test-points の経路・`Origin`・本文・ヘッダ・例外・時計・自動の変化）を、特定の API に頼らずに確かめるため、テストは自分で作った経路の表を渡す（例：書き込んだ後に例外を投げる処理）。`fetch` は表を渡さないので、本番の台帳にテスト用の経路は入らない（time-and-concurrency.md#test-clock）。採らなかった案：共通の流れのテストを、最初の API（保守用の API）を通して書く。骨組みの作業の中で確かめられず、例外のテストには書き込んでから例外を投げる経路が要る。

### 経路の表（`src/api/routes.js`） {#route-table}

API は1つの表に並べる。1行が1つの API。

| 列 | 内容 |
|---|---|
| メソッド・パス | `POST /api/reservations/{id}/cancel` など |
| 認証の種類 | 誰でも／利用者／管理者／保守（auth.md#entrances） |
| 包むか | 処理全体を `blockConcurrencyWhile` で包むか（PBKDF2 を使う操作だけ。time-and-concurrency.md#exclusion）。省略は偽 |
| 処理 | `src/api/` の関数 |
| 本文を自分で確かめるか | #common-checks の例外（利用の開始・管理者の認証）だけ真。真なら `handle` は共4 を確かめず、読んだ結果（壊れていたかの印を含む）をそのまま処理に渡し、処理が上限 → 本文 → 認証の値の順に確かめる |
| API ごとの準備 | 省略できる。`await` が要る、その API だけの準備（管理者の認証の新しい証明とダミーのソルト。api/admin-auth.md#login の 1）。下の手順の 2 で、要求と読んだ本文（壊れていたかの印を含む）を渡して呼び、結果を処理に渡す（利用の開始の `k` のハッシュは本文から求めるため。api/session.md#start の 1） |

- 後の2列を置くのは、共通の流れ（共2 → 共3 → 共4）のまま、#common-checks の例外の順（上限 → 本文 → 認証の値）を処理の関数に任せるため。採らなかった案：認証の種類に「管理者の認証」を足し、共3 で上限だけを確かめる。利用の開始の「有効な証明があれば上限より先に成功」（api/session.md#start）が入らず、そのときにまた別の仕組みが要る。
- 管理者の API の期限を延ばすのも `handle` で行う（api/admin-auth.md#proof）。認証の種類が「管理者」で共3 を通った応答に、`Set-Cookie: adminCookie(受け取った値)` を付ける。処理がすでに `Set-Cookie` を付けた応答（認証を解く・自分自身の削除の `clearAdminCookie()`）と 500 には付けない。API ごとに書き忘れないよう1か所にまとめる。

`handle` はこの表を引き、すべての API に共通の流れを組む。API ごとの関数は、共通の流れの後の部分（rules.md#check-order の段 1〜8 と書き込み）だけを書く。

1. 経路を引く。なければ `NOT_FOUND_API`。
2. `await` が要る準備（architecture.md#request-flow の手順 1）：本文を読む（壊れていても、ここでは断らずに印を付ける）、Cookie の値の SHA-256、新しく渡す証明の値とそのハッシュ、共有された情報・保守用の鍵のハッシュ（auth.md#proof、#maint-key）。パスワードを新しく設定する操作のソルトは、`crypto.getRandomValues` が同期の関数なので準備では作らず、判定がすべて通った後、PBKDF2 の直前に作る（api/maint.md#create-admin。断る要求にソルトを作らない）。
3. 現在時刻を `clock()` で1回だけ取る。包む API は、包んだ中で 2 の後に取る。
4. 同期の区間に入り、#common-checks の共通の順で確かめる。
5. API ごとの関数を呼ぶ（手順 4〜6 は `transactionSync` の中。time-and-concurrency.md#exclusion）。

API ごとの関数が共通に使う部品は、`src/api/` の次のファイルに置く。

| ファイル | 役割 |
|---|---|
| `auto.js` | `withAutoTransitions` が `transactionSync` を始め、自動の変化を反映してから、渡された処理を動かす（#auto-transition-writes） |
| `user-input.js` | `handleUserInput` が、識別の組を受け取る利用者の API の流れ（共4 → 段 1 → 反映 → 利用者を引く → 判定と書き込み）を組む（api/me.md#common・api/me.md#acting-user） |
| `attempts.js` | 認証の試行の上限を確かめ、失敗を数える（#maint-key・api/admin-auth.md#login・api/session.md#start） |
| `event.js` | 出来事の記録の、だれが・どの予約に、の列を組み立てる（schema.md#events） |
| `respond.js` | 応答を作る（#response）。判定の結果 `{ ok: true, data }` か `{ ok: false, code }` も応答に直す |
| `admin-accounts.js` | 保守用の API と管理者の API に共通の、管理者の作成と設定し直し（api/maint.md#create-admin・api/maint.md#reset-password） |

### 実装で確かめること {#implementation-checks}

- `stub.fetch(request)` で、`CF-Connecting-IP` と `Origin` のヘッダが台帳にそのまま届くこと（台帳の層のテストでは、テストがヘッダを付けて呼ぶ）。
- Worker から台帳に渡した要求の本文を、台帳で読めること。

基盤で次のことを確かめた（2026-11-19、spike の `/headers`）。Worker が受けた要求をそのまま `stub.fetch(request)` で渡すと、台帳で `Origin`・`Cookie` のヘッダと本文が読めた。`CF-Connecting-IP` は、本番の基盤では送り元の IP の値が入り、手元の `wrangler dev` では `127.0.0.1` だった。台帳の層のテストでは、引き続きテストがヘッダを付けて呼ぶ。

### 自動の変化の書き込み（RSV-13, RSV-16, RSV-19, RSV-21, LOG-3） {#auto-transition-writes}

各 API の「自動の変化を反映する（rules.md#auto-transitions）」は、`withAutoTransitions`（`src/api/auto.js`）が `transactionSync` の中で次を行う。

1. store が、予約済・利用中のうち開始時刻が `nowMin` 以下の予約を引く（`reservations_status_start`。rules.md#reservations-from-store、schema.md#indexes）。数値の履歴の全件も引く。
2. `dueTransitions(予約, 履歴, nowMin)`（rules.md#due-transitions）を呼ぶ。
3. 返された順に1件ずつ、予約の `status` を移る先（`no_show`・`finished`）にし、同じ `UPDATE` で `released_at` を起きる時刻（ルール上の時刻。下の手順の 4 の `at` と同じ値。schema.md#reservations）にする。`start_at`・`end_at`・`cause`・`walk_in` は変えない（RSV-16 の無断不使用も、RSV-19 の終了も、終了時刻はもとのまま）。
4. 1件ごとに `events` に1行書く。`at` は起きる時刻（ルール上の時刻。RSV-21）、`actor_kind = 'auto'`、`kind = 'reservation_status'`、`reservation_id`・`device_id`・`user_id` はその予約の値、`actor_admin_id`・`admin_id` は `NULL`、`detail` は `{"from": 前の状態, "to": 移る先}`（時刻を書き換えないので `start_at`・`end_at` は入れない。schema.md#events）。

- 反映した結果は、その要求が後で断られても残る（各 API の「反映した自動の変化は残る」）。例外が起きたときだけ、`transactionSync` が取り消す（time-and-concurrency.md#exclusion）。
- 読むだけの API でも書く（logging.md#events）。

## 共通の確かめる順 {#common-checks}

rules.md#check-order の段 1 より前に、すべての API で次の順に確かめる。コードは error-codes.md の「共1〜共4」。

| 順 | 確かめること | コード | 当てはめない API |
|---|---|---|---|
| 共1 | 経路があるか | `NOT_FOUND_API` | ― |
| 共2 | `GET` 以外で、`Origin` が自分のサイトと一致するか | `AUTH_ORIGIN` | 保守用の API |
| 共3 | 認証（利用者・管理者の API は証明が有効か。利用の開始・管理者の認証・保守用の API は試行の上限と、送られた値） | `AUTH_*`、`LIMIT_ATTEMPTS` | `GET /api/session`（証明が有効かどうかを返すだけで、断らない） |
| 共4 | 本文を読めたか | `INPUT_BODY` | `GET` |

- 本文の誤りは、認証が通ってから返す。本文は #route-table の 2 で読んでおくが、壊れていたことは共3 の後に返す。認証されていない相手に、入力の形について何も教えないため。
- 利用の開始（`POST /api/session`）と管理者の認証（`POST /api/admin/login`）は例外にする。認証の値が本文に入っているので、本文が読めなければ認証を確かめられない。これらは共4 を共3 の前に確かめる。試行の上限（`LIMIT_ATTEMPTS`）は共4 より前に確かめ、上限を超えた相手には本文の誤りも教えない。利用の開始では、さらに上限より前に、すでに有効な証明を持つかを確かめ、持っていれば成功を返す（api/session.md#start）。
- 保守用の API は例外にしない。鍵は本文ではなくヘッダで送る（#maint）ので、ほかの API と同じく、鍵が通ってから本文の誤りを返す。
- 保守用の API で `Origin` を確かめない理由は次のとおり。`curl` は `Origin` を送らない。保守用の鍵はヘッダで送り、Cookie を使わないので、ほかのサイトから送らせる攻撃（CSRF）が成り立たない。
- `Origin` は完全に一致するかで比べる。要求の URL のオリジン（`new URL(request.url).origin`）と、`Origin` ヘッダの値が完全に一致すること。ヘッダがなければ断る。主要なブラウザは、同じサイトへの `fetch` の `POST` にも `Origin` を付ける。

## デプロイの直後の版の食い違い {#version-mismatch}

基盤の実測で、送り直した直後に新しい Worker が古い台帳を呼んだような応答が1回だけ返った（progress.md「基盤の実測で決めたこと」）。静的ファイル（画面）、Worker、台帳は、デプロイの直後の少しの間、別々の版で動くことがあるものとして扱う。

| 組み合わせ | 備え |
|---|---|
| Worker と台帳 | Worker は要求を手を加えずに渡すだけ（#worker）なので、どちらの版でも結果が変わらない。Worker のコードはふだん変えない |
| 画面と台帳 | API は足す形でだけ変える（下の決まり）。古い台帳は新しい項目を無視し（#request）、古い画面は応答の新しい項目を無視する。新しい API を古い台帳に送ると `NOT_FOUND_API` が返るので、画面は「再読み込みしてください」と出す |
| 台帳のコードと表 | 版の適用は台帳の constructor で行う（schema.md#migrations）ので、1つの台帳の中でコードと表が食い違うことはない。前の版のコードに戻すときは schema.md#change-rules による |

API を変えるときの決まり：

- 既存の API の、項目の名前・意味・値の形を変えない。消さない。
- 項目を足すときは、ない場合でも前と同じに動くようにする（要求に足す項目は省略できるものにする）。
- 返すコードを足すことはできる。画面は知らないコードに汎用の文を出す（error-codes.md#rules）。
- 意味を変えたいときは、新しい API を足す。

採らなかった案：画面と台帳が版の番号をヘッダで送り合い、食い違えば断る。仕組みが増えるわりに、食い違うのはデプロイの直後の短い間だけで、v0.1.0（公開しないベータ版）では得るものが小さい。

## 保守用の API の鍵と手順 {#maint}

保守用の API（auth.md#school-account）は画面を作らず、`curl` で呼ぶ。

### 鍵の確かめ方（共3。ADM-2, SEC-3） {#maint-key}

鍵は `Authorization: Bearer 鍵` のヘッダで送る。

- 鍵をヘッダで送るのは、URL に入れると基盤のアクセスの記録に残り、本文に入れると API ごとの本文の形に鍵が混ざるため。`Authorization` は Web の一般的な書き方（PRE-5）。

準備（#route-table の 2）で、`env.MAINT_KEY` と、ヘッダの `Bearer ` の後ろの値の SHA-256（UTF-8 のバイト列に対して）を求めておく。ヘッダがない、または `Bearer` と空白1つで始まらない（大文字・小文字も区別する）ときは、値がないものとして印を付ける。同期の区間で、次の順に確かめる。

| 順 | 確かめること | 断るとき | 失敗として数えるか |
|---|---|---|---|
| 1 | `MAINT_KEY` が設定されていて、43文字以上か（design-values.md） | `AUTH_MAINT_DISABLED` | 数えない（表に何も書かない） |
| 2 | 試行の上限：`auth_failures` の、`entry = 'maint'`・`client = clientKey(CF-Connecting-IP)`（rules/admins.md#input）・その10分の区切りの行の `failures` が5未満か（`checkAttemptLimit`。rules/auth.md#auth-and-limits） | `LIMIT_ATTEMPTS` | 数えない（上限後は書かない。logging.md#auth-failures） |
| 3 | ヘッダの値があり、その SHA-256 と `MAINT_KEY` の SHA-256 が `crypto.subtle.timingSafeEqual` で等しいか | `AUTH_MAINT_KEY_INVALID` | 数える |

- 両方の SHA-256 を比べる。`timingSafeEqual` は同じ長さのバイト列しか比べられない。ハッシュにすれば長さがそろい、比べる時間から鍵の長さもわからない。鍵は256ビットのランダムな値なので、速い SHA-256 で足りる（auth.md#secret-storage の共有された情報と同じ考え方）。
- 未設定を先に確かめ、数えない。比べる鍵がないので試行にならない。数えないので、未設定の間に何度呼ばれても書き込みが起きない。学校のアカウントには、試行の上限より先に本当の原因（未設定）が見える。
- 43文字より短い鍵は未設定とみなす。試しに `test` などを入れたまま忘れても、保守用の API が開かないようにする。43文字は32バイトを base64url にした長さ（auth.md#school-account「32バイト以上のランダムな値」）。
- 鍵の値は前後の空白も除かずに比べる。#maint-steps の手順で作る値には空白が入らない。なお、ヘッダの値の前後の空白は Fetch の仕様（ヘッダの値の正規化）で除かれて台帳に届くので、鍵の後ろに空白を付けて送っても通る（2026-11-19 に保守用の API の実装で確かめた）。`Bearer` の後の空白が2つのときは、鍵の頭に空白が付くので通らない。
- 失敗を数えるときは、`transactionSync` の中で、行がなければ `failures = 1` で足し（`first_at`・`last_at` は実際の時刻。秒を切り捨てない）、あれば `failures` を1増やして `last_at` を書く。足したときは 10,000行を超えた古い行を消す（schema.md#auth-failures）。`unknown_id_failures`・`wrong_password_failures` は 0、`last_login_id` は `NULL`。
- 鍵が通った後の誤り（本文、入力の形式、対象がない、重複）は失敗として数えない。鍵を知っている人の操作の誤りで、試行ではない。

### 手順（PowerShell） {#maint-steps}

学校のアカウントが行う手順は [maint-api.md](../../guides/maint-api.md) に書く。

## 台帳の層のテストの観点（共通の部分） {#test-points}

| 観点 | 確かめること |
|---|---|
| 経路 | ない経路、`{id}` が整数でない経路は `NOT_FOUND_API`（404） |
| `Origin` | `POST` で `Origin` がない、違うときは `AUTH_ORIGIN`。`GET` と保守用の API は確かめない |
| 順 | 本文が壊れていて証明もないときは `AUTH_REQUIRED`（認証が先）。保守用の API でも、本文が壊れていて鍵が違えば `AUTH_MAINT_KEY_INVALID`。利用の開始・管理者の認証では `INPUT_BODY` が先。上限を超えた相手には `LIMIT_ATTEMPTS` が先 |
| 本文 | JSON でない、オブジェクトでない、16 KiB を超えるときは `INPUT_BODY`。知らない項目があっても受け付ける |
| ヘッダ | 成功でも断るときでも `Cache-Control: no-store` が付く |
| 例外 | 処理の途中で例外が起きると 500 と `{ "ok": false }` を返し、表に何も書かれていない |
| 時計 | 1つの要求で `clock()` が1回だけ呼ばれる |
| 失敗の記録の上限（LOG-4, LOG-5） | `auth_failures` に行を足して番号が 10,001 になると番号 1 の行が消え、10,000 のときは消えない。ほかの表の行は変わらない（schema.md#auth-failures） |
| 自動の変化 | 猶予を過ぎた予約済は `no_show`、終了時刻を過ぎた利用中は `finished` になり、`start_at`・`end_at` は変わらない。`released_at` はルール上の時刻（記録の `at` と同じ値）。記録は `actor_kind = 'auto'`・`at` はルール上の時刻・`detail` は `from`・`to` だけ。同じ時刻の変化は予約の番号の順に書かれる。後で断られた要求でも残る（RSV-21, RSV-22） |

テスト名は関係する要件の ID で始める。要件の ID がない仕組みのテストは `API` で始める（schema.md#test-points の `SCHEMA` と同じ扱い）。

## API ごとの入出力 {#api-docs}

API ごとの入出力は、機能ごとの文書に分けて書く。どの文書も、API ごとに次を書く。

- 要求の項目（名前・型・省略できるか）
- 応答の `data` の項目
- 返しうるコード（確かめる順に）
- 記録に書くこと（LOG-1〜LOG-4）

| API | 機能 | 文書 |
|---|---|---|
| `POST /api/maint/admins`、`POST /api/maint/admins/{id}/reset-password` | 保守用の API（ADM-2） | [api/maint.md](api/maint.md) |
| `POST /api/admin/login`、`GET /api/admin/me`、`POST /api/admin/logout`、管理者の API に共通の証明の確かめ方 | 管理者の認証（ADM-2） | [api/admin-auth.md](api/admin-auth.md) |
| `POST /api/admin/shared-info` | 共有された情報の設定・変更（ADM-3） | [api/shared-info.md](api/shared-info.md) |
| `POST /api/session`、`GET /api/session`、利用者の API に共通の証明の確かめ方 | 利用の開始（USR-2） | [api/session.md](api/session.md) |
| `POST /api/me/register`、`POST /api/me/login`、`POST /api/me/change`、`POST /api/me/intro`、利用者の操作の API に共通の利用者の引き方 | 登録・ログイン・名前と期生の変更・自己紹介の保存（USR-3〜USR-11, LOG-1） | [api/me.md](api/me.md) |
| `GET /api/admin/devices`、`POST /api/admin/devices`、`POST /api/admin/devices/{id}/rename`、`…/delete`、`GET /api/devices` | 機器（MNG-1, MNG-2, VIW-1 の機器の一覧、VIW-4 の空きの一覧） | [api/devices.md](api/devices.md) |
| `GET /api/devices/{id}/day`、`POST /api/reservations` | 予約状況・確保（VIW-1, VIW-2, RSV-2〜RSV-6） | [api/reservations.md](api/reservations.md) |
| `POST /api/walk-ins` | 予約なしの利用（RSV-17, RSV-20） | [api/walk-ins.md](api/walk-ins.md) |
| `POST /api/my/reservations`、`POST /api/reservations/{id}/cancel` | 自分の予約・取消（RSV-7, RSV-8, VIW-6, VIW-7） | [api/my-reservations.md](api/my-reservations.md) |
| `POST /api/reservations/{id}/change` | 時間帯の変更（RSV-9〜RSV-12） | [api/reservation-change.md](api/reservation-change.md) |
| `POST /api/reservations/{id}/begin`、`…/finish` | 利用開始・利用終了（RSV-13〜RSV-16, RSV-18, RSV-19） | [api/reservation-begin-finish.md](api/reservation-begin-finish.md) |
| `GET /api/admin/devices/{id}/reservations`、`POST /api/admin/reservations/{id}/cancel`、`…/finish` | 予約の管理（MNG-3） | [api/admin-reservations.md](api/admin-reservations.md) |
| `GET /api/admin/settings`、`POST /api/admin/settings` | 数値の変更（RSV-25, RSV-26） | [api/settings.md](api/settings.md) |
| `GET /api/admin/admins`、`POST /api/admin/admins`、`POST /api/admin/admins/{id}/reset-password`、`…/delete` | 管理者のアカウント（ADM-2） | [api/admins.md](api/admins.md) |
| `GET /api/admin/users`、`POST /api/admin/users/{id}/intro/delete` | 利用者の自己紹介の管理（USR-11, LOG-4） | [api/users.md](api/users.md) |

## 採らなかった案 {#rejected}

案と採らなかった理由は [api/decisions.md](api/decisions.md) に書く。
