# 画面の共通の動き

## 位置づけ {#position}

画面のファイルの分け方と、すべての画面に共通の動きを決める。画面の一覧と遷移は external.md#screens で決めてある。画面ごとの項目と動きは process/screens-user.md#overview と process/screens-admin.md#overview に、出す文は process/screen-messages.md#user-codes に書く。

画面は作り込まない。機能が動くことを手で確かめられれば足り、見た目と使い勝手の工夫は最小限にする。

## モジュール構造 {#modules}

### ファイルの分け方 {#files}

```text
public/
  index.html        利用者の画面
  admin.html        管理者の画面
  css/style.css     2つの HTML で共有する
  js/api.js         callApi だけ
  js/messages.js    コード → 文
  js/time.js        時刻の文字列の表示と足し引き
  js/screen.js      利用者と管理者の画面に共通の、画面の切り替えと部品
  js/user.js        利用者の画面の入口
  js/user/          利用者の画面の動き（画面ごとに1ファイル）
  js/admin.js       管理者の画面の入口
  js/admin/         管理者の画面の動き（画面ごとに1ファイル）
  js/vendor/qrcode.js   qrcode-generator（管理者の画面だけで読む）
```

| ファイル | 中身 |
|---|---|
| `index.html`・`admin.html` | 画面（external.md#page-structure の表の1行）ごとに `<section>` を1つ置き、`hidden` 属性を付け外しして切り替える。URL は変えない（external.md#page-structure）。上に画面を切り替えるボタンを並べる。項目の並びは HTML に書き、JS で作るのは一覧の行と選択肢だけ。`<html lang="ja">` と `viewport` の `meta` を付ける。入力欄には `<label>` を付ける |
| `css/style.css` | 2つの HTML で共有する1つのファイル。スマートフォンの幅に合わせた最小限の見た目 |
| `js/api.js` | `callApi(method, path, body)` だけ（#api-calls） |
| `js/messages.js` | `messageFor(code, screen)` と、コードから文を引く表。表の中身と `screen` の扱いは 5 |
| `js/time.js` | 時刻の文字列から表示を作る関数（`11月20日 10:00`、日付付きの時間帯）、`Date.UTC` での足し引き（#display-rules）、時刻の文字列をミリ秒に直す関数 `toMs(s)`（`Date.UTC(年, 月 − 1, 日, 時, 分) − 9時間`。process/screens-user.md#remaining）、残りのミリ秒から「1時間5分」の形の文字列を作る関数（process/screens-user.md#remaining）。利用者と管理者の両方の画面が使うので分ける |
| `js/screen.js` | 画面の切り替え、文を出す場所（#message-area）、送っている間にボタンを止める処理（#double-submit）、一覧の行と機器の選択肢を作る関数。利用者と管理者の両方の画面が使う |
| `js/user.js`・`js/admin.js` | 画面のモジュールを読み込み、開いたときに出す画面を決める（#on-open） |
| `js/user/`・`js/admin/` | それぞれの画面の動き。分け方は #screen-modules |
| `js/vendor/qrcode.js` | qrcode-generator（MIT ライセンス。external.md#shared-info-qr） |

#### 読み込み方 {#loading}

- 自分で書く JS は `<script type="module">` で読み、`import` / `export` でつなぐ。`index.html` は `user.js` を、`admin.html` は `admin.js` を読み、そこからほかのファイルを `import` する。NFR-1 のブラウザはすべて ES モジュールを読める。
- `vendor/qrcode.js` は配布物がグローバル変数（`qrcode`）を作る形なので、`admin.html` でふつうの `<script>` として `admin.js` より前に読む。
- 外部の CDN などからは何も読まない。すべて `public/` から配る。

#### qrcode-generator の版 {#qrcode-generator}

- 版は 2.0.4（2025-08 公開。2026-11-19 時点の最新）に固定する。npm の配布物から、ブラウザでそのまま読めるファイルだけを `public/js/vendor/qrcode.js` に写す。
- ファイルの先頭に、ライブラリの名前・版・出典の URL・ライセンスをコメントで書く。版を上げるときは、ファイルを置き換え、このコメントとこの節を直す。
- 2.0.4 にブラウザでそのまま読める形（グローバル変数を作るファイル）がないとわかったら、実装のときに 1.4.4 を使い、この節を直す。描き方は process/screens-admin.md#shared-info。process/screens-admin.md#shared-info で使う `qrcode(typeNumber, errorCorrectionLevel)`・`addData`・`make`・`createDataURL(cellSize, margin)` が写した版にあることを、実装のときに確かめる。

