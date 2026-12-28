// 利用者の画面からの API の呼び方（process/screens.md#api-calls・process/screens.md#double-submit・process/screens.md#client-storage）。すべてここを通す
import { callApi } from '../api.js';
import { submitButton, whileDisabled } from '../screen.js';
import { forgetUser, isRememberedUser } from './storage.js';

// 送った role・student_id が覚えた組と同じ要求が NOT_FOUND_USER を受けたら、
// 覚えた利用者がいないので覚えた内容を消す（USR-8）。画面を移るかどうかによらず、どの API でも同じにする
export async function request(method, path, body) {
  const result = await callApi(method, path, body);
  if (!result.ok && result.code === 'NOT_FOUND_USER' && body && isRememberedUser(body.role, body.student_id)) {
    forgetUser();
  }
  return result;
}

// 操作のボタンを応答が返るまで止めて送る
export const sendWith = (button, path, body) => whileDisabled(button, () => request('POST', path, body));
export const submitWith = (form, path, body) => sendWith(submitButton(form), path, body);
