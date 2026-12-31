// 1日の計算の途中かどうか。計算は区切って進む（`utils/steps.js`）ので、途中の世界（`TEAMS_DATA`）は
// 試合の半分だけが数えられている。⚠ その間に保存すると、読み直したときに成績が二重に積まれる（保存は終わるのを待つ）。
// 画面の操作も終わるまで預かり、最後の1回だけを後で押し直す（一気に計算していた頃と同じ順になる）。
let working = null; // { done: Promise, end, held }

export const dayIdle = () => working?.done || Promise.resolve();

// 計算中でも押せるもの（「止める」）には data-while-busy を付ける
const hold = (event) => {
  if (!event.isTrusted || event.target.closest?.('[data-while-busy]')) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.type === 'click') working.held = { target: event.target, x: event.clientX, y: event.clientY };
};
const TYPES = ['click', 'keydown'];

export function beginDayWork() {
  if (working) return;
  let end;
  working = { done: new Promise((resolve) => { end = resolve; }), end, held: null };
  if (typeof window !== 'undefined') for (const type of TYPES) window.addEventListener(type, hold, true);
}

export function endDayWork() {
  if (!working) return;
  const { end, held } = working;
  for (const type of TYPES) window.removeEventListener(type, hold, true);
  working = null;
  end();
  if (!held) return;
  // 描き直した後も同じものがそこに見えているときだけ（窓が開いていたら押さない）
  setTimeout(() => {
    if (working || !held.target.isConnected) return;
    const now = document.elementFromPoint(held.x, held.y);
    if (now && (now === held.target || held.target.contains(now) || now.contains(held.target))) held.target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, clientX: held.x, clientY: held.y }));
  }, 0);
}
