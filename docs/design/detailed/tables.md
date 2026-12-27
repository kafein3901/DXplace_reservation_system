# 表の定義

## 位置づけ {#position}

台帳の SQLite の表、列、索引、初期データと、表の版の適用を決める。まとまりどうしの関係は data-model.md#logical-er で決めてあり、ここではそれを表に落とす。SQL は `src/store/` にだけ書く（architecture.md#code-layout）。

## 物理ER {#physical-er}

```mermaid
erDiagram
  users ||--o{ reservations : user_id
  devices ||--o{ reservations : device_id
  admins ||--o{ admin_sessions : admin_id
  shared_infos ||--o{ user_sessions : shared_info_id
  admins |o--o{ events : "actor_admin_id, admin_id"
  reservations |o--o{ events : reservation_id
  devices |o--o{ events : device_id
  users |o--o{ events : user_id
```

`settings`、`auth_failures`、`schema_migrations` は、ほかの表を参照せず、参照もされない。

| 表 | 論理のまとまり（data-model.md#entities、data-model.md#auth-entities） |
|---|---|
| `users` | 利用者 |
| `devices` | 機器 |
| `reservations` | 予約 |
| `settings` | 数値の設定 |
| `admins` | 管理者 |
| `shared_infos` | 共有された情報 |
| `user_sessions` | 利用を始めた証明 |
| `admin_sessions` | 管理者の認証 |
| `events` | 記録 |
| `auth_failures` | 認証の失敗 |
| `schema_migrations` | 論理のまとまりはない。適用した版を覚える |

## テーブル定義 {#tables}

### 共通の決まり {#conventions}

| 決まり | 内容 | 理由 |
|---|---|---|
| `STRICT` の表 | すべての表を `STRICT` で作る。型の合わない値は SQLite が断る | 取り違え（数値の列に文字列など）を書き込みの時点で見つけられる |
| 値の一覧の `CHECK` は付けない | 状態・原因・出来事の種類などは `TEXT` にし、許す値は `rules/`・`lib/` で確かめる | SQLite は `CHECK` を変えるのに表の作り直しが要る。FUT-5 で原因に「メンテナンス」を足すときなどに、足す形だけで変える決まり（operations.md#schema-changes）を守れなくなる |
| 終了 > 開始の制約は付けない | 予約の表に `end_at > start_at` を付けない | 利用終了では長さ0を認める（TIM-7）。終了 > 開始は rules で確かめる（process/rules.md#check-order の段 5） |
| 番号 | `INTEGER PRIMARY KEY AUTOINCREMENT` | 番号を使い回さない。記録から指した番号が別のものを指すことがない。認証の失敗の表は古い行を消すので、とくに要る |
| 参照 | 他の表の番号を持つ列には `REFERENCES` を付ける | どの表も行を消さない（認証の失敗の表はどこからも参照されない）ので邪魔にならず、番号の誤りを書き込みで断れる |
| 時刻 | 列の名前は `…_at`。1970-01-01 00:00 UTC からのミリ秒の `INTEGER` | process/ledger.md#time-representation |
| 長さ | 列の名前・項目の名前は `…_minutes`。分の `INTEGER` | 要件も管理者の画面も分で扱い、Data Studio で読みやすい。ミリ秒への換算は `rules/` の1か所で行う |
| 真偽 | `INTEGER` の 0 / 1 | SQLite に真偽の型がない |
| ハッシュとソルト | `BLOB`（バイト列のまま） | Web Crypto の結果をそのまま保存して比べられ、変換が要らない |
| 名前の付け方 | 表は複数形、列は小文字とアンダースコア | 一般的な書き方（PRE-5） |

外部キーの確かめは、DO の SQLite では既定で有効とされている。台帳の層のテストで、存在しない番号を入れると断られることを確かめる。

基盤で次のことを確かめた（2026-11-19、spike の `/schema-check`。手元の `wrangler dev` と本番の基盤の両方で同じ結果）。#users・#devices・#reservations の `CREATE TABLE` と索引がそのまま作れた。`PRAGMA foreign_keys` は 1 で、存在しない番号は `SQLITE_CONSTRAINT_FOREIGNKEY` で断られた。`STRICT` は型の合わない値を `SQLITE_CONSTRAINT_DATATYPE` で断った。`AUTOINCREMENT` は消した番号を使い回さなかった。`devices_name_current` は、削除していない機器どうしの名前の重なりだけを断った。`transactionSync` の中で例外を投げると書き込みは取り消され、例外はそのまま外に出た（#applying の 4）。索引の確認は #indexes の最後の行。
### `users`（利用者。USR-3〜USR-7, USR-11） {#users}

