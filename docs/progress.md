# 進捗

いまの版と工程、前の版から残っていること、保留していること、未解決の質問を書く。決めたことの中身と理由は設計文書（[design/README.md](design/README.md)）に書き、ここには書かない。

2026-11-26 に、作業の経緯と旧方針の進め方を消して作り直した。消した内容は Git の履歴（c12cd7c まで）に残っている。2026-12-28 に、設計とテストの文書をウォーターフォールの型に合わせて作り直した。前の構成は e6741de にある。

## いまの版と工程

- v0.1.0 は終了した。`main` は cff201b のままで、本番にはデプロイしていない。
- v0.2.0 では、利用者の操作と本人の情報（USR-8〜USR-11）と、空きと予約の表示（VIW-4〜VIW-7）を加えた。要件・基本設計・詳細設計・実装・管理役の結合テスト（[控え](test-records/2026-11-26-integration.md)）・全体のレビューが終わった。次は開発者の受け入れテスト。
- v0.2.0 の受け入れテストで確かめること：控えの「この回で確かめていないこと」（共有された情報を変えた後に覚えた利用者が残ること、取り直しの失敗の文と「残り 0分」の文、PC の時計を進めても残りが1分だけ減ること、ダイアログと見た目、実際に QR コードを読んで開くこと）と、テスト用の Worker で版 2 の表の変更が適用されること。
- 工程は、要件定義、基本設計、詳細設計、実装、テストの順に進める。開発者が確認する範囲は [design/README.md](design/README.md) に書いた。

## v0.1.0 から残っていること

- テスト用の Worker での、開発者の手での結合テスト（[procedure.md#steps](test/procedure.md) のうち cases/manual.md#maint から cases/manual.md#admin-rest までと cases/manual.md#common、[控え](test-records/2026-11-20-integration.md)の「この回で確かめていないこと」、procedure.md#environments の NFR-1、procedure.md#performance の NFR-2）。始める前に、テスト用の Worker に `MAINT_KEY` を置く。値は [guides/maint-api.md](guides/maint-api.md) の手順 1 で作り、本番とは別にする。置くのは管理画面の `dxplace-reservation-system-test` の「設定」→「変数とシークレット」か、`npx wrangler secret put MAINT_KEY --env test` で行う。テスト用の Worker の URL は、GitHub Actions の `deploy-test` のログの最後に出る。手元の `wrangler dev` では、2026-11-20 に同じ段を通してある。
- 機器以降の各機能（機器、予約の操作①〜⑤、予約の管理、数値の変更、管理者の画面からの管理者のアカウント）の、開発者の手での確認。上の結合テストで同じ段を通せば代えられる（procedure.md#integration-test）。
- テスト用の Worker を学校のアカウントに移し、API トークンの権限を絞る。いまはテスト用の Worker が開発者の個人のアカウントにあり、PRE-11 から外れている（operations.md#environments の一時の措置）。トークンは名前に Workers とある権限を全部 Edit にしてあり、設計の「Workers の編集だけを許すもの」（operations.md#release-flow）より広い。デプロイに要る最小の権限を確かめる（管理画面の権限の名前は wrangler の文書の「Workers Scripts」と違うので、トークンの「JSON Payload」で正式な名前を見る）。学校のアカウントでその権限だけのトークンを作り、GitHub のシークレットを置き直し、`MAINT_KEY` を新しく置く。そのあと operations.md#release-flow の「鍵」の行と operations.md#environments に要った権限を書き、一時の措置を外す。学校のアカウントでも「No access」になった原因（権限か、アカウントでの役割か）もこのとき確かめる。不要になったら、個人のアカウントの Worker の削除とトークンの無効化を開発者が行う。
- Actions の部品の版を上げる。`actions/checkout@v4`・`actions/setup-node@v4` は Node 20 向けで廃止予定だと警告が出ている。Node 24 向けの版に上げ、テストとデプロイが通ることを確かめる。
- 下の「保留していること」の4つ。

## 保留していること

- NFR-2 の確かめ方。要件は「校内の通常の回線と手持ちのスマートフォン」で測ることを求めているが、手持ちのスマートフォンは学校のルールで校内の回線につなげない。開発者は、校内の回線につながる PC と、携帯の回線につないだスマートフォンの両方で測る予定（2026-11-17）。iOS と Android の両方を用意できるかわからないので、スマートフォンは後に回す。要件どおりには測れないので、要件を決めた人と相談が要る。あわせて、利用者が実際に予約するときにどの回線を使うかも確かめる。
- まだ確かめていないこと。長い休みの後の最初のリクエストで、たまった自動の変化をまとめて反映する重さ（DO の中なら30秒の制限。OPN-1 の24時間の例外に収まるかもここで確かめる）と、1日の上限を超えて止まっている間も静的ファイルが配られるか（FUT-1）。
- FUT-3 の控えの置き場所。DO の外に置く場所が決まっていない。公開前に決める（architecture.md の FUT-3 の行）。30日に戻せる機能が無料プランで使えるかは、まだ確かめていない。
- 実測用のコード `spike/` と `dxplace-spike` の Worker。`spike/` は Git の対象外で、この PC にだけある。Worker は開発者の個人のアカウントにある。実測は終わったので、`npx wrangler delete` で Worker を消してよい（消すかは開発者が決める）。

## 未解決の質問・確認事項

いまはない。
