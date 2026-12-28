# 方式設計

## 位置づけ {#position}

この文書では、要件を満たすために、システムをどの要素に分け、どの技術を使い、コードをどこに置くかを決める。データの中身は data-model.md、画面と API の約束は external.md、性能や安全性の目標値は nonfunctional.md で決める。

## アーキテクチャ方式 {#style}

このシステムは、データとルールの判定を「台帳」と呼ぶ1つの場所に集め、画面にはどちらも持たせない。1つの場所でリクエストを1つずつ処理すれば、2人が同時に同じ機器を確保しようとしても、確保できるのは一方だけになる（RSV-23）。判定がサーバ側だけにあれば、画面を改ざんしても、画面を通さずに API を呼んでも、ルールを回避できない（RSV-24）。

集めた代わりに、台帳が止まると、どの操作もできず、予約の状況も見えなくなる。それでも1つにするのは、止まっている間は予約なしで機器を使ってよく（PRE-10）、想定の規模なら1つで処理できると見積もったためである（NFR-3）。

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

- 現在時刻を、リクエストを受けた時点ではなく準備の後に取るのは、処理の順と時刻の順をそろえるため（process/ledger.md#current-time）。
- 2〜6 は同期的に行い、途中で `await` を挟まない。DO の SQLite は同期 API なので、これで他のリクエストが割り込まない（RSV-23）。PBKDF2（`await` が要る）は例外で、扱いは process/credentials.md で決める。
- 3 を 4 より先に行う。入力の形式は保存してある値を見ずに決まるので、3 で断るときは何も読まず、何も書かない（自動の変化も反映しない）。断った応答には予約の情報を含まず、次の要求で反映されるので RSV-21 に反しない。PBKDF2 で処理全体を包む操作（process/credentials.md）では、予約に左右されない判定（管理者の ID の重なりなど）を計算の前に行い、4 は計算の後に行う（process/admins.md#create）。
- 4 を読むだけの API（空きの確認など）でも行う。定期処理がなくても、見た時点で正しい状態になる（RSV-21）。手順の中身は process/ledger.md で決める。
- 断る理由のコードと応答の形は external.md で決める。

### コードの分け方 {#code-layout}