```sql
CREATE TABLE users (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  role        TEXT    NOT NULL,   -- 'student' | 'teacher'
  student_id  TEXT    NOT NULL,   -- 正規化した学籍番号（USR-4）
  name        TEXT    NOT NULL,   -- 現在の名前（USR-7）
  cohort      INTEGER,            -- 現在の期生。教員は NULL（USR-6）
  created_at  INTEGER NOT NULL,
  intro       TEXT,               -- 現在の自己紹介（USR-11）。持たなければ NULL。版 2 で足す
  UNIQUE (role, student_id)
) STRICT;
```

- `student_id` は、全角を半角に、英字を小文字にそろえた形で持つ（USR-4。正規化は `src/lib/`）。先頭の0は残す。
- 名前・期生を置き換えるときは行を上書きし、前の値は出来事の記録に残す（USR-7, LOG-1）。
- `UNIQUE (role, student_id)` が、識別の組で引く索引を兼ねる。
- `intro` は、`validateIntro`（process/users.md#intro-input）を通った後の本文（改行は LF、前後の空白を除いたもの）を持つ。空の文字列は入れない。自己紹介を持たないこと、削除したことは `NULL` だけで表す（「持たない」を空の文字列と `NULL` の2通りで表さないため）。
- 自己紹介を保存・削除するときは行を上書きし、前の本文は出来事の記録に残す（USR-11, LOG-1, LOG-4）。
- 表の定義は版 1 と版 2 を合わせた形で書く。版 2 は `ALTER TABLE … ADD COLUMN` で末尾に足すので、実際の列の並びも上のとおり `created_at` の後になる（#migration-files）。
### `devices`（機器。MNG-1, MNG-2） {#devices}

```sql
CREATE TABLE devices (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,   -- 前後の空白を除いた名前
  created_at  INTEGER NOT NULL,
  deleted_at  INTEGER             -- 削除した時刻。削除していなければ NULL
) STRICT;

CREATE UNIQUE INDEX devices_name_current ON devices (name) WHERE deleted_at IS NULL;
```

- 削除は `deleted_at` を入れるだけで、行は残す（LOG-2）。削除した機器の名前は、削除の時点の名前のまま残る（MNG-1）。
- `devices_name_current` は、削除していない機器どうしで名前が重ならないことの最後の守り。重なりの判定と理由のコードは rules で行う（process/rules.md#store-and-rules）。
- 名前は前後の空白を除いた後の文字列をそのまま比べ、全角と半角、英字の大小はそろえない（process/devices.md#create-rename-delete）。比べるための列は足さず、`devices_name_current` をそのまま使う。上限（30文字）は process/devices.md#name。
### `reservations`（予約。RSV-1〜RSV-20, MNG-2, MNG-3） {#reservations}

```sql
CREATE TABLE reservations (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id   INTEGER NOT NULL REFERENCES devices (id),
  user_id     INTEGER NOT NULL REFERENCES users (id),
  start_at    INTEGER NOT NULL,   -- 分の倍数（TIM-3）
  end_at      INTEGER NOT NULL,   -- 分の倍数（TIM-3）
  status      TEXT    NOT NULL,   -- 下の表
  cause       TEXT,               -- 管理者による取消・終了のときだけ
  walk_in     INTEGER NOT NULL,   -- 予約なしの利用で始めたら 1（RSV-17）
  created_at  INTEGER NOT NULL,   -- 実際の時刻（TIM-5）
  released_at INTEGER             -- 確保を解かれた時刻（VIW-6）。確保中は NULL。版 2 で足す
) STRICT;

CREATE INDEX reservations_status_start ON reservations (status, start_at);
CREATE INDEX reservations_device_status ON reservations (device_id, status);
CREATE INDEX reservations_user_status ON reservations (user_id, status);
CREATE INDEX reservations_device_end ON reservations (device_id, end_at);
CREATE INDEX reservations_user_released ON reservations (user_id, released_at);  -- 版 2 で足す
```

`status` の値（RSV-1、data-model.md#state-transitions）：

| 値 | 状態 | 時間帯を確保しているか |
|---|---|---|
| `reserved` | 予約済 | する |
| `in_use` | 利用中 | する |
| `cancelled` | 取消 | しない |
| `no_show` | 無断不使用 | しない |
| `admin_cancelled` | 管理者による取消 | しない |
| `finished` | 終了（本人の操作か自動かは記録で区別する） | しない |
| `admin_finished` | 管理者による終了 | しない |

`cause` の値（LOG-3）：

| 値 | 原因 | 使う状態 |
|---|---|---|
| `admin_action` | 管理者の操作 | `admin_cancelled`、`admin_finished` |
| `device_deleted` | 機器の削除（MNG-2） | `admin_cancelled` |

