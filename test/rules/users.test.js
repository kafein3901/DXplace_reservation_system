// 登録・ログイン・名前と期生の変更・自己紹介（process/users.md#register-login-change・process/users.md#intro-rules）
import { describe, expect, test } from 'vitest';
import {
  checkUserLogin,
  checkUserRegister,
  decideAdminIntroDelete,
  decideIntroChange,
  decideUserChange,
  usersWithIntro,
} from '../../src/rules/users.js';

const student = { id: 1, role: 'student', student_id: '12345678', name: '山田', cohort: 12 };
const teacher = { id: 2, role: 'teacher', student_id: 'tanaka.t', name: '田中', cohort: null };

describe('USR-3 登録（checkUserRegister）', () => {
  test('USR-3 行がなければ受け付ける', () => {
    expect(checkUserRegister(null)).toEqual({ ok: true });
  });

  test('USR-3 行があれば RULE_USER_DUPLICATE', () => {
    expect(checkUserRegister(student)).toEqual({ ok: false, code: 'RULE_USER_DUPLICATE' });
  });
});

describe('USR-3 ログイン（checkUserLogin）', () => {
  test('USR-3 行があれば受け付ける', () => {
    expect(checkUserLogin(student)).toEqual({ ok: true });
  });

  test('USR-3 行がなければ NOT_FOUND_USER', () => {
    expect(checkUserLogin(null)).toEqual({ ok: false, code: 'NOT_FOUND_USER' });
  });
});

describe('USR-7 名前・期生の変更（decideUserChange）', () => {
  test('USR-7 行がなければ NOT_FOUND_USER', () => {
    expect(decideUserChange(null, { name: '山田', cohort: 12 })).toEqual({ ok: false, code: 'NOT_FOUND_USER' });
  });

  test('USR-7 名前も期生も同じなら unchanged（教員は名前だけで決まる）', () => {
    expect(decideUserChange(student, { name: '山田', cohort: 12 })).toEqual({ ok: true, action: 'unchanged' });
    expect(decideUserChange(teacher, { name: '田中', cohort: null })).toEqual({ ok: true, action: 'unchanged' });
  });

  test.each([
    ['名前だけ違う', { name: '山田花子', cohort: 12 }],
    ['期生だけ違う', { name: '山田', cohort: 13 }],
    ['大文字と小文字の違い', { name: 'yamada', cohort: 12 }, { ...student, name: 'Yamada' }],
    ['全角と半角の違い', { name: 'ＹＡＭＡＤＡ', cohort: 12 }, { ...student, name: 'YAMADA' }],
  ])('USR-7 %s なら rename', (_, input, existing = student) => {
    expect(decideUserChange(existing, input)).toEqual({ ok: true, action: 'rename' });
  });
});

describe('USR-11 自己紹介の保存（decideIntroChange）', () => {
  const withIntro = { ...student, intro: 'よろしく' };
  const withoutIntro = { ...student, intro: null };

  test.each([
    ['持たないのに空', withoutIntro, null, 'unchanged', null],
    ['持たない利用者が本文を保存', withoutIntro, 'よろしく', 'register', null],
    ['同じ本文', withIntro, 'よろしく', 'unchanged', 'よろしく'],
    ['違う本文', withIntro, 'こんにちは', 'change', 'よろしく'],
    ['持つ利用者が空を保存', withIntro, null, 'delete', 'よろしく'],
    ['全角と半角の違い', { ...student, intro: 'ABC' }, 'ＡＢＣ', 'change', 'ABC'],
  ])('USR-11 %s なら %s', (_, existing, intro, action, before) => {
    expect(decideIntroChange(existing, intro)).toEqual({ ok: true, action, before });
  });

  test.each([
    ['本文', 'よろしく'],
    ['空（null）', null],
  ])('USR-11 行がなければ、intro が %s でも NOT_FOUND_USER', (_, intro) => {
    expect(decideIntroChange(null, intro)).toEqual({ ok: false, code: 'NOT_FOUND_USER' });
  });
});

describe('USR-11 管理者による自己紹介の削除（decideAdminIntroDelete）', () => {
  test('USR-11 持つ利用者は delete で、before が本文', () => {
    expect(decideAdminIntroDelete({ ...student, intro: 'よろしく' })).toEqual({
      ok: true,
      action: 'delete',
      before: 'よろしく',
    });
  });

  test('USR-11 持たない利用者は unchanged（断らない）', () => {
    expect(decideAdminIntroDelete({ ...student, intro: null })).toEqual({ ok: true, action: 'unchanged', before: null });
  });

  test('USR-11 行がなければ NOT_FOUND_USER', () => {
    expect(decideAdminIntroDelete(null)).toEqual({ ok: false, code: 'NOT_FOUND_USER' });
  });
});

describe('USR-11 自己紹介を持つ利用者の一覧（usersWithIntro）', () => {
  test('USR-11 持つ利用者だけを番号の順に返す。番号の順でない引数でも並べ直し、引数は変えない', () => {
    const a = { ...student, id: 3, intro: 'c' };
    const b = { ...teacher, id: 1, intro: 'a' };
    const c = { ...student, id: 2, intro: null };
    const input = [a, c, b];
    expect(usersWithIntro(input)).toEqual([b, a]);
    expect(input).toEqual([a, c, b]);
  });

  test('USR-11 だれも持たなければ空の配列', () => {
    expect(usersWithIntro([{ ...student, intro: null }])).toEqual([]);
    expect(usersWithIntro([])).toEqual([]);
  });
});
