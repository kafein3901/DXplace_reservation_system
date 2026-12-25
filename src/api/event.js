// 出来事の記録の列の組み立て（docs/design/detailed/schema.md#events。LOG-1, LOG-3, LOG-4）

// 利用者の操作。at は秒を切り捨てない時刻（TIM-5）
export function userEvent(now, event) {
  return { at: now, actor_kind: 'user', ...event };
}

// 管理者の操作。admin は操作した管理者の行（LOG-4）
export function adminEvent(now, admin, event) {
  return { at: now, actor_kind: 'admin', actor_admin_id: admin.id, ...event };
}

// 予約の出来事で、どの予約・機器・利用者のことかを示す列
export function reservationColumns(reservation) {
  return { reservation_id: reservation.id, device_id: reservation.device_id, user_id: reservation.user_id };
}