FUT-5 では `cause` に `maintenance` を足す。`CHECK` がないので表は変えなくてよい。

- `walk_in` は作るときに決め、変えない（RSV-17「時間帯を変更した後も数えない」）。
- 終了した予約の `end_at` は、利用した時間帯の終わりになる（data-model.md#reservations）。予定していた終了時刻は記録からたどる。

`released_at`（確保を解かれた時刻。data-model.md#reservations、VIW-6）：

- `reserved`・`in_use` から、ほかの5つの状態のどれかに移すときに、状態と同じ `UPDATE` で入れる。`reserved`・`in_use` の間は `NULL`。予約済から利用中に移すとき（利用開始）は入れない（確保は続いている）。
- 値は、その状態の変化の記録（`events` の `reservation_status` の行）の `at` と同じ値にする。自動の変化（無断不使用・自動の終了）はルール上の時刻（分の倍数。RSV-21）、操作による変化（取消、利用終了、管理者による取消・終了、機器の削除による取消）は秒を含む操作の時刻（`now`。TIM-5）。
- 書く経路は process/ledger.md#auto-transition-writes（自動の変化）・process/devices.md#delete（機器の削除）・process/my-reservations.md#cancel（取消）・process/reservation-begin-finish.md#finish（利用終了）・process/admin-reservations.md#cancel（管理者による取消）・process/admin-reservations.md#finish（管理者による終了）の6つ。状態を移す経路を足すときは、必ずここにも足す。
- 一度入れたら変えない（終わりの状態からは移らない。data-model.md#state-transitions）。
### `settings`（数値の履歴。RSV-25, RSV-26） {#settings}

```sql
CREATE TABLE settings (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  key           TEXT    NOT NULL,   -- 下の表
  value         INTEGER NOT NULL,
  effective_at  INTEGER NOT NULL    -- 有効になる時刻。分の倍数（RSV-26）
) STRICT;
```

| `key` | 数値 | 単位 | 初期値 |
|---|---|---|---|
| `max_count` | 件数の上限（RSV-4） | 件 | 3 |
| `grace_minutes` | 猶予（RSV-13） | 分 | 15 |
| `max_length_minutes` | 長さの上限（RSV-6） | 分 | 1440 |
| `released_days` | 確保を解かれた自分の予約を表示する期間（VIW-6） | 日 | 7 |

- 変更のたびに1行足し、上書きしない（data-model.md#setting-history）。同じ `effective_at` の行が複数あれば、`id` の大きい行が勝つ（process/rules.md#setting-history）。
- `released_days` は表示の範囲にだけ使い、ルールの判定には使わない（RSV-25 の表の下の注）。単位は、`…_minutes` と同じく名前の末尾で示す。
- 変更のたびに1行なので小さく、索引は付けない。store は全件を渡す（process/rules.md#setting-history）。
### `admins`（管理者。ADM-2） {#admins}

```sql
CREATE TABLE admins (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  login_id             TEXT    NOT NULL UNIQUE,  -- そろえた形（external.md#value-rules）。削除した行も含めて一意
  display_name         TEXT    NOT NULL,
  password_hash        BLOB    NOT NULL,         -- PBKDF2-HMAC-SHA256
  password_salt        BLOB    NOT NULL,         -- 16バイト
  password_iterations  INTEGER NOT NULL,         -- ハッシュを作ったときの反復回数
  password_version     INTEGER NOT NULL,         -- パスワードを設定し直すたびに1増やす
  created_at           INTEGER NOT NULL,
  deleted_at           INTEGER
) STRICT;
```

- `login_id` は削除した行も含めて一意にする（ADM-2「削除したアカウントの ID は再び使えない」）。そのため部分索引ではなく、列の `UNIQUE` にする。
- パスワードの設定し直しでは、ハッシュ・ソルト・反復回数を上書きし、`password_version` を増やす。証明は作ったときの版を持つので、版が変わるとすべての端末で止まる（process/credentials.md#proof）。前のハッシュは残さない（秘密の値で、残しても追跡に役立たない。設定し直したことは記録に残る）。
- 最初の版は 1。
### `shared_infos`（共有された情報。ADM-3） {#shared-infos}

```sql
CREATE TABLE shared_infos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,  -- 共有された情報の版
  hash        BLOB    NOT NULL,                   -- 値の SHA-256
  created_at  INTEGER NOT NULL
) STRICT;
```

- `id` を共有された情報の版とする。`id` の最も大きい行が現在の値で、1行もなければ未設定（data-model.md#entities）。版の列を別に持たない。
- 行は消さない。
### `user_sessions`（利用を始めた証明。USR-2） {#user-sessions}

