# 利用の開始の API

すべての API に共通のことは api.md にある。

## `POST /api/session`（利用の開始。USR-2, ADM-3, SEC-3, SEC-4） {#start}

利用者の端末が、QR コードの URL の `#k=値`（auth.md#shared-info-qr）を送り、利用を始めた証明を受け取る。経路の表（api.md#route-table）では、認証の種類は「誰でも」、包むかは「包まない」（PBKDF2 がなく、SHA-256 は準備で求めるので、確かめてから書くまでに `await` がない。auth.md#attempt-limits）。確かめる順は api.md#common-checks の例外（有効な証明 → 上限 → 本文 → 値）。

要求の本文：

| 項目 | 型 | 省略 | 内容 |
|---|---|---|---|
| `k` | 文字列 | できない | 共有された情報の値。URL の `#k=` の後ろの値をそのまま送る。そろえずに使う |

- 名前を `k` にするのは、URL の `#k=` と同じにして、画面が読んだ値をそのまま送れるようにするため。

処理：

1. 準備（api.md#route-table の 2）：
   - 本文を読む。
   - 利用者の Cookie の値のハッシュを求める（#proof の 1）。
   - 本文の `k` が文字列で `isTokenFormat`（rules/auth.md#auth-and-limits）を通るときだけ、その UTF-8 のバイト列の SHA-256 を求める。通らなければハッシュはないものとする。
   - 新しい証明の値とその SHA-256 を `newToken()` で作る。成功するかどうかにかかわらず、ここで作る（auth.md#proof）。
2. `clock()` で現在時刻を取る。
3. 同期で、次の順に確かめる。
   1. `Origin`（共2）。
   2. 有効な証明：#proof の 2 と同じく `checkUserSession` で判定する。通れば、下の手順の 4 の「有効な証明があったとき」に進み、ii 以降を確かめない。通らなければ（`AUTH_REQUIRED`・`AUTH_REVOKED`）、断らずに ii に進む。
   3. 試行の上限：`auth_failures` の、`entry = 'shared_info'`・`client = clientKey(CF-Connecting-IP)`・`windowStart(now)` の行を引き、`checkAttemptLimit(行, 200)`。
   4. 本文（共4）：JSON のオブジェクトで、`k` が文字列であること。
   5. 値：store が現在の共有された情報の行（`shared_infos` の `id` の最も大きい行。なければ `null`）を引く。1 のハッシュがあって行もあれば `equalBytes(1 のハッシュ, 行の hash)` を求め、どちらかがなければ偽とする。`checkSharedInfo(行, 一致したか)`（rules/auth.md#auth-and-limits）で判定する。
4. `transactionSync` の中で書く。
   - 有効な証明があったとき（3 の ii）：自動の変化を反映する（rules.md#auto-transitions）。表にはほかに何も書かない。
   - 成功のとき：自動の変化を反映する。`user_sessions` に1行足す（`token_hash` は 1 の新しい証明のハッシュ、`shared_info_id` は 3 の v の行の `id`、`created_at` は 2 の時刻）。
   - 失敗のとき（`checkSharedInfo` が `failure` を返したとき）：失敗を数える（api.md#maint-key と同じ書き方。`entry = 'shared_info'`）。自動の変化は反映しない（api/maint.md#create-admin と同じ）。
   - ほかで断るとき（`AUTH_ORIGIN`・`LIMIT_ATTEMPTS`・`INPUT_BODY`・`AUTH_SHARED_INFO_UNSET`）：何も書かない。
5. 応答を返す。有効な証明があったときは `Set-Cookie: userCookie(受け取った値)` で期限を延ばし、成功のときは `Set-Cookie: userCookie(1 の新しい値)` を付ける（rules/auth.md#auth-and-limits）。

決めたことと理由：

