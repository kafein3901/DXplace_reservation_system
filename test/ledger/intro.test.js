// 自己紹介の保存・予約状況の自己紹介・利用者の自己紹介の管理（process/users.md#intro・cases/users.md#ledger-cases・process/availability.md#day・cases/reservations.md#ledger-cases・process/users.md）
import { describe, expect, test } from 'vitest';
import { COOKIE_ATTRIBUTES, MIN, T10, codeOf, insertReservation, req, rows, send, setup, withLedger } from './helpers.js';
import { STUDENT, TEACHER, at, dayReq, seed } from './reservation-helpers.js';

const INTRO_KINDS = "('user_intro_registered', 'user_intro_changed', 'user_intro_deleted')";

const introReq = (user, body, options = {}) => req('POST', '/api/me/intro', { body, user, ...options });
const loginReq = (user, body) => req('POST', '/api/me/login', { body, user });
const changeReq = (user, body) => req('POST', '/api/me/change', { body, user });
const registerReq = (user, body) => req('POST', '/api/me/register', { body, user });
const listReq = (admin, options = {}) => req('GET', '/api/admin/users', { admin, ...options });
const deleteReq = (admin, id, options = {}) =>
  req('POST', `/api/admin/users/${id}/intro/delete`, { body: {}, admin, ...options });

const users = (state) => rows(state, 'SELECT * FROM users ORDER BY id');
const introEvents = (state) => rows(state, `SELECT * FROM events WHERE kind IN ${INTRO_KINDS} ORDER BY id`);
const detailOf = (event) => JSON.parse(event.detail);
// 利用者の表と自己紹介の記録をまとめて写す（変わっていないことを確かめる）
const snapshot = (state) => JSON.stringify([users(state), introEvents(state)]);
const statuses = (state) => rows(state, 'SELECT status FROM reservations ORDER BY id').map((r) => r.status);

// 利用者 1（生徒 12345678 山田 12期）・利用者 2（教員 t-suzuki 鈴木）がいる台帳
async function prepare(ledger, state) {
  const { admin, user } = await setup(ledger);
  seed(state);
  return { admin, user };
}

const STUDENT_DATA = { id: 1, role: 'student', student_id: '12345678', name: '山田', cohort: 12 };

