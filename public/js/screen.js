// 利用者の画面と管理者の画面に共通の、画面の部品（process/screens.md#files・process/screens.md#processing）
// 1つの画面は <section id="screen-(名前)"> で、出すのは1つだけ

let shown = null;

// 出している画面の名前。まだ何も出していなければ null
export const currentScreen = () => shown;

// name の画面だけを出し、前に出した文を消す（process/screens.md#message-area）
export function showScreen(name) {
  for (const section of document.querySelectorAll('section')) {
    section.hidden = section.id !== `screen-${name}`;
  }
  shown = name;
  setMessage(name, '', null);
}

// 画面の文を出す。textContent で入れる（SEC-1）。kind は 'error' か 'success'
export function setMessage(name, text, kind) {
  const element = document.querySelector(`#screen-${name} .message`);
  element.textContent = text;
  element.classList.toggle('error', kind === 'error');
  element.classList.toggle('success', kind === 'success');
}

// work が終わるまでボタンを止める（process/screens.md#double-submit）
export async function whileDisabled(button, work) {
  button.disabled = true;
  try {
    return await work();
  } finally {
    button.disabled = false;
  }
}

export const submitButton = (form) => form.querySelector('button[type="submit"]');

// 「最新にする」：文を消し、押したボタンを止めて取り直す
export function refreshButton(id, screen, load) {
  const button = document.getElementById(id);
  button.addEventListener('click', () => {
    setMessage(screen, '', null);
    return whileDisabled(button, load);
  });
}

// 一覧の行の文字とボタン。文字は textContent で入れる（SEC-1）
export function rowText(text, className = 'name') {
  const element = document.createElement('span');
  element.className = className;
  element.textContent = text;
  return element;
}

export function rowButton(label, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', () => onClick(button));
  return button;
}

export function introText(intro) {
  const element = document.createElement('p');
  element.className = 'intro'; // 改行だけを改行として見せる（process/screens.md#display-rules）
  element.textContent = intro;
  return element;
}

// 機器の選択肢を作り直し、selectedId の機器（なければ null）を選ぶ
export function fillDeviceOptions(select, devices, selectedId) {
  select.replaceChildren(
    ...devices.map((device) => {
      const option = document.createElement('option');
      option.value = String(device.id);
      option.textContent = device.name; // SEC-1
      return option;
    }),
  );
  if (selectedId !== null) select.value = String(selectedId);
  select.disabled = devices.length === 0;
}

// 「名前（期生）」。教員は期生を持たないので名前だけ
export const nameWithCohort = ({ name, cohort }) => (cohort === null ? name : `${name}（${cohort}期）`);
