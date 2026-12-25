# 構成とデータの流れ

- 関係する要件：USR-1, USR-2, USR-3, USR-4, USR-8, ADM-2, ADM-3, RSV-21, RSV-22, RSV-23, RSV-24, RSV-27, VIW-2, VIW-5, TIM-1〜TIM-7, SEC-1, SEC-4, LOG-2, LOG-4, LOG-5, PRE-2, PRE-5, NFR-4, FUT-1〜FUT-8
- 前提：[platform-selection.md](platform-selection.md)（データは DO の SQLite に置く前提。D1 に移せる形にする）

## 決定 {#decisions}

### 構成要素 {#components}

```text
ブラウザ（利用者の画面 / 管理者の画面）
   │  HTTPS
   ▼
基盤の静的ファイルの機能 ─── public/ にあるファイルはここが返す（Worker のコードは動かない）
   │  それ以外
   ▼
Worker
   │  /api/* はすべて転送
   ▼
Durable Object「台帳」（1つだけ）
   ├ 認証の確認（共有された情報・管理者）
   ├ 自動で起きる変化の反映
   ├ 入力の検証・ルールの判定
   └ SQLite（利用者・機器・予約・設定・管理者・記録・認証の状態）
```

| 要素 | 役割 | 持たないもの |
|---|---|---|
| 画面（`public/` の中身） | 入力を集めて API を呼び、結果を表示する。利用者として誰が操作しているか（USR-3）は、画面の JavaScript の変数に持つ。端末に覚えさせたときだけ、生徒か教員かの区別と学籍番号を `localStorage` にも置く（#client-storage） | ルールの判定、データ |
| 静的ファイルの機能（`wrangler.jsonc` の `assets`） | `public/` のファイルを返す。Worker のコードを通らない | 処理 |
| Worker（`src/index.js`） | `/api/*` を台帳にそのまま渡す。それ以外は「ない」と返す | 判定、データ、認証の確認 |
| 台帳（Durable Object） | API の処理のすべて。1つのリクエストを、認証の確認から書き込みまで割り込まれずに行う | 画面 |

### 台帳は1つにする {#single-ledger}

すべてのデータを1つの Durable Object に置き、すべての API をそこで処理する。

理由：

- RSV-23 が守らせる条件の多くは、機器をまたぐ。件数の上限（RSV-4）は全機器の予約を数え、機器の削除（MNG-2）や数値の変更（RSV-25）は予約と同時に起きうる。最後の1人の管理者（ADM-2）や、共有された情報の変更で全端末を止めること（ADM-3）もある。1か所で順に処理すれば、これらを考えずに済む。
- 認証の確認も台帳の中で行う。共有された情報の変更（ADM-3）や管理者の削除（ADM-2）の直後に、古い認証で操作が通ってしまう隙間をなくすため。
- NFR-3 の規模（10倍でも予約200件/日、同時200人）は、1つの DO で十分に処理できる。

### 1つのリクエストの流れ {#request-flow}

台帳の中で、すべての API が同じ順に処理する。例として予約の確保：

```text
画面        POST /api/reservations（Cookie に利用開始の証明）
Worker      そのまま台帳へ
台帳   1. await が要る準備（本文の読み取り、ハッシュ）を済ませ、その直後に
          現在時刻を1回だけ取る（以後この値を使う。TIM-1, TIM-6）
       2. 認証を確かめる（USR-1, USR-2。管理者の API なら ADM-2）
       3. 入力の形式を確かめる（USR-4〜USR-6 など）
       4. 現在時刻までに自動で起きる変化を反映する（RSV-21, RSV-22）
       5. ルールを判定する（RSV-3〜RSV-6 など）
       6. 書き込みと記録（LOG-1, LOG-3）を1つのトランザクションで行う
       7. 結果を返す。断るときは理由のコード（RSV-27）
```

- 現在時刻を、リクエストを受けた時点ではなく準備の後に取るのは、処理の順と時刻の順をそろえるため（time-and-concurrency.md#current-time）。
- 2〜6 は同期的に行い、途中で `await` を挟まない。DO の SQLite は同期 API なので、これで他のリクエストが割り込まない（RSV-23）。PBKDF2（`await` が要る）は例外で、扱いは auth.md で決める。
- 3 を 4 より先に行う。入力の形式は保存してある値を見ずに決まるので、3 で断るときは何も読まず、何も書かない（自動の変化も反映しない）。断った応答には予約の情報を含まず、次の要求で反映されるので RSV-21 に反しない。PBKDF2 で処理全体を包む操作（auth.md）では、予約に左右されない判定（管理者の ID の重なりなど）を計算の前に行い、4 は計算の後に行う（detailed/api/admins.md#create）。
- 4 を読むだけの API（空きの確認など）でも行う。定期処理がなくても、見た時点で正しい状態になる（RSV-21）。手順の中身は time-and-concurrency.md で決める。
- 断る理由のコードと応答の形は screens-and-api.md で決める。

