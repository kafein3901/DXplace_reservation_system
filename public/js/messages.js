// コード → 文（process/screens.md#messages・process/screen-messages.md#user-codes）
const GENERIC = 'うまくいきませんでした。時間をおいてもう一度試してください。';
const RELOAD = '画面が古い可能性があります。再読み込みしてください。';

// 共通の表（process/screen-messages.md#user-codes・process/screen-messages.md#admin-codes）
const COMMON = {
  NOT_FOUND_API: RELOAD,
  INPUT_BODY: RELOAD,
  INPUT_ROLE: '生徒か教員かを選んでください。',
  INPUT_STUDENT_ID: '学籍番号の形が正しくありません。生徒は8桁の数字、教員は英数字と「. _ -」で64文字以内です。',
  INPUT_NAME: '名前は1〜30文字で入れてください。改行は使えません。',
  INPUT_COHORT: '期生は1以上の整数で入れてください。',
  INPUT_INTRO: '自己紹介は200文字までにしてください。改行のほかの制御文字（タブなど）は使えません。',
  NOT_FOUND_USER: '登録されていません。初めて使うときは「初めて使う人は登録」から登録してください。',
  RULE_USER_DUPLICATE: 'この学籍番号はすでに登録されています。ログインしてください。',
  AUTH_REQUIRED: 'QR コードを読んでください。',
  AUTH_REVOKED: 'QR コードが新しくなりました。読み直してください。',
  AUTH_SHARED_INFO_UNSET: 'まだ利用を始められません。管理者に確かめてください。',
  AUTH_SHARED_INFO_WRONG: 'QR コードが古いか、正しくありません。掲示されている QR コードを読み直してください。',
  LIMIT_ATTEMPTS: '失敗が続いたため、しばらく受け付けません。10分ほどおいてから試してください。',
  AUTH_ADMIN_FAILED: 'ID かパスワードが違います。',
  INPUT_LOGIN_ID: 'ID は3〜32文字の半角の英小文字・数字・「-」「_」で、先頭は英字にしてください。',
  INPUT_PASSWORD: 'パスワードは15〜128文字の半角の英数字と記号で入れてください。空白は使えません。',
  NOT_FOUND_ADMIN: 'この管理者は見つかりません。削除された可能性があります。',
  RULE_ADMIN_ID_DUPLICATE: 'この ID は使われています。削除した管理者の ID も使えません。',
  RULE_ADMIN_SELF_RESET: '自分のパスワードは設定し直せません。ほかの管理者に頼むか、保守用の手順で設定し直してください。',
  RULE_ADMIN_LAST: '最後の1人の管理者は削除できません。',
  INPUT_TIME: '時刻の形が正しくありません。',
  INPUT_DATE: '日付の形が正しくありません。',
  NOT_FOUND_DEVICE: 'この機器は見つかりません。削除された可能性があります。',
  RULE_PAST: '開始時刻は今以降、終了時刻は今より後にしてください。',
  RULE_TIME_ORDER: '終了時刻は開始時刻より後にしてください。',
  RULE_LENGTH: '1回の予約の長さの上限を超えています。',
  RULE_COUNT: '予約できる件数の上限に達しています。今の予約を使い終えるか取り消してから予約してください。',
  RULE_OVERLAP: 'ほかの予約と時間帯が重なっています。時刻を変えてください。',
  NOT_FOUND_RESERVATION: 'この予約は見つかりません。',
  STATE_NOT_RESERVED: 'この予約は、もう予約済ではありません。',
  STATE_NOT_ACTIVE: 'この予約は、もう予約済でも利用中でもありません。',
  STATE_NOT_IN_USE: 'この予約は利用中ではありません。すでに終了している可能性があります。',
  RULE_BEGIN_LENGTH: '今から始めると長さの上限を超えます。開始時刻になれば始められます。',
  RULE_BEGIN_OVERLAP: '開始時刻までの間にほかの予約があります。開始時刻になれば始められます。',
  RULE_START_PASSED: '開始時刻を過ぎているので、変えられるのは終了時刻だけです。',
  RULE_DEVICE_BUSY: 'この機器は今使えません。自分の予約なら「自分の予約」から利用開始してください。',
  INPUT_DEVICE_NAME: '機器の名前は1〜30文字で入れてください。改行は使えません。',
  RULE_DEVICE_NAME_DUPLICATE: '同じ名前の機器があります。',
  INPUT_SETTING_VALUE: '1以上の整数で入れてください。',
  RULE_DEVICE_IN_USE: '利用中の予約があるため削除できません。予約の管理で利用を終了させてから削除してください。',
};

// 管理者の画面の置き換え（process/screen-messages.md#admin-codes）。NOT_FOUND_USER は、利用者には登録を案内し、管理者には対象がないことを知らせる
const ADMIN = {
  AUTH_REQUIRED: '認証してください。',
  AUTH_REVOKED: '認証が解けました。パスワードが設定し直されたか、アカウントが削除された可能性があります。',
  NOT_FOUND_USER: 'この利用者は見つかりません。',
};

// screen は 'user'（既定）か 'admin'。表にないコードと null には汎用の文を返す
export function messageFor(code, screen = 'user') {
  if (screen === 'admin' && Object.hasOwn(ADMIN, code)) return ADMIN[code];
  return Object.hasOwn(COMMON, code) ? COMMON[code] : GENERIC;
}