describe('USR-11 自己紹介の保存（POST /api/me/intro）', () => {
  test('USR-11 登録・変更・削除で users.intro が変わり、記録の種類と detail が前後の本文になり、応答の intro がそれぞれの値', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);

      const registered = await send(ledger, introReq(user, { ...STUDENT, intro: 'よろしく' }));
      expect(registered.status).toBe(200);
      expect(registered.body.data).toEqual({ ...STUDENT_DATA, intro: 'よろしく' });
      expect(users(state)[0].intro).toBe('よろしく');

      const changed = await send(ledger, introReq(user, { ...STUDENT, intro: 'こんにちは\nよろしく' }));
      expect(changed.body.data.intro).toBe('こんにちは\nよろしく');
      expect(users(state)[0].intro).toBe('こんにちは\nよろしく');

      const deleted = await send(ledger, introReq(user, { ...STUDENT, intro: '' }));
      expect(deleted.body.data).toEqual({ ...STUDENT_DATA, intro: null });
      expect(users(state)[0].intro).toBeNull();

      const events = introEvents(state);
      expect(events.map((e) => e.kind)).toEqual(['user_intro_registered', 'user_intro_changed', 'user_intro_deleted']);
      expect(events.map(detailOf)).toEqual([
        { before: null, after: 'よろしく' },
        { before: 'よろしく', after: 'こんにちは\nよろしく' },
        { before: 'こんにちは\nよろしく', after: null },
      ]);
    });
  });

  test('USR-11 空白と改行だけの本文でも削除になる', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      await send(ledger, introReq(user, { ...STUDENT, intro: 'よろしく' }));
      const result = await send(ledger, introReq(user, { ...STUDENT, intro: ' \r\n\u{3000}\n' }));
      expect(result.body.data.intro).toBeNull();
      expect(users(state)[0].intro).toBeNull();
      expect(introEvents(state).map((e) => e.kind)).toEqual(['user_intro_registered', 'user_intro_deleted']);
    });
  });

  test.each([
    ['同じ本文', 'a\nb'],
    ['前後に空白を足した本文', '  a\nb \n'],
    ['改行を CR LF にした本文', 'a\r\nb'],
  ])('USR-11 %s で保存すると、行も events も変わらず、応答はその行', async (_, intro) => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      await send(ledger, introReq(user, { ...STUDENT, intro: 'a\nb' }));
      const before = snapshot(state);
      const result = await send(ledger, introReq(user, { ...STUDENT, intro }));
      expect(result.status).toBe(200);
      expect(result.body.data).toEqual({ ...STUDENT_DATA, intro: 'a\nb' });
      expect(snapshot(state)).toBe(before);
    });
  });

  test('USR-11 持たない利用者が空を保存しても、行も events も変わらない', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      const before = snapshot(state);
      const result = await send(ledger, introReq(user, { ...STUDENT, intro: '  ' }));
      expect(result.status).toBe(200);
      expect(result.body.data).toEqual({ ...STUDENT_DATA, intro: null });
      expect(snapshot(state)).toBe(before);
    });
  });

  test('USR-11 a\\r\\nb は a\\nb で保存され、前後の空白・改行は除かれる', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      const result = await send(ledger, introReq(user, { ...STUDENT, intro: '\r\n  a\r\nb\u{3000}\n' }));
      expect(result.body.data.intro).toBe('a\nb');
      expect(users(state)[0].intro).toBe('a\nb');
      expect(detailOf(introEvents(state)[0])).toEqual({ before: null, after: 'a\nb' });
    });
  });

  test('USR-11 200文字（コードポイント）は成功', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      const intro = '\u{1F600}'.repeat(100) + 'あ'.repeat(100);
      const result = await send(ledger, introReq(user, { ...STUDENT, intro }));
      expect(result.status).toBe(200);
      expect(users(state)[0].intro).toBe(intro);
    });
  });

  test.each([
    ['201文字', 'あ'.repeat(201)],
    ['途中のタブ', 'a\tb'],
  ])('USR-11 %s は INPUT_INTRO（400）で、行も events も変わらず、自動の変化も反映されない', async (_, intro) => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      await send(ledger, introReq(user, { ...STUDENT, intro: 'よろしく' }));
      insertReservation(state, { startAt: T10 + 10 * MIN, endAt: T10 + 60 * MIN, status: 'reserved' });
      const before = snapshot(state);
      const result = await send(ledger, introReq(user, { ...STUDENT, intro }), { at: T10 + 30 * MIN });
      expect(result.status).toBe(400);
      expect(codeOf(result)).toBe('INPUT_INTRO');
      expect(snapshot(state)).toBe(before);
      expect(statuses(state)).toEqual(['reserved']);
    });
  });

  test.each([
    ['ない', undefined],
    ['数値', 1],
    ['null', null],
  ])('USR-11 intro が %s なら INPUT_BODY', async (_, intro) => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      const before = snapshot(state);
      const result = await send(ledger, introReq(user, { ...STUDENT, intro }));
      expect(result.status).toBe(400);
      expect(codeOf(result)).toBe('INPUT_BODY');
      expect(snapshot(state)).toBe(before);
    });
  });

  test('USR-11 登録していない組では NOT_FOUND_USER（404）で、行ができない', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      const before = snapshot(state);
      const result = await send(ledger, introReq(user, { role: 'student', student_id: '87654321', intro: 'よろしく' }));
      expect(result.status).toBe(404);
      expect(codeOf(result)).toBe('NOT_FOUND_USER');
      expect(snapshot(state)).toBe(before);
    });
  });

  test('USR-11 名前・期生を本文に入れても読まず、名前・期生は変わらない。全角の学籍番号でも同じ利用者を引く', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      const result = await send(
        ledger,
        introReq(user, { role: 'student', student_id: '１２３４５６７８', intro: 'よろしく', name: '鈴木', cohort: 13 }),
      );
      expect(result.body.data).toEqual({ ...STUDENT_DATA, intro: 'よろしく' });
      expect(users(state)[0]).toMatchObject({ name: '山田', cohort: 12, intro: 'よろしく' });
      expect(rows(state, "SELECT * FROM events WHERE kind = 'user_renamed'")).toHaveLength(0);
    });
  });

  test('USR-11 段 1 は role → student_id → intro の順に確かめる', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      const allWrong = { role: 'x', student_id: '1', intro: 'a\tb' };
      expect(codeOf(await send(ledger, introReq(user, allWrong)))).toBe('INPUT_ROLE');
      expect(codeOf(await send(ledger, introReq(user, { ...allWrong, role: 'student' })))).toBe('INPUT_STUDENT_ID');
      expect(codeOf(await send(ledger, introReq(user, { ...allWrong, ...STUDENT })))).toBe('INPUT_INTRO');
      expect(codeOf(await send(ledger, introReq(user, { ...STUDENT, student_id: '87654321', intro: 'a' })))).toBe(
        'NOT_FOUND_USER',
      );
    });
  });
});