#### 画面の動きの分け方 {#screen-modules}

画面ごとに1ファイルに分け、画面をまたいで使うものは次のファイルに置く。

| ファイル | 中身 |
|---|---|
| `user/navigation.js` | 画面の移り方、覚えている行き先、断られたときに画面を移る関数（#auto-navigation）、上の帯のボタン |
| `user/current-user.js` | 操作している利用者（process/screens-user.md#overview の利用者の変数）と、自動のログイン（#client-storage）を待つ仕組み |
| `user/request.js` | 台帳を呼び、覚えた利用者が `NOT_FOUND_USER` を受けたら覚えた内容を消す（#auto-navigation） |
| `user/storage.js` | `localStorage` の読み書き（#client-storage）。使うのは利用者の画面だけ |
| `user/server-now.js` | 直近の応答の `now` |
| `user/remaining.js` | 残りの時間の計算と表示（process/screens-user.md#remaining） |
| `user/free.js`・`user/day.js`・`user/booking.js`・`user/mine.js`・`user/account.js` | 空きの一覧（process/screens-user.md#free-devices）、機器の予約状況（process/screens-user.md#day）、確保と予約なしの利用（process/screens-user.md#reserve・process/screens-user.md#walk-in）、自分の予約（process/screens-user.md#my-reservations）、ログイン・登録・自分の情報（process/screens-user.md#account） |
| `admin/navigation.js` | 画面の移り方、認証している管理者（process/screens-admin.md#overview の管理者の変数）、断られたときに認証の画面へ移る関数（#auto-navigation） |
| `admin/labels.js` | 2つ以上の画面で使う呼び名 |
| `admin/auth.js`・`admin/devices.js`・`admin/reservations.js`・`admin/settings.js`・`admin/admins.js`・`admin/shared-info.js`・`admin/users.js` | process/screens-admin.md#login・process/screens-admin.md#devices・process/screens-admin.md#reservations・process/screens-admin.md#settings・process/screens-admin.md#admins・process/screens-admin.md#shared-info・process/screens-admin.md#user-intros の画面 |

画面のファイルは、画面を出すたびに呼ぶ処理を `navigation.js` の `defineScreen(name, …)` に渡す。`navigation.js` は画面のファイルを `import` しないので、画面の移り方は、画面を足しても変わらない。

画面を足すときは、次のファイルを変える。

1. `index.html` か `admin.html` に `<section>` を足す。上の帯から開く画面なら、`data-screen` を付けたボタンも足す。
2. `user/` か `admin/` に画面のファイルを足し、`defineScreen` を呼ぶ。
3. 入口の `user.js` か `admin.js` で、足したファイルを `import` する。
4. ログインが要る利用者の画面なら、`user/navigation.js` の `NEEDS_USER` に画面の名前を足す。

## 処理仕様 {#processing}

### API の呼び方（`api.js`） {#api-calls}

`callApi(method, path, body)` は、どの場合も次の2つの形のどちらかを返す（例外を投げない）。

| 場合 | 返す値 |
|---|---|
| `ok` が真の JSON | `{ ok: true, data }` |
| `ok` が偽で `error.code` がある JSON | `{ ok: false, code }` |
| 500（コードのない応答）、JSON として読めない応答（FUT-1 の基盤の停止など）、通信の失敗（`fetch` が失敗した） | `{ ok: false, code: null }` |

- `POST` は `Content-Type: application/json` を付け、本文を `JSON.stringify(body ?? {})` で送る。本文のない API でも `{}` を送る（process/ledger.md#request）。`GET` は本文を付けない。
- Cookie はブラウザが送る（同じオリジンの `fetch` の既定）。画面は Cookie に触れない（`HttpOnly`。architecture.md#client-storage）。
- 応答の HTTP の状態コードではなく、本文の `ok` と `error.code` で分ける。HTTP はコードの頭から決まっている（process/error-codes.md#rules）ので、画面が別に見る必要がない。
### 文の出し方（`messages.js`） {#messages}