```sql
CREATE TABLE user_sessions (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash      BLOB    NOT NULL UNIQUE,                     -- Cookie の値の SHA-256
  shared_info_id  INTEGER NOT NULL REFERENCES shared_infos (id),  -- 始めた版
  created_at      INTEGER NOT NULL
) STRICT;
```

- 有効なのは、`shared_info_id` が現在の版と同じとき（process/credentials.md#proof）。
### `admin_sessions`（管理者の認証。ADM-2） {#admin-sessions}

```sql
CREATE TABLE admin_sessions (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash        BLOB    NOT NULL UNIQUE,              -- Cookie の値の SHA-256
  admin_id          INTEGER NOT NULL REFERENCES admins (id),
  password_version  INTEGER NOT NULL,                     -- 作ったときの版
  created_at        INTEGER NOT NULL,
  ended_at          INTEGER                               -- 認証を解いた時刻
) STRICT;
```

- 有効なのは、管理者が削除されていない、`password_version` が現在と同じ、`ended_at` が NULL のとき（process/credentials.md#proof）。

#user-sessions・#admin-sessions に「最後に使った時刻」は持たない。Cookie の期限を延ばすときは同じ値を送り直すだけで、表に書かなくてよい。リクエストのたびに書くと、1日の書き込みの上限（nonfunctional.md#free-plan-limits）を無駄に使う。
### `events`（出来事の記録。LOG-1〜LOG-5） {#events}

```sql
CREATE TABLE events (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  at              INTEGER NOT NULL,   -- 実際の時刻。自動の変化はルール上の時刻（RSV-21）
  actor_kind      TEXT    NOT NULL,   -- 'user' | 'admin' | 'auto' | 'maint'
  actor_admin_id  INTEGER REFERENCES admins (id),       -- actor_kind が 'admin' のとき
  kind            TEXT    NOT NULL,   -- 下の表
  reservation_id  INTEGER REFERENCES reservations (id),
  device_id       INTEGER REFERENCES devices (id),
  user_id         INTEGER REFERENCES users (id),
  admin_id        INTEGER REFERENCES admins (id),       -- 対象の管理者
  detail          TEXT    NOT NULL    -- JSON の文字列
) STRICT;

CREATE INDEX events_at ON events (at);
CREATE INDEX events_device_at ON events (device_id, at);
CREATE INDEX events_user_at ON events (user_id, at);
```

だれが（`actor_kind`）：

| 値 | だれ | 操作した人の番号 |
|---|---|---|
| `user` | 利用者 | `user_id`。利用者が操作できるのは自分自身と自分の予約だけなので、操作した人は必ず対象の利用者と同じになる |
| `admin` | 管理者 | `actor_admin_id`（LOG-4 の管理者の ID） |
| `auto` | 自動の変化（RSV-13, RSV-16, RSV-19） | なし |
| `maint` | 保守用の API（external.md#school-account） | なし |

何を（`kind`）と、詳しく（`detail`）に入れるもの（data-model.md#events）：

| `kind` | 出来事 | 何に | `detail` |
|---|---|---|---|
| `reservation_created` | 予約の確保 | 予約・機器・利用者 | `start_at`、`end_at` |
| `walk_in_started` | 予約なしの利用 | 予約・機器・利用者 | `start_at`、`end_at` |
| `reservation_status` | 状態の変化（利用開始、取消、無断不使用、終了、管理者による取消・終了） | 予約・機器・利用者 | `from`、`to`、`cause`（管理者による取消・終了のとき）、書き換えた時刻（前倒しの利用開始は `start_at`、利用終了・管理者による終了は `end_at` に、それぞれ `{before, after}`。書き換えないときは入れない。process/reservation-begin-finish.md#begin・process/reservation-begin-finish.md#finish） |
| `reservation_time_changed` | 時間帯の変更（RSV-9, RSV-10。RSV-15 の前倒しは `reservation_status` に入れる。data-model.md#events） | 予約・機器・利用者 | `before`・`after` に、それぞれ `start_at`・`end_at`（片方だけ変えても両方。時間帯の変更は process/reservation-change.md#change） |
| `user_created` | 利用者を作った | 利用者 | `name`、`cohort` |
| `user_renamed` | 名前・期生を置き換えた（USR-7） | 利用者 | `before`・`after` に、それぞれ `name`・`cohort`（片方だけ変わっても両方。process/users.md#common） |
| `user_intro_registered`・`user_intro_changed`・`user_intro_deleted` | 自己紹介の登録・変更・削除（USR-11）。削除は利用者によるものと管理者によるものの両方 | 利用者 | `before`・`after` に前後の本文の文字列。持たない側は `null`（登録の `before`、削除の `after`）。process/users.md#intro・process/users.md#delete-intro |
| `device_created`・`device_renamed`・`device_deleted` | 機器の追加・名前の変更・削除 | 機器 | 追加・削除は `name`。名前の変更は `before`・`after` に、それぞれ `name`（process/devices.md#create・process/devices.md#rename・process/devices.md#delete） |
| `setting_changed` | 数値の変更（RSV-25） | なし | `key`、`before`・`after` に前後の `value`、`effective_at`（同じ値への変更は書かない。process/settings.md#change） |
| `admin_created`・`admin_deleted`・`admin_password_reset` | 管理者のアカウント | 管理者 | `login_id`、`display_name`。パスワードは入れない |
| `shared_info_set` | 共有された情報の設定・変更（ADM-3） | なし | `version`（新しい `shared_infos.id`）。値もハッシュも入れない |
| `admin_login`・`admin_logout` | 管理者の認証の成功、認証を解いた | 管理者 | `ip` |