describe('USR-8, USR-11 登録・ログイン・変更の応答の自己紹介', () => {
  test('USR-8, USR-11 ログイン・変更の応答の intro が保存してある本文。ログイン・変更の本文に intro を入れても読まない', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      const none = await send(ledger, loginReq(user, { ...STUDENT, intro: 'x' }));
      expect(none.body.data).toEqual({ ...STUDENT_DATA, intro: null });

      await send(ledger, introReq(user, { ...STUDENT, intro: 'よろしく' }));
      const before = snapshot(state);
      const login = await send(ledger, loginReq(user, { ...STUDENT, intro: 'x' }));
      expect(login.body.data).toEqual({ ...STUDENT_DATA, intro: 'よろしく' });
      const unchanged = await send(ledger, changeReq(user, { ...STUDENT, name: '山田', cohort: 12, intro: 'x' }));
      expect(unchanged.body.data).toEqual({ ...STUDENT_DATA, intro: 'よろしく' });
      expect(snapshot(state)).toBe(before);

      const renamed = await send(ledger, changeReq(user, { ...STUDENT, name: '山田花子', cohort: 12, intro: 'x' }));
      expect(renamed.body.data).toEqual({ ...STUDENT_DATA, name: '山田花子', intro: 'よろしく' });
      expect(users(state)[0].intro).toBe('よろしく');
    });
  });

  test('USR-3 登録の本文に intro を入れても読まず、users.intro は NULL で応答の intro は null', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      const result = await send(
        ledger,
        registerReq(user, { role: 'student', student_id: '87654321', name: '佐藤', cohort: 12, intro: 'よろしく' }),
      );
      expect(result.body.data.intro).toBeNull();
      expect(users(state)[2].intro).toBeNull();
      expect(introEvents(state)).toHaveLength(0);
    });
  });
});

describe('LOG-1 自己紹介の記録', () => {
  test('LOG-1 actor_kind は user、user_id は対象の利用者、at は秒を切り捨てていない時刻、detail に学籍番号がない', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      await send(ledger, introReq(user, { ...TEACHER, intro: 'よろしく' }), { at: T10 + 1234 });
      await send(ledger, introReq(user, { ...TEACHER, intro: 'こんにちは' }), { at: T10 + 5678 });
      await send(ledger, introReq(user, { ...TEACHER, intro: '' }), { at: T10 + 9012 });
      const events = introEvents(state);
      expect(events.map((e) => e.at)).toEqual([T10 + 1234, T10 + 5678, T10 + 9012]);
      for (const event of events) {
        expect(event).toMatchObject({
          actor_kind: 'user',
          user_id: 2,
          actor_admin_id: null,
          reservation_id: null,
          device_id: null,
          admin_id: null,
        });
        expect(event.detail).not.toContain('t-suzuki');
      }
    });
  });
});