- `messageFor(code, screen)` が文を返す（`screen` の扱いは process/screen-messages.md の冒頭）。表にないコードと `null` には汎用の文を返す（process/error-codes.md#rules）。
- 汎用の文は2つ。

| 場合 | 文 |
|---|---|
| `code` が `null`、または表にないコード | うまくいきませんでした。時間をおいてもう一度試してください。 |
| `NOT_FOUND_API` | 画面が古い可能性があります。再読み込みしてください。（process/ledger.md#version-mismatch の版の食い違い） |

- そのほかのコードの文は process/screen-messages.md の表に書く。
### 文を出す場所 {#message-area}

- 画面（`<section>`）ごとに `.message` の要素を1つ置き、エラーの文も成功の文（例：「予約しました」）もここに出す。エラーか成功かは CSS のクラスで見分ける。
- 新しい文は前の文を置き換える。操作を始めたとき、画面を切り替えたときに消す。
- 文は `textContent` で入れる。
### 自動で画面を移るコード {#auto-navigation}

どの API の応答でも、次のコードを受けたら画面を移り、移った先の `.message` に文を出す。ほかのコードは、その画面で文を出すだけ（画面ごとの読み直しは #display-rules と、画面ごとの節）。

| 画面 | コード | 移る先 |
|---|---|---|
| 利用者 | `AUTH_REQUIRED`、`AUTH_REVOKED` | 利用の開始 |
| 利用者 | `NOT_FOUND_USER` | ログイン（process/error-codes.md#not-found）。ログインの画面で受けたときは移らずに文を出す（process/screens-user.md#login）。自動のログイン（#client-storage）で受けたときも移らない |
| 管理者 | `AUTH_REQUIRED`、`AUTH_REVOKED` | 認証 |

`callApi` の呼び手ごとに書かず、`user/navigation.js`・`admin/navigation.js` の `showError(code)` にまとめる。

- 利用者の画面が台帳を呼ぶ関数（`user/request.js`）は、`NOT_FOUND_USER` を受けたとき、送った本文の `role`・`student_id` が端末に覚えた識別の組（#client-storage）と同じなら、覚えた内容を消す（USR-8、external.md#acting-user の 7）。画面を移るかどうかによらず、どの API の応答でも同じにする。
- 管理者の画面は `NOT_FOUND_USER` で移らない（利用者の自己紹介の画面で文を出す。process/screens-admin.md#user-intros）。
### 開いたときの動き {#on-open}

#### `index.html`（external.md#shared-info-qr、process/session.md#start、process/session.md#status、VIW-5、USR-8） {#open-index}

1. URL の `?device=` を読む（#device-url）。値が正の整数の形なら、その番号を「開こうとしている機器」とする。形が違えば「正しくない機器の URL」の印を付ける。`?device=` がなければ、どちらもない。
2. URL に `#k=` があれば、値を取り出して `POST /api/session` に `{ k }` を送り、応答を待たずに `history.replaceState` で URL から `#` 以降を消す（`?device=` は消さない）。成功なら下の「利用を始めた後」に進む。断られたら利用の開始の画面にコードの文を出す。
3. `#k=` がなければ `GET /api/session` を呼ぶ。`active` が真なら下の「利用を始めた後」に進む。偽なら利用の開始の画面に `reason` の文を出す。
4. 2・3 で利用を始められなかったとき、開こうとしている機器があり、応答の `now_ms` を受け取っていれば（3 の `GET` が `active: false` を返したとき）、その番号と `now_ms` を端末に控え（#client-storage の `dxp_device`）、利用の開始の画面の文に「掲示の QR コードを読むと、この機器の予約状況が開きます。」を続けて出す（VIW-5）。正しくない機器の URL のときは控えない。`now_ms` を受け取っていないとき（2 の `POST` が断られた・届かなかった、3 の `GET` が届かなかった）は控えず、前の控えにも触れず、案内の文も続けない（#client-storage の「`now_ms` が届く前」）。

利用を始めた後（成功、または証明が有効）：

