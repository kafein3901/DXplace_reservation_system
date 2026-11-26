// 利用者の自己紹介の管理（docs/design/detailed/api.md 8.49・8.50。USR-11, LOG-4）
// 共2・共3・共4（本文を読めたか）は ledger.js が確かめ、期限の延長も ledger.js が付ける（api.md 8.5）。
// 共3 から書き込みの終わりまで await がないので、ほぼ同時の要求も1つずつ処理される（RSV-23）
import { adminEvent } from './admin-event.js';
import { applyAutoTransitions } from './auto.js';
import { ok, refuse } from './respond.js';
import { decideAdminIntroDelete, usersWithIntro } from '../rules/users.js';
import { insertEvent } from '../store/events.js';
import { findUserById, listUsers, updateUserIntro } from '../store/users.js';

// 一覧と削除の応答の1つ。管理者が消す相手を見分けるため、学籍番号を入れる（api.md 8.49）
function userData(user) {
  return {
    id: user.id,
    role: user.role,
    student_id: user.student_id,
    name: user.name,
    cohort: user.cohort,
    intro: user.intro,
  };
}

// GET /api/admin/users（api.md 8.49）。自己紹介を持つ利用者を番号の順に
export function listUsersWithIntro({ storage, nowMin }) {
  const sql = storage.sql;
  const users = storage.transactionSync(() => {
    applyAutoTransitions(sql, nowMin);
    return usersWithIntro(listUsers(sql));
  });
  return ok({ users: users.map(userData) });
}

// POST /api/admin/users/{id}/intro/delete（api.md 8.50）。もともと持たないときは成功にし、何も書かない。
// 名前・期生には触れない
export function deleteIntroByAdmin({ storage, params, auth, now, nowMin }) {
  const sql = storage.sql;
  // 段 2 で断っても、反映した自動の変化は残す（戻り値で断るので取り消されない）
  const result = storage.transactionSync(() => {
    applyAutoTransitions(sql, nowMin);
    const user = findUserById(sql, params.id);
    const decided = decideAdminIntroDelete(user);
    if (!decided.ok) return { code: decided.code };
    if (decided.action === 'delete') {
      updateUserIntro(sql, user.id, null);
      // 利用者による削除と同じ種類と形。actor_kind で区別する（schema.md 2.9）
      insertEvent(
        sql,
        adminEvent(now, auth, {
          kind: 'user_intro_deleted',
          user_id: user.id,
          detail: { before: decided.before, after: null },
        }),
      );
    }
    return { user: { ...user, intro: null } };
  });
  if (result.code !== undefined) return refuse(result.code);
  return ok(userData(result.user));
}
