// 登録・ログイン・名前と期生の変更・自己紹介（docs/design/detailed/process/users.md#register-login-change・docs/design/detailed/process/users.md#intro-rules。USR-3, USR-7, USR-11）
// いるかいないかで断るのも判定なので、api/ に書かずここに置く（architecture.md#code-layout）
//
// existing：(role, そろえた学籍番号) で引いた users の行（なければ null）

// 登録。すでにいれば名前・期生を比べずに断る（USR-3「すでにいる利用者は登録できない」）
export function checkUserRegister(existing) {
  if (existing !== null) return { ok: false, code: 'RULE_USER_DUPLICATE' };
  return { ok: true };
}

// ログイン。いなければ断る（USR-3「登録していない利用者はログインできない」）
export function checkUserLogin(existing) {
  if (existing === null) return { ok: false, code: 'NOT_FOUND_USER' };
  return { ok: true };
}

// 名前・期生の変更。input：検証を通った後の { name, cohort }（name は前後の空白を除いた値、教員の cohort は null）。
// 名前は正規化せずにそのまま比べる（USR-7「それまでと異なれば」）
export function decideUserChange(existing, input) {
  if (existing === null) return { ok: false, code: 'NOT_FOUND_USER' };
  if (existing.name !== input.name || existing.cohort !== input.cohort) return { ok: true, action: 'rename' };
  return { ok: true, action: 'unchanged' };
}

// 自己紹介の保存・管理者による削除・自己紹介を持つ利用者の一覧（process/users.md#intro-rules。USR-11）

// 自己紹介の保存。intro：validateIntro を通った値（文字列か、削除なら null）。
// 保存してある本文も同じ関数を通った値なので、そのまま比べる。持たないのに空を保存したときは unchanged
export function decideIntroChange(existing, intro) {
  if (existing === null) return { ok: false, code: 'NOT_FOUND_USER' };
  const before = existing.intro;
  if (before === intro) return { ok: true, action: 'unchanged', before };
  if (before === null) return { ok: true, action: 'register', before };
  if (intro === null) return { ok: true, action: 'delete', before };
  return { ok: true, action: 'change', before };
}

// 管理者による削除。もともと持たないときも断らない（2人の管理者がほぼ同時に消したときに後の管理者を断らない）
export function decideAdminIntroDelete(user) {
  if (user === null) return { ok: false, code: 'NOT_FOUND_USER' };
  if (user.intro === null) return { ok: true, action: 'unchanged', before: null };
  return { ok: true, action: 'delete', before: user.intro };
}

// 自己紹介を持つ利用者を、番号の順に並べて返す。要素はそのまま返す。判定はなく、{ ok } の形にしない
export function usersWithIntro(users) {
  return users.filter((user) => user.intro !== null).sort((a, b) => a.id - b.id);
}
