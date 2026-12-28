# 文書の一覧と書き方

要件（`docs/requirements.md`）から実装とテストまでを、ウォーターフォールの工程の順に、前の工程の文書を受けて決める。決めたことは、理由と主な代替案とともに書く。要件は ID で指す（例：RSV-3）。

| 工程 | 置き場所 | 決めること |
|---|---|---|
| 要件定義 | `docs/requirements.md`、`docs/glossary.md` | 何を、なぜ作るか。言葉の意味 |
| 基本設計 | `basic/` | 何をどう分けて作るか。方式、データのまとまり、画面と API の約束、非機能の目標値、運用と移行の方針 |
| 詳細設計 | `detailed/` | 実装できる粒度の仕様。表の定義、機能ごとの入出力と断る理由のコード、判定の手順、画面の項目と動き |
| テスト | `docs/test/` | 何を、どの層で、どこまで確かめるか。条件、ケース、手で確かめる手順 |

いまの版と工程、残っていること、保留していることは `docs/progress.md` に書く。

## 誰が決めるか

開発者が確認するのは、要件と、設計のうち次の部分だけにする。

- 画面と API の入出力。`basic/external.md` と、`detailed/process/error-codes.md` の理由のコードが当たる。
- 外部との接続。`basic/architecture.md` の技術選定と、`basic/operations.md` のデプロイが当たる。

それ以外は管理役（AI）が決め、理由を文書に残す。

開発者が確認する部分の変更が要るとわかったら、先に開発者に確認してから文書を直し、そのあと実装する。管理役が決める部分も、文書を先に直してから実装する。実装でわかった食い違いも同じにする。

結合テストは管理役が手元の `wrangler dev` とブラウザで行い、開発者は受け入れテストを行う（procedure.md#integration-test）。

## 文書の一覧

「型」は、書く項目と書かない項目を決めている seihon の種類である（下の「型に沿っているかの検査」）。

### 要件定義

| 文書 | 型 | 内容 |
|---|---|---|
| [requirements.md](../requirements.md) | `srs` | 要件の原本 |
| [glossary.md](../glossary.md) | `glossary` | 用語の正名と、使わない同義語 |

### 基本設計

| 文書 | 型 | 内容 | 主な要件 |
|---|---|---|---|
| [basic/architecture.md](basic/architecture.md) | `architecture-design` | 構成要素とデータの流れ、技術の選定、コードの分け方、実装全体の決まり | PRE-2, PRE-11, USR-1, RSV-24, PRE-5 |
| [basic/data-model.md](basic/data-model.md) | `data-design` | データのまとまり、予約の状態遷移、記録の持ち方 | USR-4, RSV-1, MNG-1, LOG-1〜6 |
| [basic/external.md](basic/external.md) | `external-design` | 画面と API の一覧と約束、認証の入口、要件で「設計で定める」とされた値 | VIW-1〜3, RSV-27, USR-2, ADM-2 |
| [basic/nonfunctional.md](basic/nonfunctional.md) | `nonfunctional-design` | 性能、可用性、セキュリティなどの目標値と測り方 | NFR-1〜5, SEC-2, SEC-3 |
| [basic/operations.md](basic/operations.md) | `operations-design` | 環境、監視、障害対応、デプロイと版の切り替え | NFR-4, LOG-6, PRE-2 |

### 詳細設計

| 文書 | 型 | 内容 | 対応する `src/` |
|---|---|---|---|
| [detailed/tables.md](detailed/tables.md) | `detailed-design-data` | 表の定義、制約と索引、スキーマの版 | `store/` |
| [detailed/process/](detailed/process) | `detailed-design-process` | 機能ごとの API の入出力、判定の手順、書き込み | `api/`、`rules/` |

`detailed/process/` のうち、次の文書は複数の機能に共通する。ほかは、機能ごとに1つの文書にする。

| 文書 | 決めること | 対応するコード |
|---|---|---|
| [ledger.md](detailed/process/ledger.md) | API に共通の処理の順、Worker と台帳の受け渡し、時刻と同時の操作 | `index.js`、`ledger.js`、`api/index.js` |
| [rules.md](detailed/process/rules.md) | 判定の関数の決まり、確かめる順、自動の変化 | `rules/`、`lib/` |
| [credentials.md](detailed/process/credentials.md) | 証明とパスワードの扱い、試行の数え方 | `rules/auth.js`、`lib/` |
| [error-codes.md](detailed/process/error-codes.md) | 理由のコードの一覧（コード・HTTP・要件の ID・どこで返すか） | `rules/`、`public/js/messages.js` |
| [screens.md](detailed/process/screens.md)、[screens-user.md](detailed/process/screens-user.md)、[screens-admin.md](detailed/process/screens-admin.md)、[screen-messages.md](detailed/process/screen-messages.md) | 画面ごとの項目と動き、エラーの表示 | `public/` |