describe('USR-2, ADM-3 自己紹介の保存の認証', () => {
  test('USR-2 Cookie がないと AUTH_REQUIRED。本文が壊れていて Cookie もないと AUTH_REQUIRED。Origin がないと AUTH_ORIGIN', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      const body = { ...STUDENT, intro: 'よろしく' };
      expect(codeOf(await send(ledger, introReq(undefined, body)))).toBe('AUTH_REQUIRED');
      expect(codeOf(await send(ledger, introReq(undefined, '{')))).toBe('AUTH_REQUIRED');
      expect(codeOf(await send(ledger, introReq(user, body, { origin: null })))).toBe('AUTH_ORIGIN');
      expect(users(state)[0].intro).toBeNull();
    });
  });

  test('USR-2 成功にも、INPUT_*・NOT_FOUND_USER で断る応答にも、受け取った値と同じ Set-Cookie が付く', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      const expected = `__Host-dxp_user=${user}; ${COOKIE_ATTRIBUTES}`;
      const cases = [
        [{ ...STUDENT, intro: 'よろしく' }, null],
        ['{', 'INPUT_BODY'],
        [{ ...STUDENT, intro: 1 }, 'INPUT_BODY'],
        [{ ...STUDENT, intro: 'a\tb' }, 'INPUT_INTRO'],
        [{ role: 'student', student_id: '87654321', intro: 'a' }, 'NOT_FOUND_USER'],
      ];
      for (const [body, code] of cases) {
        const result = await send(ledger, introReq(user, body));
        expect(codeOf(result) ?? null).toBe(code);
        expect(result.setCookie).toBe(expected);
      }
    });
  });

  test('ADM-3 前の版で始めた証明では AUTH_REVOKED で、Set-Cookie が付かず、表が変わらない', async () => {
    await withLedger(async (ledger, state) => {
      const { admin, user } = await prepare(ledger, state);
      const before = snapshot(state);
      await send(ledger, req('POST', '/api/admin/shared-info', { body: {}, admin }));
      const result = await send(ledger, introReq(user, { ...STUDENT, intro: 'よろしく' }));
      expect(codeOf(result)).toBe('AUTH_REVOKED');
      expect(result.setCookie).toBeNull();
      expect(snapshot(state)).toBe(before);
    });
  });
});

describe('RSV-23 同時の自己紹介の保存', () => {
  test('RSV-23 同じ利用者の自己紹介を違う本文で2つ同時に保存すると、残る本文は後に処理された要求の値で、記録は2行', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      const results = await Promise.all([
        send(ledger, introReq(user, { ...STUDENT, intro: '一つ目' })),
        send(ledger, introReq(user, { ...STUDENT, intro: '二つ目' })),
      ]);
      expect(results.map((r) => r.status)).toEqual([200, 200]);
      const [first, second] = introEvents(state).map(detailOf);
      expect(introEvents(state).map((e) => e.kind)).toEqual(['user_intro_registered', 'user_intro_changed']);
      expect(first.before).toBeNull();
      expect(second.before).toBe(first.after);
      expect(users(state)[0].intro).toBe(second.after);
      expect(new Set([first.after, second.after])).toEqual(new Set(['一つ目', '二つ目']));
    });
  });
});

