# テスト計画

## 位置づけ {#position}

v0.2.0 で、何をテストし、何をしないか、どうなれば終わりとするかを決める。どの層で確かめるかの方針は strategy.md#levels に、確かめる条件は design-spec.md#conditions に、ケースは `docs/test/cases/` に書く。

## スコープ {#scope}

### 対象 {#in-scope}

| 対象 | レベル |
|---|---|
| 予約のルール、入力の検証、時刻の換算 | 自動テスト（ルール、部品） |
| すべての API の応答、記録、自動の変化、同時の操作、認証、表の版の適用 | 自動テスト（台帳） |
| 利用者の画面と管理者の画面の操作 | 結合テスト、受け入れテスト |
| 対応環境（NFR-1）と性能（NFR-2） | 受け入れテスト |
| 文書とコードの参照 | `npm test` の最初の検査 |

### 対象外 {#not-in-scope}

| 対象外 | 理由 |
|---|---|
| 画面の自動テスト | 道具が増え、ルールの判定はサーバ側で確かめられる（strategy.md#rejected） |
| 同時に見る人20人の再現 | NFR-2 は操作ごとに測ると定めている。負荷をかける道具を足さない |
| 公開までに加える機能（FUT-1〜FUT-8） | この版では作らない（requirements.md#out-of-scope） |
| 本番の Worker | v0.2.0 はベータ版で公開しない（requirements.md#scope） |
| 外部からの大量のアクセス | 停止を受け入れると決めている（SEC-5） |

## 終了基準 {#exit-criteria}

| 段階 | 終わりとする条件 | 担当 |
|---|---|---|
| 自動テスト | `npm test` が失敗0件で終わる。`dev` への push の GitHub Actions でも同じ | 管理役（AI） |
| 結合テスト | procedure.md#steps の段のうち、変えた機能に当たるケースがすべて期待する結果になる。食い違いは、直して通し直したものを含めて控えに残り、直していないものが0件 | 管理役（AI） |
| 受け入れテスト | 結合テストの控えの「確かめていないこと」が0件になる。対応環境の4つのブラウザのケースがすべて期待する結果になる。性能の各操作が、10回のうち9回以上で基準に収まる | 開発者 |

性能を、要件が定める回線と端末の組では測れないことがわかっている。扱いは、要件を決めた人と相談して決める（[progress.md](../progress.md)「保留していること」）。

## 要件ごとの確かめ方 {#coverage}

自動の列の○は、名前にその ID が入った自動テストがあることを、手の列の○は cases/manual.md#cases にケースがあることを表す。対応ケースの文書は `docs/test/cases/` にある。