### テスト

| 文書 | 型 | 内容 |
|---|---|---|
| [strategy.md](../test/strategy.md) | `test-strategy` | テストの方針と層 |
| [plan.md](../test/plan.md) | `test-plan` | この版で確かめる範囲、終了基準、要件ごとの確かめ方 |
| [design-spec.md](../test/design-spec.md) | `test-design-spec` | 確かめる条件と、網羅の決まり |
| [cases/](../test/cases) | `test-case-spec` | ケース。`detailed/` の文書と同じ名前にし、手で確かめる分は [manual.md](../test/cases/manual.md) に置く |
| [procedure.md](../test/procedure.md) | `test-procedure-spec` | 手で確かめるときの準備と順番 |

### 型を当てない文書

| 文書 | 使うとき |
|---|---|
| [../guides/maint-api.md](../guides/maint-api.md) | 最初の管理者を作るとき、認証できる管理者がいなくなったとき |
| [../progress.md](../progress.md) | いまの版と、残っていることを知りたいとき |
| [../test-records/](../test-records) | 過去の結合テストの結果を見るとき |

## 文書の書き方

- 文書には、いまの状態を書く。変えるときは、差分を書き足さず、該当する行を書き換える。前の内容は Git の履歴に残る。
- 了承や日付の注記（「2026-11-20 に開発者が決定」など）は書かない。基盤や道具の動きを確かめた日と版は、古くなったかを判断するのに使うので残す。
- 節には番号を付けず、見出しの末尾に `{#名前}` を付ける。並び順と結び付いた番号は、途中に節を足すとずれ、別々のブランチで足した節どうしで重なるため。
  - 名前は、中身を表す英小文字の語をハイフンでつなぐ。1つの文書の中で重ならなければよい。
  - ほかの文書とコードからは `process/reservations.md#create` のように、文書と名前で指す。文書は `basic/`、`detailed/`、`docs/test/`、`docs/guides/` からの場所で書く。同じ文書の節は `#create` と書く。手順の順番は `#create の 3` のように書く。
  - 名前は、見出しの文や位置を変えても変えない。名前を変えるか、節をほかの文書へ移すときは、指している側も同じコミットで直す。
- 参照の先があるかは `scripts/check-docs.js` で確かめる。`npm test` の最初に動き、ない節・ない要件・切れたリンクがあれば失敗する。手順の中の番号（`の 3`）は確かめないので、手順を足したら自分で見直す。
- 要件の ID の付け方は requirements.md#ids に書いてある。
- 言葉は[用語集](../glossary.md)の正名を使う。
- 表の区切りは `|---|` と書き、桁をそろえる空白を入れない。
- 太字の見出し語とコロンで始める箇条書きは、値を並べるときだけに使う。説明は文で書く。
- 「採らなかった案」の表は、理由の記録として、その案に関わる文書に残す。
- `detailed/process/` にはコードを書かない。関数の名前・引数・戻り値と判定の手順を文章と表で書く（設計とコードを二重に持たないため）。`detailed/tables.md` の `CREATE TABLE` は書いてよい。
- 理由のコードの一覧を独立させるのは、ルール、API、画面の3か所が同じコードを使うため。
- 自動テストのケースは `docs/test/cases/` に書く。テスト名は要件の ID で始まるので、ID で横断して探せる（strategy.md#test-names）。

## 書くときに使うスキル

`.claude/skills/` に、文書を書くためのスキルを2つ入れてある。どちらも外の配布物をそのまま写したもので、中身は変えない。

| スキル | 使うところ | 元 |
|---|---|---|
| seihon | すべての型の文書。型ごとに書く項目と書かない項目を決めている | [MaryCache/seihon](https://github.com/MaryCache/seihon) の fef7c30 |
| tsuzuri | 説明が続く文章（目的と背景、方式の考え方、README など）。一文ごとに、書く狙いを先に決めてから書く | [MaryCache/tsuzuri](https://github.com/MaryCache/tsuzuri) の 45662f3 |

tsuzuri の記録（`*.tsuzuri/`）は Git の対象外で、書いた人の手元にだけ残る。

### 型に沿っているかの検査

文書を直したら、その文書の型を指定して動かす。Python 3 が要る。

```bash
python .claude/skills/seihon/scripts/check_doc.py docs/design/basic/architecture.md architecture-design --glossary docs/glossary.md
```

確かめるのは、要る見出し、書かない言葉、要件とのつながりの表、用語である。中身の質は `.claude/skills/seihon/rubric/` の型ごとの基準を読んで確かめる。