```text
public/                 画面（ビルドしない。そのまま配る）
  index.html            利用者の画面
  admin.html            管理者の画面
  css/
  js/                   2つの画面の入口と、両方で使う関数
    user/               利用者の画面の動き（画面ごとに1ファイル。process/screens.md#screen-modules）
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
| 利用を始めたことの証明（USR-2） | Cookie（`HttpOnly`、`Secure`、`SameSite=Strict`） | process/credentials.md#proof の止め方による | 同じ端末で再入力しなくてよい。JavaScript から読めないので、仮に SEC-1 が破られても持ち出されにくい |
| 管理者の認証した状態（ADM-2） | Cookie（同上。名前は分ける） | 同上 | 同上 |
| 覚えさせた利用者（USR-8）。生徒か教員かの区別と学籍番号だけ | `localStorage` | ログアウトしたとき、ログインか登録で覚えさせないを選んで成功したとき（同じ利用者でも消す）、覚えた識別の組で送った要求が `NOT_FOUND_USER` を受けたとき。覚えさせるを選んで成功したときは、新しい利用者の内容に置き換える | 覚えさせた端末で、次に開いたときに同じ利用者としてログインした状態にする。名前・期生・自己紹介は置かず、そのつど `POST /api/me/login` で得る（USR-8、external.md#acting-user） |
| 開こうとしていた機器の番号と、置いた時刻（VIW-5） | `localStorage` | その機器を開いたとき、置いてから30分を過ぎて古くなったとき（古いものは使わない） | 利用を始めていない端末で機器の URL を開いたときに、利用を始めた後でその機器の予約状況を開く（external.md#page-structure・external.md#user-screens） |

- 覚えさせていない端末では、利用者として誰かを画面の JavaScript の変数にだけ持ち、端末に置かない。開き直したらログインし直す（USR-8）。
- 覚えた端末では、開いて利用を始めたら、画面が `POST /api/me/login` を呼んで名前・期生・自己紹介を得る。
- ログインや登録が失敗したときは、覚えた利用者に触れない。別の識別の組で入力したログインが `NOT_FOUND_USER` を受けたときも同じ。利用者が切り替わっていないため。
- 共有された情報が変わって端末の利用が止まっても（ADM-3）、覚えた利用者は消さない。新しい QR コードで利用を始め直せば、同じ利用者としてログインした状態になる。
- `localStorage` が使えない端末（ブラウザの設定で止めている、など）では、覚えさせない動きに戻す。開こうとしていた機器の番号も控えない。
- 開こうとしていた機器を古いとみなす時間を30分にするのは、機器の URL を開いてから掲示の QR コードを読み直すまでの間には足り、別の機会に開いたときに前の機器が開かないようにするため。値は external.md にも載せる。
- 覚えさせた利用者は画面の JavaScript から読める置き場所にある。置くのは識別の組だけで、識別の組は認証ではない（PRE-1）。JavaScript から読めない置き場所にする案は、台帳の仕組みを大きく作り直すことになるので採らない（下の採らなかった案）。

証明の中身（ランダムな値をハッシュで持つか、など）と止め方は process/credentials.md で決める。

### 配置 {#topology}

システムは Cloudflare の1つのアカウントに、テスト用と本番の2つの Worker として置く。Worker ごとに台帳が1つずつでき、データは混ざらない。どちらも `*.workers.dev` の URL で届き、静的ファイル、Worker、台帳の3つがそろって1つのデプロイになる。環境の使い分けは operations.md#environments、反映の流れは operations.md#release-flow に書く。

## 技術選定 {#technology}

Cloudflare Workers の無料プラン（Workers Free）を使う。支払い方法（カード）は登録しない。

| 役割 | 使うもの |
|---|---|
| サーバの処理 | Workers（JavaScript） |
| 画面 | Workers が配る静的ファイル（HTML / CSS / JavaScript） |
| データと排他 | Durable Objects（SQLite）。すべてのデータをここに置く（#data-store） |
| 定期処理 | Cron Triggers（FUT-3 の控えなど。v0.1.0 では作らない） |
| テストとデプロイ | Vitest（`@cloudflare/vitest-plugin`）、wrangler、GitHub Actions |

### 前提 {#premises}

- 学校のアカウント（PRE-11）は未定。メールアドレスで外部サービスに登録できることだけを前提にする。
- GitHub（コードの置き場所と CI）は PRE-11 の対象外とする。この構成では GitHub が止まっても稼働中のシステムは止まらない（デプロイができなくなるだけ）。コードの原本とデプロイの経路が生徒のアカウントにあることは承知のうえとする。
### 要件ごとの満たし方 {#by-requirement}

| 要件 | 満たし方 |
|---|---|
| PRE-2 | カードを登録しない無料プランでは課金が起きない。1日の上限を超えると処理がエラーになる（停止）。上限は 00:00 UTC（日本時間 9:00）にリセットされる |
| PRE-4 | 個人情報を Cloudflare に置く。要件上許される |
| PRE-5 | サーバも画面も JavaScript。Request / Response など Web 標準の API が中心。Cloudflare 固有の概念（Durable Object）は予約台帳の部分に閉じ込める |
| PRE-9 / NFR-5 | 使われないことを理由に停止する仕組みがない |
| PRE-11 | Cloudflare のアカウントを学校のアカウントで作り、Super Administrator とする。開発する生徒はメンバーとして招待する（全プランで可能） |
| USR-1 / RSV-24 | すべての読み書きが Worker を通る。DB に直接つながる口を外に出さない |
| RSV-23 | 予約台帳を1つの Durable Object に置き、書き込みを順に処理する。DO の SQLite は同期 API なので、読む→確かめる→書くの間に他の処理が割り込まない |
| SEC-2 | `*.workers.dev` は HTTPS のみ |
| SEC-3 | 試行の回数をサーバ側で数える（接続元 IP は `CF-Connecting-IP` で取れる）。値は別の設計文書で定める |
| SEC-4 | 管理者のパスワードと共有された情報は PBKDF2-SHA256（Web Crypto）でハッシュ化する。反復回数は実測で決めた（nonfunctional.md#pbkdf2-iterations）。なお、共有された情報は台帳が作るランダムな値に変えたので、SHA-256 にした（process/credentials.md#secret-storage）。PBKDF2 は管理者のパスワードだけに使う |
| SEC-5 | Cloudflare の DDoS 対策の範囲で守る。超えたら停止を受け入れる |
| LOG-6 / FUT-4 | 記録は SQL で絞り込める表として持つ。管理画面の Data Studio で読めて、SQL も実行できる（#data-store） |
| NFR-2 | 起動の遅れがほぼない。校内の回線から届き、応答は1秒前後に収まる。ただし応答する拠点は日本ではなく米国だった（nonfunctional.md#school-network） |
| NFR-3 | 無料枠は1日10万リクエスト。想定（予約20件/日、同時20人）の10倍でも十分収まる。5年分のデータ量は別の設計文書で見積もる |
| NFR-4 | GitHub Actions でテストを実行し、通ったときだけ wrangler でデプロイする |
| FUT-1 | 停止中の表示は、静的ファイルの側で API のエラーを検知して出せる（停止中でも静的ファイルは配れるかは、公開前に確かめる） |
| FUT-2 | 使用量は Cloudflare の GraphQL Analytics API で取れる。警告の仕組みは公開前に作る |
| FUT-3 | Cron Triggers は無料プランで使え、使われない間も動く。DO には過去30日に戻せる機能もある。なお、この機能は同じ DO の中のもので、アカウントや DO ごと失われたら戻せない。無料プランで使えるかも未確認。DO の外に置く控えの置き場所は決まっていない（R2 は不採用、KV は1件25MBまで、D1 は1つ500MBまで）。公開前に決める課題として残す（開発者が確認） |
| FUT-6 / FUT-7 | サーバ側の判定で、書き込める人を分ければよい。基盤の制約はない |
| FUT-8 | R2 は支払い方法の登録を求められる可能性があり、PRE-2 の「超えたら止まる」を保証できないので使わない。縮小した画像を D1 か KV に保存する（1件あたりの大きさに制約がつく） |
### データの置き場所 → DO の SQLite にすべて置く {#data-store}

管理画面（Durable Objects → 名前空間 →「Data Studio」）で、DO の SQLite の表を読めて、SQL も実行できた。LOG-6 の確認ができるので、D1 は使わない。名前空間の画面には、使っている容量も出る。

1つの DO あたりの容量の上限は、管理画面に出ない。公式ページの記載は食い違ったまま（表は10GB、FAQ は無料プランで1GB）なので、1GB として扱う（nonfunctional.md#free-plan-limits）。
### 追加するツール {#added-tools}

| ツール | 理由 | 代わりの案 |
|---|---|---|
| Node.js / npm | wrangler と Vitest を動かす | なし（Cloudflare の開発に必須） |
| wrangler | 手元での実行とデプロイ | 管理画面に手でアップロードする（NFR-4 の自動化ができない） |
| Vitest + `@cloudflare/vitest-plugin` | 本番と同じ実行環境で、DO を含めてテストする | Node 組み込みの `node:test`（DO を動かせない） |

`@cloudflare/vitest-plugin` は、もとは `@cloudflare/vitest-pool-workers` という名前だった。前の名前のほうは非推奨になり、更新が止まった。依存のパッケージ（`undici`・`zod`）に `npm audit` の指摘も残っていたので、新しい名前のほうへ移した。使い方（`cloudflareTest`、`cloudflare:test` の `runInDurableObject`）は変わらない。

QR コードを描くライブラリの選定は external.md#qr-library に書く。

### 採らなかった基盤 {#technology-rejected}

| 案 | 理由 |
|---|---|
| Supabase（Postgres + Edge Functions） | 無料版は DB の活動が1週間ないと停止し、再開は手動。NFR-5 を満たすには外部の定期アクセス（GitHub Actions など）に頼るしかなく、それが壊れると黙って止まる。GitHub が運用の基盤に入り、PRE-11 の対象が増える。無料版には控えのダウンロードがない（FUT-3）。排他制約（`EXCLUDE`）で重複を防げる点は優れている |
| Google Apps Script + スプレッドシート | 接続元の IP が取れず、SEC-3 の「同じ相手からの試行の制限」が作れない。応答が1〜数秒かかり、NFR-2 を満たしにくい。CI からのデプロイに Google アカウントの認証情報が要る（NFR-4） |
| Firebase | サーバ側の処理（Cloud Functions）に従量課金の Blaze プランが要る（PRE-2） |
| Vercel / Netlify + 外部 DB | サービスが2つ以上に分かれ、PRE-11 で管理するアカウントが増える。Hobby プランは非商用の条件がある |

### 参照した情報 {#sources}

- Workers limits: https://developers.cloudflare.com/workers/platform/limits
- D1 pricing: https://developers.cloudflare.com/d1/platform/pricing/
- Durable Objects limits: https://developers.cloudflare.com/durable-objects/platform/limits
- Durable Objects free tier: https://developers.cloudflare.com/changelog/post/2025-04-07-durable-objects-free-tier/
- Manage account members: https://developers.cloudflare.com/fundamentals/manage-members/manage/
- Supabase free project pausing: https://supabase.com/kb/faqs/platform/free-project-pausing

## 横断懸念 {#cross-cutting}

どの機能にも関わることの方針を並べる。具体的な手順と値は、右の列の文書で決める。

| 懸念 | 方針 | 詳しく書く場所 |
|---|---|---|
| 時刻 | サーバの時刻だけを使い、1つの要求の中では1回だけ取る。境界は分単位にそろえる | process/ledger.md#time-representation、process/ledger.md#current-time |
| 自動で起きる変化 | 定期処理に頼らず、要求が来たときに、それまでに起きたはずの変化を先に反映する | process/ledger.md#auto-transitions |
| 排他 | 1つの台帳が要求を1つずつ処理し、判定と書き込みの間に割り込ませない | process/ledger.md#exclusion |
| 認証と認可 | 利用者、管理者、保守の3つの入口を分け、台帳の中で確かめる | external.md#entrances、process/credentials.md#proof |
| 秘密の値 | 値そのものを保存せず、ハッシュだけを持つ | process/credentials.md#secret-storage |
| 記録 | 予約の変化と管理者の操作を、操作と同じトランザクションで書く | data-model.md#events |
| エラー | 断るときは理由のコードを1つだけ返す。想定していない例外は中身を返さない | external.md#response-format、process/error-codes.md#rules |
| 画面の安全 | 利用者の入力を文字としてだけ扱う | process/screens.md#display-rules |

### 実装全体の決まり {#implementation-rules}

どの機能を書くときにも守る決まりを並べる。中身と理由は、各項目の参照先に書いてある。

- 予約のルール、共有された情報の確認、入力の検証は、すべてサーバ側（台帳）で行う。画面での検証は使いやすさのためだけに行い、それに頼らない（USR-1, RSV-24。#components・#pages）。
- ルールの判定は `src/rules/` の純粋な関数に書き、SQL は `src/store/` にだけ書く。`src/api/` は自分で判定しない（#code-layout）。
- 時刻はサーバの時刻を日本時間で扱う。範囲は開始を含み終わりを含まない。境界は分単位で、現在時刻は秒を切り捨てて使い、記録の時刻だけは切り捨てない。現在時刻は1つのリクエストで1回だけ、渡された時計から取る（TIM-1〜TIM-7。process/ledger.md#time-representation・process/ledger.md#current-time）。
- 無断不使用と終了は、定期処理がなくても、見たり操作したりした時点で反映する。時刻はルール上の時刻で記録し、同じ時刻では操作より先に起きたものとする（RSV-21, RSV-22。process/ledger.md#auto-transitions）。
- ほぼ同時の操作は1つずつ行われたものとして扱い、重複の判定と書き込みを分けずに排他的に行う。台帳の中では、認証の確認から書き込みまでの間に `await` を挟まない。例外は PBKDF2 の計算で、処理全体を `blockConcurrencyWhile` で包む（RSV-23。#request-flow、process/ledger.md#exclusion、process/credentials.md）。
- 断るときは、機械的に判別できる理由のコードを返し、テストでどのルールで断ったかを確かめる。コードの頭は `INPUT_`・`AUTH_`・`LIMIT_`・`NOT_FOUND_`・`STATE_`・`RULE_` のどれかにする（RSV-27。external.md#response-format、process/error-codes.md）。
- 一般の利用者への応答に、他の利用者の学籍番号を含めない（VIW-2。external.md#api-list）。
- 学籍番号は、全角を半角に直し、英字の大小を同一視し、先頭の0は残して正規化する（USR-4。data-model.md#users、process/admins.md#input・process/users.md#input）。
- 管理者のパスワードと共有された情報は読み取れない形（ハッシュ）で持ち、記録やログに値そのものを出さない（SEC-4, LOG-4。process/credentials.md#secret-storage、data-model.md#never-recorded）。
- 削除は記録を残す形で行い、データを自動で消さない。例外は認証の失敗の表で、全体で10,000行を超えたら古いものから消す（LOG-2, LOG-5。data-model.md#entities、data-model.md#two-tables・data-model.md#auth-failures、external.md）。表の変更は列や表を足す形だけにし、既存の列を消したり意味を変えたりしない（operations.md#schema-changes）。
- 利用者が入力した文字列を、そのまま HTML として挿入しない。画面では `innerHTML` を使わず `textContent` を使う（SEC-1。#code-layout）。
- 有料プランや従量課金を有効にする設定を入れない（PRE-2。architecture.md の PRE-2 の行、operations.md#cost）。
- コードは HTML / CSS / JavaScript の一般的な知識で読めるものにする（PRE-5）。ライブラリやツール（依存）を新しく加えるときは、理由と代わりの案を示して開発者に確認をとる。
- 秘密情報（鍵、接続情報、`.env`、`.dev.vars` など）はコミットせず、リポジトリの外か Git が無視するファイル（`.gitignore` に書いたもの）に置く。
- 要件にない機能は作らない。requirements.md#out-of-scope に挙げたものも作らない。基盤と設計は、requirements.md#future（FUT-1〜FUT-8）を作り直しなしで受け入れられるものにする（#future-changes）。
- リポジトリの `archive/v1` ブランチは参照しない。

### 将来の変更（requirements.md#future）の受け入れ方 {#future-changes}

| ID | 受け入れ方 |
|---|---|
| FUT-1 | 画面の JavaScript で、API の失敗（停止）を見分けて表示する。静的ファイルは Worker の処理を通さずに配られる（#components）。1日の上限を超えて止まっている間も配られるかは、実測で確かめる（architecture.md） |
| FUT-2, FUT-3 | Worker に定期処理の入口（`scheduled`）を足す。台帳の構成は変わらない |
| FUT-4 | 記録を SQL で絞り込める表として持つ（data-model.md）。確認画面は `admin.html` と `api/` に足す |
| FUT-5 | ルールは `rules/` に、自動で起きる変化の反映は手順 4 にまとまっているので、そこに条件と変化の種類を足す |
| FUT-6, FUT-7 | 台帳に表と API を足す。書ける人の判定は手順 2 の結果で分ける |
| FUT-8 | 画像は台帳とは別の置き場所にする（architecture.md）。見せる前の確認は、手順 2 と同じ認証を使う |

表の追加・変更に備え、台帳はスキーマの版を持ち、起動時に足りない変更だけを順に適用する。仕組みの詳細は詳細設計で決める。

## 採らなかった案 {#rejected}

構成については、次の案を採らなかった。基盤については #technology-rejected に書いた。

| 案 | 理由 |
|---|---|
| 機器ごとに DO を分ける | 件数の上限（RSV-4）が機器をまたぐので、DO どうしの調整が要る。RSV-23 を守る仕組みが複雑になる |
| 認証の確認や入力の検証を Worker で行い、台帳には書き込みだけ渡す | 確認と書き込みの間に ADM-3 の変更などが割り込みうる。処理が2か所に分かれ、追いにくい |
| 読むだけの API は台帳を通さない | D1 などに分けないかぎり、データは台帳の中にしかない。自動で起きる変化の反映（手順 4）も台帳で行う必要がある |
| Worker から台帳を RPC（メソッド呼び出し）で呼ぶ | 振り分けが Worker と台帳の2か所になる。`Request` / `Response` のまま渡すほうが Web の一般的な知識で読める（PRE-5） |
| 画面にフレームワーク（React など）やビルドを使う | PRE-5。v0.1.0 の画面の量なら素の JavaScript で足りる |
| 覚えさせた利用者の学籍番号を、`HttpOnly` の Cookie に入れて持つ | JavaScript から読めなくできるが、識別の組を本文で受け渡す今の API（external.md#acting-user）と台帳の仕組みを大きく作り直すことになる |
| 利用を始めた証明の行に利用者を結びつけて覚える | JavaScript から読めなくできるが、証明と利用者の渡し方の仕組み（process/credentials.md#proof、external.md#acting-user）を大きく作り直すことになる |

## 残るリスク {#risks}

- すべてのリクエストが1つの DO を通るので、DO が置かれた場所までの距離で応答時間が変わる。実測では、Worker は米国の拠点で応答し、DO を通っても通らない場合より約30ms遅いだけだった（nonfunctional.md#school-network）。DO がどこに置かれたかは確かめていない。
- 外部からの大量のリクエストで台帳が詰まると、校内の利用者も使えなくなる。SEC-5 で許容している。
- PBKDF2 の反復回数が推奨値に届かない。workerd の PBKDF2 は10万回が上限で、推奨値（60万回）まで上げられない。管理者のパスワードの条件（SEC-3）を厳しくして補う（process/credentials.md#secret-storage, external.md#value-rules）。
- Worker の CPU 時間は1リクエスト10msまで。台帳（DO）の中は1回の呼び出しで30秒なので、重い処理は台帳の中で行い、Worker 側ではしない（nonfunctional.md#pbkdf2-iterations）。
- 応答する拠点が日本ではない。無料プランでは、日本からの通信が米国の拠点に回された（nonfunctional.md#school-network）。いまの速さで NFR-2 は満たせるが、拠点の割り当ては Cloudflare が決めるので、変わりうる。
- 上限を超えたら日本時間9時まで止まる。その間は PRE-10 で運用する。
- Durable Object は Cloudflare でしか使えない。乗り換えるときは、予約台帳の部分の書き直しが要る。ルールの判定は DO に依存しない純粋な関数として分けておき、影響を小さくする。
- 校内のフィルタが変わる可能性がある。いまは `*.workers.dev` に届くが、学校がフィルタを変えると使えなくなる（nonfunctional.md#school-network）。
- 無料枠の数値は変わりうる。2026-11 時点の公式ページの値による。

## トレーサビリティ {#traceability}

| 設計要素 | 対応 要件 ID | 備考 |
|---|---|---|
| 画面と静的ファイル（#components、#pages） | PRE-3、PRE-5、USR-1、ADM-2、SEC-1、FUT-1 | 利用者と管理者で入口を分ける |
| Worker（#components） | USR-1、RSV-24、PRE-5 | 渡すだけにする |
| 1つの台帳（#single-ledger） | RSV-4、RSV-23、RSV-25、ADM-2、ADM-3、MNG-2、NFR-3 | 順に処理する |
| 1つのリクエストの流れ（#request-flow） | TIM-1、TIM-6、RSV-21、RSV-22、RSV-24、RSV-27、LOG-1、LOG-3 | すべての API で同じ順 |
| コードの分け方（#code-layout） | PRE-5、NFR-4、SEC-1 | 判定を純粋な関数にする |
| 端末に置くもの（#client-storage） | PRE-1、USR-2、USR-8、USR-9、VIW-5、ADM-2、ADM-3 | 識別の組だけを覚える |
| 技術選定（#technology） | PRE-2、PRE-4、PRE-5、PRE-9、PRE-11、SEC-2、SEC-3、SEC-4、SEC-5、LOG-6、NFR-2、NFR-3、NFR-4、NFR-5、FUT-3、FUT-8 | 要件ごとの満たし方は #by-requirement |
| 将来の変更の受け入れ（#future-changes） | FUT-1、FUT-2、FUT-3、FUT-4、FUT-5、FUT-6、FUT-7、FUT-8 | 作り直さずに足せる |
