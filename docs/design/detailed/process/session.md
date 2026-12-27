# 利用の開始

## 位置づけ {#position}

共有された情報を持つ端末に証明を渡し、以後の要求で確かめる処理を決める。経路、共通の確かめる順、自動の変化の反映は process/ledger.md#common-checks と process/ledger.md#auto-transition-writes にある。理由のコードの意味は process/error-codes.md#list にある。

## モジュール構造 {#modules}

関係するモジュールと、それぞれが使う先は次のとおり。依存は `api/` から `rules/`・`store/`・`lib/` への一方向で、`rules/` は `store/` と `api/` を使わない。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/api/session.js` | 利用の開始と、利用を始めているかの確認 | `api/attempts.js`、`api/auth.js`、`api/auto.js`、`api/respond.js`、`lib/body.js`、`lib/cookie.js`、`lib/hash.js`、`rules/auth.js`、`store/shared-infos.js`、`store/user-sessions.js` |
| `src/api/auth.js` | 入口ごとに認証を確かめ、延ばした Cookie を用意する | `api/attempts.js`、`lib/cookie.js`、`lib/hash.js`、`rules/auth.js`、`store/admin-sessions.js`、`store/admins.js`、`store/shared-infos.js`、`store/user-sessions.js` |
| `src/api/attempts.js` | 試行の上限を確かめ、失敗を数える | `lib/client.js`、`lib/time.js`、`rules/auth.js`、`store/auth-failures.js` |
| `src/rules/auth.js` | 試行の上限、管理者の認証、証明の有効と無効の判定 | 使わない |
| `src/store/user-sessions.js` | `user_sessions` の読み書き | `store/query.js` |
| `src/store/shared-infos.js` | `shared_infos` の読み書き | `store/query.js` |

## 処理仕様 {#processing}

### `POST /api/session`（利用の開始。USR-2, ADM-3, SEC-3, SEC-4） {#start}

利用者の端末が、QR コードの URL の `#k=値`（external.md#shared-info-qr）を送り、利用を始めた証明を受け取る。経路の表（process/ledger.md#route-table）では、認証の種類は「誰でも」、包むかは「包まない」（PBKDF2 がなく、SHA-256 は準備で求めるので、確かめてから書くまでに `await` がない。nonfunctional.md#attempt-limits）。確かめる順は process/ledger.md#common-checks の例外（有効な証明 → 上限 → 本文 → 値）。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `k` | 文字列 | できない | 共有された情報の値。URL の `#k=` の後ろの値をそのまま送る。そろえずに使う |

- 名前を `k` にするのは、URL の `#k=` と同じにして、画面が読んだ値をそのまま送れるようにするため。

処理：

1. 準備（process/ledger.md#route-table の 2）：
   - 本文を読む。
   - 利用者の Cookie の値のハッシュを求める（#proof の 1）。
   - 本文の `k` が文字列で `isTokenFormat`（process/credentials.md#auth-and-limits）を通るときだけ、その UTF-8 のバイト列の SHA-256 を求める。通らなければハッシュはないものとする。
   - 新しい証明の値とその SHA-256 を `newToken()` で作る。成功するかどうかにかかわらず、ここで作る（process/credentials.md#proof）。
2. `clock()` で現在時刻を取る。
3. 同期で、次の順に確かめる。
   1. `Origin`（共2）。
   2. 有効な証明：#proof の 2 と同じく `checkUserSession` で判定する。通れば、下の手順の 4 の「有効な証明があったとき」に進み、ii 以降を確かめない。通らなければ（`AUTH_REQUIRED`・`AUTH_REVOKED`）、断らずに ii に進む。
   3. 試行の上限：`auth_failures` の、`entry = 'shared_info'`・`client = clientKey(CF-Connecting-IP)`・`windowStart(now)` の行を引き、`checkAttemptLimit(行, 200)`。
   4. 本文（共4）：JSON のオブジェクトで、`k` が文字列であること。
   5. 値：store が現在の共有された情報の行（`shared_infos` の `id` の最も大きい行。なければ `null`）を引く。1 のハッシュがあって行もあれば `equalBytes(1 のハッシュ, 行の hash)` を求め、どちらかがなければ偽とする。`checkSharedInfo(行, 一致したか)`（process/credentials.md#auth-and-limits）で判定する。
4. `transactionSync` の中で書く。
   - 有効な証明があったとき（3 の ii）：自動の変化を反映する（process/rules.md#auto-transitions）。表にはほかに何も書かない。
   - 成功のとき：自動の変化を反映する。`user_sessions` に1行足す（`token_hash` は 1 の新しい証明のハッシュ、`shared_info_id` は 3 の v の行の `id`、`created_at` は 2 の時刻）。
   - 失敗のとき（`checkSharedInfo` が `failure` を返したとき）：失敗を数える（process/maint.md#maint-key と同じ書き方。`entry = 'shared_info'`）。自動の変化は反映しない（process/maint.md#create-admin と同じ）。
   - ほかで断るとき（`AUTH_ORIGIN`・`LIMIT_ATTEMPTS`・`INPUT_BODY`・`AUTH_SHARED_INFO_UNSET`）：何も書かない。