### コードの分け方 {#code-layout}

```text
public/                 画面（ビルドしない。そのまま配る）
  index.html            利用者の画面
  admin.html            管理者の画面
  css/
  js/                   2つの画面の入口と、両方で使う関数
    user/               利用者の画面の動き（画面ごとに1ファイル。detailed/screens.md#screen-modules）
    admin/              管理者の画面の動き（同上）
    vendor/             配布物をそのまま置くライブラリ
src/
  index.js              Worker の入口。/api を台帳に渡すだけ
  ledger.js             Durable Object。リクエストを受け、#request-flow の手順 1〜7 を順に呼ぶ
  api/                  API ごとの処理（入力を取り出し、rules と store を呼ぶ）
  rules/                予約のルールの判定。純粋な関数
  store/                SQL はすべてここ
  lib/                  時刻、学籍番号の正規化、入力の検証、ハッシュ
test/                   src/ と同じ分け方
wrangler.jsonc
package.json
```

分け方の決まり：

| 場所 | 決まり | 理由 |
|---|---|---|
| `rules/` | SQL も DO も `Date.now()` も使わない。必要なデータと現在時刻を引数で受け取り、「受け付ける」か「断る（理由のコード）」を返す | テストで時刻を差し替え、DB なしで速く確かめられる（NFR-4）。基盤を替えても書き直さずに済む |
| `store/` | SQL はここにだけ書く。他の場所はここの関数を呼ぶ | 置き場所を変えるとき（D1 など）、直すのがここだけになる |
| `api/` | 判定は `rules/` に任せ、自分では判定しない | ルールが1か所にまとまり、どこで断ったかを追いやすい |
| `public/` | 利用者の入力を `innerHTML` に入れない（`textContent` を使う） | SEC-1 |

### 画面 {#pages}

- フレームワークもビルドも使わない。HTML / CSS / JavaScript をそのまま配る（PRE-5）。
- 利用者の画面と管理者の画面はファイルを分ける。入口を分ける ADM-2 に合わせる。
- 静的ファイルは、利用を始める前の人にも配る。中にデータを含めないので、USR-1（データを読み書きできない）には反しない。
- 画面での検証は使いやすさのためだけに行い、台帳で必ず確かめ直す（USR-1, RSV-24）。

### 端末に置くもの {#client-storage}

| もの | 置き場所 | 消すとき | 理由 |
|---|---|---|---|
| 利用を始めたことの証明（USR-2） | Cookie（`HttpOnly`、`Secure`、`SameSite=Strict`） | auth.md#proof の止め方による | 同じ端末で再入力しなくてよい。JavaScript から読めないので、仮に SEC-1 が破られても持ち出されにくい |
| 管理者の認証した状態（ADM-2） | Cookie（同上。名前は分ける） | 同上 | 同上 |
| 覚えさせた利用者（USR-8）。生徒か教員かの区別と学籍番号だけ | `localStorage` | ログアウトしたとき、ログインか登録で覚えさせないを選んで成功したとき（同じ利用者でも消す）、覚えた識別の組で送った要求が `NOT_FOUND_USER` を受けたとき。覚えさせるを選んで成功したときは、新しい利用者の内容に置き換える | 覚えさせた端末で、次に開いたときに同じ利用者としてログインした状態にする。名前・期生・自己紹介は置かず、そのつど `POST /api/me/login` で得る（USR-8、screens-and-api.md#acting-user） |
| 開こうとしていた機器の番号と、置いた時刻（VIW-5） | `localStorage` | その機器を開いたとき、置いてから30分を過ぎて古くなったとき（古いものは使わない） | 利用を始めていない端末で機器の URL を開いたときに、利用を始めた後でその機器の予約状況を開く（screens-and-api.md#page-structure・screens-and-api.md#user-screens） |

