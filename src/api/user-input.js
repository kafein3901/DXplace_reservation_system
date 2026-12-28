// 識別の組を受け取る利用者の API に共通の流れ（docs/design/detailed/process/users.md#common・docs/design/detailed/process/users.md#acting-user。USR-3, USR-4）
import { withAutoTransitions } from './auto.js';
import { refuse, respond } from './respond.js';
import { hasStringFields } from '../lib/body.js';
import { validateRole, validateStudentId } from '../lib/validate.js';
import { findUserByIdentity } from '../store/users.js';

// 共4 → 段 1 → 自動の変化の反映 → 利用者を引く → decide の順に進める。
//   fields：role・student_id のほかに、文字列であることを確かめる項目（共4）
//   accepts：文字列でない項目を共4 で確かめる関数。省略できる
//   validate(body, role)：識別の組の後に確かめる段 1。{ ok: true, …そろえた値 } か断る結果を返す。省略できる
//   decide(sql, user, input)：段 2 以降の判定と書き込み。user は利用者の行（いなければ null）、
//     input は { role, studentId } に validate の値を足したもの。{ ok: true, data } か断る結果を返す
// 段 1 までで断るときは何も書かず、自動の変化も反映しない
export function handleUserInput(context, { fields = [], accepts = () => true, validate = () => ({ ok: true }), decide }) {
  const { body } = context;
  if (!hasStringFields(body, ['role', 'student_id', ...fields]) || !accepts(body)) return refuse('INPUT_BODY');

  const role = validateRole(body.role);
  if (!role.ok) return refuse(role.code);
  const studentId = validateStudentId(role.value, body.student_id);
  if (!studentId.ok) return refuse(studentId.code);
  const rest = validate(body, role.value);
  if (!rest.ok) return refuse(rest.code);

  const input = { ...rest, role: role.value, studentId: studentId.value };
  return respond(
    withAutoTransitions(context, (sql) => decide(sql, findUserByIdentity(sql, input.role, input.studentId), input)),
  );
}