describe('RSV-21 自己紹介の保存と自動の変化', () => {
  const AT = T10 + 30 * MIN;
  const addDue = (state) => insertReservation(state, { startAt: T10 + 10 * MIN, endAt: T10 + 60 * MIN, status: 'reserved' });

  test.each([
    ['register', { ...STUDENT, intro: 'よろしく' }],
    ['unchanged', { ...STUDENT, intro: '' }],
  ])('RSV-21 自己紹介の保存（%s）が成功すると無断不使用になる', async (_, body) => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      addDue(state);
      expect((await send(ledger, introReq(user, body), { at: AT })).status).toBe(200);
      expect(statuses(state)).toEqual(['no_show']);
    });
  });

  test('RSV-21 NOT_FOUND_USER で断ったときも無断不使用になる', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      addDue(state);
      const result = await send(ledger, introReq(user, { role: 'student', student_id: '87654321', intro: 'a' }), { at: AT });
      expect(codeOf(result)).toBe('NOT_FOUND_USER');
      expect(statuses(state)).toEqual(['no_show']);
    });
  });
});

describe('VIW-2, USR-11 予約状況の自己紹介', () => {
  test('VIW-2, USR-11 intro はその利用者の現在の自己紹介（改行は LF）で、持たない利用者は null。学籍番号は入らない', async () => {
    await withLedger(async (ledger, state) => {
      const { user } = await prepare(ledger, state);
      insertReservation(state, { userId: 1, startAt: at(15), endAt: at(16), status: 'reserved' });
      insertReservation(state, { userId: 2, startAt: at(16), endAt: at(17), status: 'reserved' });
      insertReservation(state, { userId: 1, startAt: at(17), endAt: at(18), status: 'reserved' });
      await send(ledger, introReq(user, { ...STUDENT, intro: '3Dプリンタを\r\nよく使います' }));

      const result = await send(ledger, dayReq(user));
      expect(result.body.data.slots.map((s) => [s.user_id, s.intro])).toEqual([
        [1, '3Dプリンタを\nよく使います'],
        [2, null],
        [1, '3Dプリンタを\nよく使います'],
      ]);
      expect(result.text).not.toContain('12345678');
      expect(result.text).not.toContain('t-suzuki');
      expect(result.text).not.toContain('student_id');
    });
  });

  test('VIW-2, USR-11 利用者が削除した後と、管理者が消した後は null', async () => {
    await withLedger(async (ledger, state) => {
      const { admin, user } = await prepare(ledger, state);
      insertReservation(state, { userId: 1, startAt: at(15), endAt: at(16), status: 'reserved' });
      insertReservation(state, { userId: 2, startAt: at(16), endAt: at(17), status: 'reserved' });
      await send(ledger, introReq(user, { ...STUDENT, intro: '生徒です' }));
      await send(ledger, introReq(user, { ...TEACHER, intro: '教員です' }));
      const intros = async () => (await send(ledger, dayReq(user))).body.data.slots.map((s) => s.intro);
      expect(await intros()).toEqual(['生徒です', '教員です']);

      await send(ledger, introReq(user, { ...STUDENT, intro: '' }));
      expect(await intros()).toEqual([null, '教員です']);
      expect((await send(ledger, deleteReq(admin, 2))).status).toBe(200);
      expect(await intros()).toEqual([null, null]);
    });
  });
});

describe('USR-11 自己紹介を持つ利用者の一覧（GET /api/admin/users）', () => {
  test('USR-11 持つ利用者だけを番号の順に返し、1つの項目は id・role・student_id・name・cohort・intro だけ', async () => {
    await withLedger(async (ledger, state) => {
      const { admin, user } = await prepare(ledger, state);
      await send(ledger, registerReq(user, { role: 'student', student_id: '００００１１１１', name: '佐藤', cohort: 13 }));
      await send(ledger, introReq(user, { role: 'student', student_id: '00001111', intro: '佐藤です' }));
      await send(ledger, introReq(user, { ...TEACHER, intro: '鈴木です\n教員' }));

      const result = await send(ledger, listReq(admin));
      expect(result.status).toBe(200);
      expect(result.setCookie).toMatch(/^__Host-dxp_admin=/);
      expect(result.body.data).toEqual({
        users: [
          { id: 2, role: 'teacher', student_id: 't-suzuki', name: '鈴木', cohort: null, intro: '鈴木です\n教員' },
          { id: 3, role: 'student', student_id: '00001111', name: '佐藤', cohort: 13, intro: '佐藤です' },
        ],
      });
    });
  });

  test('USR-11 名前・自己紹介は現在の値。だれも持たなければ users は空の配列', async () => {
    await withLedger(async (ledger, state) => {
      const { admin, user } = await prepare(ledger, state);
      expect((await send(ledger, listReq(admin))).body.data).toEqual({ users: [] });

      await send(ledger, introReq(user, { ...STUDENT, intro: '前の本文' }));
      await send(ledger, introReq(user, { ...STUDENT, intro: '新しい本文' }));
      await send(ledger, changeReq(user, { ...STUDENT, name: '山田花子', cohort: 12 }));
      expect((await send(ledger, listReq(admin))).body.data.users).toEqual([
        { ...STUDENT_DATA, name: '山田花子', intro: '新しい本文' },
      ]);
    });
  });
});

