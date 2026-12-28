// 端末に置くもの（process/screens.md#client-storage。USR-8, VIW-5）
// localStorage が使えなければ、読むときは「ない」とし、書く・消すときは何もしない。
// 読むたびに window.localStorage から引く（モジュールの読み込みのときに写しておかない）

const USER_KEY = 'dxp_user';
const DEVICE_KEY = 'dxp_device';

// 読んだ値の形が合わなければ、ないものとしてそのキーを消す
function readStored(key, isValid) {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return null;
    const value = parseJson(raw);
    if (isValid(value)) return value;
    window.localStorage.removeItem(key);
    return null;
  } catch {
    return null;
  }
}

function parseJson(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

// 書き込めたら true を返す
function writeStored(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function removeStored(key) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // 使えなければ、何もしなかったものとして続ける
  }
}

const isObject = (value) => typeof value === 'object' && value !== null;

// 覚えさせた利用者の識別の組 { role, student_id }。名前・期生・自己紹介は置かない
export function readRememberedUser() {
  return readStored(
    USER_KEY,
    (value) => isObject(value) && (value.role === 'student' || value.role === 'teacher') && typeof value.student_id === 'string',
  );
}

export const rememberUser = ({ role, student_id }) => writeStored(USER_KEY, { role, student_id });
export const forgetUser = () => removeStored(USER_KEY);

// 「同じ」は role と student_id の文字列が両方とも完全に一致すること（process/screens.md#client-storage）
export function isRememberedUser(role, studentId) {
  const remembered = readRememberedUser();
  return remembered !== null && remembered.role === role && remembered.student_id === studentId;
}

// 開こうとしていた機器 { device_id, saved_at }。saved_at は置いたときの /api/session の応答の now_ms
export function readSavedDevice() {
  return readStored(
    DEVICE_KEY,
    (value) => isObject(value) && Number.isSafeInteger(value.device_id) && value.device_id > 0 && typeof value.saved_at === 'number',
  );
}

export const saveDevice = (deviceId, nowMs) => writeStored(DEVICE_KEY, { device_id: deviceId, saved_at: nowMs });
export const forgetDevice = () => removeStored(DEVICE_KEY);
