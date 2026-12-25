import { describe, expect, test } from 'vitest';
import { MIGRATIONS, applyMigrations } from '../../src/store/migrations.js';
import { SQL_MY_RELEASED, SQL_TRANSITION_CANDIDATES } from '../../src/store/reservations.js';
import { MIN, T10, insertReservation, rows, seedDeviceAndUser, withLedger } from './helpers.js';

const TABLES = [
  'admin_sessions',
  'admins',
  'auth_failures',
  'devices',
  'events',
  'reservations',
  'schema_migrations',
  'settings',
  'shared_infos',
  'user_sessions',
  'users',
];

const INDEXES = [
  'devices_name_current',
  'events_at',
  'events_device_at',
  'events_user_at',
  'reservations_device_end',
  'reservations_device_status',
  'reservations_status_start',
  'reservations_user_released',
  'reservations_user_status',
];

function names(state, type) {
  return rows(state, "SELECT name FROM sqlite_master WHERE type = ? AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name", type).map(
    (r) => r.name,
  );
}

function countAll(state) {
  return Object.fromEntries(TABLES.map((t) => [t, rows(state, `SELECT COUNT(*) AS n FROM ${t}`)[0].n]));
}

function columns(state, table) {
  return rows(state, `PRAGMA table_info(${table})`).map((r) => r.name);
}

// 台帳の表をすべて消し、版 1 だけを適用した状態にする（版 1 の台帳に版 2 を適用するテストのため）。
// 参照する側の表から消す（どの表も空なので外部キーには当たらない）
function resetToVersion1(state) {
  const sql = state.storage.sql;
  for (const table of [
    'events',
    'user_sessions',
    'admin_sessions',
    'reservations',
    'auth_failures',
    'settings',
    'shared_infos',
    'admins',
    'devices',
    'users',
    'schema_migrations',
  ]) {
    sql.exec(`DROP TABLE ${table}`);
  }
  applyMigrations(state.storage, 0, [MIGRATIONS[0]]);
}

// 予約の状態の変化の記録を1行入れる
function insertStatusEvent(state, { at, reservationId, from, to, actorKind = 'user' }) {
  state.storage.sql.exec(
    `INSERT INTO events (at, actor_kind, kind, reservation_id, device_id, user_id, detail)
     VALUES (?, ?, 'reservation_status', ?, 1, 1, ?)`,
    at,
    actorKind,
    reservationId,
    JSON.stringify({ from, to }),
  );
}