describe('USR-11, LOG-4 管理者による自己紹介の削除（POST /api/admin/users/{id}/intro/delete）', () => {
  test('USR-11, LOG-4 削除すると intro が NULL になり、user_intro_deleted が管理者の操作として1行でき、名前・期生は変わらない', async () => {
    await withLedger(async (ledger, state) => {
      const { admin, user } = await prepare(ledger, state);
      await send(ledger, introReq(user, { ...STUDENT, intro: 'よろしく\nお願いします' }));
      const result = await send(ledger, deleteReq(admin, 1), { at: T10 + 4321 });
      expect(result.status).toBe(200);
      expect(result.setCookie).toMatch(/^__Host-dxp_admin=/);
      expect(result.body.data).toEqual({ ...STUDENT_DATA, intro: null });
      expect(users(state)[0]).toMatchObject({ name: '山田', cohort: 12, intro: null });

      const deleted = introEvents(state).filter((e) => e.kind === 'user_intro_deleted');
      expect(deleted).toHaveLength(1);
      const adminId = rows(state, "SELECT id FROM admins WHERE login_id = 'tanaka'")[0].id;
      expect(deleted[0]).toMatchObject({
        at: T10 + 4321,
        actor_kind: 'admin',
        actor_admin_id: adminId,
        user_id: 1,
        reservation_id: null,
        device_id: null,
        admin_id: null,
      });
      expect(detailOf(deleted[0])).toEqual({ before: 'よろしく\nお願いします', after: null });
    });
  });

  test('USR-11 削除した後、一覧に出ず、ログインの応答の intro が null', async () => {
    await withLedger(async (ledger, state) => {
      const { admin, user } = await prepare(ledger, state);
      await send(ledger, introReq(user, { ...STUDENT, intro: 'よろしく' }));
      await send(ledger, deleteReq(admin, 1));
      expect((await send(ledger, listReq(admin))).body.data.users).toEqual([]);
      expect((await send(ledger, loginReq(user, STUDENT))).body.data.intro).toBeNull();
    });
  });

  test('USR-11 持たない利用者の削除は成功し、表が変わらない。2回続けて削除すると2回目も成功して記録は1行', async () => {
    await withLedger(async (ledger, state) => {
      const { admin, user } = await prepare(ledger, state);
      const before = snapshot(state);
      const none = await send(ledger, deleteReq(admin, 2));
      expect(none.status).toBe(200);
      expect(none.body.data).toEqual({ id: 2, role: 'teacher', student_id: 't-suzuki', name: '鈴木', cohort: null, intro: null });
      expect(snapshot(state)).toBe(before);

      await send(ledger, introReq(user, { ...STUDENT, intro: 'よろしく' }));
      expect((await send(ledger, deleteReq(admin, 1))).status).toBe(200);
      expect((await send(ledger, deleteReq(admin, 1))).status).toBe(200);
      expect(introEvents(state).filter((e) => e.kind === 'user_intro_deleted')).toHaveLength(1);
    });
  });

  test('USR-11 ない番号は NOT_FOUND_USER（404）。{id} が 0・01・abc なら NOT_FOUND_API', async () => {
    await withLedger(async (ledger, state) => {
      const { admin } = await prepare(ledger, state);
      const result = await send(ledger, deleteReq(admin, 99));
      expect(result.status).toBe(404);
      expect(codeOf(result)).toBe('NOT_FOUND_USER');
      for (const id of ['0', '01', 'abc']) {
        expect(codeOf(await send(ledger, deleteReq(admin, id)))).toBe('NOT_FOUND_API');
      }
    });
  });

  test('API 削除で Origin がないと AUTH_ORIGIN、本文が壊れていると INPUT_BODY。一覧（GET）は Origin を確かめない', async () => {
    await withLedger(async (ledger, state) => {
      const { admin, user } = await prepare(ledger, state);
      await send(ledger, introReq(user, { ...STUDENT, intro: 'よろしく' }));
      expect(codeOf(await send(ledger, deleteReq(admin, 1, { origin: null })))).toBe('AUTH_ORIGIN');
      const broken = req('POST', '/api/admin/users/1/intro/delete', { body: '{', admin });
      expect(codeOf(await send(ledger, broken))).toBe('INPUT_BODY');
      expect(users(state)[0].intro).toBe('よろしく');
      expect((await send(ledger, listReq(admin, { origin: null }))).status).toBe(200);
    });
  });
});