- 予約の出来事には、その予約の `device_id` と `user_id` を必ず入れる（FUT-4。data-model.md#events）。
- `detail` の時刻はミリ秒の数値で入れる（SQL で日本時間に直せる。#events-query）。
- 自己紹介の削除は、利用者によるもの（`actor_kind = 'user'`）と管理者によるもの（`actor_kind = 'admin'`、`actor_admin_id` は操作した管理者）を同じ `user_intro_deleted` にし、`actor_kind` で区別する（本人の終了と自動の終了を `actor_kind` で区別するのと同じ）。
- 状態の変化を1つの `kind` にまとめ、どの状態へ移ったかは `detail` の `to` で区別する。LOG-3 の区別（取消・無断不使用・管理者による取消、終了・管理者による終了）は `to` の値で表せる。本人の操作による終了か自動による終了かは、`actor_kind` で区別する（data-model.md#state-transitions）。
- 状態の変化に伴う時刻の書き換えは、その `reservation_status` の1行に入れ、`reservation_time_changed` を別に書かない（1回の操作を1行にする。data-model.md#events）。LOG-3 の「時間帯の変更（RSV-15 を含む）」は、`reservation_time_changed` と、`detail` に `start_at` を持つ `reservation_status` を合わせて引く。
- `detail` に入れる項目は `kind` ごとに決めた形だけにし、リクエストの本文をそのまま入れない（data-model.md#never-recorded）。
- `detail` の項目は足してよいが、すでに入れた項目の意味は変えない。

#### 記録を引く SQL の例（LOG-6, FUT-4） {#events-query}

基盤の管理画面で行う（operations.md#viewing）。機器3の、日本時間 2026-11-21 の1日分なら、次のようになる。

```sql
SELECT datetime(at / 1000, 'unixepoch', '+9 hours') AS 時刻, kind, detail
FROM events
WHERE device_id = 3 AND at >= 1795186800000 AND at < 1795273200000
ORDER BY at;
```

### `auth_failures`（認証の失敗。SEC-3、LOG-4） {#auth-failures}

```sql
CREATE TABLE auth_failures (
  id                       INTEGER PRIMARY KEY AUTOINCREMENT,
  entry                    TEXT    NOT NULL,   -- 'shared_info' | 'admin_login' | 'maint'
  client                   TEXT    NOT NULL,   -- 接続元の IP。IPv6 は先頭64ビット
  window_start             INTEGER NOT NULL,   -- 時刻を10分で切り捨てたもの
  failures                 INTEGER NOT NULL,   -- 上限（nonfunctional.md#attempt-limits）まで
  unknown_id_failures      INTEGER NOT NULL,   -- 管理者の認証で、ID がなかった回数
  wrong_password_failures  INTEGER NOT NULL,   -- 管理者の認証で、パスワードが違った回数
  last_login_id            TEXT,               -- 管理者の認証で最後に試された ID。形式に合わなければ '(invalid)'
  first_at                 INTEGER NOT NULL,
  last_at                  INTEGER NOT NULL,
  UNIQUE (entry, client, window_start)
) STRICT;
```

- `UNIQUE (entry, client, window_start)` が、回数を引いて足す索引を兼ねる。
- 管理者の認証以外では、`unknown_id_failures`・`wrong_password_failures` は 0、`last_login_id` は NULL。
- 上限に達した後の試行は書き込まない（data-model.md#auth-failures）。

10,000行を超えたら消す。行を足したら、`id <= 足した行の id − 10000` の行を消す（`DELETE FROM auth_failures WHERE id <= ?`）。

- 主キーで消すので、ほとんど行を読まない。`COUNT(*)` で数えると失敗のたびに10,000行を読み、1日の読み取りの上限（nonfunctional.md#free-plan-limits）を使いやすい。
- 行は区切りの始まりの順に足されるので、番号の小さい順に消せば、古い区切りから消すことになる（data-model.md#auth-failures）。
- 消すのはこの表だけ。ほかの表を消す SQL は書かない（LOG-5）。
### `schema_migrations`（スキーマの版。architecture.md#future-changes） {#schema-migrations}

