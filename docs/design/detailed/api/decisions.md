# API の設計で採らなかった案

| 案 | 理由 |
|---|---|
| 作成の成功を 201、本文なしを 204 などに分ける | 画面の扱いが増えるだけで、v0.1.0 の画面は `ok` を見れば足りる |
| 知らない項目があれば断る | デプロイの直後に、新しい画面が古い台帳に項目を足して送ると断られる |
| 本文の誤りを認証より先に返す（どの API でも） | 認証されていない相手に入力の形を教えることになる |
| `Content-Type: application/json` を必須にする | CSRF の対策は `Origin` で足りる。確かめる項目が増えるだけ |
| Worker でも経路や認証を確かめる | 処理が2か所に分かれ（architecture.md#rejected）、版の食い違いの影響も受ける |
| 画面と台帳で版の番号を突き合わせる | api.md#version-mismatch |
| 保守用の鍵を本文や URL に入れる | api.md#maint |
| 保守用の API でも、本文の誤りを鍵より先に返す | 鍵はヘッダにあり、本文がなくても確かめられる。鍵を知らない相手に入力の形を教えることになる（api.md#common-checks） |
| `MAINT_KEY` の未設定と鍵の誤りを同じコードにする | 学校のアカウントが、シークレットの設定し忘れに気づけない（api.md#maint-key） |
| パスワードの設定し直しの相手をパスの login_id で指す | 基本設計の経路（`{id}`）が変わり、管理者の画面からの設定し直しと形がそろわない。番号は応答と Data Studio でわかる（api/maint.md#reset-password） |
| 保守用に管理者の一覧の API を足す | 要件にない。Data Studio で足りる（api/maint.md#reset-password） |
| PBKDF2 を、ソルトが手元にあるので準備（api.md#route-table の 2）で計算する | 鍵を確かめる前に計算すると、鍵を知らない相手に CPU を使わせる（auth.md#attempt-limits） |
| 管理者の認証で、ID がないときは PBKDF2 を計算しない | 応答の時間から ID の有無がわかる（api/admin-auth.md#login） |
| 管理者の認証で、ID・パスワードの形式の誤りを `INPUT_` で返す | ID とパスワードの条件を外から確かめられる（api/admin-auth.md#login） |
| 有効な Cookie を持ったまま認証したら、古い証明を解く | 古い値はブラウザで上書きされて送られなくなるので、得るものが小さく、分岐が増える（api/admin-auth.md#login） |
| 認証に成功したら、その相手の失敗の数を戻す | 仕組みが増える。固定の区切りで足りる（auth.md#attempt-limits） |
| `logout` だけ本文を求めない | 共4 の例外が増える。画面は `{}` を送れば足りる（api/admin-auth.md#logout） |
| 記録の `ip` を `clientKey` でまとめた値にする | 追跡に使うので、細かい値のほうがよい（api/admin-auth.md#login） |
| 共3 で断るときに Cookie を消す | 画面は `AUTH_REQUIRED`・`AUTH_REVOKED` で認証の画面に移るので要らない（api/admin-auth.md#proof） |
| 共有された情報の設定の応答で、利用者の画面の URL まで返す | 台帳が利用者の画面のパスを知ることになる。auth.md#shared-info-qr で画面が作ると決めている（api/shared-info.md#set） |
| 共有された情報の設定の応答で、版の番号も返す | 画面で使わない（api/shared-info.md#set） |
| 共有された情報の設定で、古い `user_sessions` を無効にする（書き換える・消す） | 版で止める方式（auth.md#proof）と二重になる。行を消すのは LOG-5 にも反する（api/shared-info.md#set） |
| 共有された情報の設定がほぼ同時に起きたら、後の操作を断る（直前の版を要求に入れさせるなど） | 要件にない。押した管理者どうしで掲示を確かめれば済む（api/shared-info.md#set） |
| 利用の開始で、有効な証明の確認を試行の上限の後にする | 校内の回線が上限に達したとき、すでに使えている端末まで止まる（SEC-3。api/session.md#start） |
| 利用の開始で、古い版の値に別のコードを付ける | 過去の版のハッシュとすべて比べることになり、要件にない（api/session.md#start） |
| 利用の開始で、`k` の形の誤りを `INPUT_` で返し、数えない | 管理者の認証（api/admin-auth.md#login）と扱いがそろわない。形を確かめるだけの試行を数えずに許すことになる（api/session.md#start） |
| 利用の開始の本文の項目を `shared_info` にする | URL の `#k=` と名前がそろわない（api/session.md#start） |
| `GET /api/session` を、有効でなければ 401 で断る形にする | 画面が毎回エラーとして扱うことになる。基本設計で、この API は断らないとしている（api.md#common-checks、api/session.md#status） |
| 期生を文字列で受け取り、全角をそろえて整数に直す | `"007"` を受け付けるかなど、読み方を別に決めることになる。画面が数値に直せば足りる（api/me.md#endpoints、rules/users.md#input） |
| 教員から期生が送られたら `INPUT_COHORT` で断る | 画面で生徒から教員に切り替えたときに残った値で断られる。教員の意図は `role` で読める（api/me.md#endpoints） |
| 学籍番号の前後の空白を台帳で除く | 要件は名前（USR-5）にだけ前後の空白を除くとしている。管理者の ID と扱いをそろえる。画面で除くかは screens.md で決める（rules/users.md#input） |
| 置き換えの記録に、変わった項目だけを入れる | 1件だけでその時点の名前・期生がわからない（api/me.md#common） |
| 名前と期生の変更で、名前・期生の比べ方を `api/` に書く | 判定が `api/` に入る。`decideUserChange` にする（rules/users.md#register-login-change） |
| 登録で、すでにいる利用者の名前・期生が送られた値と同じなら成功にする | 学籍番号が他の利用者と同じことに気づけない（api/me.md#register） |
| 登録とログインを1つの API にし、名前の有無で分ける（`POST /api/me` を残す） | 断る理由と記録の有無が中身の組み合わせで変わる（screens-and-api.md#acting-user） |
| 予約状況（`GET /api/devices/{id}/day`）を機器の機能に含める | 予約の状態・日の範囲の部品を先に作ることになり、予約がないうちは手で確かめられない（api/devices.md#user-list） |
| 管理者の機器の一覧に、削除した機器も出す | 要件にない。削除した機器は記録と行に残る（api/devices.md#admin-list） |
| 機器の削除の応答で、取り消した予約の件数を返す | 要件にない。影響範囲の事前表示は requirements.md#out-of-scope で除かれている（api/devices.md#delete） |
| 機器の追加・名前の変更・削除で、段 2・段 8 で断ったときに反映した自動の変化も取り消す | 反映は操作と関係なく正しい変化で、取り消すと次の要求でまた反映するだけになる（api/devices.md#create） |
| 機器の削除の記録で、取消を機器の削除より先に書く | 記録を番号の順に読んだときに、原因（機器の削除）より先に結果が出る（api/devices.md#delete） |
| 予約状況の SQL で、表示する状態だけを引く | VIW-1 の判定が SQL に入る（rules.md#store-and-rules）。その日にかかる予約だけなので、絞らなくても小さい（api/reservations.md#day） |
| 予約状況で、利用者の `role` や予約の番号も返す | 要件の表示に要らない（api/reservations.md#day） |
| 予約なしの利用で、画面から開始時刻も受け取る | RSV-17 の「現在時刻から」を画面の改ざんで破れる（RSV-24。api/walk-ins.md#create） |
| 確保の本文の `device_id` の形の誤りを `NOT_FOUND_DEVICE` にする | 本文の型の誤りは `INPUT_BODY` という決まり（error-codes.md#input）とそろわず、store が整数でない値で引くことになる（api/reservations.md#create） |
| 自分の予約で、利用者がいなければ空の一覧を返す | ほかの利用者の操作の API（api/me.md#acting-user）と扱いがそろわない（api/my-reservations.md#list） |
| 自分の予約の項目に `walk_in` を入れる | 要件の表示に要らない（api/my-reservations.md#list） |
| 自分の予約に `now` を入れない | 画面がどの操作を出すかを端末の時計で決めることになる（TIM-1。api/my-reservations.md#list） |
| 取消で、予約を `id = ? AND user_id = ?` で引く | 本人のものかの判定が SQL に入る（rules.md#store-and-rules。api/my-reservations.md#cancel） |
| 時間帯の変更で、変える側の時刻だけを送らせる | 画面が変えた欄を見分ける必要があり、API の入力の形が変わる（rules/decisions.md#requirement-notes。api/reservation-change.md#change） |
| 時間帯の変更で、両方とも変えないときに断る | 画面が欄を触らずに決定しただけでエラーになる。機器の名前の変更の `unchanged` と扱いがそろわない（api/reservation-change.md#change） |
| 時間帯の変更の記録に、変えた側の時刻だけを入れる | 1件だけでその時点の時間帯がわからない（api/me.md#common の `user_renamed` と同じ。api/reservation-change.md#change） |
| 予約の管理の一覧に期生も入れる | MNG-3 が挙げる項目にない。利用者は学籍番号で見分けられる（api/admin-reservations.md#list） |
| 予約の管理の一覧に `now` を入れる | 出す操作は状態だけで決まり、時刻によらない（api/admin-reservations.md#list） |
| 管理者による取消・終了のパスを機器の下に置く（`/api/admin/devices/{id}/reservations/{rid}/cancel`） | 基本設計の経路と変わる。予約の番号だけで対象が決まり、機器の番号が要らない（api/admin-reservations.md#cancel） |
| 数値の変更で、4つの数値をまとめて送る | 古い画面から送ると、ほかの管理者が直前に変えた値を戻してしまう。1つでも誤りがあったときの扱いが増える（api/settings.md#change） |
| 数値の変更で、`key` の誤りに専用のコードを付ける | `key` は画面が固定の値を送るもので、利用者が入力しない（api/settings.md#change） |
| 数値の現在の値の応答に、有効になった時刻や履歴を入れる | 要件の画面は現在の値と変更だけ（api/settings.md#list） |
| 管理者の画面から、自分自身のパスワードも設定し直せるようにする | requirements.md#out-of-scope で除かれている「管理者自身のパスワードの変更」が、今のパスワードを確かめない形で入る。ADM-2 は「他の管理者が設定し直せる」としている（api/admins.md#reset-password） |
| 管理者の一覧に、削除した管理者も出す | 要件にない。削除した管理者は記録と行に残る（api/admins.md#list。機器の一覧 api/devices.md#admin-list と同じ） |
| 管理者の一覧に、自分の行の印を入れる | 画面が `GET /api/admin/me` の `id` と比べれば足りる（api/admins.md#list） |
| 管理者の削除で、その管理者の `admin_sessions` の行に `ended_at` を入れる | `deleted_at` で止まる（auth.md#proof）。認証を解いた時刻と削除で止まったことが区別できなくなる（api/admins.md#delete） |
| 自分自身の削除の成功でも、Cookie の期限を延ばす | 使えなくなった Cookie を渡し直すことになる。`logout` と同じく消す（api/admins.md#delete） |
| 管理者の作成・設定し直しの段 8 の判定を、PBKDF2 の後の `transactionSync` の中で自動の変化の反映の後に行う | 断る要求にも PBKDF2 を計算することになる。判定は予約の状態によらない（api/admins.md#create） |
| 自分の予約の `now` を秒まで含む形に変え、`now_ms` を足さない | すでにある画面が `now` を入力の初期値に使っており、秒が入ると `INPUT_TIME` で断られる。項目の意味を変えない決まり（api.md#version-mismatch）に反する（api/my-reservations.md#list） |
| 残りの時間を、台帳が `remaining_seconds` などの残りの値で返す | 画面はどのみち受け取ってからの経過時間を足す必要があり、期限と基準の時刻を返すほうが、1分ごとに計算し直す形（screens/user.md#remaining）にそのまま使える（api/my-reservations.md#list） |
| 確保を解かれた予約の `released_at` を秒まで含む形やミリ秒の数値で返す | 画面は分まで出し、並びは台帳が決めて返すので、秒は使わない。ほかの時刻と同じ形のほうが表示の関数を使い回せる（api/my-reservations.md#list） |
| 自己紹介の削除を、自己紹介の保存とは別の利用者の API（`…/intro/delete`）にする | USR-11 は前後の空白を除いて空なら削除として扱うとしており、保存の API で空を送れば足りる（api/me.md#intro） |
| 自己紹介の削除の本文を `intro: null` で送らせる | 空の文字列と `null` の2通りの削除の送り方ができ、画面の入力欄の値（文字列）をそのまま送る形とそろわない（api/me.md#intro） |
| 自己紹介を名前・期生の変更（`change`）の本文に足す | 名前・期生の置き換えと、自己紹介の記録・断る理由が1つの API に混ざる（screens-and-api.md#acting-user） |
| 予約状況で、自己紹介を利用者ごとの表にまとめて返す | 画面でつなぎ合わせる処理が要る。時間帯ごとに入れても小さい（api/reservations.md#day） |
| 空きの一覧で、機器ごとに確保中の予約を SQL で引く | 機器の数だけ SQL を実行する。全機器の確保中の予約を1回で引いても小さい（api/devices.md#user-list、schema.md#indexes） |
| 管理者による自己紹介の削除で、もともと持たないときに断る | 2人の管理者がほぼ同時に消したときに、後の管理者が断られる（api/users.md#delete-intro） |
| 自己紹介を持つ利用者の一覧を、名前の順や学籍番号の順に並べる | 並びの要件はなく、番号の順なら取り直しても行の並びが変わらない（api/users.md#list） |
