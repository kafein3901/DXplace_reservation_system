# 対応ドキュメント種別一覧（21 doc_type）

この一覧は `seihon` スキルが生成・機械判定・質的判定（ルーブリック）のすべてに対応している 21 種類の `doc_type` と、参照ファイルの対応を示す。パスはすべてスキルディレクトリ（`SKILL.md` のあるフォルダ）からの相対パスである。

## ウォーターフォール（工程フェーズ軸・13種）

| 工程 | `doc_type` | レシピ | ルーブリック | 必須見出し（正名） | 静的禁止語（vocab） | トレース表検査 |
|---|---|---|---|---|---|---|
| 要件定義（SRS） | `srs` | `waterfall/requirements/srs.md` | `rubric/srs.md` | 機能要件一覧 / 非機能要件 / トレーサビリティ | あり（設計構造・進捗語） | 有効 |
| 基本設計：論理データ | `data-design` | `waterfall/basic-design/data-design.md` | `rubric/data-design.md` | 論理ER / トレーサビリティ | あり（物理先取り・業務理由転記） | 有効 |
| 基本設計：外部設計 | `external-design` | `waterfall/basic-design/external-design.md` | `rubric/external-design.md` | 画面設計 / 外部インターフェース / トレーサビリティ | あり（内部実装マーカー） | 有効 |
| 基本設計：方式設計 | `architecture-design` | `waterfall/basic-design/architecture-design.md` | `rubric/architecture-design.md` | アーキテクチャ方式 / 技術選定 / 横断懸念 / トレーサビリティ | あり（詳細設計マーカー） | 有効 |
| 基本設計：非機能設計 | `nonfunctional-design` | `waterfall/basic-design/nonfunctional-design.md` | `rubric/nonfunctional-design.md` | 非機能要件 / 測定方法 / トレーサビリティ | あり（手順・計測スクリプト先取り） | 有効 |
| 基本設計：運用・移行 | `operations-design` | `waterfall/basic-design/operations-design.md` | `rubric/operations-design.md` | 運用方針 / 移行方針 / トレーサビリティ | あり（手順書・移行スクリプト先取り） | 有効 |
| 詳細設計：物理データ | `detailed-design-data` | `waterfall/detailed-design/data-design.md` | `rubric/detailed-design-data.md` | 物理ER / テーブル定義 / 制約とインデックス / トレーサビリティ | あり（業務理由転記） | 有効 |
| 詳細設計：処理詳細 | `detailed-design-process` | `waterfall/detailed-design/process-design.md` | `rubric/detailed-design-process.md` | モジュール構造 / 処理仕様 / トレーサビリティ | あり（業務理由転記） | 有効 |
| テスト戦略 | `test-strategy` | `waterfall/test/test-strategy.md` | `rubric/test-strategy.md` | テスト方針 / テストレベル / トレーサビリティ | 空（rubric主導） | 有効 |
| テスト計画 | `test-plan` | `waterfall/test/test-plan.md` | `rubric/test-plan.md` | スコープ / 終了基準 / トレーサビリティ | あり（曖昧期待結果） | 有効 |
| テスト設計仕様 | `test-design-spec` | `waterfall/test/test-design-spec.md` | `rubric/test-design-spec.md` | テスト条件 / 網羅方針 / トレーサビリティ | あり（曖昧期待結果） | 有効 |
| テストケース仕様 | `test-case-spec` | `waterfall/test/test-case-spec.md` | `rubric/test-case-spec.md` | テストケース / トレーサビリティ | あり（曖昧期待結果） | 有効 |
| テスト手順仕様 | `test-procedure-spec` | `waterfall/test/test-procedure-spec.md` | `rubric/test-procedure-spec.md` | 前提 / 実行手順 / トレーサビリティ | あり（曖昧期待結果） | 有効 |

## アジャイル（成果物ライフサイクル軸・6種）

| 成果物 | `doc_type` | レシピ | ルーブリック | 必須見出し（正名） | 静的禁止語（vocab） | トレース表検査 |
|---|---|---|---|---|---|---|
| ユーザーストーリー | `user-story` | `agile/user-story.md` | `rubric/user-story.md` | ユーザーストーリー / 受入基準 | 空（rubric主導） | skipped |
| 受入基準（GWT） | `acceptance-criteria` | `agile/acceptance-criteria.md` | `rubric/acceptance-criteria.md` | 受入シナリオ / トレーサビリティ | あり（曖昧期待結果） | 有効 |
| Design Doc | `design-doc` | `agile/design-doc.md` | `rubric/design-doc.md` | Context / Non-Goals / トレーサビリティ | あり（進捗語） | 有効 |
| ADR | `adr` | `agile/adr.md` | `rubric/adr.md` | Context / Decision / Status / 却下案 / Consequences | 空（rubric主導） | skipped |
| RFC | `rfc` | `agile/rfc.md` | `rubric/rfc.md` | 提案内容 / 代替案 / 未解決の論点 / トレーサビリティ | 空（rubric主導） | 有効 |
| PR-FAQ | `pr-faq` | `agile/pr-faq.md` | `rubric/pr-faq.md` | プレスリリース / 想定問答 / 成功指標 / トレーサビリティ | 空（rubric主導） | 有効 |

## 共通（手法非依存の横断成果物・2種）

| 成果物 | `doc_type` | レシピ | ルーブリック | 必須見出し（正名） | 静的禁止語（vocab） | トレース表検査 |
|---|---|---|---|---|---|---|
| 実装計画 | `implementation-plan` | `common/implementation-plan.md` | `rubric/implementation-plan.md` | 作業の順番 / 順番の理由 / トレーサビリティ | 空（rubric主導） | 有効 |
| ユビキタス言語定義（用語集） | `glossary` | `common/glossary.md` | `rubric/glossary.md` | 用語定義 / コンテキスト境界 | 空（rubric主導） | skipped |

## 補足

- 必須見出しの機械判定（`scripts/check_headings.py`）は全 21 種で日英・別名 alias に対応している（例: `ADR` の `コンテキスト` / `決定` / `採用しないもの` / `結果`、`SRS` の `機能要件` など）。詳細な定義は `scripts/schema/<doc_type>.json` を参照する。
- 用語集（`glossary`）を作成した案件では、他の工程ドキュメントに対して `--glossary <path/to/glossary.md>` を渡すことで、非推奨の同義語混入を機械検出できる。