describe('SCHEMA 版の適用（schema.md#migrations）', () => {
  test('SCHEMA 空の台帳から最新の版まで：すべての表と索引ができ、初期値の4行と全部の版（1 と 2）がある', async () => {
    await withLedger(async (_, state) => {
      expect(names(state, 'table')).toEqual(TABLES);
      expect(names(state, 'index')).toEqual(INDEXES);
      expect(rows(state, 'SELECT key, value, effective_at FROM settings ORDER BY id')).toEqual([
        { key: 'max_count', value: 3, effective_at: 0 },
        { key: 'grace_minutes', value: 15, effective_at: 0 },
        { key: 'max_length_minutes', value: 1440, effective_at: 0 },
        { key: 'released_days', value: 7, effective_at: 0 },
      ]);
      expect(rows(state, 'SELECT version FROM schema_migrations ORDER BY version').map((r) => r.version)).toEqual([1, 2]);
      expect(columns(state, 'users').at(-1)).toBe('intro');
      expect(columns(state, 'reservations').at(-1)).toBe('released_at');
    });
  });

  test('SCHEMA 1つ前の版から最新の版まで：版 1 の行が残ったまま版 2 だけが適用され、解かれた予約の released_at が記録から埋まる（VIW-6）', async () => {
    await withLedger(async (_, state) => {
      resetToVersion1(state);
      expect(columns(state, 'reservations')).not.toContain('released_at');
      seedDeviceAndUser(state);
      state.storage.sql.exec("INSERT INTO users (role, student_id, name, cohort, created_at) VALUES ('teacher', 't1', '鈴木', NULL, 0)");
      const span = { startAt: T10, endAt: T10 + 60 * MIN };
      const reserved = insertReservation(state, { ...span, status: 'reserved' });
      const inUse = insertReservation(state, { ...span, status: 'in_use' });
      insertStatusEvent(state, { at: T10 + 5_000, reservationId: inUse, from: 'reserved', to: 'in_use' });
      // 操作による変化は秒を含む時刻、自動の変化はルール上の時刻（分の倍数）
      const expected = new Map();
      const terminal = [
        ['cancelled', T10 - 30 * MIN + 12_345, 'user', 'reserved'],
        ['no_show', T10 + 15 * MIN, 'auto', 'reserved'],
        ['finished', T10 + 60 * MIN, 'auto', 'in_use'],
        ['finished', T10 + 40 * MIN + 4_321, 'user', 'in_use'],
        ['admin_cancelled', T10 - 10 * MIN + 678, 'admin', 'reserved'],
        ['admin_finished', T10 + 20 * MIN + 999, 'admin', 'in_use'],
      ];
      for (const [status, at, actorKind, from] of terminal) {
        const id = insertReservation(state, { ...span, status });
        // 利用開始の記録（to が in_use）は今の状態と違うので、埋める値に使われない
        if (from === 'in_use') insertStatusEvent(state, { at: T10 + 1_000, reservationId: id, from: 'reserved', to: 'in_use' });
        insertStatusEvent(state, { at, reservationId: id, from, to: status, actorKind });
        expected.set(id, at);
      }
      // 記録の行がない終わりの状態の予約
      const noEvent = insertReservation(state, { ...span, status: 'cancelled' });
      const before = {
        users: rows(state, 'SELECT * FROM users ORDER BY id'),
        devices: rows(state, 'SELECT * FROM devices ORDER BY id'),
        reservations: rows(state, 'SELECT * FROM reservations ORDER BY id'),
        events: rows(state, 'SELECT * FROM events ORDER BY id'),
      };

      applyMigrations(state.storage, T10 + 99, MIGRATIONS);

      expect(rows(state, 'SELECT * FROM users ORDER BY id')).toEqual(before.users.map((u) => ({ ...u, intro: null })));
      expect(rows(state, 'SELECT * FROM devices ORDER BY id')).toEqual(before.devices);
      expect(rows(state, 'SELECT * FROM events ORDER BY id')).toEqual(before.events);
      const after = rows(state, 'SELECT * FROM reservations ORDER BY id');
      expect(after.map(({ released_at: _released, ...rest }) => rest)).toEqual(before.reservations);
      const releasedAt = new Map(after.map((r) => [r.id, r.released_at]));
      expect(releasedAt.get(reserved)).toBeNull();
      expect(releasedAt.get(inUse)).toBeNull();
      for (const [id, at] of expected) expect(releasedAt.get(id)).toBe(at);
      expect(releasedAt.get(noEvent)).toBeNull();

      expect(rows(state, "SELECT value, effective_at FROM settings WHERE key = 'released_days'")).toEqual([
        { value: 7, effective_at: 0 },
      ]);
      expect(rows(state, 'SELECT COUNT(*) AS n FROM settings')[0].n).toBe(4);
      expect(rows(state, 'SELECT version, applied_at FROM schema_migrations ORDER BY version')).toEqual([
        { version: 1, applied_at: 0 },
        { version: 2, applied_at: T10 + 99 },
      ]);
      expect(names(state, 'index')).toEqual(INDEXES);
    });
  });

  test('SCHEMA 版 2 の取り消し：版 2 の SQL の途中で例外が起きると、列も索引も行も足されず、schema_migrations に版 2 がない', async () => {
    await withLedger(async (_, state) => {
      resetToVersion1(state);
      seedDeviceAndUser(state);
      const cancelled = insertReservation(state, { startAt: T10, endAt: T10 + 60 * MIN, status: 'cancelled' });
      insertStatusEvent(state, { at: T10 - MIN, reservationId: cancelled, from: 'reserved', to: 'cancelled' });
      const v2 = MIGRATIONS[1];
      // 列を足して埋めた後、索引と初期データの前に例外が起きる版
      const broken = { version: 2, statements: [...v2.statements.slice(0, 3), 'THIS IS NOT SQL', ...v2.statements.slice(3)] };

      expect(() => applyMigrations(state.storage, T10, [MIGRATIONS[0], broken])).toThrow();

      expect(columns(state, 'users')).not.toContain('intro');
      expect(columns(state, 'reservations')).not.toContain('released_at');
      expect(names(state, 'index')).not.toContain('reservations_user_released');
      expect(rows(state, 'SELECT COUNT(*) AS n FROM settings')[0].n).toBe(3);
      expect(rows(state, 'SELECT version FROM schema_migrations').map((r) => r.version)).toEqual([1]);
    });
  });

  test('SCHEMA 2回目の起動：何も適用せず、行が増えない', async () => {
    await withLedger(async (_, state) => {
      const before = countAll(state);
      const applied = rows(state, 'SELECT * FROM schema_migrations');
      applyMigrations(state.storage, T10);
      expect(countAll(state)).toEqual(before);
      expect(rows(state, 'SELECT * FROM schema_migrations')).toEqual(applied);
    });
  });

  test('SCHEMA 最新の版の次の版を足すと、前の版の表と行が残ったまま、足りない版だけが適用される', async () => {
    await withLedger(async (_, state) => {
      seedDeviceAndUser(state);
      const next = { version: MIGRATIONS.length + 1, statements: ['CREATE TABLE schema_test_extra (id INTEGER PRIMARY KEY) STRICT'] };

      applyMigrations(state.storage, T10, [...MIGRATIONS, next]);

      expect(names(state, 'table')).toContain('schema_test_extra');
      expect(rows(state, 'SELECT name FROM devices')).toEqual([{ name: '3Dプリンタ1' }]);
      expect(rows(state, 'SELECT COUNT(*) AS n FROM settings')[0].n).toBe(4);
      const versions = rows(state, 'SELECT version, applied_at FROM schema_migrations ORDER BY version');
      expect(versions.map((r) => r.version)).toEqual([...MIGRATIONS.map((m) => m.version), next.version]);
      expect(versions.at(-1).applied_at).toBe(T10);
    });
  });

  test('SCHEMA 途中で失敗した版は取り消され、例外はそのまま外に出る', async () => {
    await withLedger(async (_, state) => {
      const broken = {
        version: MIGRATIONS.length + 1,
        statements: ['CREATE TABLE schema_test_broken (id INTEGER PRIMARY KEY) STRICT', 'THIS IS NOT SQL'],
      };

      expect(() => applyMigrations(state.storage, T10, [...MIGRATIONS, broken])).toThrow();

      expect(names(state, 'table')).not.toContain('schema_test_broken');
      expect(rows(state, 'SELECT MAX(version) AS v FROM schema_migrations')[0].v).toBe(MIGRATIONS.length);
    });
  });
});

