// 予約の表（docs/design/detailed/tables.md#reservations・docs/design/detailed/tables.md#indexes）
import { findOne } from './query.js';

const COLUMNS = 'id, device_id, user_id, start_at, end_at, status, cause, walk_in, created_at';

// 自動の変化の反映で引く予約：予約済・利用中のうち、開始時刻が nowMin 以下のもの（process/rules.md#reservations-from-store）。
// reservations_status_start が使われる形で書く。テストで EXPLAIN QUERY PLAN を見るため書き出す
export const SQL_TRANSITION_CANDIDATES = `
  SELECT ${COLUMNS}
  FROM reservations
  WHERE status IN ('reserved', 'in_use') AND start_at <= ?`;

export function findTransitionCandidates(sql, nowMin) {
  return sql.exec(SQL_TRANSITION_CANDIDATES, nowMin).toArray();
}

// 確保を解く状態（no_show・finished・cancelled）に移し、同じ UPDATE で確保を解かれた時刻を書く（tables.md#reservations）。
// 時刻・原因・予約なしの利用かは変えない。自動の変化（process/ledger.md#auto-transition-writes の 3）と取消（process/my-reservations.md#cancel）で使う
export function updateReservationStatus(sql, id, status, releasedAt) {
  sql.exec('UPDATE reservations SET status = ?, released_at = ? WHERE id = ?', status, releasedAt, id);
}

// その機器の予約済・利用中の予約の全件（reservations_device_status が使われる形）。機器の削除（MNG-2）と確保の重なり（RSV-3）で使う
export function findActiveReservationsByDevice(sql, deviceId) {
  return sql
    .exec(`SELECT ${COLUMNS} FROM reservations WHERE device_id = ? AND status IN ('reserved', 'in_use') ORDER BY id`, deviceId)
    .toArray();
}

// 管理者による取消。状態・原因・確保を解かれた時刻を書き、予約の時刻は変えない（process/devices.md#delete・process/admin-reservations.md#cancel、tables.md#reservations）
export function updateReservationAdminCancelled(sql, id, cause, releasedAt) {
  sql.exec(
    "UPDATE reservations SET status = 'admin_cancelled', cause = ?, released_at = ? WHERE id = ?",
    cause,
    releasedAt,
    id,
  );
}

// 予約状況で引く予約（process/availability.md#day）：その機器の、終了が dayStart 以降で開始が dayEnd より前のもの。状態では絞らない。
// end_at >= dayStart は長さ0の利用を開始時刻を含む日に出すため（process/availability.md#day-rules）。正確な絞り込みは daySlots が行う。
// users を結合して現在の名前・期生・自己紹介を付ける（USR-7, USR-11）。学籍番号・生徒か教員かは引かない（VIW-2）。
// reservations_device_end が使われる形で書く。テストで EXPLAIN QUERY PLAN を見るため書き出す
export const SQL_DAY_RESERVATIONS = `
  SELECT r.id, r.start_at, r.end_at, r.status, r.user_id, u.name, u.cohort, u.intro
  FROM reservations AS r JOIN users AS u ON u.id = r.user_id
  WHERE r.device_id = ? AND r.end_at >= ? AND r.start_at < ?`;

export function findDayReservations(sql, deviceId, dayStart, dayEnd) {
  return sql.exec(SQL_DAY_RESERVATIONS, deviceId, dayStart, dayEnd).toArray();
}

// その利用者の予約済・利用中の予約の全件（全機器。reservations_user_status が使われる形）。確保の件数で使う（RSV-4）
export function findActiveReservationsByUser(sql, userId) {
  return sql
    .exec(`SELECT ${COLUMNS} FROM reservations WHERE user_id = ? AND status IN ('reserved', 'in_use') ORDER BY id`, userId)
    .toArray();
}

// 1行足し、足した行を返す。cause は NULL（tables.md#reservations）
export function insertReservation(sql, { deviceId, userId, startAt, endAt, status, walkIn, createdAt }) {
  return sql
    .exec(
      `INSERT INTO reservations (device_id, user_id, start_at, end_at, status, cause, walk_in, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?)
       RETURNING ${COLUMNS}`,
      deviceId,
      userId,
      startAt,
      endAt,
      status,
      walkIn,
      createdAt,
    )
    .one();
}

// 自分の予約の一覧で引く予約（process/my-reservations.md#list。RSV-7）：その利用者の予約済・利用中の全件（全機器）に、
// devices を結合して機器の現在の名前を付けたもの（MNG-1）。並べるのは rules（process/my-reservations.md#list-and-cancel）。
// reservations_user_status が使われる形で書く。テストで EXPLAIN QUERY PLAN を見るため書き出す
export const SQL_MY_RESERVATIONS = `
  SELECT r.id, r.device_id, d.name AS device_name, r.user_id, r.start_at, r.end_at, r.status, r.walk_in
  FROM reservations AS r JOIN devices AS d ON d.id = r.device_id
  WHERE r.user_id = ? AND r.status IN ('reserved', 'in_use')`;