```sql
CREATE TABLE schema_migrations (
  version     INTEGER PRIMARY KEY,
  applied_at  INTEGER NOT NULL
) STRICT;
```

#migrations で使う。

## 制約とインデックス {#constraints-and-indexes}

### 制約 {#constraints}

| 制約 | 表と列 | 守ること |
|---|---|---|
| 主キー | `schema_migrations` を除くすべての表の `id` | 番号を使い回さない |
| 一意 | `users (role, student_id)` | 識別の組は1人だけ（USR-3） |
| 一意 | `devices (name)`。`deleted_at` が `NULL` の行だけ | 使っている機器の名前は重ならない（MNG-1） |
| 一意 | `admins (login_id)`。削除した行も含む | 削除した管理者の ID を使い直さない（ADM-2） |
| 一意 | `user_sessions (token_hash)`、`admin_sessions (token_hash)` | 1つの証明は1行だけ |
| 一意 | `auth_failures (entry, client, window_start)` | 入口、相手、10分の区切りごとに1行だけ（SEC-3） |
| 外部キー | #physical-er の線のすべて | ない番号を指す行を作らない |

同じ機器で時間帯が重ならないこと（RSV-3）と、件数の上限（RSV-4）は、表の制約では表せない。台帳が1つずつ処理するなかで、判定と書き込みを分けずに守る（data-model.md#no-overlap）。

### 索引と、それを使う処理 {#indexes}

ふだんの処理では記録の表を読まず、予約の表は索引で引く（nonfunctional.md#free-plan-limits）。

| 索引 | 使う処理 | 条件 |
|---|---|---|
| `reservations_status_start` | 自動の変化の反映（process/rules.md#reservations-from-store）、空きの一覧（process/availability.md#user-list） | 自動の変化は `status IN ('reserved', 'in_use') AND start_at <= nowMin`。空きの一覧は `status IN ('reserved', 'in_use')`（全機器。開始時刻では絞らない） |
| `reservations_device_status` | 確保・変更・予約なしの利用の重なり（RSV-3, RSV-20）、利用開始の前倒し（RSV-15）、管理者の一覧（MNG-3）、機器の削除（MNG-2） | `device_id = ? AND status IN ('reserved', 'in_use')` |
| `reservations_user_status` | 件数（RSV-4）、自分の予約（RSV-7） | `user_id = ? AND status IN ('reserved', 'in_use')` |
| `reservations_user_released` | 確保を解かれた自分の予約（VIW-6。process/my-reservations.md#list） | `user_id = ? AND released_at >= ?`（`?` は process/my-reservations.md#remaining-and-released の `releasedRange` が返す `since`） |
| `reservations_device_end` | 予約状況の1日分（VIW-1） | `device_id = ? AND end_at >= 日の始まり AND start_at < 日の終わり`（状態では絞らない。process/availability.md#day） |
| `events_at`・`events_device_at`・`events_user_at` | FUT-4 の期間・機器・利用者での絞り込み（v0.1.0 では Data Studio の SQL。operations.md#viewing） | ― |

- 予約状況は `end_at` で引く。`start_at` で引くと、その日より前の、その機器の履歴をすべてたどる（5年で数万件）。`end_at >= 日の始まり` で引けば、その日にかかるものと先の予約だけを読む。長さの上限は変えられるので、`start_at` に下限を付けて絞る方法は使わない。
- `>` ではなく `>=` を使う。長さ0の利用（TIM-7）を開始時刻を含む日に出すため（process/availability.md#day-rules）。終了がちょうど日の始まりの予約も引かれるが、rules の `daySlots` が落とす。
- 部分索引（`WHERE status IN …`）は使わない。索引は小さくなるが、SQL の条件を索引の定義と同じ形で書かないと使われず、引き継ぐ人が気づきにくい（PRE-5）。#devices の `devices_name_current` は一意の制約のためのもので、検索の速さのためではない。
- 書き込みの量は小さい。記録1件で、表と3つの索引の4行を書く。予約1件の確保から終了まで（記録3〜5件）で20行あまり。10倍の規模（予約200件/日）でも1日5,000行ほどで、10万行（nonfunctional.md#free-plan-limits）に収まる。
- 確保を解かれた自分の予約は `(user_id, released_at)` で引く。`reservations_user_status` で引くと、その利用者の5年分の履歴をすべて読む。`released_at >= since` で引けば、表示する期間のものだけを読む。確保中の予約は `released_at` が `NULL` なので、この条件に入らない。
- 空きの一覧は、全機器の確保中の予約を1回で引く。機器ごとに引くと、機器の数だけ SQL を実行する。確保中の予約は先の予約だけで、NFR-3 の規模で小さい。
- 索引が実際に使われることは、台帳の層のテストで `EXPLAIN QUERY PLAN` を見て確かめる（自動の変化の反映、予約状況、確保を解かれた自分の予約の3つ）。基盤では、空の表で `reservations_status_start`（自動の変化の反映）と `reservations_device_end`（予約状況）が使われることを確かめた（2026-11-19、spike）。行が増えたときの選び方は、テストで行を入れて確かめる。

