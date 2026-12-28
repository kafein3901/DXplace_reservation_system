# 利用者の画面の動き

## 位置づけ {#position}

すべての画面に共通の動きは [process/screens.md#processing](screens.md) にある。

`index.html` の画面（external.md#user-screens）ごとに、項目・開いたときに呼ぶ API・操作と送る値・成功したとき・コードごとの動きを書く。process/screens.md#processing の共通の動き（二重送信の防止、`textContent`、process/screens.md#auto-navigation の自動の遷移、process/screens.md#display-rules の取り直し）は繰り返さない。文は process/screen-messages.md の表から `messageFor` で引く。

## モジュール構造 {#modules}

入口は `public/js/user.js` で、画面ごとに `public/js/user/` の1ファイルに分ける。`free.js` が空きの一覧、`day.js` が予約状況、`booking.js` が確保と予約なしの利用、`mine.js` が自分の予約、`account.js` がログイン・登録・自分の情報を受け持つ。画面をまたぐ部品と、画面の足し方は process/screens.md#screen-modules に書く。

## 処理仕様 {#processing}

### 全体 {#overview}

- 上の帯（external.md#user-screens）は次のとおり。1段目に、ログインしている間だけ「操作する人：山田（12期・生徒）」（教員は「山田（教員）」）と「ログアウト」ボタンを出す（USR-9）。未ログインなら1段目は隠す。2段目に「空き」「予約状況」「自分の予約」「自分の情報」「ログイン」の5つのボタンを置く。名前は `textContent` で入れる（SEC-1）。利用の開始の画面では帯を隠す（まだ何もできないため）。覚えた端末では、自動のログイン（process/screens.md#client-storage）が成功した時点から1段目を出す（external.md#requirement-notes）。
- 利用者の変数を1つ持つ。登録・ログイン・名前と期生の変更・自己紹介の保存（process/users.md#endpoints）の応答の `{ role, student_id, name, cohort, intro }` を `user/current-user.js` のモジュールの変数に1つだけ持つ（USR-3、architecture.md#client-storage）。なければ `null`。以後の操作の識別の組は、この `role`・`student_id`（そろえた値）を送る（process/users.md#acting-user）。
- 選んでいる機器と日を覚える。予約状況で選んだ機器の番号と名前、日を変数に持ち、番号は `Number(<select> の値)` で数として持つ（`device_id` は数値で送る。process/reservations.md#create）。確保・予約なしの利用はその機器に対して行う（この2つの画面では機器を選び直さない）。
- 機器を指定して予約状況を開けるようにする。空きの一覧の行・機器の URL・控えた機器（process/screens.md#on-open）から予約状況を開くときは、その機器の番号を「指定の機器」として渡し、日を今日（`now` の日）にする。指定の機器がないときは、選んでいる機器と日をそのまま使う（#day）。
- 直近の `now` を持つ。process/availability.md#user-list・process/availability.md#day・process/my-reservations.md#list の応答の `now` を1つの変数に上書きで持ち、初期値と出し分けは、この変数の値から作る（process/screens.md#display-rules）。残りの時間の基準（`now_ms`）は、これとは別に自分の予約の画面だけが持つ（#remaining）。利用の開始の応答の `now_ms` は、開いたときに控えの古さを比べ、控えを置くのにその場で使うだけで、変数に持たない（process/screens.md#on-open、process/screens.md#client-storage）。
- 画面を出すたびに取り直す。空きの一覧・予約状況・自分の予約・自分の情報は、その画面を出すたびに API を呼んで描き直す。ほかの画面で操作が成功した後に戻っても最新になるので、「自分の予約と予約状況を取り直す」（VIW-3）は、戻る先の画面を出すことで満たす。
- 移った先に文を出す順は次のとおり。画面を切り替えて `.message` を消し（process/screens.md#message-area）、移った先に文を入れてから、取り直しを呼ぶ。取り直しは `.message` を消さない（process/screens.md#message-area の「操作を始めたとき」に当たらない）。取り直しが断られたときだけ、その文で置き換える。
- 利用者が要る画面は、ログインに移す。確保・予約なしの利用・自分の予約・自分の情報を出そうとして利用者の変数が `null` なら、行き先を覚えてログインを出す（external.md#user-screens）。自動のログインの応答を待っている間は、届いてから決める（process/screens.md#client-storage）。ログインか登録が成功したら、覚えた行き先を出す。ログインと登録の画面を行き来しても、覚えた行き先は消さない。
- ログアウト（USR-3, USR-8）は確かめずに行い、台帳は呼ばない（external.md#user-screens）。利用者の変数を `null` にし、`dxp_user` を消し（process/screens.md#client-storage）、覚えた行き先を消し、残りの時間を数えるのを止め（#remaining）、ログイン・登録の「この端末に覚えさせる」のチェックを外し、自分の情報の欄を空にする。そのあと空きの一覧を出し、「ログアウトしました」と出す。
- 時刻は `YYYY-MM-DDTHH:mm` を切り分けて `11月20日 10:00` の形にする（process/screens.md#display-rules）。予約状況の一覧だけは、選んだ日と同じ日の時刻を `10:00` と時刻だけで出す（#day）。
### 利用の開始（USR-2） {#start}

- 項目：案内の文（`.message`）だけ。入力欄もボタンも置かない。値は QR コードの URL からだけ受け取る（external.md#shared-info-qr）。
- 開いたときの動きは process/screens.md#on-open。`#k=` の値は `new URLSearchParams(location.hash.slice(1)).get('k')` で取り出す。`k` が空の文字列でもそのまま送り、台帳が `AUTH_SHARED_INFO_WRONG` で断る（画面で判定しない）。`#` があって `k` がなければ、`#k=` がないものとして process/screens.md#on-open の 3 に進む。
- 成功したら、process/screens.md#on-open の「利用を始めた後」のとおり、空きの一覧か、機器の予約状況を出す。覚えた端末でも、この画面では名前を出さない（帯を隠しているため。USR-9、external.md#requirement-notes）。
- 文を出すコード：`AUTH_REQUIRED`（「QR コードを読んでください」）、`AUTH_REVOKED`、`AUTH_SHARED_INFO_UNSET`、`AUTH_SHARED_INFO_WRONG`、`LIMIT_ATTEMPTS`。`GET /api/session` の `active` が偽のときは `reason` のコードの文を出す（process/session.md#status）。機器の URL で開かれたときは、その文に続けて機器の案内を出す（process/screens.md#on-open の 4）。
- ほかの画面で `AUTH_REQUIRED`・`AUTH_REVOKED` を受けて移ってきたときも（process/screens.md#auto-navigation）、そのコードの文を出す。利用者の変数は消さない（QR コードを読み直して開き直すと、どのみちページが読み込まれて消える）。
### ログイン・登録・自分の情報（USR-3〜USR-11） {#account}

#### 3つに共通のこと {#account-common}

- 欄の作りは次のとおり。生徒か教員かはラジオボタン2つ（生徒・教員。初めは選ばない）で、`role` に `student`・`teacher` を送る。学籍番号・名前は `type="text"`・`autocomplete="off"`。期生は `type="number"`・`min="1"`・`step="1"` で、`cohort` に `Number(欄の値)` を送る。教員では期生の欄を `hidden` にし、送らない。
- 画面で検証する（process/screens.md#client-validation）。送る前に、生徒・教員が選ばれていない、学籍番号・名前が空、生徒で期生が空、期生が数でない（`Number.isFinite` でない）なら送らず、「〇〇を入れてください」「期生は数で入れてください」を出す（その画面にある欄だけ）。小数・0 などは送り、台帳の `INPUT_COHORT` に任せる。
- 学籍番号の前後の空白を画面で除く。`trim()` で除いて送る。貼り付けたときに付く空白で断られないようにするため（使いやすさのため。台帳は除かずに断る。process/users.md#input）。全角・大文字は画面でそろえない（台帳がそろえる）。名前は欄の値のまま送る（前後の空白は台帳が除く）。
- 欄の `maxlength` は付けない。名前・自己紹介の上限はコードポイントで数える（process/admins.md#input, process/users.md#intro-input）が、`maxlength` は UTF-16 の単位で数え、改行の数え方もブラウザによって違うので食い違う。学籍番号は生徒と教員で上限が違う。
- 見える範囲を案内する（USR-10）。名前・期生・自己紹介を入れる欄の近く（登録の画面、自分の情報の2つのフォーム）に、「入力した内容は、校内関係者の全員に見えます。」を HTML に書いて出す。
- 「この端末に覚えさせる」を選べる（USR-8）。ログインと登録の画面に、`<input type="checkbox">` と `<label>` の「この端末に覚えさせる」を置き、その下に「共用の端末では覚えさせないでください。ログアウトすると消えます。」を出す。初めはチェックを外しておく（既定は覚えさせない）。チェックは本文に入れずに画面だけで使い、成功したときに process/screens.md#client-storage の表のとおり `dxp_user` を置き換えるか消す。成功の後と、ログアウトの後はチェックを外す（次にこの画面を使う人が、前の人のチェックのまま覚えさせないように）。
- 成功したら、応答の `{ role, student_id, name, cohort, intro }` で利用者の変数を置き換え（#overview）、上の帯の表示を直す。
- 断られたら、その画面に文を出す。利用者の変数は変えない（`NOT_FOUND_USER` を除く。#login・#profile）。`dxp_user` は process/screens.md#client-storage の表のとおり。
- 欄の値は画面を切り替えても消さない（`hidden` で隠すだけ）。ログアウトしたときは、自分の情報の欄を空にする（#overview）。
- 名前を置き換える前の確かめは置かない（requirements.md#out-of-scope、process/users.md#change）。

#### ログイン（USR-3, USR-4） {#login}

項目（並びは段 1 の確かめる順と同じ。process/users.md#login）：生徒か教員か、学籍番号、「この端末に覚えさせる」、「ログイン」ボタン、「初めて使う人は登録」ボタン。

- 「ログイン」：`POST /api/me/login` に `role`・`student_id` を送る。
- 成功したら、チェックに従って `dxp_user` を置き換えるか消す（process/screens.md#client-storage）。学籍番号の欄も応答の値（そろえた値）に置き換える。覚えた行き先（#overview）があればそこを出し、なければ予約状況を出す。移った先に「〇〇として操作します」と出す（〇〇は名前）。
- 「初めて使う人は登録」：登録の画面を出す（#register）。覚えた行き先はそのまま持つ。ログインの画面で選んだ生徒か教員か・学籍番号を、登録の画面の欄が空なら写す（入れ直さずに済むように）。
- ログインし直せば別の人に切り替えられる（USR-3）。帯の「ログイン」からいつでもこの画面を出せる。開いても利用者の変数は消さない（ログインが成功したときに置き換わる）。
- `NOT_FOUND_USER` を受けたら、この画面に文（登録への案内。process/screen-messages.md#user-codes）を出す。利用者の変数は変えない（前にログインしていた人のまま）。`dxp_user` は、送った組が覚えた組と同じときだけ消す（process/screens.md#auto-navigation、process/screens.md#client-storage）。
- ほかの画面で `NOT_FOUND_USER` を受けて移ってきたとき（process/screens.md#auto-navigation）は、利用者の変数を `null` にし、元の画面を行き先として覚える。

#### 登録（USR-3〜USR-7） {#register}

項目（並びは process/users.md#register と同じ）：生徒か教員か、学籍番号、名前、期生、見える範囲の案内（#account-common）、「この端末に覚えさせる」、「登録」ボタン、「ログインに戻る」ボタン。自己紹介の欄は置かない（自分の情報で入れる。external.md#user-screens）。

- 「登録」：`POST /api/me/register` に `role`・`student_id`・`name`・`cohort` を送る。
- 成功したら、その利用者でログインした状態になる（external.md#user-screens）。チェックに従って `dxp_user` を置き換えるか消す（process/screens.md#client-storage）。ログインの画面の欄（生徒か教員か・学籍番号）も応答の値に置き換える。覚えた行き先があればそこを出し、なければ予約状況を出す。移った先に「〇〇として操作します」と出す。
- `RULE_USER_DUPLICATE` を受けたら、この画面に文（ログインへの案内。process/screen-messages.md#user-codes）を出す。自動ではログインしない（学籍番号を打ち間違えて他の利用者と同じになったときに、気づかずにその人として操作しないように。process/users.md#register）。
- 「ログインに戻る」：ログインの画面を出す。覚えた行き先はそのまま持つ。

#### 自分の情報（USR-5〜USR-7, USR-10, USR-11） {#profile}

利用者が要る画面（#overview）。名前・期生のフォームと自己紹介のフォームを、別々に置く（external.md#user-screens）。生徒か教員か・学籍番号の欄は置かない（ほかの利用者を選ぶ手段を持たない。external.md#acting-user）。

- 名前・期生のフォーム：名前、期生（ログインしている利用者が教員なら隠す）、見える範囲の案内（#account-common）、「変更する」ボタン。
- 自己紹介のフォーム：自己紹介（`<textarea>`、`rows="5"`、`maxlength` は付けない。#account-common）、見える範囲の案内、「200文字まで。改行できます。空にして保存すると、自己紹介を削除します。」の説明、「自己紹介を保存」ボタン。

出すたびに：

1. `POST /api/me/login` に利用者の変数の `role`・`student_id` を送り、応答で利用者の変数を置き換える（#overview の「画面を出すたびに取り直す」。管理者が自己紹介を消した後や、ほかの端末で変えた後も、今の値を入れておくため）。`dxp_user` には触れない（process/screens.md#client-storage の自動のログインと同じ扱い）。
2. 名前・期生の欄を利用者の変数の `name`・`cohort` で、自己紹介の欄を `intro`（`null` なら空）で入れ直す（期生だけ変えたいときに名前を打ち直さなくてよい）。断られた後に画面を移って戻ると、入れかけた値は消える。
3. 1 が届かなかったときは、文を出し、それまでの利用者の変数の値で欄を入れる。

操作：

- 「変更する」：`POST /api/me/change` に、利用者の変数の `role`・`student_id` と、欄の `name`・`cohort` を送る。成功したら応答で利用者の変数を置き換え、「名前・期生を変えました」と出す（同じ値で決定しても成功する。台帳は何も書かない）。画面は移らない。
- 「自己紹介を保存」：`POST /api/me/intro` に、利用者の変数の `role`・`student_id` と、欄の値をそのままの `intro` を送る（空でも送る。process/screens.md#client-validation）。成功したら応答で利用者の変数を置き換え、自己紹介の欄を応答の `intro`（前後の空白を除き改行をそろえた値。`null` なら空）で入れ直す。応答の `intro` が文字列なら「自己紹介を保存しました」、`null` なら「自己紹介を空にしました」と出す。画面は移らない。
- `INPUT_NAME`・`INPUT_COHORT`・`INPUT_INTRO` は、文を出して欄を残す（直して送り直せる）。
- `NOT_FOUND_USER` は process/screens.md#auto-navigation のとおりログインの画面に移る。
### 機器の予約状況（VIW-1〜VIW-3） {#day}

項目：機器の選択（`<select>`）、日（`type="date"`）、「最新にする」ボタン、時間帯の一覧、「予約する」「予約なしで使い始める」ボタン。

開いたとき（この画面を出すたび。#overview）：

1. `GET /api/devices`（process/availability.md#user-list）を呼び、選択肢を作り直し、`now` を持つ。
   - 指定の機器（#overview）があるとき：選択肢にあればそれを選び、日の欄に `now` の日（先頭の10文字）を入れる。選択肢になければ（削除された機器、ない番号）、空きの一覧（#free-devices）を出して `NOT_FOUND_DEVICE` の文を出し、2 に進まない（VIW-5）。
   - 機器が1つもなければ、一覧の場所に「機器がありません」と出し、2 に進まない。「予約する」「予約なしで使い始める」は `disabled` にする。
   - 指定の機器がないとき：選んでいた機器が選択肢にあればそれを、なければ最初の機器を選ぶ。日の欄が空なら、`now` の日を入れる。空でなければ利用者が選んだ日を保つ。
2. `GET /api/devices/{id}/day?date=日` を呼び（process/availability.md#day）、一覧を描き、`now` を持つ。

機器・日を変えたとき、「最新にする」を押したときは 2 だけを行う。日の欄が空なら送らずに「日を選んでください」と出す。

一覧の描き方：

- 1行は「時間帯 状態 名前（期生）」。例：`10:00–11:00 予約済 山田（12期）`。教員は名前だけ。名前は `textContent` で入れる（SEC-1）。学籍番号は応答にないので出せない（VIW-2）。
- 自己紹介は押すと出す（VIW-2, USR-11）。`intro` が `null` でない行の末尾に「自己紹介」ボタンを置く。押すと、その行のすぐ下に本文の要素（`textContent`、`white-space: pre-wrap`。process/screens.md#display-rules）を出し、もう1度押すと隠す。`intro` が `null` の行と空きの行にはボタンを置かない。一覧を描き直したら、どれも隠した状態に戻す。
- 状態の文字：`reserved` は「予約済」、`in_use` は「利用中」、`finished` は「終了」、`admin_finished` は「管理者による終了」。前の2つ（確保済み）と後の2つ（利用があった時間帯）は CSS のクラスで色を分ける（VIW-1）。
- 日をまたぐ時間帯は切らない。選んだ日と違う日の端だけ、日付を付けて出す（例：`22:00–11月21日 02:00`）。
- 長さ0の利用（`start = end`）も `10:00–10:00 終了` として出す（process/availability.md#day-rules）。
- 空きは、選んだ日の範囲 `[日 00:00, 翌日 00:00)` から、確保済み（`reserved`・`in_use`）の時間帯を除いた残りを「空き」の行として、開始時刻の順に間に挟む（process/availability.md#day-rules で空きは画面が描くと決めた）。ただし、空きの始まりは `now` より前にしない。今日なら今より前は空きに出さず、過去の日には空きを出さない（過去の時刻は確保できない。TIM-6）。こうすると、利用があった時間帯（終わりはどれも `now` 以前）と空きは重ならない。
  - 計算は文字列の比較で行う。`YYYY-MM-DDTHH:mm` は同じ形どうしなら文字列の順と時刻の順が一致する。翌日の `00:00` は process/screens.md#display-rules の `Date.UTC` で作る。
- `slots` が空で空きもない（過去の日）なら「この日の予約はありません」と出す。

操作：

- 「予約する」：確保を出す（#reserve）。利用者がなければログインへ（#overview）。
- 「予約なしで使い始める」：予約なしの利用を出す（#walk-in）。同上。
- 機器が空いているかは画面で判定しない。空いていなければ台帳が `RULE_DEVICE_BUSY` で断る（RSV-24）。

コードごとの動き：`INPUT_DATE` は文を出すだけ。`NOT_FOUND_DEVICE` は文を出し、開いたときの 1 からやり直す（機器の選択肢を読み直す。process/screens.md#display-rules。指定の機器は渡さない）。
### 確保（RSV-2〜RSV-6） {#reserve}

- 項目：機器の名前（選んでいる機器。`textContent`）、開始時刻・終了時刻（`type="datetime-local"`。刻みは既定の1分）、「予約する」「戻る」ボタン。
- 初期値（この画面を出すたび）：開始は「選んでいる日＋`now` の時刻」（今日なら `now` そのもの）、終了はその60分後（process/screens.md#display-rules の `Date.UTC` で足す）。過去の日を選んでいれば過去の時刻になり、送れば `RULE_PAST` で断られる。
- `now` の取り直し：この画面を出すたびに `GET /api/devices`（process/availability.md#user-list）を呼んで `now` を持ち直し、その `now` で初期値を作る。予約状況を開いてから分が変わった後でも、初期値のまま送って `RULE_PAST` で断られないようにするため。応答が届くまでは欄を空にし「予約する」を押せなくする。応答の前に別の画面に移っていれば欄を入れない。失敗したら文を出し、それまでの `now` で初期値を作る（欄を直して送れるように）。機器の一覧は使わない（機器が削除されていれば送ったときに `NOT_FOUND_DEVICE` で分かる）。確保の画面にいる間に分が変わったときのずれは残る（断られたら文を見て直す）。採らなかった案：画面で経過時間を足す（コードが読みにくくなる。PRE-5）、開始を `now` の1分後にする（1分以上たてば同じことが起き、予約状況の空きの始まりとずれる）。
- 送る値：`POST /api/reservations` に `role`・`student_id`・`device_id`・`start`・`end`。`start`・`end` は欄の値（`YYYY-MM-DDTHH:mm`）をそのまま送る。どちらかが空なら送らずに「開始時刻と終了時刻を入れてください」と出す。
- 成功したら予約状況を出し、「予約しました」と出す（予約状況は出すときに取り直す。#overview）。
- 「戻る」は予約状況を出す。
- コードごとの動き：`INPUT_TIME`・`RULE_PAST`・`RULE_TIME_ORDER`・`RULE_LENGTH`・`RULE_COUNT`・`RULE_OVERLAP` は、この画面に文を出して欄を残す（直して送り直せる）。`RULE_PAST` は開始と終了のどちらかを示さない（台帳が区別しない。process/error-codes.md#rule）。`NOT_FOUND_DEVICE` は予約状況を出して文を出す（機器の選択肢が読み直される）。
### 予約なしの利用（RSV-17, RSV-20） {#walk-in}

- 項目：機器の名前、終了時刻（`type="datetime-local"`）、「使い始める」「戻る」ボタン。開始の欄は置かない（台帳が `nowMin` にする。process/walk-ins.md#create）。
- 初期値（この画面を出すたび）：終了は `now` の60分後。
- 送る値：`POST /api/walk-ins` に `role`・`student_id`・`device_id`・`end`。`end` が空なら送らずに「終了時刻を入れてください」と出す。
- 成功したら予約状況を出し、「使い始めました。使い終わったら「自分の予約」から利用終了してください」と出す。
- コードごとの動き：`INPUT_TIME`・`RULE_PAST`・`RULE_LENGTH`・`RULE_DEVICE_BUSY`・`RULE_OVERLAP` は、この画面に文を出す。`RULE_DEVICE_BUSY` の文には「自分の予約なら「自分の予約」から利用開始してください」を常に含める（自分の予約かどうかは画面ではわからない。応答に予約の持ち主はない）。`RULE_OVERLAP` は同じ機器の後の予約と重なるときで、終了時刻を早めれば通る（process/error-codes.md#rule）。`NOT_FOUND_DEVICE` は #reserve と同じ。
### 自分の予約（RSV-7〜RSV-19, VIW-6, VIW-7） {#my-reservations}

項目：「最新にする」ボタン、見出し「予約済・利用中」と予約の一覧、時間帯の変更のフォーム（初めは `hidden`）、見出し「確保を解かれた予約（N日以内）」とその一覧（#released）。

開いたとき（この画面を出すたび。利用者が要る。#overview）・「最新にする」を押したとき：`POST /api/my/reservations`（process/my-reservations.md#list）に `role`・`student_id` を送り、2つの一覧を描き、`now` を持ち、残りの時間の基準を新しくして数え始める（#remaining）。時間帯の変更のフォームは隠す。

一覧の描き方：

- 1行は「機器の名前 時間帯 状態 残り」と操作のボタン。機器の名前は `textContent`（SEC-1）。時間帯は日付付き（`11月20日 10:00–11:00`。終わりが別の日なら終わりにも日付）。状態は「予約済」「利用中」。残りは #remaining。
- 予約がなければ「予約はありません」と出す。
- 操作のボタンは `status` だけで決める。

| `status` | 出すボタン |
|---|---|
| `reserved` | 取消、時間帯の変更、利用開始 |
| `in_use` | 時間帯の変更、利用終了 |

- 利用開始は開始時刻より前でも出す。前倒しできるか（RSV-15 の重なりと長さ）は画面ではわからないので、台帳に任せる（RSV-24）。断られたら `RULE_BEGIN_OVERLAP`・`RULE_BEGIN_LENGTH` の文（「開始時刻になれば始められます」）が出る。
- 猶予を過ぎた予約済は、開いたときの一覧には出ない（台帳が反映してから引く。process/my-reservations.md#list）。

操作：

| ボタン | 確かめ（process/screens.md#confirm） | 送る API | 成功したときの文 |
|---|---|---|---|
| 取消 | 「この予約を取り消しますか？」 | `POST /api/reservations/{id}/cancel` | 取り消しました |
| 利用開始 | なし | `POST /api/reservations/{id}/begin` | 利用を開始しました |
| 利用終了 | 「利用を終了しますか？」 | `POST /api/reservations/{id}/finish` | 利用を終了しました |
| 時間帯の変更 | なし | フォームを出す（下） | ― |

本文はどれも `role`・`student_id` だけ。成功したら文を出し、一覧を取り直す。予約状況は、次にその画面を出したときに取り直される（#overview）。

時間帯の変更のフォーム（RSV-9〜RSV-12）：

- 一覧の下に1つだけ置く。「時間帯の変更」を押すと、その予約の機器の名前と、開始・終了の欄（`type="datetime-local"`）、「変更する」「やめる」ボタンを出す。欄の初期値はその予約の今の `start`・`end`。
- 開始の欄を `disabled` にするのは、次の場合。`status` が `in_use`（RSV-10）、または `reserved` で `start <= now`（開始時刻を過ぎた猶予の中。RSV-11）。比べるのは #day と同じく文字列どうし。欄の横に「開始時刻を過ぎているので、変えられるのは終了時刻だけです」と出す。
- 送る値：`POST /api/reservations/{id}/change` に `role`・`student_id`・`start`・`end`。変えない側も今の値を送る（`disabled` の欄も値を読んで送る。process/reservation-change.md#change）。欄が空なら送らない（process/screens.md#client-validation）。
- 成功したら「時間帯を変えました」と出し、フォームを隠して一覧を取り直す。両方とも変えずに決定しても成功する（台帳は何も書かない）。
- 「やめる」はフォームを隠す。
- 断られたら（`INPUT_TIME`・`RULE_START_PASSED`・`RULE_PAST`・`RULE_TIME_ORDER`・`RULE_LENGTH`・`RULE_OVERLAP`）、フォームを残して文を出す。`RULE_START_PASSED` は、画面を開いてから開始時刻を過ぎたときに届く。

コードごとの動き（どの操作でも）：`NOT_FOUND_RESERVATION`・`STATE_NOT_RESERVED`・`STATE_NOT_ACTIVE`・`STATE_NOT_IN_USE` は、文を出し、フォームを隠して一覧を取り直す（process/screens.md#display-rules）。文は取り直した後も消さない（取り直しで `.message` を消さない）。

#### 残りの時間（VIW-7） {#remaining}

自分の予約の画面を出している間だけ数える。ほかの画面に移ったとき、ログアウトしたときは、タイマーを止める。

基準の時刻は次のように決める。自分の予約の応答を受け取るたびに、`baseMs = data.now_ms`、`basePerf = performance.now()` を持ち直す。基準の時刻は `ref() = baseMs + (performance.now() − basePerf)`。端末の時計（`Date.now()`・`new Date()`）は使わない（TIM-1、process/screens.md#display-rules）。

出すものは次のとおり。予約ごとに、`deadlineMs = toMs(deadline)`、`startMs = toMs(start)`（process/screens.md#files の `time.js`）を持つ。

| 予約 | 出す文 |
|---|---|
| `in_use` | 「終了まで 残り〇〇」 |
| `reserved` で `startMs <= ref()`（開始時刻を過ぎた。猶予のうち） | 「猶予の残り 〇〇」 |
| `reserved` で `startMs > ref()`（開始前） | 出さない |

- 〇〇は `remaining = deadlineMs − ref()` から作る。`remaining > 0` なら、分の単位で切り上げた `Math.ceil(remaining / 60000)` 分を、60分未満は「43分」、60分以上は「1時間5分」（ちょうどなら「2時間」）の形にする。「残り 1分」は、残りが0秒より多く60秒以下のとき。
- `remaining <= 0`（基準の時刻が `deadline` 以上）なら〇〇を「0分」とし（「猶予の残り 0分」「終了まで 残り 0分」）、その行に「状態が変わった可能性があります。最新にしてください。」を出す（VIW-7）。
- 開始前の予約済が、画面を開いている間に開始時刻を過ぎたら、次の計算し直しから「猶予の残り」を出す。

計算し直すのは1分ごとにする。基準の時刻の分の境目ごとに、すべての行の残りを基準から計算し直す。前の値から1分ずつ減らすことはしない（external.md#user-screens）。

- 次の計算し直しは、`setTimeout` で `60000 − (ref() % 60000) + 100` ミリ秒の後に行い、そのたびに次の分の境目までの時間を求め直して `setTimeout` をかけ直す（`setInterval` で時間がずれていかないように）。100ミリ秒は、境目のちょうど手前で動いて同じ分を2回出さないための余裕。
- 期限（`deadline`）は分の倍数なので、分の境目で計算し直せば、期限を過ぎた最初の計算で `remaining <= 0` になる。

期限を過ぎたときは、次のように取り直す。

- 計算し直したときに、`remaining <= 0` になった行があれば、`POST /api/my/reservations` を1回だけ呼んで一覧を取り直す（同じ回に複数の行が過ぎても1回）。
- 取り直した予約ごとに「予約の番号と `deadline` の組」を、ページを開いている間（ログアウトするまで）覚えておき、同じ組では2回目の取り直しをしない。取り直した後も同じ予約が同じ期限で残っていたとき（台帳の時刻が少し遅れていたなど）に、取り直しを繰り返さないため。期限が変わった（時間帯を変えた）予約は、新しい組として扱う。
- 取り直しが成功したら、一覧と基準の時刻を新しくする（`.message` は消さない。#overview）。時間帯の変更のフォームには触れない（入れかけた値を消さない。対象の予約が解かれていれば、送ったときに `STATE_*` で断られて取り直される）。
- 取り直しが断られた・届かなかったときは、古い一覧と古い基準のまま数え続け、`.message` にコードの文（process/screens.md#messages）を出す。`AUTH_*`・`NOT_FOUND_USER` は process/screens.md#auto-navigation のとおり移る。

画面が前面に戻ったとき（`visibilitychange`）にも取り直す。`document.visibilityState` が `visible` になり、自分の予約の画面を出していれば、`POST /api/my/reservations` で取り直し、基準の時刻を新しくする（スマートフォンが眠っている間に `performance.now()` の進みが止まることがあるため。external.md#user-screens）。`.message` と時間帯の変更のフォームには触れない。失敗したときは上の取り直しと同じ。ほかの画面を出しているときは何もしない（その画面を次に出すときに取り直す）。

#### 確保を解かれた予約（VIW-6） {#released}

- 見出しは「確保を解かれた予約（N日以内）」。N は応答の `released_days`（process/my-reservations.md#list）。
- 1行は「解かれた時刻 機器の名前 時間帯 状態」。例：`11月26日 12:10 高性能PC2 11月26日 10:00–12:10 終了`。解かれた時刻は `released_at` を #overview の時刻の表示（分まで）にしたもの。機器の名前は `textContent`（SEC-1）。時間帯は #my-reservations の一覧と同じ書き方。
- 状態の文字：`cancelled` は「取消」、`no_show` は「無断不使用」、`finished` は「終了」、`admin_cancelled` は「管理者による取消（〇〇）」、`admin_finished` は「管理者による終了（〇〇）」。〇〇は `cause` が `admin_action` なら「管理者の操作」、`device_deleted` なら「機器の削除」（LOG-3）。
- 並びは応答の順のまま（台帳が解かれた時刻の新しい順に並べて返す。画面は並べ直さない）。
- 操作のボタンは出さない。残りの時間も出さない。
- 1件もなければ「確保を解かれた予約はありません」と出す。
### 空きの一覧（VIW-3, VIW-4） {#free-devices}

利用を始めた後の最初の画面（process/screens.md#on-open）。項目：「最新にする」ボタン、機器の一覧。

開いたとき（この画面を出すたび。#overview）・「最新にする」を押したとき：`GET /api/devices`（process/availability.md#user-list）を呼び、一覧を描き、`now` を持つ。

一覧の描き方：

- 機器ごとに1行。並びは応答の順（作った順）。1行全体を1つの `<button>` にし、中に「機器の名前 状態 いつまで」を出す。例：`高性能PC1 利用中 11:30 まで`。名前は `textContent`（SEC-1）。だれが使っているかは出さない（応答にもない）。
- 状態の文字：`free` は「空き」、`in_use` は「利用中」、`reserved` は「予約済（猶予のうち）」。3つは CSS のクラスで色を分ける。知らない値（FUT-5 で足す `maintenance` を古い画面が受けたときなど）は「状態がわかりません」と出し、いつまでかは出さない。
- いつまで：`until` が `null` なら「次の予約はありません」。そうでなければ、`until` の日（先頭の10文字）が `now` の日と同じなら「11:30 まで」と時刻だけ、違えば「11月28日 9:00 まで」と日付も付ける（VIW-4）。
- 機器が1つもなければ「機器がありません」と出す。

操作：行を押すと、その機器を指定の機器（#overview）にして予約状況（#day）を出す（その機器の今日の予約状況。external.md#user-screens）。

- 状態は開いた時点と「最新にする」を押した時点のもの（VIW-3）。画面を開いたまま時刻が過ぎても、自動では描き直さない。
- コードごとの動きは process/screens.md#auto-navigation のほかにない。届かなかったときは汎用の文（process/screens.md#messages）を出す。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 登録で `RULE_USER_DUPLICATE` を受けたら、その組でそのままログインする | 学籍番号を打ち間違えて他の利用者と同じになったときに、気づかずにその人として操作する（#register） |
| 機器の名前の変更・パスワードの設定し直しを、一覧の行ごとの欄で行う | 行ごとに欄が並び、パスワードの欄が一覧に並ぶ。#my-reservations の時間帯の変更と同じく、一覧の下に1つのフォームを出す形にそろえる |
| ログイン・登録の成功の後も「この端末に覚えさせる」のチェックを残す | 共用の端末で、次の人が前の人のチェックのまま気づかずに覚えさせる（#account-common） |
| 残りの時間を、前の値から1分ずつ減らす | タイマーの遅れがたまり、残りがずれていく。基準から計算し直す（external.md#user-screens、#remaining） |
| 残りの時間を `setInterval(…, 60000)` で、応答を受け取った時刻から1分ごとに計算し直す | 期限は分の境目にあるので、応答を受け取った秒によっては、期限を過ぎてから最大で1分近く「残り 1分」が出たままになる。基準の時刻の分の境目に合わせる（#remaining） |
| 期限を過ぎるたびに、同じ期限でも取り直しを繰り返す | 台帳の時刻が少し遅れていて状態がまだ変わっていないと、分ごとに要求が出続ける（#remaining） |
| 取り直しに失敗したら、残りを数えるのを止める | 通信が戻るまで残りが出なくなる。古い基準でも、経過時間を足していればずれない（#remaining） |
| 自分の情報の画面で、利用者の変数の値をそのまま欄に入れる（取り直さない） | 管理者が自己紹介を消した後や、ほかの端末で変えた後も、古い本文が欄に残り、そのまま保存すると消された本文が戻る（#profile） |
| 自己紹介の欄に `maxlength="200"` を付ける | `maxlength` は UTF-16 の単位で数え、改行の数え方もブラウザで違うので、台帳のコードポイントの数え方（process/users.md#intro-input）と食い違う。名前の欄と同じ理由（#account-common） |
| 自己紹介を予約状況の行に常に出す | 行が長くなり、時間帯の一覧が読みにくくなる。押したときだけ出す（#day） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 利用の開始（#start） | USR-2 | external.md#user-screens |
| ログイン・登録・自分の情報（#account） | USR-3、USR-4、USR-5、USR-6、USR-7、USR-8、USR-9、USR-10、USR-11 | external.md#user-screens |
| ログイン（#login） | USR-3、USR-4 | external.md#user-screens |
| 登録（#register） | USR-3、USR-4、USR-5、USR-6、USR-7 | external.md#user-screens |
| 自分の情報（#profile） | USR-5、USR-6、USR-7、USR-10、USR-11 | external.md#user-screens |
| 機器の予約状況（#day） | VIW-1、VIW-2、VIW-3 | external.md#user-screens |
| 確保（#reserve） | RSV-2、RSV-3、RSV-4、RSV-5、RSV-6 | external.md#user-screens |
| 予約なしの利用（#walk-in） | RSV-17、RSV-20 | external.md#user-screens |
| 自分の予約（#my-reservations） | RSV-7、RSV-8、RSV-9、RSV-10、RSV-11、RSV-12、RSV-13、RSV-14、RSV-15、RSV-16、RSV-17、RSV-18、RSV-19、VIW-6、VIW-7 | external.md#user-screens |
| 残りの時間（#remaining） | VIW-7 | external.md#user-screens |
| 確保を解かれた予約（#released） | VIW-6 | external.md#user-screens |
| 空きの一覧（#free-devices） | VIW-3、VIW-4 | external.md#user-screens |
