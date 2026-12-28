# 共有された情報の設定

## 位置づけ {#position}

管理者が共有された情報を作り直す処理を決める。経路、共通の確かめる順、自動の変化の反映は process/ledger.md#common-checks と process/ledger.md#auto-transition-writes にある。理由のコードの意味は process/error-codes.md#list にある。

## モジュール構造 {#modules}

関係するモジュールと、それぞれが使う先は次のとおり。依存は `api/` から `rules/`・`store/`・`lib/` への一方向で、`rules/` は `store/` と `api/` を使わない。

| モジュール | 責務 | 使う先 |
|---|---|---|
| `src/api/shared-info.js` | 共有された情報の設定と変更 | `api/auto.js`、`api/event.js`、`api/respond.js`、`lib/hash.js`、`store/shared-infos.js`、`store/events.js` |
| `src/lib/hash.js` | SHA-256、PBKDF2、ランダムな値、バイト列の比較 | 使わない |
| `src/store/shared-infos.js` | `shared_infos` の読み書き | `store/query.js` |

## 処理仕様 {#processing}

### `POST /api/admin/shared-info`（共有された情報の設定・変更。ADM-3, SEC-3, SEC-4, LOG-4） {#set}

管理者が共有された情報を設定・変更する。最初の設定も変更も同じ操作で行う（ADM-3）。値は台帳が作り、この応答で1回だけ返す（external.md#shared-info-qr）。経路の表（process/ledger.md#route-table）では、認証の種類は「管理者」、包むかは「包まない」（ハッシュは SHA-256 だけで、準備で求められる。process/ledger.md#exclusion）。

要求の本文：項目なし。画面は `{}` を送る（process/admin-auth.md#logout と同じく、共4 を例外にしないため）。

処理：

1. 準備：Cookie の値のハッシュを求める（process/admin-auth.md#proof の 1）。新しい共有された情報の値とその SHA-256 を `newToken()`（process/credentials.md#auth-and-limits）で作る。成功するかどうかにかかわらず、ここで作る（process/credentials.md#proof）。
2. `clock()` で現在時刻を取る。
3. 共2（`Origin`）→ 共3（process/admin-auth.md#proof の 2）→ 共4（本文）の順に確かめる。
4. `transactionSync` の中で、自動の変化を反映し（process/rules.md#auto-transitions）、`shared_infos` に1行足し（`hash` は 1 のハッシュ、`created_at` は 2 の時刻）、記録を書く。足した行の `id` が新しい版になる（tables.md#shared-infos）。
5. 成功を返す（`Set-Cookie` で管理者の Cookie の期限を延ばす。process/admin-auth.md#proof）。

- 判定はない。共3 を通れば必ず受け付ける。`src/rules/` に新しい関数は作らない（process/rules.md#rule-docs の表）。
- 確保済みの予約は変えない（ADM-3）。この API は予約の表に触れない（自動の変化の反映はほかの API と同じく行う）。
- 管理者の認証は止めない（ADM-3）。`admin_sessions` に触れない。
- 利用を始めた端末は版で止まる。`user_sessions` の行は消さず、書き換えもしない。始めた版が現在の版と違う証明は、利用者の API で `AUTH_REVOKED` になる（process/credentials.md#proof。確かめ方は process/session.md#proof）。
- 値の扱い（SEC-4）。台帳はハッシュだけを保存する。値は応答の本文にだけ入れ、記録・`console` に出さない（process/ledger.md#response）。応答には、ほかの応答と同じく `Cache-Control: no-store` が付く。応答が届かなかった（通信の断など）ときも行は足されているので、値はもうどこからも取り出せない。管理者はもう一度この操作をする（ADM-3「わからなくなったら設定し直す」）。
- URL は画面が作る。利用者の画面の URL の後ろに `#k=値` を付ける（external.md#shared-info-qr）。台帳は利用者の画面のパスを知らなくてよい。QR コードの描き方と、押す前の確かめを置くかは process/screens.md で決める（影響範囲の事前表示は requirements.md#out-of-scope で除かれている）。

応答の `data`：

| 項目 | 内容 |
|---|---|
| `value` | 新しい共有された情報の値（43文字の base64url） |

版の番号は返さない（画面で使わない。テストは表で確かめる）。

返しうるコード（確かめる順）：`NOT_FOUND_API` → `AUTH_ORIGIN` → `AUTH_REQUIRED` → `AUTH_REVOKED` → `INPUT_BODY`。新しいコードはない。

記録（`events`）：`at` は 2 の時刻、`actor_kind = 'admin'`、`actor_admin_id` は操作した管理者の番号、`kind = 'shared_info_set'`、`admin_id`・`reservation_id`・`device_id`・`user_id` は `NULL`、`detail` は `{"version": 足した行の id}`。値もハッシュも入れない（SEC-4、data-model.md#never-recorded）。

同時に押したとき（RSV-23）は、2人の管理者がほぼ同時に操作すると、1つずつ処理されて2行でき、どちらにも成功と値が返る。後の行が現在の値になるので、先の管理者が表示している QR コードはすでに使えない。要件の範囲では扱わず、残るリスクとする（[process/ledger.md](ledger.md)）。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 共有された情報の設定の応答で、利用者の画面の URL まで返す | 台帳が利用者の画面のパスを知ることになる。external.md#shared-info-qr で画面が作ると決めている（#set） |
| 共有された情報の設定の応答で、版の番号も返す | 画面で使わない（#set） |
| 共有された情報の設定で、古い `user_sessions` を無効にする（書き換える・消す） | 版で止める方式（process/credentials.md#proof）と二重になる。行を消すのは LOG-5 にも反する（#set） |
| 共有された情報の設定がほぼ同時に起きたら、後の操作を断る（直前の版を要求に入れさせるなど） | 要件にない。押した管理者どうしで掲示を確かめれば済む（#set） |

## トレーサビリティ {#traceability}

| 処理 | 対応 要件 ID | 対応 基本設計 |
|---|---|---|
| `POST /api/admin/shared-info`（#set） | ADM-3、SEC-3、SEC-4、LOG-4 | external.md#shared-info-setting |
