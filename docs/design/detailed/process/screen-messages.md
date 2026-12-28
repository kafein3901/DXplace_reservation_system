# 画面に出す文

## 位置づけ {#position}

すべての画面に共通の動きは [process/screens.md#processing](screens.md) にある。

`messages.js` の表の元。コード1つに文は1つで、利用者の画面と管理者の画面で共有する（process/screens.md#messages）。どちらの画面で出ても通じる文にする。汎用の文は process/screens.md#messages。ここにないコード（`AUTH_ORIGIN` など、ふつうの操作では届かないもの）は汎用の文になる。

画面の別を引数で渡す。`messageFor(code, screen)` の `screen` は `'user'`（既定）か `'admin'`。`'admin'` のときは先に #admin-codes の管理者の画面の置き換えの表を引き、なければ共通の表（#user-codes・#admin-codes）を引く。置き換えるのは `AUTH_REQUIRED`・`AUTH_REVOKED`・`NOT_FOUND_USER` の3つだけ（利用者は QR コードを読み直し、管理者は認証し直すので、案内が違う。`NOT_FOUND_USER` は、利用者には登録を案内し、管理者には対象がないことを知らせる）。`user.js` は `messageFor(code)`、`admin.js` は `messageFor(code, 'admin')` を呼ぶ。

## モジュール構造 {#modules}

文は `public/js/messages.js` の1つの表に置き、利用者の画面と管理者の画面の両方が使う。コードによらない文は、出す画面のファイルに書く。

## 処理仕様 {#processing}

### コードの文（利用者の画面が受けるもの） {#user-codes}

| コード | 文 |
|---|---|
| `INPUT_BODY` | 画面が古い可能性があります。再読み込みしてください。（`NOT_FOUND_API` と同じ。画面と台帳の版が食い違ったときに起きる。process/ledger.md#version-mismatch） |
| `INPUT_ROLE` | 生徒か教員かを選んでください。 |
| `INPUT_STUDENT_ID` | 学籍番号の形が正しくありません。生徒は8桁の数字、教員は英数字と「. _ -」で64文字以内です。 |
| `INPUT_NAME` | 名前は1〜30文字で入れてください。改行は使えません。 |
| `INPUT_COHORT` | 期生は1以上の整数で入れてください。 |
| `INPUT_INTRO` | 自己紹介は200文字までにしてください。改行のほかの制御文字（タブなど）は使えません。 |
| `INPUT_TIME` | 時刻の形が正しくありません。 |
| `INPUT_DATE` | 日付の形が正しくありません。 |
| `AUTH_REQUIRED` | QR コードを読んでください。（管理者の画面では #admin-codes の置き換え） |
| `AUTH_REVOKED` | QR コードが新しくなりました。読み直してください。（同上） |
| `AUTH_SHARED_INFO_UNSET` | まだ利用を始められません。管理者に確かめてください。 |
| `AUTH_SHARED_INFO_WRONG` | QR コードが古いか、正しくありません。掲示されている QR コードを読み直してください。 |
| `LIMIT_ATTEMPTS` | 失敗が続いたため、しばらく受け付けません。10分ほどおいてから試してください。 |
| `NOT_FOUND_USER` | 登録されていません。初めて使うときは「初めて使う人は登録」から登録してください。 |
| `RULE_USER_DUPLICATE` | この学籍番号はすでに登録されています。ログインしてください。 |
| `NOT_FOUND_DEVICE` | この機器は見つかりません。削除された可能性があります。 |
| `NOT_FOUND_RESERVATION` | この予約は見つかりません。 |
| `STATE_NOT_RESERVED` | この予約は、もう予約済ではありません。 |
| `STATE_NOT_ACTIVE` | この予約は、もう予約済でも利用中でもありません。 |
| `STATE_NOT_IN_USE` | この予約は利用中ではありません。すでに終了している可能性があります。 |
| `RULE_PAST` | 開始時刻は今以降、終了時刻は今より後にしてください。 |
| `RULE_START_PASSED` | 開始時刻を過ぎているので、変えられるのは終了時刻だけです。 |
| `RULE_TIME_ORDER` | 終了時刻は開始時刻より後にしてください。 |
| `RULE_LENGTH` | 1回の予約の長さの上限を超えています。 |
| `RULE_COUNT` | 予約できる件数の上限に達しています。今の予約を使い終えるか取り消してから予約してください。 |
| `RULE_OVERLAP` | ほかの予約と時間帯が重なっています。時刻を変えてください。 |
| `RULE_BEGIN_LENGTH` | 今から始めると長さの上限を超えます。開始時刻になれば始められます。 |
| `RULE_BEGIN_OVERLAP` | 開始時刻までの間にほかの予約があります。開始時刻になれば始められます。 |
| `RULE_DEVICE_BUSY` | この機器は今使えません。自分の予約なら「自分の予約」から利用開始してください。 |

- `AUTH_REQUIRED`・`AUTH_REVOKED` は管理者の画面でも受けるが、案内が違う（QR コードではなく認証し直す）。冒頭に書いた画面の別で出し分ける。
- 上限の値（件数・長さ）は文に入れない。利用者の画面は数値の API（管理者の API）を呼べない。
- 管理者の画面も、`INPUT_NAME`（管理者の名前）・`LIMIT_ATTEMPTS`（認証）・`NOT_FOUND_DEVICE`・`NOT_FOUND_RESERVATION`・`STATE_NOT_RESERVED`・`STATE_NOT_IN_USE`・`INPUT_BODY` をこの表の文で出す。`NOT_FOUND_USER` は管理者の画面では #admin-codes の置き換えの文を出す（この表の文は登録へ案内するので、管理者には合わない）。
- 機器の URL の番号が正しくない形のとき（process/screens.md#on-open、process/screens.md#device-url）も、`NOT_FOUND_DEVICE` の文を出す（VIW-5「その機器がないことがわかる」）。
### 画面が出す文（コードによらないもの） {#user-texts}

| 場合 | 文 |
|---|---|
| 空の欄（process/screens.md#client-validation） | 〇〇を入れてください。（〇〇は欄の名前。生徒か教員かは「生徒か教員かを選んでください。」、日は「日を選んでください。」） |
| 期生が数でない | 期生は数で入れてください。 |
| 機器がない（process/screens-user.md#day） | 機器がありません。 |
| 予約状況に何もない（process/screens-user.md#day） | この日の予約はありません。 |
| 自分の予約がない（process/screens-user.md#my-reservations） | 予約はありません。 |
| 確保を解かれた予約がない（process/screens-user.md#released） | 確保を解かれた予約はありません。 |
| 空きの一覧の、次の予約がない空き（process/screens-user.md#free-devices） | 次の予約はありません |
| 空きの一覧の、知らない状態（process/screens-user.md#free-devices） | 状態がわかりません |
| 残りが 0 になった（process/screens-user.md#remaining） | 状態が変わった可能性があります。最新にしてください。 |
| ログイン・登録の成功 | 〇〇として操作します。（〇〇は名前） |
| 覚えさせようとして書き込めなかった（process/screens.md#client-storage） | この端末には覚えさせられませんでした。（ログイン・登録の成功の文に続けて出す） |
| 自動のログインで、覚えた利用者がいなかった（process/screens.md#client-storage） | この端末に覚えていた利用者が見つからないため、覚えた内容を消しました。ログインし直してください。 |
| 機器の URL で、利用を始めていない（process/screens.md#on-open） | 掲示の QR コードを読むと、この機器の予約状況が開きます。（理由の文に続けて出す） |
| ログアウト（process/screens-user.md#overview） | ログアウトしました。 |
| 名前・期生の変更の成功 | 名前・期生を変えました。 |
| 自己紹介の保存の成功（process/screens-user.md#profile） | 自己紹介を保存しました。／自己紹介を空にしました。 |
| 見える範囲の案内（process/screens-user.md#account-common。HTML に書く） | 入力した内容は、校内関係者の全員に見えます。 |
| 覚えさせるの説明（process/screens-user.md#account-common。HTML に書く） | 共用の端末では覚えさせないでください。ログアウトすると消えます。 |
| 確保の成功 | 予約しました。 |
| 予約なしの利用の成功 | 使い始めました。使い終わったら「自分の予約」から利用終了してください。 |
| 取消・利用開始・利用終了・時間帯の変更の成功 | 取り消しました。／利用を開始しました。／利用を終了しました。／時間帯を変えました。 |
| 確かめ（process/screens.md#confirm） | この予約を取り消しますか？／利用を終了しますか？ |
### コードの文（管理者の画面が受けるもの） {#admin-codes}

管理者の画面の置き換え（`screen` が `'admin'` のときだけ）：

| コード | 文 |
|---|---|
| `AUTH_REQUIRED` | 認証してください。 |
| `AUTH_REVOKED` | 認証が解けました。パスワードが設定し直されたか、アカウントが削除された可能性があります。 |
| `NOT_FOUND_USER` | この利用者は見つかりません。 |

管理者の画面だけが受けるコード（共通の表に足す）：

| コード | 文 |
|---|---|
| `AUTH_ADMIN_FAILED` | ID かパスワードが違います。 |
| `INPUT_LOGIN_ID` | ID は3〜32文字の半角の英小文字・数字・「-」「_」で、先頭は英字にしてください。 |
| `INPUT_PASSWORD` | パスワードは15〜128文字の半角の英数字と記号で入れてください。空白は使えません。 |
| `INPUT_DEVICE_NAME` | 機器の名前は1〜30文字で入れてください。改行は使えません。 |
| `INPUT_SETTING_VALUE` | 1以上の整数で入れてください。 |
| `NOT_FOUND_ADMIN` | この管理者は見つかりません。削除された可能性があります。 |
| `RULE_ADMIN_ID_DUPLICATE` | この ID は使われています。削除した管理者の ID も使えません。 |
| `RULE_ADMIN_SELF_RESET` | 自分のパスワードは設定し直せません。ほかの管理者に頼むか、保守用の手順で設定し直してください。 |
| `RULE_ADMIN_LAST` | 最後の1人の管理者は削除できません。 |
| `RULE_DEVICE_NAME_DUPLICATE` | 同じ名前の機器があります。 |
| `RULE_DEVICE_IN_USE` | 利用中の予約があるため削除できません。予約の管理で利用を終了させてから削除してください。 |

- `AUTH_ADMIN_FAILED` は、ID とパスワードのどちらが違うかを示さない（external.md#auth-responses）。
- `AUTH_REVOKED` の文は、その端末で認証を解いた後に古い画面から操作したときにも出るが、そのときは「認証を解く」の側で受けて「認証を解きました」を出す（process/screens-admin.md#overview）。
- `RULE_DEVICE_IN_USE` は、MNG-4 の手順（管理者による終了の後に削除）を案内する。
### 管理者の画面が出す文（コードによらないもの） {#admin-texts}

| 場合 | 文 |
|---|---|
| 空の欄（process/screens.md#client-validation） | 〇〇を入れてください。（〇〇は欄の名前） |
| 数値が数でない（process/screens-admin.md#settings） | 〇〇を数で入れてください。 |
| 機器がない（process/screens-admin.md#devices・process/screens-admin.md#reservations） | 機器がありません。 |
| 予約の管理に何もない（process/screens-admin.md#reservations） | 予約済・利用中の予約はありません。 |
| 利用者の自己紹介に何もない（process/screens-admin.md#user-intros） | 自己紹介を持つ利用者はいません。 |
| 自己紹介の削除の成功（process/screens-admin.md#user-intros） | 〇〇（△△）の自己紹介を消しました。 |
| 機器の URL の説明（process/screens-admin.md#devices。HTML に書く） | 機器の URL を QR コードにして機器に貼ると、読んだ人がその機器の予約状況を開けます。QR コードは、このシステムの外の道具で作ってください。URL に秘密の値は入っていません。 |
| 表示する期間の説明（process/screens-admin.md#settings。HTML に書く） | 利用者の自分の予約の画面に出す範囲にだけ使います。予約のルールには影響しません。変更は、利用者が次に自分の予約を表示したときから使われます。 |
| 認証を解いた（process/screens-admin.md#overview） | 認証を解きました。 |
| 機器の追加・名前の変更・削除の成功 | 「〇〇」を追加しました。／名前を変えました。／「〇〇」を削除しました。 |
| 管理者による取消・終了の成功 | 取り消しました。／利用を終了させました。 |
| 数値の保存の成功 | 保存しました。 |
| 管理者の作成の成功 | 〇〇を作成しました。ID は △△ です。 |
| パスワードの設定し直しの成功 | 〇〇のパスワードを設定し直しました。〇〇の認証はすべての端末で解けました。 |
| 管理者の削除の成功 | 〇〇を削除しました。／自分のアカウントを削除しました。 |
| 共有された情報の設定の成功 | 設定しました。この QR コードを印刷するか、画像を保存してください。ページを閉じたり読み込み直したりすると、もう表示できません。 |
| 確かめ（process/screens.md#confirm） | 「〇〇」を削除しますか？ この機器の予約済の予約はすべて取り消されます。／この予約を取り消しますか？／この利用を終了させますか？／〇〇（△△）を削除しますか？／自分のアカウントを削除しますか？ 削除すると、この画面の認証も解けます。／共有された情報を変更しますか？ 今までの QR コードは使えなくなります。／〇〇（△△）の自己紹介を消しますか？ |

- 〇〇・△△に入る名前と ID は応答の値で、文全体を `textContent` で入れる（SEC-1）。

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| 利用者の画面の文（#user-codes、#user-texts） | RSV-27、USR-2、USR-10、VIW-7 | external.md#user-screens |
| 管理者の画面の文（#admin-codes、#admin-texts） | RSV-27、ADM-2、MNG-2 | external.md#admin-screens |