1. 端末に覚えた利用者（#client-storage の `dxp_user`）があれば、自動のログインを始める（#client-storage）。応答を待たずに次へ進む（空きの一覧の表示を待たせない）。
2. 出す画面を、次の順に決める。
   1. 正しくない機器の URL なら、空きの一覧（process/screens-user.md#free-devices）を出し、`NOT_FOUND_DEVICE` の文（「この機器は見つかりません…」）を出す。API で機器を確かめない（VIW-5、external.md#user-screens）。
   2. 開こうとしている機器があれば、その機器の今日の予約状況（process/screens-user.md#day）を出す。
   3. 端末に控えた機器（`dxp_device`）があり、古くなければ（#client-storage。今の時刻は、利用を始めた 2・3 の応答の `now_ms`）、その機器の今日の予約状況を出す。
   4. どれでもなければ空きの一覧を出す。
3. #messages・#message-area で予約状況を出したら、控えた機器を消す（その機器を開いたとき。architecture.md#client-storage）。#message-area で古かったときも消す。

#### `admin.html`（process/admin-auth.md#me） {#open-admin}

1. `GET /api/admin/me` を呼ぶ。成功なら機器の画面を出す。`AUTH_REQUIRED`・`AUTH_REVOKED` なら認証の画面を出す（#auto-navigation）。

細部（`#k=` の値の取り出し方、利用の開始の画面の文の出し分け）は 3 で書く。
### 二重送信の防止 {#double-submit}

- 操作のボタンは、押してから応答が返るまで `disabled` にし、`finally` で戻す。止めるのは押したボタンだけ。
- ほかのボタンは止めない。同時に送られても台帳が1つずつ処理し、後のものは理由を付けて断られる（RSV-23）。
### 確かめ（`confirm()`） {#confirm}

取り消せない操作にだけ、送る前に `window.confirm()` で確かめる。`false` なら送らない。

| 確かめる | 確かめない |
|---|---|
| 予約の取消（利用者・管理者）、利用終了、管理者による終了、機器の削除、管理者の削除、共有された情報の変更、管理者による自己紹介の削除 | 確保、予約なしの利用、利用開始、時間帯の変更、数値の変更、ログイン・登録・名前と期生の変更・自己紹介の保存（空にして削除するときを含む）、ログアウト、管理者の作成、パスワードの設定し直し、機器の追加・名前の変更、管理者の認証を解く |

- 確かめないものは、誤っても同じ画面の操作で直せるか、取消で戻せる。利用者が自分の自己紹介を空にして保存したときも、入れ直して保存すれば戻せる（消した本文は記録に残る）。管理者による自己紹介の削除は、管理者には本文を入れ直す手段がないので確かめる。
- 確かめの文は画面ごとの節に書く。影響の範囲を前もって示すこと（何件の予約が消えるか、など）は requirements.md#out-of-scope で除かれているので、文に数を入れない。
### 表示の決まり {#display-rules}

- `innerHTML` を使わない（SEC-1）。静的な部分にも使わない。文字列は `textContent` で入れ、要素は `document.createElement` で作り、中身を消すときは `replaceChildren()` を使う。`innerHTML` が1か所もなければ、利用者の入力を HTML として入れる場所がないことを検索で確かめられる。
- 時刻は文字列のまま扱う（TIM-1）。API の `YYYY-MM-DDTHH:mm`・`YYYY-MM-DD` は日本時間なので、文字列を切り分けて表示を作る（例：`2026-11-20T10:00` → `11月20日 10:00`）。`Date` で端末のタイムゾーンに直さない。
  - 時刻を足し引きする（例：終了時刻の初期値を開始の1時間後にする）ときは、日本時間の値をそのまま `Date.UTC` で作り、`getUTC*` で読み戻す。端末のタイムゾーンに左右されない。
  - `Date` から表示を作るときは `timeZone: 'Asia/Tokyo'` を付ける（external.md#display-rules）。
