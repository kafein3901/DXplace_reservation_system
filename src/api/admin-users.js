// 利用者の自己紹介の管理（docs/design/detailed/process/users.md#list・docs/design/detailed/process/users.md#delete-intro。USR-11, LOG-4）
import { withAutoTransitions } from './auto.js';
import { adminEvent } from './event.js';
import { userData } from './me.js';
import { ok, respond } from './respond.js';
import { decideAdminIntroDelete, usersWithIntro } from '../rules/users.js';
import { insertEvent } from '../store/events.js';
import { findUserById, listUsers, updateUserIntro } from '../store/users.js';

// GET /api/admin/users（process/users.md#list）。自己紹介を持つ利用者を番号の順に。
// 管理者が消す相手を見分けるため、学籍番号を入れる
export function listUsersWithIntro(context) {
  const users = withAutoTransitions(context, (sql) => usersWithIntro(listUsers(sql)));
  return ok({ users: users.map(userData) });
}

// POST /api/admin/users/{id}/intro/delete（process/users.md#delete-intro）。もともと持たないときは成功にし、何も書かない。
// 名前・期生には触れない
export function deleteIntroByAdmin(context) {
  const { params, auth, now } = context;
  const result = withAutoTransitions(context, (sql) => {
    const user = findUserById(sql, params.id);
    const decided = decideAdminIntroDelete(user);
    if (!decided.ok) return decided;
    if (decided.action === 'delete') {
      updateUserIntro(sql, user.id, null);
      // 利用者による削除と同じ種類と形。actor_kind で区別する（tables.md#events）
      insertEvent(
        sql,
        adminEvent(now, auth.admin, {
          kind: 'user_intro_deleted',
          user_id: user.id,
          detail: { before: decided.before, after: null },
        }),
      );
    }
    return { ok: true, data: userData({ ...user, intro: null }) };
  });
  return respond(result);
}
