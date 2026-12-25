# 設計文書

要件（`docs/requirements.md`）から実装までを、基本設計と詳細設計の2段階で決める。決めたことは理由と主な代替案とともに書く。要件は ID で指す（例：RSV-3）。

| 段階 | 置き場所 | 決めること |
|---|---|---|
| 基本設計 | `basic/` | 何をどう分けて作るか。基盤、構成とデータの流れ、データのまとまりと状態、画面とAPIの一覧、認証、記録、テストとデプロイの方式、要件で「設計で定める」とされた値 |
| 詳細設計 | `detailed/` | 実装できる粒度の仕様。テーブル定義、APIごとの入出力と断る理由のコード、ルールごとの判定手順、画面ごとの項目と動き、テストの観点 |

詳細設計は、基本設計の文書がそろってから始める。いまの版と工程、残っていること、保留していることは `docs/progress.md` に書く。

## 誰が決めるか

開発者が確認するのは、要件と、基本設計と詳細設計のうち次の部分だけにする。

- 画面と API の入出力。`basic/screens-and-api.md` と、`detailed/error-codes.md` の理由のコードが当たる。
- 外部との接続。`basic/platform-selection.md` と、`basic/testing-and-deploy.md` のデプロイが当たる。

それ以外の節（`basic/architecture.md` のコードの分け方、`basic/time-and-concurrency.md`、`basic/domain-model.md`、`basic/logging.md`、`basic/auth.md` の内部の作り、`detailed/` の各文書）は管理役（AI）が決め、理由を文書に残す。

開発者が確認する部分の変更が要るとわかったら、先に開発者に確認してから文書を直し、そのあと実装する。管理役が決める部分も、文書を先に直してから実装する。

## 文書の書き方

- 文書には、いまの状態を書く。変えるときは、差分を書き足さず、該当する行を書き換える。前の内容は Git の履歴に残る。
- 了承や日付の注記（「2026-11-20 に開発者が決定」など）は書かない。基盤や道具の動きを確かめた日と版は、古くなったかを判断するのに使うので残す。
- 1つの文書には、引くための一覧、手順、理由の説明のどれか1つを書く。手順は `docs/guides/` に、採らなかった案が多い文書では、その表を `decisions.md` に分ける。
- 節には番号を付けず、見出しの末尾に `{#名前}` を付ける。並び順と結び付いた番号は、途中に節を足すとずれ、別々のブランチで足した節どうしで重なるため。
  - 名前は、中身を表す英小文字の語をハイフンでつなぐ。1つの文書の中で重ならなければよい。
  - ほかの文書とコードからは `api/reservations.md#create` のように、文書と名前で指す。文書は `basic/`、`detailed/`、`guides/` からの場所で書く。同じ文書の節は `#create` と書く。手順の順番は `#create の 3` のように書く。
  - 名前は、見出しの文や位置を変えても変えない。名前を変えるか、節をほかの文書へ移すときは、指している側も同じコミットで直す。
- 参照の先があるかは `scripts/check-docs.js` で確かめる。`npm test` の最初に動き、ない節・ない要件・切れたリンクがあれば失敗する。手順の中の番号（`の 3`）は確かめないので、手順を足したら自分で見直す。
- 要件の ID の付け方は、[要件](../requirements.md)の requirements.md#ids に書いてある。
- 表の区切りは `|---|` と書き、桁をそろえる空白を入れない。
- 太字の見出し語とコロンで始める箇条書きは、値を並べるときだけに使う。説明は文で書く。
- 「採らなかった案」の表は、理由の記録として残す。

## 基本設計の文書

