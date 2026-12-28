// 利用者の表（docs/design/detailed/tables.md#users。USR-3〜USR-7, USR-11）
// 行は消さない。名前・期生・自己紹介を置き換えるときは上書きし、前の値は出来事の記録に残す（USR-7, USR-11, LOG-1）
import { findOne } from './query.js';

const COLUMNS = 'id, role, student_id, name, cohort, intro, created_at';

// 識別の組（生徒か教員か、そろえた学籍番号）で引く。なければ null。
// 利用者の入力（process/users.md#endpoints）と、利用者の操作の API（process/users.md#acting-user）で使う
export function findUserByIdentity(sql, role, studentId) {
  return findOne(sql, `SELECT ${COLUMNS} FROM users WHERE role = ? AND student_id = ?`, role, studentId);
}

// 内部の番号で引く。なければ null。管理者による自己紹介の削除（process/users.md#delete-intro）で使う
export function findUserById(sql, id) {
  return findOne(sql, `SELECT ${COLUMNS} FROM users WHERE id = ?`, id);
}

// 全件を番号の順に。自己紹介を持つ利用者の一覧（process/users.md#list）で使い、選ぶのは rules（process/users.md#intro-rules）
export function listUsers(sql) {
  return sql.exec(`SELECT ${COLUMNS} FROM users ORDER BY id`).toArray();
}

// 1行足し、足した行を返す。足した利用者は自己紹介を持たない（intro は NULL）
export function insertUser(sql, { role, studentId, name, cohort, createdAt }) {
  return sql
    .exec(
      `INSERT INTO users (role, student_id, name, cohort, created_at) VALUES (?, ?, ?, ?, ?) RETURNING ${COLUMNS}`,
      role,
      studentId,
      name,
      cohort,
      createdAt,
    )
    .one();
}

// 名前と期生を上書きする
export function updateUserProfile(sql, id, { name, cohort }) {
  sql.exec('UPDATE users SET name = ?, cohort = ? WHERE id = ?', name, cohort, id);
}

// 自己紹介を上書きする。intro は validateIntro を通った本文か、削除なら null（tables.md#users。空の文字列は入れない）
export function updateUserIntro(sql, id, intro) {
  sql.exec('UPDATE users SET intro = ? WHERE id = ?', intro, id);
}