- 覚えさせていない端末では、利用者として誰かを画面の JavaScript の変数にだけ持ち、端末に置かない。開き直したらログインし直す（USR-8）。
- 覚えた端末では、開いて利用を始めたら、画面が `POST /api/me/login` を呼んで名前・期生・自己紹介を得る。
- ログインや登録が失敗したときは、覚えた利用者に触れない。別の識別の組で入力したログインが `NOT_FOUND_USER` を受けたときも同じ。利用者が切り替わっていないため。
- 共有された情報が変わって端末の利用が止まっても（ADM-3）、覚えた利用者は消さない。新しい QR コードで利用を始め直せば、同じ利用者としてログインした状態になる。
- `localStorage` が使えない端末（ブラウザの設定で止めている、など）では、覚えさせない動きに戻す。開こうとしていた機器の番号も控えない。
- 開こうとしていた機器を古いとみなす時間を30分にするのは、機器の URL を開いてから掲示の QR コードを読み直すまでの間には足り、別の機会に開いたときに前の機器が開かないようにするため。値は design-values.md にも載せる。
- 覚えさせた利用者は画面の JavaScript から読める置き場所にある。置くのは識別の組だけで、識別の組は認証ではない（PRE-1）。JavaScript から読めない置き場所にする案は、台帳の仕組みを大きく作り直すことになるので採らない（下の採らなかった案）。

証明の中身（ランダムな値をハッシュで持つか、など）と止め方は auth.md で決める。

### 将来の変更（requirements.md#future）の受け入れ方 {#future-changes}

| ID | 受け入れ方 |
|---|---|
| FUT-1 | 画面の JavaScript で、API の失敗（停止）を見分けて表示する。静的ファイルは Worker の処理を通さずに配られる（#components）。1日の上限を超えて止まっている間も配られるかは、実測で確かめる（platform-selection.md） |
| FUT-2, FUT-3 | Worker に定期処理の入口（`scheduled`）を足す。台帳の構成は変わらない |
| FUT-4 | 記録を SQL で絞り込める表として持つ（logging.md）。確認画面は `admin.html` と `api/` に足す |
| FUT-5 | ルールは `rules/` に、自動で起きる変化の反映は手順 4 にまとまっているので、そこに条件と変化の種類を足す |
| FUT-6, FUT-7 | 台帳に表と API を足す。書ける人の判定は手順 2 の結果で分ける |
| FUT-8 | 画像は台帳とは別の置き場所にする（platform-selection.md）。見せる前の確認は、手順 2 と同じ認証を使う |

表の追加・変更に備え、台帳はスキーマの版を持ち、起動時に足りない変更だけを順に適用する。仕組みの詳細は詳細設計で決める。

### 実装全体の決まり {#implementation-rules}

どの機能を書くときにも守る決まりを並べる。中身と理由は、各項目の参照先に書いてある。

