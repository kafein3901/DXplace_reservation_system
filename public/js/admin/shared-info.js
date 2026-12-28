// 共有された情報（process/screens-admin.md#shared-info。ADM-3）。値は QR コードと URL の文字にだけ持ち、ページを閉じると消える
import { setMessage } from '../screen.js';
import { sendWith, showError } from './navigation.js';

const setButton = document.getElementById('shared-info-set');
const qrImage = document.getElementById('shared-info-qr');
const urlText = document.getElementById('shared-info-url');

function clear() {
  qrImage.hidden = true;
  qrImage.removeAttribute('src');
  urlText.hidden = true;
  urlText.textContent = '';
}

// qrcode は admin.html が先に読む js/vendor/qrcode.js の関数。
// createImgTag・createSvgTag は HTML の文字列を返すので使わず、データの URL を img の src に入れる（process/screens.md#display-rules）
function render(value) {
  const url = `${location.origin}/#k=${value}`;
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  qrImage.src = qr.createDataURL(8, 4);
  qrImage.hidden = false;
  urlText.textContent = url;
  urlText.hidden = false;
}

setButton.addEventListener('click', async () => {
  // 最初の設定でも同じ文で確かめる（画面は未設定かどうかを知らない）
  if (!confirm('共有された情報を変更しますか？ 今までの QR コードは使えなくなります。')) return;
  setMessage('shared-info', '', null);
  const result = await sendWith(setButton, '/api/admin/shared-info', {});
  if (!result.ok) {
    // 応答が届かなかったときは台帳で変わっているかもしれないので、前の QR コードを消す。
    // 断られたときは台帳が変わっていないので残す
    if (result.code === null) clear();
    return showError(result.code);
  }
  render(result.data.value);
  setMessage(
    'shared-info',
    '設定しました。この QR コードを印刷するか、画像を保存してください。ページを閉じたり読み込み直したりすると、もう表示できません。',
    'success',
  );
});