describe('SCHEMA 表の決まり（schema.md#conventions）', () => {
  test('SCHEMA 外部キー：存在しない機器・利用者の番号で予約を入れると断られる', async () => {
    await withLedger(async (_, state) => {
      expect(() => insertReservation(state, { deviceId: 99, userId: 99, startAt: T10, endAt: T10 + 60 * MIN, status: 'reserved' })).toThrow(
        /FOREIGN KEY/i,
      );
      expect(rows(state, 'SELECT COUNT(*) AS n FROM reservations')[0].n).toBe(0);
    });
  });

  test('SCHEMA STRICT：数値の列に文字列を入れると断られる', async () => {
    await withLedger(async (_, state) => {
      expect(() => state.storage.sql.exec("INSERT INTO settings (key, value, effective_at) VALUES ('max_count', 'three', 0)")).toThrow();
    });
  });

  test('SCHEMA 索引：自動の変化の反映で引く予約は reservations_status_start を使う', async () => {
    await withLedger(async (_, state) => {
      seedDeviceAndUser(state);
      const statuses = ['reserved', 'in_use', 'cancelled', 'no_show', 'finished'];
      for (let i = 0; i < 200; i++) {
        insertReservation(state, { startAt: T10 + i * 60 * MIN, endAt: T10 + (i * 60 + 30) * MIN, status: statuses[i % statuses.length] });
      }
      const plan = rows(state, `EXPLAIN QUERY PLAN ${SQL_TRANSITION_CANDIDATES}`, T10).map((r) => r.detail).join('\n');
      expect(plan).toContain('reservations_status_start');
    });
  });

  test('VIW-6 索引：確保を解かれた自分の予約は reservations_user_released を使う', async () => {
    await withLedger(async (_, state) => {
      seedDeviceAndUser(state);
      const sql = state.storage.sql;
      sql.exec("INSERT INTO users (role, student_id, name, cohort, created_at) VALUES ('teacher', 't1', '鈴木', NULL, 0)");
      const statuses = ['reserved', 'in_use', 'cancelled', 'no_show', 'finished'];
      for (let i = 0; i < 400; i++) {
        const startAt = T10 - i * 60 * MIN;
        const id = insertReservation(state, { userId: (i % 2) + 1, startAt, endAt: startAt + 30 * MIN, status: statuses[i % 5] });
        if (i % 5 >= 2) sql.exec('UPDATE reservations SET released_at = ? WHERE id = ?', startAt + 30 * MIN, id);
      }
      const plan = rows(state, `EXPLAIN QUERY PLAN ${SQL_MY_RELEASED}`, 1, T10 - 7 * 24 * 60 * MIN)
        .map((r) => r.detail)
        .join('\n');
      expect(plan).toContain('reservations_user_released');
    });
  });
});