- 有効な証明があれば、値を確かめずに成功を返す（auth.md#shared-info-qr）。新しい行も作らない。QR コードは掲示物で、来るたびに読む人が多いため。送られた値が古くても違っても成功にする。その端末はすでに現在の版で認証されている。
- 有効な証明の確認を、上限より先にする。校内の回線では利用者が外から同じ相手に見えるので、上限に達したときに、すでに使えている端末まで止めないため（SEC-3「正規の利用者の利用を妨げない」）。その端末は認証されているので、本文の誤りを確かめる必要もない。
- 止められた証明（古い版）は、ないものと同じに扱う。共有された情報が変わった後に新しい QR コードを読み直す流れがこれに当たる。新しい行を足し、新しい `Set-Cookie` でブラウザの値を上書きする。古い行は消さない（LOG-5）。
- 未設定は失敗として数えない。比べる値がないので試行にならない（api.md#maint-key の `AUTH_MAINT_DISABLED` と同じ考え方）。未設定の間は `entry = 'shared_info'` の失敗の行ができないので、上限より後に確かめても結果は変わらない。順は api.md#common-checks の例外（上限 → 本文 → 値）に合わせる。
- 形が違う `k` も `AUTH_SHARED_INFO_WRONG` にして数える。管理者の認証（api/admin-auth.md#login）と同じく `INPUT_` を返さない。カメラが URL の一部しか読めなかったときもここに当たる。
- 古い版の値と、まったく違う値を区別しない。区別するには過去の版のハッシュとすべて比べる必要があり、要件にもない。画面の文は「QR コードが古いか、正しくありません」とする（screens.md）。
- 同時に届いた試行も上限をすり抜けない。3 から 4 までが同期の区間なので、包まなくても割り込まれない（auth.md#attempt-limits）。

応答の `data`：`{ "now_ms": 時刻 }`。`now_ms` は api/my-reservations.md#list と同じ形で、台帳がこの要求で `clock()` から1回だけ取った時刻そのもの（ミリ秒の数値。秒以下を切り捨てない）。有効な証明があったときと、新しく始めたときで同じにする（画面はどちらかを知らなくてよい）。

- `now_ms` を入れるのは、画面が開こうとしていた機器の控え（`dxp_device`）の古さを、端末の時計を読まずに比べるため（VIW-5、TIM-1、screens-and-api.md#time-format、screens.md#client-storage）。#status の `GET` の応答にも入れる。断る応答（`ok` が偽）には入れない（api.md#response の形を変えない）。

返しうるコード（確かめる順）：

| 順 | コード | 段 | 失敗として数えるか |
|---|---|---|---|
| 1 | `NOT_FOUND_API` | 共1 | ― |
| 2 | `AUTH_ORIGIN` | 共2 | 数えない |
| 3 | `LIMIT_ATTEMPTS` | 共3（上限） | 数えない（上限後は書かない。logging.md#auth-failures） |
| 4 | `INPUT_BODY` | 共4 | 数えない |
| 5 | `AUTH_SHARED_INFO_UNSET` | 共3（値） | 数えない |
| 6 | `AUTH_SHARED_INFO_WRONG` | 共3（値） | 数える |

記録：

- 成功は記録しない（logging.md#events。LOG-4 の対象は管理者の認証）。証明の表に作った時刻が残る。
- 失敗（`auth_failures`）：上の 4。`unknown_id_failures`・`wrong_password_failures` は 0、`last_login_id` は `NULL`。
- どちらにも、共有された情報の値・そのハッシュ・証明の値を入れない（SEC-4, LOG-4）。

## 利用者の API に共通の証明の確かめ方（共3。USR-2, ADM-3） {#proof}

`GET /api/session` を除く利用者の API（登録・ログイン・名前と期生の変更・自己紹介の保存、機器の一覧・予約状況、予約の操作）は、すべて次のように確かめる。