5. 応答を返す。有効な証明があったときは `Set-Cookie: userCookie(受け取った値)` で期限を延ばし、成功のときは `Set-Cookie: userCookie(1 の新しい値)` を付ける（process/credentials.md#auth-and-limits）。

決めたことと理由：

- 有効な証明があれば、値を確かめずに成功を返す（external.md#shared-info-qr）。新しい行も作らない。QR コードは掲示物で、来るたびに読む人が多いため。送られた値が古くても違っても成功にする。その端末はすでに現在の版で認証されている。
- 有効な証明の確認を、上限より先にする。校内の回線では利用者が外から同じ相手に見えるので、上限に達したときに、すでに使えている端末まで止めないため（SEC-3「正規の利用者の利用を妨げない」）。その端末は認証されているので、本文の誤りを確かめる必要もない。
- 止められた証明（古い版）は、ないものと同じに扱う。共有された情報が変わった後に新しい QR コードを読み直す流れがこれに当たる。新しい行を足し、新しい `Set-Cookie` でブラウザの値を上書きする。古い行は消さない（LOG-5）。
- 未設定は失敗として数えない。比べる値がないので試行にならない（process/maint.md#maint-key の `AUTH_MAINT_DISABLED` と同じ考え方）。未設定の間は `entry = 'shared_info'` の失敗の行ができないので、上限より後に確かめても結果は変わらない。順は process/ledger.md#common-checks の例外（上限 → 本文 → 値）に合わせる。
- 形が違う `k` も `AUTH_SHARED_INFO_WRONG` にして数える。管理者の認証（process/admin-auth.md#login）と同じく `INPUT_` を返さない。カメラが URL の一部しか読めなかったときもここに当たる。
- 古い版の値と、まったく違う値を区別しない。区別するには過去の版のハッシュとすべて比べる必要があり、要件にもない。画面の文は「QR コードが古いか、正しくありません」とする（process/screens.md）。
- 同時に届いた試行も上限をすり抜けない。3 から 4 までが同期の区間なので、包まなくても割り込まれない（nonfunctional.md#attempt-limits）。

応答の `data`：`{ "now_ms": 時刻 }`。`now_ms` は process/my-reservations.md#list と同じ形で、台帳がこの要求で `clock()` から1回だけ取った時刻そのもの（ミリ秒の数値。秒以下を切り捨てない）。有効な証明があったときと、新しく始めたときで同じにする（画面はどちらかを知らなくてよい）。

- `now_ms` を入れるのは、画面が開こうとしていた機器の控え（`dxp_device`）の古さを、端末の時計を読まずに比べるため（VIW-5、TIM-1、external.md#time-format、process/screens.md#client-storage）。#status の `GET` の応答にも入れる。断る応答（`ok` が偽）には入れない（process/ledger.md#response の形を変えない）。

返しうるコード（確かめる順）：

| 順 | コード | 段 | 失敗として数えるか |
|---|---|---|---|
| 1 | `NOT_FOUND_API` | 共1 | ― |
| 2 | `AUTH_ORIGIN` | 共2 | 数えない |
| 3 | `LIMIT_ATTEMPTS` | 共3（上限） | 数えない（上限後は書かない。data-model.md#auth-failures） |
| 4 | `INPUT_BODY` | 共4 | 数えない |
| 5 | `AUTH_SHARED_INFO_UNSET` | 共3（値） | 数えない |
| 6 | `AUTH_SHARED_INFO_WRONG` | 共3（値） | 数える |

記録：

- 成功は記録しない（data-model.md#events。LOG-4 の対象は管理者の認証）。証明の表に作った時刻が残る。
- 失敗（`auth_failures`）：上の 4。`unknown_id_failures`・`wrong_password_failures` は 0、`last_login_id` は `NULL`。
- どちらにも、共有された情報の値・そのハッシュ・証明の値を入れない（SEC-4, LOG-4）。

### 利用者の API に共通の証明の確かめ方（共3。USR-2, ADM-3） {#proof}

`GET /api/session` を除く利用者の API（登録・ログイン・名前と期生の変更・自己紹介の保存、機器の一覧・予約状況、予約の操作）は、すべて次のように確かめる。

1. 準備（process/ledger.md#route-table の 2）：`readCookie(Cookie, '__Host-dxp_user')` で値を取り出す。`isTokenFormat` を通れば、その SHA-256 を求める。通らなければ、Cookie がないものとする（process/credentials.md#auth-and-limits）。
2. 共3：store がハッシュで `user_sessions` の行を引き、あわせて現在の共有された情報の版（`shared_infos` の最も大きい `id`。なければ `null`）を引く。`checkUserSession(行, 現在の版)` で判定する。Cookie がないときは行を `null` として渡す。
3. 通ったら、API ごとの関数に進む。

