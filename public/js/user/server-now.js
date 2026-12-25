// 直近の応答の now（YYYY-MM-DDTHH:mm、日本時間）。まだなければ null。
// 初期値と出し分けはこれから作り、端末の時計は読まない（screens.md 2.8・3.1。TIM-1）
export let now = null;

export function setNow(value) {
  now = value;
}
