// 自分の予約の残りの時間（process/screens-user.md#remaining。VIW-7, TIM-1）
// 基準の時刻は、自分の予約の応答の now_ms に、受け取ってからの performance.now() の経過時間を足したもの。
// 端末の時計の時刻（Date.now()・new Date()）は読まない
import { displayRemaining, toMs } from '../time.js';

// 基準 { ms, perf }。自分の予約の応答を受け取るたびに持ち直す
let base = null;

// 描いている予約ごとの { reservation, startMs, deadlineMs, label（残りを出す要素）, note（0 のときの文） }
let rows = [];

// 残りが 0 になったときに一覧を取り直す関数
let reload = null;

let timer = null;

// 期限を過ぎて取り直した「予約の番号と deadline の組」。同じ組では2回目の取り直しをしない（ログアウトするまで持つ）
let refreshed = new Set();

// 1件の予約の、残りを出す要素と、0 になったときの文を作る
export function createRemaining(reservation) {
  const label = document.createElement('span');
  const note = document.createElement('p');
  note.className = 'row-note';
  note.textContent = '状態が変わった可能性があります。最新にしてください。';
  note.hidden = true;
  return { reservation, startMs: toMs(reservation.start), deadlineMs: toMs(reservation.deadline), label, note };
}

// nowMs を基準に、remainingRows（createRemaining の結果の一覧）の残りを数え始める
export function startRemaining(remainingRows, nowMs, onExpired) {
  rows = remainingRows;
  reload = onExpired;
  base = { ms: nowMs, perf: performance.now() };
  recalculate();
}

export function stopRemaining() {
  clearTimeout(timer);
  timer = null;
}

export function forgetRefreshed() {
  refreshed = new Set();
}

// すべての行の残りを基準から計算し直し、次の分の境目に計算し直すようにかけ直す。
// 0 以下になった行のうち、まだ取り直していない組があれば、一覧を1回だけ取り直す
function recalculate() {
  stopRemaining();
  const ref = base.ms + (performance.now() - base.perf);
  const expired = [];
  for (const { reservation, startMs, deadlineMs, label, note } of rows) {
    const left = deadlineMs - ref;
    if (reservation.status === 'in_use') label.textContent = `終了まで 残り ${displayRemaining(left)}`;
    else if (startMs <= ref) label.textContent = `猶予の残り ${displayRemaining(left)}`;
    else continue; // 開始前の予約済には出さない
    note.hidden = left > 0;
    if (left <= 0) expired.push(`${reservation.id}|${reservation.deadline}`);
  }
  // 100ミリ秒は、境目のちょうど手前で動いて同じ分を2回出さないための余裕
  timer = setTimeout(recalculate, 60000 - (ref % 60000) + 100);

  const fresh = expired.filter((key) => !refreshed.has(key));
  if (fresh.length > 0) {
    for (const key of fresh) refreshed.add(key);
    reload();
  }
}