- 期限を延ばす。共3 を通った後の応答には、成功でも、後の段で断るとき（`INPUT_`・`NOT_FOUND_`・`STATE_`・`RULE_`）でも、`Set-Cookie: userCookie(受け取った値)` を付ける（process/admin-auth.md#proof と同じ。process/credentials.md#proof「使うたびに延ばす」）。表には書かない（tables.md#admin-sessions の後の注）。例外の 500 と、共3 で断る応答には付けない。
- 共有された情報の版で止める。共有された情報を設定し直す（process/shared-info.md#set）と現在の版が変わり、それまでの証明は次の要求から `AUTH_REVOKED` になる（ADM-3「変更前の情報による利用は、すべての端末で止まる」）。行は書き換えない。
- 画面の扱い。`AUTH_REQUIRED` を受けたら「QR コードを読んでください」、`AUTH_REVOKED` を受けたら「QR コードが新しくなったので読み直してください」と案内する（process/error-codes.md#auth）。
- 自動の変化は、共3 を通った後に反映する。process/admin-auth.md#proof と同じ。
- 利用者の API は管理者の証明を受け付けない（external.md#entrances。`__Host-dxp_admin` は見ない）。管理者の API も利用者の証明を見ない。

### `GET /api/session`（利用を始めているか。USR-2） {#status}

利用者の画面を開いたときに呼び、その端末の証明が有効かを返す。経路の表では、認証の種類は「誰でも」、包むかは「包まない」。共3 で断らない（process/ledger.md#common-checks の表）。

処理：準備（#proof の 1）→ `clock()` → #proof の 2 と同じく `checkUserSession` で判定 → 有効なら `transactionSync` の中で自動の変化を反映する → 応答を返す。

応答の `data`：

| 場合 | `data` | `Set-Cookie` |
|---|---|---|
| 有効 | `{ "active": true, "now_ms": 時刻 }` | `userCookie(受け取った値)` で延ばす |
| 有効でない | `{ "active": false, "reason": コード, "now_ms": 時刻 }`。コードは `checkUserSession` が返した `AUTH_REQUIRED` か `AUTH_REVOKED` | 付けない |

- `now_ms` は #start と同じにする。有効でないときも入れる。画面は、利用を始めていない端末で機器の URL を開いたときに、この値を控えた時刻にする（process/screens.md#client-storage）。

- `reason` にはエラーのコードをそのまま入れる。画面は `messages.js` の文を使い回して、「QR コードを読んでください」と「読み直してください」を出し分けられる。`active` が偽でも HTTP は 200 で、`ok` は真。
- 未設定は区別しない。未設定の間は証明が作られないので、`reason` は必ず `AUTH_REQUIRED` になる。QR コードを読めば `POST` が `AUTH_SHARED_INFO_UNSET` を返す。
- 有効でないときは自動の変化を反映しない。共3 を通った後に反映する（process/admin-auth.md#proof）のと合わせる。
- `#k=` 付きで開かれたときは、画面はこの API を呼ばずに `POST /api/session` を送る（有効な証明があれば `POST` が値を見ずに成功を返す）。

返しうるコード：`NOT_FOUND_API` だけ。`GET` なので `Origin` と本文は確かめない。

記録：書かない。反映した自動の変化は記録する（data-model.md#events）。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 利用の開始で、有効な証明の確認を試行の上限の後にする | 校内の回線が上限に達したとき、すでに使えている端末まで止まる（SEC-3。#start） |
| 利用の開始で、古い版の値に別のコードを付ける | 過去の版のハッシュとすべて比べることになり、要件にない（#start） |
| 利用の開始で、`k` の形の誤りを `INPUT_` で返し、数えない | 管理者の認証（process/admin-auth.md#login）と扱いがそろわない。形を確かめるだけの試行を数えずに許すことになる（#start） |
| 利用の開始の本文の項目を `shared_info` にする | URL の `#k=` と名前がそろわない（#start） |
| `GET /api/session` を、有効でなければ 401 で断る形にする | 画面が毎回エラーとして扱うことになる。基本設計で、この API は断らないとしている（process/ledger.md#common-checks、#status） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| `POST /api/session`（#start） | USR-2、ADM-3、SEC-3、SEC-4 | external.md#user-start、nonfunctional.md#attempt-limits |
| 利用者の API に共通の証明の確かめ方（#proof） | USR-2、ADM-3 | external.md#user-start、nonfunctional.md#attempt-limits |
| `GET /api/session`（#status） | USR-2 | external.md#user-start、nonfunctional.md#attempt-limits |
