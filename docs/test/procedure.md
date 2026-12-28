# テスト手順仕様：画面を手で確かめる

## 位置づけ {#position}

画面、対応環境、性能を手で確かめるときの、準備、通す順、後片付けを決める。何が起きれば合格かは cases/manual.md#cases に書き、ここには書かない。自動テストは `npm test` の1つのコマンドで動くので、手順は要らない（strategy.md#levels）。

端末に覚えさせる動き（段 9）、機器の URL の流れ（段 11）、残りの時間の計算（段 12）は、画面の JavaScript の中だけで起き、台帳の層のテストでは確かめられない。この3つの段は、機能ごとの実装でも結合テストでも省かない。

## 前提 {#preparation}

- 場所は段階で分ける。実装の途中の確認と結合テストは手元の `wrangler dev`（`http://localhost:8787`）で、#environments・#performance はテスト用の Worker（`https://dxplace-reservation-system-test.（学校のアカウントのサブドメイン）.workers.dev`。`dev` の内容）で行う（operations.md#environments）。どちらも本番の台帳には触れない。v0.1.0 は本番にデプロイしない。以下の「（システムの URL）」は、行う場所の URL に読み替える。
- `MAINT_KEY` は、手元では `.dev.vars` に `MAINT_KEY=値` で置く（Git の対象外）。テスト用の Worker では、その Worker のシークレットに置く（`npx wrangler secret put MAINT_KEY --env test` か管理画面）。値は process/maint.md#maint-steps の 1 の手順で作り、手元・テスト用・本番で別にする。
- ブラウザの窓を3つ使い、Cookie を分ける：**管理者**（PC の Chrome の通常の窓）、**利用者A**（シークレットの窓）、**利用者B**（Edge、または Chrome の別のプロフィール）。
- 管理役が内蔵のブラウザで結合テストをするときは、3つの窓の代わりに、ホスト名を変えて Cookie を分けてもよい（例：管理者は `http://localhost:8787`、利用者は `http://127.0.0.1:8787`）。Cookie はホスト名ごとに分かれるため。
- 時刻で変わること（猶予切れ、終了時刻での終了）は、数値の画面で値を小さくしてから実際に待つ。画面では時計を差し替えられないため。
- いつ通すか：実装の段階では、その機能に当たる #steps の段だけを通す。結合テストでは #steps をすべて通す。#environments・#performance はテスト用の Worker へのデプロイの後に行う。
- 期待どおりでなかったら、その段の名前と、出た文・画面を控える。設計との食い違いなら設計文書を先に直す（design/README.md「誰が決めるか」）。

## 実行手順 {#steps}

上から順に通す。前の段の結果を後の段で使うので、順は変えない。

| 段 | 内容 | 通すケース |
|---|---|---|
| 1 | 保守用の API | TC-MN-A01〜TC-MN-A05（cases/manual.md#maint） |
| 2 | 管理者の認証 | TC-MN-B01〜TC-MN-B05（cases/manual.md#admin-login） |
| 3 | 共有された情報 | TC-MN-C01〜TC-MN-C03（cases/manual.md#shared-info） |
| 4 | 利用の開始 | TC-MN-D01〜TC-MN-D05（cases/manual.md#user-start） |
| 5 | ログイン・登録・名前と期生の変更 | TC-MN-E01〜TC-MN-E14（cases/manual.md#account） |
| 6 | 機器 | TC-MN-F01〜TC-MN-F06（cases/manual.md#devices） |
| 7 | 予約の操作 | TC-MN-G01〜TC-MN-G19（cases/manual.md#reservations） |
| 8 | 管理者側の残り | TC-MN-H01〜TC-MN-H16（cases/manual.md#admin-rest） |
| 9 | 端末に覚えさせる・ログアウト | TC-MN-I01〜TC-MN-I13（cases/manual.md#remembered-login） |
| 10 | 自己紹介 | TC-MN-J01〜TC-MN-J10（cases/manual.md#intro） |
| 11 | 空きの一覧と機器の URL | TC-MN-K01〜TC-MN-K14（cases/manual.md#free-devices） |
| 12 | 自分の予約の残りと確保を解かれた予約 | TC-MN-L01〜TC-MN-L12（cases/manual.md#my-reservations） |
| 13 | 共通 | TC-MN-M01〜TC-MN-M06（cases/manual.md#common） |

