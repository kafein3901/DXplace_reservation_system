# CLAUDE.md

DXプレイス予約システム。学校のDXプレイスの3Dプリンタと高性能PCを予約して使うWebシステム。

作業を始める前に、次の3つを読む。決まりの中身はこれらの文書にあり、このファイルには書かない。

- `docs/progress.md`：いまの版と工程、残っていること、保留していること。
- `docs/design/README.md`：文書の一覧、開発者が確認する範囲と管理役が決める範囲、文書の書き方と検査のしかた。
- `docs/design/basic/architecture.md#implementation-rules`：実装全体の決まり（判定はサーバ側、SQL は `src/store/` だけ、`innerHTML` を使わない、秘密情報をコミットしない、など）。

要件の原本は `docs/requirements.md`、用語の原本は `docs/glossary.md`。デプロイとブランチの決まり（手元から `wrangler deploy` しない、`feature/<名前>` で作業して `dev` に取り込む、`main` に直接コミットしない）は `docs/design/basic/operations.md#release-flow` にある。

`process/reservations.md#create` のような参照は、`docs/design/` の `basic/` か `detailed/`、`docs/test/`、`docs/guides/` のどれかにある文書の、見出しの末尾に `{#create}` と書いた節を指す。`RSV-3` のような ID は、`docs/requirements.md` の見出しにある。参照が切れていないかは `npm run check:docs` で確かめる。