## 初期データ {#initial-data}

`settings` に、数値ごとの初期値の行を入れる。版 1 で3行、版 2 で `released_days` の1行を入れる（#migrations）。

| `key` | `value` | `effective_at` | 入れる版 |
|---|---|---|---|
| `max_count` | 3 | 0 | 1 |
| `grace_minutes` | 15 | 0 | 1 |
| `max_length_minutes` | 1440 | 0 | 1 |
| `released_days` | 7 | 0 | 2 |

- `effective_at` を 0 にするのは、どの時刻で引いても値が必ず見つかるようにするため。`settingAt`（process/rules.md#setting-history）に「値がない」場合の処理が要らなくなる。0 より前の時刻を引くことはない。
- 機器・管理者・共有された情報は入れない。管理者は保守用の API で作り（ADM-2）、共有された情報は最初は未設定（ADM-3）。

## スキーマの版と適用（architecture.md#future-changes, operations.md#schema-changes） {#migrations}

### 置き場所 {#migration-files}

`src/store/migrations.js` に、版の一覧を古い順に並べる。1つの版は「版の番号」と「実行する SQL の並び」の組。

| 版 | 中身 |
|---|---|
| 1 | #tables の表と索引のうち、「版 2 で足す」と書いたもの以外のすべてと、#initial-data の初期データの3行 |
| 2 | 自己紹介（USR-11）と確保を解かれた自分の予約（VIW-6）のための列・索引・初期データ（#version-2） |

#### 版 2 {#version-2}

次の SQL を、この順に1つのトランザクションで実行する（#applying の 3）。

```sql
ALTER TABLE users ADD COLUMN intro TEXT;

ALTER TABLE reservations ADD COLUMN released_at INTEGER;

UPDATE reservations
SET released_at = (
  SELECT MAX(e.at) FROM events AS e
  WHERE e.reservation_id = reservations.id
    AND e.kind = 'reservation_status'
    AND json_extract(e.detail, '$.to') = reservations.status
)
WHERE status NOT IN ('reserved', 'in_use');

CREATE INDEX reservations_user_released ON reservations (user_id, released_at);

INSERT INTO settings (key, value, effective_at) VALUES ('released_days', 7, 0);
```

- 既存の解かれた予約は、記録から埋める。予約の状態の変化の記録（`reservation_status`）のうち、移った先（`detail` の `to`）がその予約の今の状態と同じ行の `at` を入れる。その行の `at` は、自動の変化ならルール上の時刻、操作なら操作の時刻なので、#reservations の `released_at` の決まりと同じ値になる。終わりの状態からは移らないので、当てはまる行はふつう1つ。`MAX` は、万一2行あっても値を1つに決めるため。
- 記録の行が見つからない予約は `NULL` のまま残る。v0.1.0 のコードは、状態を移すたびに同じトランザクションで必ず記録を書いている（data-model.md#events）ので、ふつうは起きない。`NULL` の予約は、確保を解かれた自分の予約の一覧に出ないだけで、ほかの処理に影響しない。
- `json_extract` は SQLite の組み込みの関数である。DO の SQLite で使えることは、版 1 の台帳に版 2 を適用するテスト（cases/tables.md#ledger-cases）で確かめる。
- 列を足すだけで、既存の列は変えない（#change-rules）。`intro` は全員 `NULL`（だれも自己紹介を持たない）から始まる。

### 適用の手順 {#applying}

台帳の constructor で、`ctx.blockConcurrencyWhile()` に包んで行う。包んでいる間、台帳はリクエストを受けないので、適用の途中の表をリクエストが読むことはない。

1. `schema_migrations` がなければ作る。
2. `schema_migrations` の `version` の最大を読む（なければ 0）。
3. それより大きい版を古い順に、1つずつ `ctx.storage.transactionSync()` の中で適用する。同じトランザクションで `schema_migrations` に行を足す。`applied_at` は適用した時刻。
4. 途中で失敗したら、その版はトランザクションで取り消される。例外は受け止めずに投げ、台帳を作り直させる（次のリクエストで、もう一度 1 から試す）。

### 変更の決まり {#change-rules}