1. 準備（api.md#route-table の 2）：`readCookie(Cookie, '__Host-dxp_user')` で値を取り出す。`isTokenFormat` を通れば、その SHA-256 を求める。通らなければ、Cookie がないものとする（rules/auth.md#auth-and-limits）。
2. 共3：store がハッシュで `user_sessions` の行を引き、あわせて現在の共有された情報の版（`shared_infos` の最も大きい `id`。なければ `null`）を引く。`checkUserSession(行, 現在の版)` で判定する。Cookie がないときは行を `null` として渡す。
3. 通ったら、API ごとの関数に進む。

- 期限を延ばす。共3 を通った後の応答には、成功でも、後の段で断るとき（`INPUT_`・`NOT_FOUND_`・`STATE_`・`RULE_`）でも、`Set-Cookie: userCookie(受け取った値)` を付ける（api/admin-auth.md#proof と同じ。auth.md#proof「使うたびに延ばす」）。表には書かない（schema.md#admin-sessions の後の注）。例外の 500 と、共3 で断る応答には付けない。
- 共有された情報の版で止める。共有された情報を設定し直す（api/shared-info.md#set）と現在の版が変わり、それまでの証明は次の要求から `AUTH_REVOKED` になる（ADM-3「変更前の情報による利用は、すべての端末で止まる」）。行は書き換えない。
- 画面の扱い。`AUTH_REQUIRED` を受けたら「QR コードを読んでください」、`AUTH_REVOKED` を受けたら「QR コードが新しくなったので読み直してください」と案内する（error-codes.md#auth）。
- 自動の変化は、共3 を通った後に反映する。api/admin-auth.md#proof と同じ。
- 利用者の API は管理者の証明を受け付けない（auth.md#entrances。`__Host-dxp_admin` は見ない）。管理者の API も利用者の証明を見ない。

## `GET /api/session`（利用を始めているか。USR-2） {#status}

利用者の画面を開いたときに呼び、その端末の証明が有効かを返す。経路の表では、認証の種類は「誰でも」、包むかは「包まない」。共3 で断らない（api.md#common-checks の表）。

処理：準備（#proof の 1）→ `clock()` → #proof の 2 と同じく `checkUserSession` で判定 → 有効なら `transactionSync` の中で自動の変化を反映する → 応答を返す。

応答の `data`：

| 場合 | `data` | `Set-Cookie` |
|---|---|---|
| 有効 | `{ "active": true, "now_ms": 時刻 }` | `userCookie(受け取った値)` で延ばす |
| 有効でない | `{ "active": false, "reason": コード, "now_ms": 時刻 }`。コードは `checkUserSession` が返した `AUTH_REQUIRED` か `AUTH_REVOKED` | 付けない |

- `now_ms` は #start と同じにする。有効でないときも入れる。画面は、利用を始めていない端末で機器の URL を開いたときに、この値を控えた時刻にする（screens.md#client-storage）。

- `reason` にはエラーのコードをそのまま入れる。画面は `messages.js` の文を使い回して、「QR コードを読んでください」と「読み直してください」を出し分けられる。`active` が偽でも HTTP は 200 で、`ok` は真。
- 未設定は区別しない。未設定の間は証明が作られないので、`reason` は必ず `AUTH_REQUIRED` になる。QR コードを読めば `POST` が `AUTH_SHARED_INFO_UNSET` を返す。
- 有効でないときは自動の変化を反映しない。共3 を通った後に反映する（api/admin-auth.md#proof）のと合わせる。
- `#k=` 付きで開かれたときは、画面はこの API を呼ばずに `POST /api/session` を送る（有効な証明があれば `POST` が値を見ずに成功を返す）。

返しうるコード：`NOT_FOUND_API` だけ。`GET` なので `Origin` と本文は確かめない。

記録：書かない。反映した自動の変化は記録する（logging.md#events）。

## 台帳の層のテストの観点（利用の開始） {#test-points}