- 初期値は応答の `now` から作る（TIM-1）。日の初期値、時刻の入力の初期値、操作を出すかどうか（開始時刻の前か、など）、空きの一覧の「いつまで」に日付を付けるかは、直近の応答の `now`（利用者の機器の一覧 process/availability.md#user-list、予約状況 process/availability.md#day、自分の予約 process/my-reservations.md#list）から作る。`new Date()`・`Date.now()` で端末の時計を読まない。
- 残りの時間は `now_ms` と経過時間から数える（VIW-7、TIM-1）。自分の予約の応答の `now_ms` に、`performance.now()` で測った受け取ってからの経過時間を足す（process/screens-user.md#remaining）。`performance.now()` は端末の時計の時刻ではなく、ページを開いてからの経過時間なので、端末の時計を変えても変わらない。
- 自己紹介は改行だけを改行として見せる（USR-11、external.md#display-rules）。本文を `textContent` で入れ、その要素に CSS の `white-space: pre-wrap` を付ける。書式（Markdown など）は解釈しない。
- 操作の後は取り直す（VIW-3）。操作が成功したら、関係する一覧を API から取り直して描き直す。`NOT_FOUND_RESERVATION`・`NOT_FOUND_DEVICE`・`NOT_FOUND_ADMIN`・`NOT_FOUND_USER`（管理者の画面）と `STATE_*` を受けたときも、表示が古くなっているので文を出したうえで取り直す。どの一覧を取り直すかは画面ごとの節に書く。
- ページを読み込み直さない。利用者として誰か（USR-3）が消えるため。読み込み直すのは利用者が自分でするときだけ（`NOT_FOUND_API` の文）。
### 画面での検証 {#client-validation}

- 送る前に確かめるのは、空の欄と、数で送る欄（期生・数値の設定）の値が数でないことだけ。当てはまれば送らずに `.message` に文を出す。
- 文字数、形式、時刻の前後などは確かめない。台帳が必ず確かめるので（USR-1、RSV-24）、画面で二重に持たない。ただし入力欄の `maxlength` などの HTML の属性は、打ち間違いを早く知らせるために付けてよい（各画面の節で書く）。
- 自己紹介の欄は空でも送る（空にして保存すると削除になる。USR-11）。
### 端末に置くもの（`localStorage`。USR-8、VIW-5、architecture.md#client-storage） {#client-storage}

利用者の画面は、次の2つのキーだけを `localStorage` に置く。値は `JSON.stringify` した文字列。

| キー | 値の形 | 置くもの |
|---|---|---|
| `dxp_user` | `{"role":"student","student_id":"12345678"}` | 覚えさせた利用者の識別の組（USR-8）。値は登録・ログインの応答の `role`・`student_id`（そろえた値）。名前・期生・自己紹介は置かない |
| `dxp_device` | `{"device_id":3,"saved_at":1795186800000}` | 開こうとしていた機器の番号（数値）と、置いた時刻（ミリ秒の数値。置くときに受け取った `/api/session` の応答の `now_ms`）（VIW-5） |

読み書きの決まり：

- 読み書きと消すことを、すべて `try`/`catch` で包む。ブラウザの設定などで `localStorage` が使えないと、読むだけでも例外が出ることがある。例外が出たら、読むときは「ない」とし、書く・消すときは何もしなかったものとして続ける（覚えさせない動きに戻す。architecture.md#client-storage）。
- 読むたびに `window.localStorage` から引く。モジュールの読み込みのときに変数に写しておかない（使えなくなったときに例外を受けられ、手で確かめるときにコンソールから使えなくできる。procedure.md#steps の段 9）。
- 読んだ値の形を確かめる。JSON として読めない、`dxp_user` の `role` が `student`・`teacher` でない、`student_id` が文字列でない、`dxp_device` の `device_id` が正の安全な整数でない、`saved_at` が数でない、のどれかなら、ないものとして扱い、そのキーを消す。
- 2つのキーのほかは置かない。`sessionStorage` も使わない（external.md#page-structure）。

`dxp_user` を変えるとき（USR-8、external.md#acting-user の 7）：

| 場合 | `dxp_user` |
|---|---|
| ログインか登録が成功し、「この端末に覚えさせる」にチェックがある | 応答の `role`・`student_id` で置き換える（前の利用者の内容があっても） |
| ログインか登録が成功し、チェックがない | 消す。覚えていた利用者と同じ利用者でも消す |
| ログインか登録が断られた・届かなかった（下の `NOT_FOUND_USER` を除く） | 触れない |
| どの API でも、送った `role`・`student_id` が `dxp_user` と同じ要求が `NOT_FOUND_USER` を受けた | 消す（#auto-navigation。覚えた利用者がいないため） |
| ログインの画面で別の識別の組を入れたログインが `NOT_FOUND_USER` を受けた | 触れない（利用者が切り替わっていないため） |
| ログアウト（process/screens-user.md#overview） | 消す |
| 自動のログイン（下）の成功 | 触れない |
| 名前・期生の変更、自己紹介の保存の成功 | 触れない |
| `AUTH_REQUIRED`・`AUTH_REVOKED` を受けた（共有された情報の変更で止まったときを含む） | 触れない（ADM-3。新しい QR コードで始め直せば同じ利用者になる。external.md#requirement-notes） |