- 予約のルール、共有された情報の確認、入力の検証は、すべてサーバ側（台帳）で行う。画面での検証は使いやすさのためだけに行い、それに頼らない（USR-1, RSV-24。#components・#pages）。
- ルールの判定は `src/rules/` の純粋な関数に書き、SQL は `src/store/` にだけ書く。`src/api/` は自分で判定しない（#code-layout）。
- 時刻はサーバの時刻を日本時間で扱う。範囲は開始を含み終わりを含まない。境界は分単位で、現在時刻は秒を切り捨てて使い、記録の時刻だけは切り捨てない。現在時刻は1つのリクエストで1回だけ、渡された時計から取る（TIM-1〜TIM-7。time-and-concurrency.md#time-representation・time-and-concurrency.md#current-time）。
- 無断不使用と終了は、定期処理がなくても、見たり操作したりした時点で反映する。時刻はルール上の時刻で記録し、同じ時刻では操作より先に起きたものとする（RSV-21, RSV-22。time-and-concurrency.md#auto-transitions）。
- ほぼ同時の操作は1つずつ行われたものとして扱い、重複の判定と書き込みを分けずに排他的に行う。台帳の中では、認証の確認から書き込みまでの間に `await` を挟まない。例外は PBKDF2 の計算で、処理全体を `blockConcurrencyWhile` で包む（RSV-23。#request-flow、time-and-concurrency.md#exclusion、auth.md）。
- 断るときは、機械的に判別できる理由のコードを返し、テストでどのルールで断ったかを確かめる。コードの頭は `INPUT_`・`AUTH_`・`LIMIT_`・`NOT_FOUND_`・`STATE_`・`RULE_` のどれかにする（RSV-27。screens-and-api.md#response-format、detailed/error-codes.md）。
- 一般の利用者への応答に、他の利用者の学籍番号を含めない（VIW-2。screens-and-api.md#api-list）。
- 学籍番号は、全角を半角に直し、英字の大小を同一視し、先頭の0は残して正規化する（USR-4。domain-model.md#users、detailed/rules/admins.md#input・detailed/rules/users.md#input）。
- 管理者のパスワードと共有された情報は読み取れない形（ハッシュ）で持ち、記録やログに値そのものを出さない（SEC-4, LOG-4。auth.md#secret-storage、logging.md#never-recorded）。
- 削除は記録を残す形で行い、データを自動で消さない。例外は認証の失敗の表で、全体で10,000行を超えたら古いものから消す（LOG-2, LOG-5。domain-model.md#entities、logging.md#two-tables・logging.md#auth-failures、design-values.md）。表の変更は列や表を足す形だけにし、既存の列を消したり意味を変えたりしない（testing-and-deploy.md#schema-changes）。
- 利用者が入力した文字列を、そのまま HTML として挿入しない。画面では `innerHTML` を使わず `textContent` を使う（SEC-1。#code-layout）。
- 有料プランや従量課金を有効にする設定を入れない（PRE-2。platform-selection.md の PRE-2 の行、testing-and-deploy.md#cost）。
- コードは HTML / CSS / JavaScript の一般的な知識で読めるものにする（PRE-5）。ライブラリやツール（依存）を新しく加えるときは、理由と代わりの案を示して開発者に確認をとる。
- 秘密情報（鍵、接続情報、`.env`、`.dev.vars` など）はコミットせず、リポジトリの外か Git が無視するファイル（`.gitignore` に書いたもの）に置く。
- 要件にない機能は作らない。requirements.md#out-of-scope に挙げたものも作らない。基盤と設計は、requirements.md#future（FUT-1〜FUT-8）を作り直しなしで受け入れられるものにする（#future-changes）。
- リポジトリの `archive/v1` ブランチは参照しない。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 機器ごとに DO を分ける | 件数の上限（RSV-4）が機器をまたぐので、DO どうしの調整が要る。RSV-23 を守る仕組みが複雑になる |
| 認証の確認や入力の検証を Worker で行い、台帳には書き込みだけ渡す | 確認と書き込みの間に ADM-3 の変更などが割り込みうる。処理が2か所に分かれ、追いにくい |
| 読むだけの API は台帳を通さない | D1 などに分けないかぎり、データは台帳の中にしかない。自動で起きる変化の反映（手順 4）も台帳で行う必要がある |
| Worker から台帳を RPC（メソッド呼び出し）で呼ぶ | 振り分けが Worker と台帳の2か所になる。`Request` / `Response` のまま渡すほうが Web の一般的な知識で読める（PRE-5） |
| 画面にフレームワーク（React など）やビルドを使う | PRE-5。v0.1.0 の画面の量なら素の JavaScript で足りる |
| 覚えさせた利用者の学籍番号を、`HttpOnly` の Cookie に入れて持つ | JavaScript から読めなくできるが、識別の組を本文で受け渡す今の API（screens-and-api.md#acting-user）と台帳の仕組みを大きく作り直すことになる |
| 利用を始めた証明の行に利用者を結びつけて覚える | JavaScript から読めなくできるが、証明と利用者の渡し方の仕組み（auth.md#proof、screens-and-api.md#acting-user）を大きく作り直すことになる |

## 残るリスク {#risks}

- すべてのリクエストが1つの DO を通るので、DO が置かれた場所までの距離で応答時間が変わる。実測では、Worker は米国の拠点で応答し、DO を通っても通らない場合より約30ms遅いだけだった（platform-selection.md#school-network）。DO がどこに置かれたかは確かめていない。
- 外部からの大量のリクエストで台帳が詰まると、校内の利用者も使えなくなる。SEC-5 で許容している。

## ほかの文書で決めること {#decided-elsewhere}

- 予約の状態と遷移、表の分け方：domain-model.md
- 手順 4 の中身、時刻の扱い：time-and-concurrency.md
- 手順 2 の中身、証明の持ち方、試行の制限、PBKDF2 の `await` の扱い：auth.md
- API の一覧、応答の形、理由のコードの体系、利用者として誰かを API にどう渡すか：screens-and-api.md
