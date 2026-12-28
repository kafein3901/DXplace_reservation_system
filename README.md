# DXプレイス予約システム

学校の DXプレイスにある3Dプリンタと高性能PCを、予約して使うための Web システム。利用者は校内の QR コードを読んで使い始め、機器の空きを見て、予約、利用開始、利用終了を自分で操作する。管理者は別の画面で、機器、予約、数値の設定、共有された情報、管理者のアカウントを管理する。

Cloudflare Workers の無料の範囲で動き、データは1つの Durable Object の SQLite に置く。画面はビルドしない HTML / CSS / JavaScript で、ライブラリは QR コードを作る1つだけを使う。いまはベータ版で、まだ公開していない。

## 手元で動かす

Node.js は `.nvmrc` に書いたバージョンを使う。

1. パッケージを入れる。

   ```bash
   npm ci
   ```

2. 最初の管理者を作るための鍵を、`.dev.vars` に `MAINT_KEY=値` の形で書く。値は43文字以上のランダムな文字列にする。次のコマンドで作れる。`.dev.vars` は Git の対象外で、コミットしない。

   ```bash
   node -e "console.log('MAINT_KEY=' + require('node:crypto').randomBytes(32).toString('base64url'))"
   ```

3. 起動する。

   ```bash
   npm run dev
   ```

4. [保守用の API を呼ぶ手順](docs/guides/maint-api.md) の手順3〜6で、最初の管理者を作る。手順は PowerShell で書いてある。始める前に、2 の出力の `=` より後ろを `$env:MAINT_KEY = '値'` で入れておき、`https://（システムの URL）` は `http://localhost:8787` に置き換える。終わったら、パスワードが入った `body.json` を消す。
5. `http://localhost:8787/admin.html` を開き、作った管理者で認証する。「機器」で機器を足し、「共有された情報」で QR コードを作る。
6. 「共有された情報」に出た URL を新しいタブで開くと、利用者の画面を使い始められる。

## テスト

```bash
npm test
```

ルールの判定と API は自動テストで確かめる。画面は[手で確かめる手順](docs/test/procedure.md)で確かめる。

## ファイルの分け方

| 場所 | 中身 |
|---|---|
| `src/rules/` | 予約のルールの判定。データベースも時計も使わない関数だけを置く |
| `src/api/` | API ごとの処理。要求を読み、`rules/` で判定し、`store/` で書き込む |
| `src/store/` | SQL と、表の定義を変える手順 |
| `src/lib/` | 時刻、入力の検証、ハッシュ、Cookie |
| `public/` | 利用者の画面（`index.html`）と管理者の画面（`admin.html`） |
| `test/` | 自動テスト。`src/` と同じ分け方にする |
| `docs/` | 要件、設計、テストの文書 |
| `scripts/` | 文書とコードの参照が切れていないかを確かめるスクリプト。`npm test` の最初に動く |

## 文書

文書は、要件、設計、テストの順に、前の文書を受けて書いてある。はじめから全部を読む必要はなく、次の表から知りたいことに合うものを開けばよい。

| 知りたいこと | 文書 |
|---|---|
| システムが何をするか、何をしないか | [docs/requirements.md](docs/requirements.md)。要件の原本 |
| 言葉の意味 | [docs/glossary.md](docs/glossary.md) |
| どう作られているか、なぜそうしたか | [docs/design/basic/architecture.md](docs/design/basic/architecture.md) から読む |
| 設計とテストの文書の一覧と、文書の書き方 | [docs/design/README.md](docs/design/README.md) |
| 何をどう確かめているか | [docs/test/strategy.md](docs/test/strategy.md) から読む |
| いまのバージョンと、残っていること | [docs/progress.md](docs/progress.md) |

デプロイは GitHub Actions だけが行い、手元からは行わない。ブランチの使い方とデプロイの流れは [operations.md#release-flow](docs/design/basic/operations.md) に書いた。