- 「同じ」は、`role` と `student_id` の文字列が両方とも完全に一致することとする。ログインの画面で全角のまま入れた学籍番号は、そろえた値の `dxp_user` と一致しないので消さない（別の組として扱う。台帳がそろえて引いて `NOT_FOUND_USER` なら、覚えた利用者もいないが、次の自動のログインで消える）。
- 置き換えようとして書き込みが失敗したとき（例外）は、ログインの成功の文に続けて「この端末には覚えさせられませんでした。」と出す。利用者は覚えさせたつもりで帰らずに済む。

自動のログイン（利用を始めた後の 1。#on-open）：

- `dxp_user` の `role`・`student_id` を本文にして `POST /api/me/login` を呼ぶ。応答を待つ間も、空きの一覧などの画面はふつうに出す。
- 成功したら、応答で利用者の変数を置き換え（process/screens-user.md#overview）、上の帯を直す。`dxp_user` には触れない。文は出さない（今の画面の文を消さない）。
- `NOT_FOUND_USER` なら、`dxp_user` を消し（上の表）、今の画面に「この端末に覚えていた利用者が見つからないため、覚えた内容を消しました。ログインし直してください。」と出す。ログインの画面には移らない。
- `AUTH_REQUIRED`・`AUTH_REVOKED` は #auto-navigation のとおり利用の開始に移る。そのほかの断り・届かなかったときは、`dxp_user` に触れず、利用者は未ログインのまま、今の画面にコードの文（#messages）を出す。
- 利用者が要る画面（process/screens-user.md#overview）を出そうとしたときに自動のログインの応答を待っていれば、応答が届くまで待ってから、利用者の変数があるかで決める。

`dxp_device` の古さ（VIW-5、external.md）は、次のように判定する。

- 置いてから30分を過ぎたものは古いとみなし、使わずに消す。置いた時刻と今の時刻は、どちらも `/api/session` の応答の `now_ms`（process/session.md#start・process/session.md#status）で比べる（external.md#time-format）。置くときも、そのとき得た `now_ms` を置いた時刻（`saved_at`）にする。比べるときは、利用を始めた応答（#open-index の 2・3）の `now_ms` から `saved_at` を引いた値が 1,800,000（30分のミリ秒）を超えれば古いとする。端末の時計（`Date.now()`）は使わない（#display-rules）。
- `now_ms` が届かないことがある。`/api/session` が断られた（`POST` の `AUTH_*`・`LIMIT_ATTEMPTS`・`INPUT_BODY` など。断る応答には `now_ms` がない）・届かなかった・500 を返したときは、控えを置かず、置いてある控えも使わず消さずに残す（#on-open の 4）。次に `/api/session` が成功したときの `now_ms` で比べ、そこで古ければ消す。
- 開こうとしている機器を控えるときは、前の控えを置き換える（1つだけ持つ）。
### 機器の URL（VIW-5） {#device-url}