| 文書 | 内容 | 主な要件 |
|---|---|---|
| [basic/platform-selection.md](basic/platform-selection.md) | 基盤の選定 | PRE-2, PRE-11, NFR-5 |
| [basic/architecture.md](basic/architecture.md) | 構成要素（画面・Worker・Durable Object・DB）とデータの流れ、ファイルの分け方 | USR-1, RSV-24, PRE-5 |
| [basic/domain-model.md](basic/domain-model.md) | データのまとまり（利用者・機器・予約・記録・設定）と予約の状態遷移 | USR-4, USR-7, RSV-1, MNG-1 |
| [basic/time-and-concurrency.md](basic/time-and-concurrency.md) | 時刻の扱い、自動で起きる変化の反映、排他 | TIM-1〜8, RSV-21〜23 |
| [basic/auth.md](basic/auth.md) | 利用の開始、管理者の認証、認証した状態の持ち方と止め方、試行の制限 | USR-2, ADM-2, ADM-3, SEC-3, SEC-4 |
| [basic/screens-and-api.md](basic/screens-and-api.md) | 画面の一覧と遷移、APIの一覧、断る理由のコードの体系 | VIW-1〜3, RSV-27 |
| [basic/logging.md](basic/logging.md) | 記録の持ち方と、認証失敗の記録の持ち方 | LOG-1〜6, FUT-4 |
| [basic/testing-and-deploy.md](basic/testing-and-deploy.md) | 自動テストとデプロイの仕組み | NFR-4 |
| [basic/design-values.md](basic/design-values.md) | 要件で「設計で定める」とされた値の一覧（管理者IDの形式、機器名の上限、SEC-3 の値、OPN-1 など） | ADM-2, MNG-1, SEC-3, LOG-4, OPN-1 |

## 詳細設計の文書

`detailed/` に置く。

| 文書 | 決めること | 対応する `src/` |
|---|---|---|
| [detailed/rules.md](detailed/rules.md)、[detailed/rules/](detailed/rules) | ルールごとの判定の手順、関数の入出力、複数のルールに反するときに確かめる順、自動の変化を反映する手順、ルールのテストの観点 | `rules/`、`lib/` |
| [detailed/schema.md](detailed/schema.md) | 表の定義（列・型・制約・索引）、初期データ、スキーマの版と起動時の順の適用 | `store/` |
| [detailed/error-codes.md](detailed/error-codes.md) | 理由のコードの一覧（コード・HTTP・要件の ID・どこで返すか） | `rules/`、`public/js/messages.js` |
| [detailed/api.md](detailed/api.md)、[detailed/api/](detailed/api) | API ごとの入出力と返しうるコード、Worker と台帳の受け渡し、台帳の層のテストの観点 | `api/`、`ledger.js`、`index.js` |
| [detailed/screens.md](detailed/screens.md)、[detailed/screens/](detailed/screens) | 画面ごとの項目と動き、エラーの表示 | `public/` |

- 進め方：共通の部分（rules.md の枠組み、schema.md、error-codes.md、api.md の共通部分）を先に書き、その後は機能を1つずつ縦に切って書く。詳細設計は管理役が決める（上の「誰が決めるか」）。結合テストは管理役が手元の `wrangler dev` とブラウザで行い、開発者は受け入れテストを行う（[manual-test.md#integration-test](../guides/manual-test.md)）。実装でわかった食い違いは、設計文書を先に直してから進める。
- 書く順：rules.md → schema.md → error-codes.md・api.md → screens.md。
- コードの一覧を独立させるのは、rules・api・画面の3か所が同じコードを使うため。
- テストの観点は、観点だけの文書を作らず各文書に書く（テスト名が要件の ID で始まるので、ID で横断して探せる）。
- rules.md にはコードを書かない。関数の名前・引数・戻り値と判定の手順を文章と表で書く（設計とコードを二重に持たないため）。schema.md の `CREATE TABLE` は書いてよい。

## 手順の文書

| 文書 | 使うとき |
|---|---|
| [../guides/maint-api.md](../guides/maint-api.md) | 最初の管理者を作るとき、認証できる管理者がいなくなったとき |
| [../guides/manual-test.md](../guides/manual-test.md) | 画面、対応環境、性能を手で確かめるとき |