| ID | 確かめること |
|---|---|
| USR-2 | 共有された情報の設定（api/shared-info.md#set）で返った値で `POST /api/session` を呼ぶと、`user_sessions` に1行でき（`shared_info_id` は現在の版）、`Set-Cookie` に `__Host-dxp_user`・`HttpOnly`・`Secure`・`SameSite=Strict`・`Path=/`・`Max-Age=34560000` が付く。その Cookie で `GET /api/session` が `active: true` |
| USR-2 | 有効な Cookie を持ったまま、同じ値・違う値・形の違う値・壊れた本文で `POST` しても成功し、行が増えず、失敗も増えない。`Set-Cookie` は受け取った値と同じ |
| USR-2 | 共有された情報が未設定の台帳では `AUTH_SHARED_INFO_UNSET`（401）で、`auth_failures` に行ができない |
| ADM-3 | 共有された情報を設定し直すと、前の版で始めた証明で `GET /api/session` が `active: false, reason: AUTH_REVOKED` になり、利用者の API が `AUTH_REVOKED` になる（利用者の API は、登録・ログインの機能ができてから、それらで確かめる。この段では `GET /api/session` と、`checkUserSession` のルールの層のテストで確かめる）。応答に `Set-Cookie` が付かない |
| ADM-3 | 設定し直した後、前の値で `POST` すると `AUTH_SHARED_INFO_WRONG`、新しい値なら成功して新しい行ができ、前の行は残る。管理者の証明は止まらない（`GET /api/admin/me` が通る） |
| USR-2 | Cookie がない、形が違う（42文字など）、表にない値は、`GET /api/session` で `active: false, reason: AUTH_REQUIRED`、利用者の API で `AUTH_REQUIRED` |
| USR-2 | 共3 を通った利用者の API の応答には、同じ値の `Set-Cookie` が付く。共3 で断る応答には付かない |
| ADM-1 | 利用者の API は管理者の Cookie だけでは `AUTH_REQUIRED`。管理者の API は利用者の Cookie だけでは `AUTH_REQUIRED` |
| SEC-3 | 値が違う、形の違う `k` は `AUTH_SHARED_INFO_WRONG` で、`entry = 'shared_info'` の行の `failures` が1増える。`INPUT_BODY`（本文が壊れている、`k` がない、文字列でない）・`AUTH_ORIGIN`・`AUTH_SHARED_INFO_UNSET` では増えない |
| SEC-3 | 200回失敗した後は、正しい値でも `LIMIT_ATTEMPTS`（429）で、行が変わらない。本文が壊れていても `LIMIT_ATTEMPTS`（上限が先）。別の IP（IPv6 は別の /64）は止まらない。次の10分の区切りでは通る |
| SEC-3 | 上限に達した相手からでも、有効な証明を持つ端末の `POST` は成功する |
| RSV-23 | 199回失敗した相手から違う値を2つ同時に送ると、1つ目の失敗で上限に達し、2つ目は `LIMIT_ATTEMPTS` になる |
| SEC-4 | `POST /api/session` の処理の途中で例外が起きたとき、`console.error` の出力に送られた値が含まれない。行も増えない |
| LOG-4 | 成功しても `events` に行ができない。`auth_failures`・`user_sessions`・`events` のどの列にも、共有された情報の値・証明の値が入っていない（`user_sessions.token_hash` は証明の値の SHA-256） |
| RSV-21 | 開始時刻＋猶予を過ぎた予約済の予約がある台帳で、利用の開始の成功、有効な証明での `POST`、`active: true` の `GET` を呼ぶと無断不使用になる。失敗と `active: false` では変わらない |
| VIW-5, TIM-1 | 時計が 10:00:30.123 のとき、利用の開始の成功・有効な証明での `POST`・`active: true` の `GET`・`active: false` の `GET` の `data` の `now_ms` が、その値そのもの（切り捨てない数値）。断る `POST`（`AUTH_SHARED_INFO_WRONG` など）の本文には `data` がない |
