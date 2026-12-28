# 管理者の画面の動き

## 位置づけ {#position}

すべての画面に共通の動きは [process/screens.md#processing](screens.md) にある。

`admin.html` の画面（external.md#admin-screens）ごとに、process/screens-user.md と同じ項目で書く。process/screens.md#processing の共通の動きは繰り返さない。文は process/screen-messages.md の表から `messageFor(code, 'admin')` で引く（process/screen-messages.md の冒頭）。

## モジュール構造 {#modules}

入口は `public/js/admin.js` で、画面ごとに `public/js/admin/` の1ファイルに分ける。`auth.js` が認証、`devices.js` が機器、`reservations.js` が予約の管理、`settings.js` が数値、`admins.js` が管理者のアカウント、`shared-info.js` が共有された情報、`users.js` が利用者の自己紹介を受け持つ。画面をまたぐ部品と、画面の足し方は process/screens.md#screen-modules に書く。

## 処理仕様 {#processing}

### 全体 {#overview}

- 上の帯には、「機器」「予約の管理」「数値」「利用者の自己紹介」「管理者」「共有された情報」の6つのボタンと「認証を解く」のボタン、認証している管理者の表示（「管理者：田中（tanaka）」。`display_name`（`login_id`））を置く。認証の画面では帯を隠す。
- 管理者の変数を1つ持つ。`GET /api/admin/me`（process/admin-auth.md#me）か `POST /api/admin/login`（process/admin-auth.md#login）の応答の `{ id, login_id, display_name }` を `admin/navigation.js` のモジュールの変数に持つ。管理者の一覧で自分の行を見分けるのに `id` を使う（#admins）。認証の画面に移るときは `null` にする。
- process/screens-user.md#overview の決まりをそのまま使う。画面を出すたびに取り直す（機器・予約の管理・数値・利用者の自己紹介・管理者）、移った先に文を出す順、時刻の表示（`11月20日 10:00`）。
- 一覧の行の操作は、番号で相手を指す。一覧の行のボタンは、行の番号（`id`）をクロージャで持ち、パスに入れて送る。名前などの表示の値をパスや本文に使わない。
- 認証を解く（ADM-2）。確かめずに `POST /api/admin/logout` に `{}` を送る（認証し直せば戻れるので、process/screens.md#confirm の取り消せない操作に当たらない）。成功、または `AUTH_REQUIRED`・`AUTH_REVOKED`（すでに解かれていた。process/admin-auth.md#logout）なら、管理者の変数を `null` にして認証の画面を出し、「認証を解きました」と出す。この2つのコードは process/screens.md#auto-navigation の自動の遷移より先にここで受ける。
### 認証（ADM-2） {#login}

- 項目：ID（`type="text"`、`autocomplete="username"`）、パスワード（`type="password"`、`autocomplete="current-password"`）、「認証する」ボタン。
- 送る値：`POST /api/admin/login` に `login_id`（欄の値の前後の空白を `trim()` で除いたもの。process/screens-user.md#account の学籍番号と同じ理由）・`password`（欄の値のまま）。どちらかが空なら送らない（process/screens.md#client-validation）。
- 成功したら、応答を管理者の変数に入れ、パスワードの欄を空にし、機器の画面を出す。
- 断られたら（`AUTH_ADMIN_FAILED`・`LIMIT_ATTEMPTS`）、この画面に文を出し、パスワードの欄を空にする。ID の欄は残す。`AUTH_ADMIN_FAILED` は ID とパスワードのどちらが違うかを示さない（台帳が区別しない。external.md#auth-responses）。
- ほかの画面で `AUTH_REQUIRED`・`AUTH_REVOKED` を受けて移ってきたとき（process/screens.md#auto-navigation）は、そのコードの文を出す。
### 機器（MNG-1, MNG-2） {#devices}

項目：追加のフォーム（名前の欄 `type="text"`、`autocomplete="off"`、「追加する」ボタン、欄の横に「30文字まで」）、機器の URL の説明の文、機器の一覧、名前の変更のフォーム（初めは `hidden`）。

- 機器の URL の説明の文（HTML に書く。VIW-5）：「機器の URL を QR コードにして機器に貼ると、読んだ人がその機器の予約状況を開けます。QR コードは、このシステムの外の道具で作ってください。URL に秘密の値は入っていません。」

開いたとき（この画面を出すたび）：`GET /api/admin/devices`（process/devices.md#admin-list）を呼び、一覧を描く。名前の変更のフォームは隠す。

一覧の描き方：

- 1行は「名前」「機器の URL」と「名前の変更」「削除」のボタン。名前は `textContent`（SEC-1）。機器がなければ「機器がありません」と出す。
- 機器の URL（VIW-5、external.md#page-structure・external.md#admin-screens）は `location.origin + '/?device=' + id` で作り、`textContent` で出す。`location.origin` は、管理者の画面を配っている場所（本番・テスト用の Worker・手元の `wrangler dev`）のオリジンなので、配る場所ごとに正しい URL になる。利用者の画面は `index.html` を `/` から配る（#shared-info の共有された情報の URL と同じ）。URL は文字を選んで写せるようにする（`<a>` にしない。管理者の窓で開くと、管理者の Cookie だけの窓で利用者の画面が開くため）。

操作：

| ボタン | 確かめ（process/screens.md#confirm） | 送る API と本文 | 成功したときの文 |
|---|---|---|---|
| 追加する | なし | `POST /api/admin/devices` に `{ name }`（欄の値のまま。前後の空白は台帳が除く） | 「〇〇」を追加しました（〇〇は応答の `name`） |
| 名前の変更 | なし | フォームを出す（下） | ― |
| 削除 | 「「〇〇」を削除しますか？ この機器の予約済の予約はすべて取り消されます。」 | `POST /api/admin/devices/{id}/delete` に `{}` | 「〇〇」を削除しました |

- 追加が成功したら、名前の欄を空にして一覧を取り直す。削除が成功したら一覧を取り直す。
- 名前の欄に `maxlength` は付けない（process/screens-user.md#account と同じく、`maxlength` は UTF-16 の単位で数え、台帳のコードポイントの数え方と食い違う。process/devices.md#name）。上限は欄の横の文で示す。
- 削除の確かめの文に件数は入れない（process/screens.md#confirm）。予約済が取り消されること（MNG-2）は、件数によらず起きるので示す。

名前の変更のフォーム（MNG-1）：

- 一覧の下に1つだけ置く（process/screens-user.md#my-reservations の時間帯の変更のフォームと同じ形）。「名前の変更」を押すと、その機器の今の名前を初期値にした名前の欄と、「変更する」「やめる」ボタンを出す。
- 送る値：`POST /api/admin/devices/{id}/rename` に `{ name }`。欄が空なら送らない。
- 成功したら「名前を変えました」と出し、フォームを隠して一覧を取り直す。同じ名前のまま決定しても成功する（台帳は何も書かない。process/devices.md#rename）。
- 「やめる」はフォームを隠す。

コードごとの動き：`INPUT_DEVICE_NAME`・`RULE_DEVICE_NAME_DUPLICATE` は、文を出して欄を残す。`RULE_DEVICE_IN_USE` は文を出す（一覧は変わっていないので取り直さない）。`NOT_FOUND_DEVICE` は、文を出し、フォームを隠して一覧を取り直す（process/screens.md#display-rules）。
### 予約の管理（MNG-3） {#reservations}

項目：機器の選択（`<select>`）、「最新にする」ボタン、予約の一覧。

開いたとき（この画面を出すたび）：

1. `GET /api/admin/devices`（process/devices.md#admin-list）を呼び、選択肢を作り直す。機器が1つもなければ「機器がありません」と出し、2 に進まない。選んでいた機器が選択肢にあればそれを、なければ最初の機器を選ぶ（process/screens-user.md#day と同じ）。
2. `GET /api/admin/devices/{id}/reservations`（process/admin-reservations.md#list）を呼び、一覧を描く。

機器を変えたとき、「最新にする」を押したときは 2 だけを行う。

一覧の描き方：

- 1行は「時間帯 状態 生徒か教員か 学籍番号 名前」と操作のボタン。例：`11月20日 10:00–11:00 予約済 生徒 12345678 山田`。時間帯は process/screens-user.md#my-reservations と同じく日付付き。状態は「予約済」「利用中」、`role` は「生徒」「教員」。学籍番号と名前は `textContent`（SEC-1）。学籍番号は MNG-3 により出す（VIW-2 は管理者の画面には当てはまらない。process/admin-reservations.md#list）。
- 予約がなければ「予約済・利用中の予約はありません」と出す。
- 操作のボタンは `status` だけで決める。`reserved` には「取消」、`in_use` には「終了」。

操作：

| ボタン | 確かめ（process/screens.md#confirm） | 送る API | 成功したときの文 |
|---|---|---|---|
| 取消 | 「この予約を取り消しますか？」 | `POST /api/admin/reservations/{id}/cancel` | 取り消しました |
| 終了 | 「この利用を終了させますか？」 | `POST /api/admin/reservations/{id}/finish` | 利用を終了させました |

本文はどれも `{}`。成功したら文を出し、一覧を取り直す（2 だけ）。

コードごとの動き：`NOT_FOUND_RESERVATION`・`STATE_NOT_RESERVED`・`STATE_NOT_IN_USE` は、文を出して一覧を取り直す（process/screens.md#display-rules。2 だけ）。`NOT_FOUND_DEVICE` は、文を出して開いたときの 1 からやり直す（機器の選択肢を読み直す）。
### 数値（RSV-25, RSV-26） {#settings}

項目：4つの数値の行と、説明の文。1行は、名前・欄（`type="number"`、`min="1"`、`step="1"`）・単位・「保存」ボタン。

| 名前 | `key`（process/settings.md#list） | 単位 |
|---|---|---|
| 1人が同時に確保できる予約の件数の上限 | `max_count` | 件 |
| 利用開始の猶予 | `grace_minutes` | 分 |
| 1件の予約の長さの上限 | `max_length_minutes` | 分 |
| 確保を解かれた自分の予約を表示する期間 | `released_days` | 日 |

- 説明の文（HTML に書く）：「変更は今から有効です。確保済みの予約は取り消されません。猶予は、それぞれの予約の開始時刻の時点の値が使われます。」（RSV-25, RSV-26）。管理者が変更の影響を読み違えないように置く。
- 「確保を解かれた自分の予約を表示する期間」の行の下に、「利用者の自分の予約の画面に出す範囲にだけ使います。予約のルールには影響しません。変更は、利用者が次に自分の予約を表示したときから使われます。」を出す（external.md#admin-screens、RSV-25 の表の下の注）。
- 開いたとき（この画面を出すたび）：`GET /api/admin/settings`（process/settings.md#list）を呼び、4つの欄に入れる。
- 「保存」：その行の欄の値だけを送る（1回に1つ。process/settings.md#change）。`POST /api/admin/settings` に `{ key, value: Number(欄の値) }`。欄が空、または `Number.isFinite` でないなら送らない（process/screens.md#client-validation。「〇〇を数で入れてください」）。小数・0 などは送り、台帳の `INPUT_SETTING_VALUE` に任せる。
- 成功したら「保存しました」と出し、応答の4つの値で4つの欄をすべて入れ直す（取り直さない。process/settings.md#change）。同じ値のまま保存しても成功する。
- 断られたら（`INPUT_SETTING_VALUE`）、文を出して欄を残す。
### 管理者のアカウント（ADM-2） {#admins}

項目：管理者の一覧、作成のフォーム、パスワードの設定し直しのフォーム（初めは `hidden`）、パスワードの案内の文。

- パスワードの案内の文（HTML に書く。external.md#value-rules）：「パスワードは15〜128文字の半角の英数字と記号です。人が考えた値は推測されやすいので、パスワード管理のアプリなどでランダムに作った値を使ってください。」

開いたとき（この画面を出すたび）：`GET /api/admin/admins`（process/admins.md#list）を呼び、一覧を描く。設定し直しのフォームは隠す。

一覧の描き方：

- 1行は「名前（ID）」と操作のボタン。名前と ID は `textContent`（SEC-1）。
- 自分の行（`id` が管理者の変数の `id` と同じ）には「（自分）」を付け、「パスワードの設定し直し」を出さない（自分のパスワードは設定し直せない。process/admins.md#reset-password）。「削除」は出す（ADM-2）。
- ほかの行には「パスワードの設定し直し」「削除」を出す。

作成のフォーム：

| 項目 | 欄 | 送る値 |
|---|---|---|
| ID | `type="text"`、`autocomplete="off"` | `login_id`：欄の値の前後の空白を `trim()` で除いた文字列（#login と同じ） |
| 名前 | `type="text"`、`autocomplete="off"` | `display_name`：欄の値のまま |
| パスワード | `type="password"`、`autocomplete="new-password"` | `password`：欄の値のまま |
| 作成する | ボタン | ― |

- `POST /api/admin/admins`（process/admins.md#create）。どれかの欄が空なら送らない（process/screens.md#client-validation）。
- 成功したら「〇〇を作成しました。ID は △△ です」と出す（〇〇は応答の `display_name`、△△は応答の `login_id`。全角・大文字で入れても、そろえた値で認証することを示す。process/maint.md#create-admin）。3つの欄を空にして一覧を取り直す。
- 作った管理者のパスワードは、作った人がその管理者に画面の外で伝える。画面はパスワードを表示しない。

操作：

| ボタン | 確かめ（process/screens.md#confirm） | 送る API と本文 | 成功したとき |
|---|---|---|---|
| パスワードの設定し直し | なし | フォームを出す（下） | ― |
| 削除（ほかの管理者） | 「〇〇（△△）を削除しますか？」 | `POST /api/admin/admins/{id}/delete` に `{}` | 「〇〇を削除しました」と出し、一覧を取り直す |
| 削除（自分） | 「自分のアカウントを削除しますか？ 削除すると、この画面の認証も解けます。」 | 同上 | 管理者の変数を `null` にして認証の画面を出し、「自分のアカウントを削除しました」と出す（process/admins.md#delete。応答で Cookie は消える） |

パスワードの設定し直しのフォーム（ADM-2）：

- 一覧の下に1つだけ置く。「パスワードの設定し直し」を押すと、対象の「名前（ID）」と、新しいパスワードの欄（`type="password"`、`autocomplete="new-password"`）、「設定する」「やめる」ボタンを出す。欄は空で出す。
- 送る値：`POST /api/admin/admins/{id}/reset-password` に `{ password }`（process/admins.md#reset-password）。欄が空なら送らない。
- 成功したら「〇〇のパスワードを設定し直しました。〇〇の認証はすべての端末で解けました」と出し、欄を空にしてフォームを隠し、一覧を取り直す（ADM-2。対象の証明は `AUTH_REVOKED` になる）。
- 「やめる」は欄を空にしてフォームを隠す。

コードごとの動き：

- `INPUT_LOGIN_ID`・`INPUT_NAME`・`INPUT_PASSWORD`・`RULE_ADMIN_ID_DUPLICATE` は、文を出して欄を残す。パスワードの欄も残す（直すのは ID や名前のことが多い。#login の認証で空にするのは、違うパスワードを打ち直させるため）。
- `RULE_ADMIN_LAST` は文を出す（一覧は変わっていないので取り直さない）。
- `RULE_ADMIN_SELF_RESET` は、自分の行にボタンを出さないのでふつうは届かない。届いたら文を出す（process/error-codes.md#rule）。
- `NOT_FOUND_ADMIN` は、文を出し、フォームを隠して一覧を取り直す（process/screens.md#display-rules）。
- 断られたときも成功したときも、ほかの管理者の削除やパスワードの設定し直しで自分の認証は解けない。自分が別の管理者に削除・設定し直しをされていれば、次の要求で `AUTH_REVOKED` を受けて認証の画面に移る（process/screens.md#auto-navigation）。
### 共有された情報（ADM-3） {#shared-info}

項目：説明の文、「設定・変更する」ボタン、QR コードの場所（`<img>`。初めは `hidden`）、URL の文字の場所（初めは `hidden`）。

- 説明の文（HTML に書く）：「押すと新しい値を作り、QR コードを表示します。今までの QR コードは使えなくなり、それで利用を始めた端末もすべて止まります。確保済みの予約は変わりません。QR コードはここで1回だけ表示されます。」（ADM-3、external.md#shared-info-qr）
- 開いたとき：API を呼ばない（今の値を取り出す API はない。SEC-4）。前に作った QR コードが表示されていれば、そのまま残す（下）。
- 「設定・変更する」：確かめ「共有された情報を変更しますか？ 今までの QR コードは使えなくなります。」（process/screens.md#confirm）。`POST /api/admin/shared-info` に `{}`（process/shared-info.md#set）。最初の設定でも同じ文で確かめる（画面は未設定かどうかを知らない）。
- 成功したら：
  1. URL を `location.origin + '/#k=' + 応答の value` で作る（external.md#shared-info-qr。利用者の画面は `index.html` で `/` から配る）。
  2. QR コードを描く：`qrcode(0, 'M')` で作り（型番は自動、誤り訂正は M）、`addData(URL)`、`make()` の後、`createDataURL(8, 4)`（1つの升を8ピクセル、余白4升）の値を `<img>` の `src` に入れる。`createImgTag`・`createSvgTag` は HTML の文字列を返すので使わない（process/screens.md#display-rules の `innerHTML` を使わない決まり）。
  3. URL の文字を `textContent` で出す。カメラのない PC で開くとき（external.md#shared-info-qr の制約）と、手元の `wrangler dev` で手で確かめるとき（携帯から `localhost` は開けない）に、URL を写して開けるようにするため。
  4. 「設定しました。この QR コードを印刷するか、画像を保存してください。ページを閉じたり読み込み直したりすると、もう表示できません。」と出す。
- QR コードと URL は、ほかの画面に移っても消さない（`hidden` で隠すだけ）。ページを閉じる・読み込み直すと消える（値は画面の文字と `<img>` にだけある。external.md#shared-info-qr の「画面を閉じると、値はもうどこからも取り出せない」）。
- 断られたときは、前に表示していた QR コードを消さない（台帳は何も変えていないので、まだ使える）。コードは共通のもの（`AUTH_ORIGIN`・`AUTH_*`・`INPUT_BODY`）だけ。
- 応答が届かなかったとき（`code: null`）は、台帳では変わっている可能性があり、前の QR コードはもう使えないかもしれない。汎用の文を出し、前の QR コードは消す（古い値を正しいものとして掲示させないため。ADM-3「わからなくなったら設定し直す」）。
### 利用者の自己紹介（USR-11, LOG-4） {#user-intros}

項目：「最新にする」ボタン、自己紹介を持つ利用者の一覧。

開いたとき（この画面を出すたび）・「最新にする」を押したとき：`GET /api/admin/users`（process/users.md#list）を呼び、一覧を描く。

一覧の描き方：

- 利用者ごとに1つのまとまり。1行目は「生徒か教員か 学籍番号 名前（期生）」と「消す」ボタン。例：`生徒 12345678 山田（12期）`。教員は `教員 t-suzuki 鈴木`。2行目から自己紹介の本文。学籍番号・名前・本文は `textContent`（SEC-1）、本文の要素には `white-space: pre-wrap`（process/screens.md#display-rules）。学籍番号は出す（名前は重複しうるので、消す相手を見分けるのに要る。process/users.md#list）。
- 並びは応答の順（利用者の番号の順）。
- 1人もいなければ「自己紹介を持つ利用者はいません」と出す。

操作：

| ボタン | 確かめ（process/screens.md#confirm） | 送る API と本文 | 成功したときの文 |
|---|---|---|---|
| 消す | 「〇〇（△△）の自己紹介を消しますか？」（〇〇は名前、△△は学籍番号） | `POST /api/admin/users/{id}/intro/delete` に `{}`（process/users.md#delete-intro） | 〇〇（△△）の自己紹介を消しました |

- 成功したら文を出し、一覧を取り直す。もともと持っていなかった（ほかの管理者が先に消した）ときも成功し、同じ文を出す（process/users.md#delete-intro）。
- コードごとの動き：`NOT_FOUND_USER` は、文（process/screen-messages.md#admin-codes の管理者の画面用の文）を出して一覧を取り直す（process/screens.md#display-rules）。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 管理者の画面の機器の URL を、決まったホスト名から作る | 本番・テスト用の Worker・手元で URL が変わる。`location.origin` なら配っている場所の URL になる（#devices） |
| 機器の URL を `<a>` のリンクにする | 管理者の窓で開くと、利用を始めていない窓で利用者の画面が開き、紛らわしい。写して QR コードの道具に貼るためのものなので文字で足りる（#devices） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 認証（#login） | ADM-2 | external.md#admin-screens |
| 機器（#devices） | MNG-1、MNG-2 | external.md#admin-screens |
| 予約の管理（#reservations） | MNG-3 | external.md#admin-screens |
| 数値（#settings） | RSV-25、RSV-26 | external.md#admin-screens |
| 管理者のアカウント（#admins） | ADM-2 | external.md#admin-screens |
| 共有された情報（#shared-info） | ADM-3 | external.md#admin-screens |
| 利用者の自己紹介（#user-intros） | USR-11、LOG-4 | external.md#admin-screens |