describe('ADM-1 利用者の自己紹介の管理の認証', () => {
  test('ADM-1 一覧・削除とも、利用者の Cookie だけでは AUTH_REQUIRED。管理者の証明を解いた後は AUTH_REVOKED', async () => {
    await withLedger(async (ledger, state) => {
      const { admin, user } = await prepare(ledger, state);
      const asUser = (path, method) => req(method, path, { body: method === 'POST' ? {} : undefined, user });
      expect(codeOf(await send(ledger, asUser('/api/admin/users', 'GET')))).toBe('AUTH_REQUIRED');
      expect(codeOf(await send(ledger, asUser('/api/admin/users/1/intro/delete', 'POST')))).toBe('AUTH_REQUIRED');

      expect((await send(ledger, req('POST', '/api/admin/logout', { body: {}, admin }))).status).toBe(200);
      expect(codeOf(await send(ledger, listReq(admin)))).toBe('AUTH_REVOKED');
      expect(codeOf(await send(ledger, deleteReq(admin, 1)))).toBe('AUTH_REVOKED');
    });
  });
});

describe('RSV-23 同時の管理者による自己紹介の削除', () => {
  test('RSV-23 同じ利用者への削除を2つ同時に送ると、両方とも成功し、記録は1行', async () => {
    await withLedger(async (ledger, state) => {
      const { admin, user } = await prepare(ledger, state);
      await send(ledger, introReq(user, { ...STUDENT, intro: 'よろしく' }));
      const results = await Promise.all([send(ledger, deleteReq(admin, 1)), send(ledger, deleteReq(admin, 1))]);
      expect(results.map((r) => r.status)).toEqual([200, 200]);
      expect(introEvents(state).filter((e) => e.kind === 'user_intro_deleted')).toHaveLength(1);
    });
  });
});

describe('RSV-21 利用者の自己紹介の管理と自動の変化', () => {
  const AT = T10 + 30 * MIN;

  test.each([
    ['一覧', (admin) => listReq(admin), 200],
    ['削除（unchanged）', (admin) => deleteReq(admin, 1), 200],
    ['削除（NOT_FOUND_USER）', (admin) => deleteReq(admin, 99), 404],
  ])('RSV-21 %s で、反映した自動の変化が残る', async (_, makeReq, status) => {
    await withLedger(async (ledger, state) => {
      const { admin } = await prepare(ledger, state);
      insertReservation(state, { startAt: T10 + 10 * MIN, endAt: T10 + 60 * MIN, status: 'reserved' });
      expect((await send(ledger, makeReq(admin), { at: AT })).status).toBe(status);
      expect(statuses(state)).toEqual(['no_show']);
    });
  });
});