| 要件 ID | 対応ケースの文書 | 自動 | 手 | 補足 |
|---|---|---|---|---|
| PRE-1 | ケースは作らない |  |  | 利用者を信頼するという前提。確かめる動きはない |
| PRE-2 | ケースは作らない |  |  | 支払い方法を登録していないことを、公開の前に管理画面で見る（nonfunctional.md#measurement） |
| PRE-3 | ケースは作らない |  |  | NFR-1 のケースで確かめる |
| PRE-4 | ケースは作らない |  |  | 外部に置いてよいという許可。確かめる動きはない |
| PRE-5 | ケースは作らない |  |  | 引き継ぎのしやすさは、文書とコードのレビューで見る |
| PRE-6 | ケースは作らない |  |  | システムの外の前提 |
| PRE-7 | ケースは作らない |  |  | システムの外の前提 |
| PRE-8 | ケースは作らない |  |  | 想定する攻撃の範囲を決めるもの |
| PRE-9 | ケースは作らない |  |  | NFR-5 と同じ |
| PRE-10 | ケースは作らない |  |  | システムの外の運用 |
| PRE-11 | ケースは作らない |  |  | 学校のアカウントができてから、置き場所と権限を見る（progress.md） |
| USR-1 | ledger.md |  |  | 名前に ID が入ったテストはない。認証のない要求を断ることは、USR-2 と ADM-1 のテストで見る |
| USR-2 | credentials.md、manual.md、my-reservations.md、reservation-begin-finish.md、reservation-change.md、reservations.md、session.md、users.md、walk-ins.md | ○ | ○ |  |
| USR-3 | manual.md、users.md | ○ | ○ |  |
| USR-4 | manual.md、my-reservations.md、reservation-begin-finish.md、reservation-change.md、reservations.md、users.md、walk-ins.md | ○ | ○ |  |
| USR-5 | admins.md、manual.md、users.md | ○ | ○ |  |
| USR-6 | manual.md、users.md | ○ | ○ |  |
| USR-7 | manual.md、users.md | ○ | ○ |  |
| USR-8 | manual.md、users.md | ○ | ○ |  |
| USR-9 | manual.md |  | ○ |  |
| USR-10 | manual.md |  | ○ |  |
| USR-11 | manual.md、reservations.md、users.md | ○ | ○ |  |
| ADM-1 | admin-reservations.md、admins.md、devices.md、session.md、settings.md、users.md | ○ |  |  |
| ADM-2 | admin-auth.md、admins.md、credentials.md、maint.md、manual.md、shared-info.md | ○ | ○ |  |
| ADM-3 | credentials.md、manual.md、session.md、shared-info.md、users.md | ○ | ○ |  |
| TIM-1 | devices.md、manual.md、rules.md、session.md | ○ | ○ |  |
| TIM-2 | manual.md | ○ | ○ | 境界の時刻のケースは、reservations.md など操作ごとの文書にある |
| TIM-3 | reservation-change.md、reservations.md、rules.md、walk-ins.md | ○ |  |  |
| TIM-4 | admin-reservations.md、rules.md | ○ |  |  |
| TIM-5 | 補足のとおり |  |  | 操作ごとの台帳の層のケースで、記録の `at` が秒を切り捨てていないことを見る。テストの名前には ID がない |
| TIM-6 | reservation-change.md、reservations.md、walk-ins.md | ○ |  |  |
| TIM-7 | admin-reservations.md、reservation-begin-finish.md、reservation-change.md、reservations.md | ○ |  |  |
| TIM-8 | manual.md、reservations.md | ○ | ○ |  |
| RSV-1 | 補足のとおり | ○ |  | 状態ごとの扱いは、確保、取消、利用開始などのケースで見る |
| RSV-2 | manual.md、reservations.md | ○ | ○ |  |
| RSV-3 | availability.md、manual.md、reservation-change.md、reservations.md、walk-ins.md | ○ | ○ |  |
| RSV-4 | manual.md、reservations.md | ○ | ○ |  |
| RSV-5 | manual.md、reservation-begin-finish.md、reservations.md | ○ | ○ |  |
| RSV-6 | manual.md、reservation-begin-finish.md、reservations.md、walk-ins.md | ○ | ○ |  |
| RSV-7 | manual.md、my-reservations.md | ○ | ○ |  |
| RSV-8 | manual.md、my-reservations.md | ○ | ○ |  |
| RSV-9 | manual.md、reservation-change.md | ○ | ○ |  |
| RSV-10 | manual.md、reservation-change.md | ○ | ○ |  |
| RSV-11 | manual.md、reservation-change.md | ○ | ○ |  |
| RSV-12 | manual.md、reservation-change.md | ○ | ○ |  |
| RSV-13 | manual.md、reservation-begin-finish.md | ○ | ○ |  |
| RSV-14 | manual.md、reservation-begin-finish.md | ○ | ○ |  |
| RSV-15 | manual.md、reservation-begin-finish.md | ○ | ○ |  |
| RSV-16 | manual.md、reservation-begin-finish.md、reservation-change.md | ○ | ○ |  |
| RSV-17 | manual.md、reservation-begin-finish.md、walk-ins.md | ○ | ○ |  |
| RSV-18 | manual.md、reservation-begin-finish.md | ○ | ○ |  |
| RSV-19 | manual.md、reservation-begin-finish.md | ○ | ○ |  |
| RSV-20 | manual.md、walk-ins.md | ○ | ○ |  |
| RSV-21 | admin-auth.md、admin-reservations.md、admins.md、devices.md、manual.md、my-reservations.md、reservation-begin-finish.md、reservation-change.md、reservations.md、session.md、settings.md、shared-info.md、users.md、walk-ins.md | ○ | ○ |  |
| RSV-22 | admin-reservations.md、devices.md、manual.md、reservation-begin-finish.md、reservation-change.md、reservations.md、settings.md、walk-ins.md | ○ | ○ |  |
| RSV-23 | admin-auth.md、admin-reservations.md、admins.md、devices.md、maint.md、manual.md、my-reservations.md、reservation-begin-finish.md、reservation-change.md、reservations.md、session.md、settings.md、shared-info.md、users.md、walk-ins.md | ○ | ○ |  |
| RSV-24 | ledger.md |  |  | 名前に ID が入ったテストはない。ルールの判定をすべてサーバ側で行い、画面を通さずに台帳へ直接送る台帳の層のケースで見る |
| RSV-25 | manual.md、reservation-begin-finish.md、settings.md | ○ | ○ |  |
| RSV-26 | manual.md、reservation-change.md、settings.md | ○ | ○ |  |
| RSV-27 | error-codes.md、ledger.md、my-reservations.md、reservation-begin-finish.md、reservation-change.md、reservations.md、rules.md、walk-ins.md | ○ |  |  |
| VIW-1 | availability.md、manual.md、reservations.md、rules.md、walk-ins.md | ○ | ○ |  |
| VIW-2 | manual.md、reservations.md | ○ | ○ |  |
| VIW-3 | manual.md |  | ○ |  |
| VIW-4 | availability.md、devices.md、manual.md | ○ | ○ |  |
| VIW-5 | manual.md、session.md | ○ | ○ |  |
| VIW-6 | manual.md、my-reservations.md、settings.md、tables.md | ○ | ○ |  |
| VIW-7 | manual.md、my-reservations.md | ○ | ○ |  |
| MNG-1 | devices.md、manual.md、my-reservations.md、reservations.md、walk-ins.md | ○ | ○ |  |
| MNG-2 | devices.md、manual.md | ○ | ○ |  |
| MNG-3 | admin-reservations.md、manual.md | ○ | ○ |  |
| MNG-4 | manual.md |  | ○ |  |
| LOG-1 | users.md | ○ |  |  |
| LOG-2 | 補足のとおり | ○ |  | 機器と管理者の削除のケースで、行と記録が残ることを見る |
| LOG-3 | devices.md、my-reservations.md | ○ |  |  |
| LOG-4 | admin-auth.md、admin-reservations.md、admins.md、devices.md、ledger.md、maint.md、manual.md、session.md、settings.md、shared-info.md、users.md | ○ | ○ |  |
| LOG-5 | ledger.md、tables.md | ○ |  |  |
| LOG-6 | ケースは作らない |  |  | 基盤の管理画面で表を読む。テスト用の Worker で行う（procedure.md#integration-test） |
| SEC-1 | manual.md |  | ○ |  |
| SEC-2 | ケースは作らない |  |  | `*.workers.dev` は HTTPS だけで届く。受け入れテストで見る（nonfunctional.md#measurement） |
| SEC-3 | admin-auth.md、admins.md、credentials.md、maint.md、manual.md、session.md | ○ | ○ |  |
| SEC-4 | session.md、shared-info.md | ○ |  |  |
| SEC-5 | ケースは作らない |  |  | 停止を受け入れるという許容。確かめる動きはない |
| NFR-1 | manual.md |  | ○ |  |
| NFR-2 | manual.md |  | ○ |  |
| NFR-3 | ケースは作らない |  |  | 見積もりで確かめる（nonfunctional.md#storage-estimate） |
| NFR-4 | tables.md |  |  | テストのジョブが失敗した push でデプロイが動かないことを、実行の履歴で見る |
| NFR-5 | ケースは作らない |  |  | まだ確かめていない。長い休みの後を想定した測定が残っている（nonfunctional.md#unmeasured） |
| FUT-1 | ケースは作らない |  |  | この版では作らない。設計で受け入れられることは architecture.md#future-changes に書く |
| FUT-2 | ケースは作らない |  |  | この版では作らない。設計で受け入れられることは architecture.md#future-changes に書く |
| FUT-3 | ケースは作らない |  |  | この版では作らない。設計で受け入れられることは architecture.md#future-changes に書く |
| FUT-4 | ケースは作らない |  |  | この版では作らない。設計で受け入れられることは architecture.md#future-changes に書く |
| FUT-5 | ケースは作らない |  |  | この版では作らない。設計で受け入れられることは architecture.md#future-changes に書く |
| FUT-6 | ケースは作らない |  |  | この版では作らない。設計で受け入れられることは architecture.md#future-changes に書く |
| FUT-7 | ケースは作らない |  |  | この版では作らない。設計で受け入れられることは architecture.md#future-changes に書く |
| FUT-8 | ケースは作らない |  |  | この版では作らない。設計で受け入れられることは architecture.md#future-changes に書く |
| OPN-1 | manual.md |  | ○ |  |

## トレーサビリティ {#traceability}

| テスト項目 | 対応 要件 ID とテストレベル |
|---|---|
| 予約のルールの自動テスト | RSV-1〜RSV-27、TIM-1〜TIM-8／ルール、部品、台帳 |
| 利用者と管理者の自動テスト | USR-1〜USR-8、USR-11、ADM-1〜ADM-3、SEC-3、SEC-4／ルール、部品、台帳 |
| 表示と管理の自動テスト | VIW-1、VIW-2、VIW-4〜VIW-7、MNG-1〜MNG-3／ルール、台帳 |
| 記録の自動テスト | LOG-1〜LOG-5／台帳 |
| 画面の手での確認 | USR-9、USR-10、VIW-3、MNG-4、SEC-1／結合、受け入れ |
| 対応環境と性能の手での確認 | NFR-1、NFR-2、OPN-1／受け入れ |