- 利用者の画面は `?device=番号` の付いた URL で開かれうる（external.md#page-structure）。値は `new URLSearchParams(location.search).get('device')` で読む。
- 正の整数の形とは、`^[1-9][0-9]*$` に合い、`Number(値)` が `Number.isSafeInteger` を通ること。空・`0`・`01`・`-1`・`1.5`・`abc`・全角の数字は形が違う。
- 形が違うときは、機器の API を呼ばずに空きの一覧で「この機器は見つかりません」を出す（#on-open）。端末にも控えない。
- 形が合うときは、利用を始めていれば予約状況でその機器を開く。機器があるかは、予約状況を開くときの機器の一覧（process/screens-user.md#day の開いたときの 1）で確かめる。削除された機器・ない機器なら、空きの一覧で「この機器は見つかりません」を出す。
- URL の `?device=` は消さない。読み込み直すと、また同じ機器の予約状況が開く（掲示の QR コードを読んで開いたときと同じ動き）。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| JS をグローバル変数と `<script defer>` でつなぐ | どのファイルが何に頼るかが読み取りにくい（PRE-5）。読む順を HTML の並びに頼ることになる |
| `innerHTML` にエスケープした文字列を入れる | エスケープを1か所でも忘れると SEC-1 が破れる。`innerHTML` を使わなければ、使っていないことを検索で確かめられる |
| `<dialog>` で確かめの画面を作る | コードが増える。`confirm()` で足りる（作り込まない方針） |
| HTML に1つだけメッセージの欄を置く | スマートフォンでは、操作した場所から見えないことがある |
| CSP のヘッダ（`_headers`）を付ける | 要件にない多重の対策で、設定のファイルが増える。SEC-1 は `textContent` で満たす |
| 送っている間、画面のすべてのボタンを止める | 台帳が1つずつ処理するので（RSV-23）、押したボタンを止めれば二重送信は防げる |
| 時刻を `Date` で端末のタイムゾーンに直して扱う | 端末の設定に左右され、TIM-1 に反しやすい |
| 画面での検証を台帳と同じだけ行う | 判定を2か所に持つことになり、食い違う。判定はサーバ側（RSV-24） |
| qrcode-generator を CDN から読む | 外部に頼り、版が知らずに変わりうる。管理者の画面で値を扱う（SEC-4）ので、外部のスクリプトを読まない |
| 予約状況を時間軸の図で描く | 作り込まない方針に合わない。文字の一覧で VIW-1・VIW-2 を満たせる |
| 日をまたぐ時間帯を、選んだ日の範囲で切って出す | 一覧の形なら、もう一方の端に日付を付けて出すほうが簡単で、本当の時間帯を誤解しない |
| 利用開始のボタンを `now` と開始時刻で出し分ける | 前倒しできるか（RSV-15）は同じ機器の他の予約によるので、画面では判定できない。台帳に任せ、断られた理由を出す |
| `RULE_DEVICE_BUSY` のとき、自分の予約を引いて利用開始の案内を出し分ける | API の呼び出しが増える。案内を常に文に含めれば足りる |
| `RULE_PAST` で、入力と `now` からどちらの欄の誤りかを示す | 判定を画面に持つことになる（RSV-24）。1つの文で両方を案内できる |
| 名前・期生の変更の画面に、生徒か教員か・学籍番号の欄も置く | ほかの利用者を選べることになり、「自分の分だけ」（USR-7）が画面の形でわからなくなる（external.md#acting-user） |
| 学籍番号を画面で全角→半角・小文字にそろえて送る | そろえ方を2か所に持つことになる。前後の空白を除くだけにし、そろえるのは台帳（USR-4） |
| 確保・予約なしの利用の画面でも機器を選べるようにする | 予約状況で見た機器と違う機器を選び違えうる。予約状況で選んだ機器に限る |
| 管理者の画面では `messageFor` を通さず、`AUTH_REQUIRED`・`AUTH_REVOKED` の文を `admin/navigation.js` に書く | 文が2つのファイルに分かれ、文を直すときに探す場所が増える。`messages.js` に置き換えの表を持てば、文はすべて1か所にある |
| 利用者の画面と管理者の画面で `messages.js` を分ける | 共通のコード（`INPUT_BODY`・`NOT_FOUND_DEVICE` など）の文を2か所に持つことになる |
| 時刻の表示の関数を利用者と管理者の画面にそれぞれ書く | 同じ処理（#display-rules）を2か所に持つことになる。`time.js` を足す |
| 利用者の画面の動きを `user.js` の1ファイルに書く | 9つの画面の変数と処理が1つの範囲に混ざり、ある画面の変数をどこが変えるかを全体を読まないと確かめられない |
| 名前の変更・パスワードの入力に `window.prompt()` を使う | パスワードが伏せ字にならない。欄の初期値や `autocomplete` も付けられない |
| 自分の行にもパスワードの設定し直しのボタンを出し、`RULE_ADMIN_SELF_RESET` で断らせる | 必ず断られる操作を出すことになる。自分の行は `GET /api/admin/me` の `id` で見分けられる |
| 共有された情報の QR コードを `createImgTag`・`createSvgTag` で描く | HTML の文字列を返すので `innerHTML` が要る（#display-rules）。`createDataURL` を `<img>` の `src` に入れれば要らない |
| 共有された情報の QR コードを、ほかの画面に移ったら消す | 印刷や保存の前に移ると、変更し直すほかに戻す手段がない（ADM-3）。`hidden` で隠すだけにし、ページを閉じれば消える |
| 共有された情報の URL を文字で出さない | 文字で出すと人が打って使えるが、43文字のランダムな値で打つ手間は大きく、掲示の QR コードと同じく校内で共有する値である（external.md#shared-info-qr）。出さないと、カメラのない PC や手元の `wrangler dev` で利用の開始を確かめられない |
| NFR-1 で、PC の Chrome だけですべてを通し、ほかのブラウザでは一部だけにする | 手間は減るが、NFR-1 の「全機能が使える」を確かめたことにならない |
| NFR-2 で、同時に見る20人（NFR-3）を道具で再現する | 道具が増える。NFR-2 は操作ごとに10回測ると定めている |
| NFR-2 を、画面に時間を測る仕組みを足して測る | 要件にない仕組みが画面に入る。基準の2〜3秒は手のストップウォッチで測れる |
| `wrangler dev --ip 0.0.0.0` で、スマートフォンから手元のサーバを開いて NFR-1 を確かめる | 手持ちのスマートフォンは学校のルールで校内の回線につなげない。デプロイしたテスト用の Worker で確かめれば実際の配り方とも同じになる |
| procedure.md#steps の手順を機能ごとの節に分けて書く | 前の段の結果（管理者・共有された情報・利用者・機器）を後の段で使うので、通す順に1か所に並べるほうが迷わない |
| 覚えた利用者を、名前・期生も含めて `localStorage` に置き、開いたときに API を呼ばずにログインした状態にする | 名前・期生・自己紹介は覚えさせず、そのつどサーバから得る（USR-8）。古い名前で帯を出すことになる |
| 自動のログインが終わるまで、空きの一覧を出さずに待つ | 空きの一覧の表示が1往復ぶん遅れる（external.md#user-screens「自動ログインは空きの一覧の表示を待たせない」） |
| 自動のログインで `NOT_FOUND_USER` を受けたら、ログインの画面に移る | 利用を始めた直後に、空きの一覧ではなくログインの画面が出る。見るだけの人もログインの画面を閉じることになる（#client-storage） |
| 覚えた組と同じかどうかを見ずに、`NOT_FOUND_USER` を受けたら必ず覚えた内容を消す | ログインの画面で別の学籍番号を打ち間違えただけで、覚えた利用者が消える（external.md#acting-user の 7） |
| 空きの一覧を、開いている間1分ごとに取り直す | VIW-3 は開いた時点と操作した時点で最新であればよいとしている。要求が増える（NFR-3） |
| 機器の URL の番号の形を確かめずに、そのまま予約状況の API に送る | 形が違う番号で API を呼ぶことになり、`NOT_FOUND_API` の文（再読み込み）が出る。external.md#user-screens は API を呼ばないとしている（#device-url） |
| 機器の URL を開いた後、`history.replaceState` で `?device=` を消す | 読み込み直したときに、その機器の予約状況が開かなくなる。番号は秘密の値ではない（#device-url） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| ファイルの分け方と読み込み方（#files） | PRE-5、ADM-2 | external.md#page-structure |
| API の呼び方と文の出し方（#api-calls、#messages） | RSV-27、FUT-1 | external.md#response-format |
| 自動で画面を移るコード（#auto-navigation） | USR-2、ADM-2、ADM-3、USR-8 | external.md#auth-responses |
| 開いたときの動き（#on-open） | USR-2、USR-8、VIW-5、ADM-2 | external.md#user-screens |
| 二重送信の防止と確かめ（#double-submit、#confirm） | RSV-23、MNG-2 | external.md#display-rules |
| 表示の決まりと画面での検証（#display-rules、#client-validation） | SEC-1、RSV-24、TIM-1、VIW-3 | external.md#display-rules |
| 端末に置くもの（#client-storage） | USR-8、USR-9、VIW-5 | architecture.md#client-storage |
| 機器の URL（#device-url） | VIW-5 | external.md#page-structure |