export function findMyReservations(sql, userId) {
  return sql.exec(SQL_MY_RESERVATIONS, userId).toArray();
}

// 確保を解かれた自分の予約（process/my-reservations.md#list。VIW-6）：その利用者の、確保を解かれた時刻が since 以降の予約に、
// devices を結合して機器の名前（削除した機器は削除の時点の名前）を付けたもの。状態では絞らない。
// 出す状態・期間の境界・並びは rules が決める（process/my-reservations.md#list-and-cancel）。
// reservations_user_released が使われる形で書く。テストで EXPLAIN QUERY PLAN を見るため書き出す
export const SQL_MY_RELEASED = `
  SELECT r.id, r.device_id, d.name AS device_name, r.user_id, r.start_at, r.end_at, r.status, r.cause, r.walk_in, r.released_at
  FROM reservations AS r JOIN devices AS d ON d.id = r.device_id
  WHERE r.user_id = ? AND r.released_at >= ?`;

export function findMyReleased(sql, userId, since) {
  return sql.exec(SQL_MY_RELEASED, userId, since).toArray();
}

// 空きの一覧で引く予約（process/availability.md#user-list。VIW-4）：全機器の予約済・利用中の全件。機器ごとに分けるのは api/。
// reservations_status_start が使われる形で書く
export function findAllActiveReservations(sql) {
  return sql.exec(`SELECT ${COLUMNS} FROM reservations WHERE status IN ('reserved', 'in_use')`).toArray();
}

// 番号で引く（状態を問わない）。なければ null。本人の予約かは rules が確かめる（process/my-reservations.md#cancel）
export function findReservation(sql, id) {
  return findOne(sql, `SELECT ${COLUMNS} FROM reservations WHERE id = ?`, id);
}

// 時間帯の変更。開始・終了の時刻だけを変え、状態・原因・予約なしの利用か・機器は変えない（process/reservation-change.md#change）
export function updateReservationTimes(sql, id, startAt, endAt) {
  sql.exec('UPDATE reservations SET start_at = ?, end_at = ? WHERE id = ?', startAt, endAt, id);
}

// 利用開始。状態を in_use にし、開始時刻を rules が返した値にする（前倒しでなければ同じ値）。
// 終了・原因・予約なしの利用か・機器は変えない（process/reservation-begin-finish.md#begin）
export function updateReservationBegin(sql, id, startAt) {
  sql.exec("UPDATE reservations SET status = 'in_use', start_at = ? WHERE id = ?", startAt, id);
}

// 利用終了。状態を finished にし、終了時刻を nowMin に、確保を解かれた時刻を now にする。原因は NULL のまま（process/reservation-begin-finish.md#finish）
export function updateReservationFinish(sql, id, endAt, releasedAt) {
  sql.exec("UPDATE reservations SET status = 'finished', end_at = ?, released_at = ? WHERE id = ?", endAt, releasedAt, id);
}

// 予約の管理の一覧で引く予約（process/admin-reservations.md#list。MNG-3）：その機器の予約済・利用中の全件に、users を結合して
// 生徒か教員か・そろえた学籍番号・現在の名前を付けたもの（管理者の API なので学籍番号を含める）。並べるのは rules（process/admin-reservations.md#cancel-and-finish）。
// reservations_device_status が使われる形で書く。テストで EXPLAIN QUERY PLAN を見るため書き出す
export const SQL_ADMIN_DEVICE_RESERVATIONS = `
  SELECT r.id, r.device_id, r.user_id, r.start_at, r.end_at, r.status, r.walk_in, u.role, u.student_id, u.name
  FROM reservations AS r JOIN users AS u ON u.id = r.user_id
  WHERE r.device_id = ? AND r.status IN ('reserved', 'in_use')`;

export function findAdminDeviceReservations(sql, deviceId) {
  return sql.exec(SQL_ADMIN_DEVICE_RESERVATIONS, deviceId).toArray();
}

// 管理者による終了。状態を admin_finished、終了時刻を nowMin、原因を admin_action、確保を解かれた時刻を now にする。
// 開始・予約なしの利用か・機器は変えない（process/admin-reservations.md#finish）
export function updateReservationAdminFinished(sql, id, endAt, releasedAt) {
  sql.exec(
    "UPDATE reservations SET status = 'admin_finished', end_at = ?, cause = 'admin_action', released_at = ? WHERE id = ?",
    endAt,
    releasedAt,
    id,
  );
}