### 結合テストの進め方 {#integration-test}

- 通す範囲を決める。手元の `wrangler dev` で #steps のすべての段を上から通しで1回行う。#environments（NFR-1）・#performance（NFR-2）、記録の確認（LOG-6。基盤の管理画面）、長い休みの後にたまった自動の変化を反映する重さ（NFR-5。progress.md「保留していること」）は、テスト用の Worker で行う。
- 機能ごとの手での確認を兼ねる。機能ごとの実装で済ませていない段も、結合テストで通すことで代える（同じ段を通すため）。
- 空の台帳から始める。cases/manual.md#maint で最初の管理者を作る。テスト用の Worker の台帳は最初のデプロイでは空なので、そのまま始める（台帳を空に戻す手順は作らない。operations.md#environments）。手元で通し直すときは、始める前に `.wrangler/state` を消す（手元のデータが消えるので、消す前に開発者が了承する）。
- 管理役が `wrangler dev` を起こすときの方法は次のとおり。管理役は秘密情報の `.dev.vars` を読まないので、`.dev.vars` の `MAINT_KEY` を使わずに起こす。その場で作った使い捨ての値（43文字以上）を `--var MAINT_KEY:値` で渡し、台帳は `--persist-to （作業用の一時フォルダ）` で手元の `.wrangler/state` と分ける。ポートは 8787 と分けて 8788 にする。この起動の設定は `.claude/launch.json` に `wrangler-dev-it` として置く（Git の対象外。使い捨ての値が入るのでコミットしない）。cases/manual.md#maint の管理者の作成は、この使い捨ての値で行う。この起こし方なら台帳は毎回空から始まり、`.wrangler/state` を消す了承も要らない。cases/manual.md#maint の `AUTH_MAINT_DISABLED` の行は、43文字に満たない値を `--var` で渡して起こし直して確かめる（`--var` を外すと `.dev.vars` の値が読まれるため）。
- 分担は次のとおり。結合テストは管理役（AI）が手元の `wrangler dev` とブラウザで行い、結果を `docs/test-records/` に控える。cases/manual.md#maint の PowerShell の手順と、cases/manual.md#common の `innerHTML` の検索も管理役が行う。cases/manual.md#my-reservations の端末の時計を変える行は PC の設定を変える操作なので、管理役は行わず、開発者が受け入れテストで行う。開発者は受け入れテストを行う。テスト用の Worker と本番の `MAINT_KEY` の値の設定と削除は、学校のアカウントの権限を持つ人が行う（PRE-11）。
- 食い違いが出たときは、段の名前と行の番号、出た文・画面を控える。画面だけの不具合はその場で直して `npm test` を通し、その段を通し直す。設計・要件の変更が要るものはその場では直さず、design/README.md「誰が決めるか」に従って扱う。
- 結果は `docs/test-records/` に、日付ごとの Markdown（例：`2026-11-21-integration.md`）で置き、コミットする。段ごとの合否と、食い違い（段・行・出た文・直したもの）を書く。名前などはテスト用の値だけを使い、個人情報を入れない。

### 対応環境（NFR-1） {#environments}

- デプロイした後に、開発者がテスト用の Worker（`*.workers.dev`）で行う。スマートフォンからは手元の `localhost` を開けない。
- iOS の Safari、Android の Chrome、PC の Chrome、PC の Edge の4つのそれぞれで、#steps の cases/manual.md#maint を除くすべての段を通す（NFR-1 は「全機能」なので減らさない）。cases/manual.md#maint は PC の PowerShell で行い、ブラウザには関係しない。cases/manual.md#common の `innerHTML` の検索とサーバに届かない状態での操作、cases/manual.md#remembered-login のコンソールで `localStorage` を使えなくする行、cases/manual.md#my-reservations の `wrangler dev` を止める行は、ブラウザによらないか手元でしかできないので #steps で1回行えばよい。スマートフォンで DevTools が使えない行（`dxp_user`・`dxp_device` を見る・書き換える）は、画面に出る結果だけを見る。
- スマートフォンでは、cases/manual.md#my-reservations に次の行を足す：自分の予約を開いたまま画面を消して（スリープにして）5分ほどおき、画面を点ける。点けた直後に取り直され、残りが PC の時計で数えた値と合う（`visibilitychange`。process/screens-user.md#remaining）。
- スマートフォンでは、利用の開始を、PC の管理者の画面に出した QR コードをカメラで読んで行う（external.md#shared-info-qr）。
- 「現行版」は確かめた日の最新の版とし、確かめた日とブラウザの版を控える。
- 確かめた後は、確かめに使った機器・予約・管理者を画面から削除・取消しておく（データは消えず記録が残る。LOG-2）。