- 版を足すときは、表・列・索引を足す SQL と、足した列を既存の行のために埋める SQL、足した数値の初期値の行を入れる SQL だけを書く。既存の列を消す、名前を変える、意味を変える SQL と、既存の列の値を書き換える SQL は書かない（operations.md#schema-changes、LOG-5）。
- 適用済みの版の中身は書き換えない。直したいときは次の版を足す。
- 列を足すときは、既存の行のために `NULL` を許すか、既定値を付ける。前の版のコードに戻したときも動くように、新しい列がなくても古いコードが読み書きできる形にする（operations.md#schema-changes）。

## 採らなかった案 {#rejected}

| 案 | 理由 |
|---|---|
| 型を付けない普通の表 | 数値の列に文字列が入っても通ってしまう |
| 状態・原因の値を `CHECK` で縛る | 値を足すとき（FUT-5 の「メンテナンス」など）に表の作り直しが要り、足す形だけで変える決まりに反する |
| `AUTOINCREMENT` を付けない | 最も新しい行を消すと番号が使い回されうる。認証の失敗の表は行を消す |
| 長さをミリ秒で持つ | 900000 のような値になり、Data Studio で読みにくい。要件も画面も分で扱う |
| ハッシュを16進の文字列で持つ | 保存と比較のたびに変換が要る |
| 共有された情報に版の列を別に持つ | 番号と版が二重になる。番号を版とすれば足りる |
| 証明に最後に使った時刻を持つ | リクエストのたびに書き込みが起き、1日の書き込みの上限を使う。要件で使わない |
| 記録の「だれが」を、利用者と管理者の両方の列で持つ | 利用者の操作では、操作した人が必ず対象の利用者と同じになり、列が二重になる |
| 状態の変化を、移る先ごとに別の `kind` にする | 種類が増える。移る先は `detail` の `to` で区別できる |
| 予約状況を `(device_id, start_at)` で引く | その日より前の履歴をすべてたどる |
| 部分索引で、予約済・利用中だけを索引にする | 条件を定義と同じ形で書かないと使われず、気づきにくい（PRE-5） |
| 認証の失敗の行数を `COUNT(*)` で数えて消す | 失敗のたびに表全体を読む |
| スキーマの版を `PRAGMA user_version` で持つ | いつ適用したかが残らない。DO で使えるかも確かめていない |
| 初期値の `effective_at` を台帳を作った時刻にする | それより前の時刻を引いたときに値がなく、`settingAt` に例外の処理が要る |
| 自己紹介を持たないことを空の文字列で表す（`intro TEXT NOT NULL DEFAULT ''`） | 空の文字列と「持たない」が同じ意味になり、自己紹介を持つ利用者を選ぶ条件が `NULL` と空の2通りになりうる。`NULL` だけで表す |
| 確保を解かれた時刻を予約に持たず、記録の表から引く | ふだんの処理で記録の表を読まない決まり（nonfunctional.md#free-plan-limits）に反する。記録の表を利用者と種類で絞る索引も要る |
| 既存の解かれた予約の `released_at` を `NULL` のまま残す | 版 2 を適用した直後に、表示する期間のうちに解かれた予約が一覧に出ない |
| 既存の解かれた予約の `released_at` を、予約の `end_at` などから埋める | 取消や無断不使用の時刻は `end_at` と違う。記録の `at` なら #reservations の決まりと同じ値になる |

## トレーサビリティ {#traceability}

| 表 | 対応 要件 ID | 対応 論理データモデル |
|---|---|---|
| `users` | USR-3、USR-4、USR-5、USR-6、USR-7、USR-11 | data-model.md#users |
| `devices` | MNG-1、MNG-2、LOG-2 | data-model.md#entities |
| `reservations` | RSV-1、RSV-2、RSV-3、RSV-4、RSV-5、RSV-7、RSV-13、RSV-16、RSV-17、RSV-19、VIW-1、VIW-6、MNG-2、MNG-3、TIM-3、TIM-7 | data-model.md#reservations |
| `settings` | RSV-25、RSV-26 | data-model.md#setting-history |
| `admins` | ADM-2、LOG-2 | data-model.md#entities |
| `shared_infos` | ADM-3、SEC-4 | data-model.md#entities |
| `user_sessions` | USR-2、ADM-3 | data-model.md#auth-entities |
| `admin_sessions` | ADM-2 | data-model.md#auth-entities |
| `events` | LOG-1、LOG-2、LOG-3、LOG-4、LOG-5、LOG-6、TIM-5、FUT-4 | data-model.md#events |
| `auth_failures` | SEC-3、LOG-4 | data-model.md#auth-failures |
| `schema_migrations` | NFR-4、FUT-5 | architecture.md#future-changes |
