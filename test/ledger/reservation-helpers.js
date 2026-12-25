// 利用者の予約の操作の台帳の層のテストで共通に使う道具（予約状況・確保・予約なしの利用）
import { MIN, allEvents, req, rows } from './helpers.js';

export const H = 60 * MIN;
export const DAY = '2026-11-20';
export const DAY_START = Date.UTC(2026, 10, 19, 15, 0); // 2026-11-20T00:00（日本時間）

export const dayReq = (user, deviceId = 1, date = DAY, options = {}) => {
  const query = date === null ? '' : `?date=${date}`;
  return req('GET', `/api/devices/${deviceId}/day${query}`, { user, ...options });
};
export const reserveReq = (user, body, options = {}) => req('POST', '/api/reservations', { body, user, ...options });

// 機器2つ（1: 3Dプリンタ1、2: PC1）と利用者2人（1: 生徒 12345678 山田 12期、2: 教員 t-suzuki 鈴木）
export function seed(state) {
  const sql = state.storage.sql;
  sql.exec("INSERT INTO devices (name, created_at) VALUES ('3Dプリンタ1', 0), ('PC1', 0)");
  sql.exec(
    `INSERT INTO users (role, student_id, name, cohort, created_at) VALUES
       ('student', '12345678', '山田', 12, 0),
       ('teacher', 't-suzuki', '鈴木', NULL, 0)`,
  );
}

export const STUDENT = { role: 'student', student_id: '12345678' };
export const TEACHER = { role: 'teacher', student_id: 't-suzuki' };

// 確保の本文。時刻は 2026-11-20 の日本時間の HH:mm
export const body = (start, end, { deviceId = 1, who = STUDENT } = {}) => ({
  ...who,
  device_id: deviceId,
  start: `${DAY}T${start}`,
  end: `${DAY}T${end}`,
});

export const reservations = (state) => rows(state, 'SELECT * FROM reservations ORDER BY id');
export const events = (state, kind) => rows(state, 'SELECT * FROM events WHERE kind = ? ORDER BY id', kind);
export const at = (hour, minute = 0) => DAY_START + hour * H + minute * MIN;

// 確保を解かれた予約の状態
export const PAST_STATES = ['cancelled', 'no_show', 'finished', 'admin_cancelled', 'admin_finished'];
export const snapshot = (state) => ({ reservations: reservations(state), events: allEvents(state) });