### 性能（NFR-2） {#performance}

- デプロイした後に、開発者がテスト用の Worker で行う。本番と同じ基盤・同じアカウントなので、測った値は本番にも当てはまるものとする。
- NFR-3 の想定の規模を用意する。機器を5台にし、測る日の予約を20件、画面から手で入れる。件数の上限は数値の画面で一時的に上げ、終わったら戻す。「同時に見る人20人」は再現しない（NFR-2 は操作ごとに測ると定めている）。
- 測る操作と基準は cases/manual.md#performance-cases に書く。

- それぞれの操作を10回測り、9回以上が基準に収まれば合格とする。測り方は手のストップウォッチとし、画面に計測の仕組みは足さない（基準の2〜3秒に対して、手で測る誤差は小さい）。
- 回線は2つに分けて測る。要件は「校内の通常の回線と手持ちのスマートフォン」で測ると定めている。しかし、手持ちのスマートフォンは学校のルールで校内の回線につなげない。そのため、PC は校内の回線、スマートフォンは携帯の回線で測り、結果にどちらで測ったかを書く。要件どおりに測れないことは progress.md「保留していること」のとおり、要件を決めた人と相談する。
- 結果（操作・端末・回線・10回の値・合否）を控える。控えは #integration-test と同じく `docs/test-records/` に、日付ごとの Markdown（例：`2026-11-xx-performance.md`）で置く。

## 事後処理 {#cleanup}

- 手元で起こした `wrangler dev` を止める。`--persist-to` で分けた台帳は、そのフォルダごと消してよい。
- 数値の画面で一時的に変えた値（件数の上限、猶予、長さの上限、表示する期間）を元に戻す。
- テスト用の Worker では、#environments の最後の項目のとおりに機器・予約・管理者を片付け、`MAINT_KEY` を消す。
- 結果を `docs/test-records/` に控える（#integration-test）。

## トレーサビリティ {#traceability}

| 手順 | 対応ケース ID |
|---|---|
| 段 1 保守用の API | TC-MN-A01〜TC-MN-A05 |
| 段 2 管理者の認証 | TC-MN-B01〜TC-MN-B05 |
| 段 3 共有された情報 | TC-MN-C01〜TC-MN-C03 |
| 段 4 利用の開始 | TC-MN-D01〜TC-MN-D05 |
| 段 5 ログイン・登録・名前と期生の変更 | TC-MN-E01〜TC-MN-E14 |
| 段 6 機器 | TC-MN-F01〜TC-MN-F06 |
| 段 7 予約の操作 | TC-MN-G01〜TC-MN-G19 |
| 段 8 管理者側の残り | TC-MN-H01〜TC-MN-H16 |
| 段 9 端末に覚えさせる・ログアウト | TC-MN-I01〜TC-MN-I13 |
| 段 10 自己紹介 | TC-MN-J01〜TC-MN-J10 |
| 段 11 空きの一覧と機器の URL | TC-MN-K01〜TC-MN-K14 |
| 段 12 自分の予約の残りと確保を解かれた予約 | TC-MN-L01〜TC-MN-L12 |
| 段 13 共通 | TC-MN-M01〜TC-MN-M06 |
| 対応環境（#environments） | TC-MN-N01、TC-MN-N02、TC-MN-N03、TC-MN-N04 |
| 性能（#performance） | TC-MN-P01、TC-MN-P02、TC-MN-P03 |
