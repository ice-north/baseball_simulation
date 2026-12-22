// 選択の印を、前の項目から次の項目へ滑らせる（一人用。左メニュー・切り替え・タブ）。
// 画面ごとに付けて回らず、押す直前の印の場所を覚えておき、描き直した後に印が移っていたら、同じ形の枠を1つ滑らせる。
const ACTIVE = '[aria-pressed="true"], [aria-selected="true"], [aria-current="page"], .seg-on';

/** 1つだけ選ぶ並びなら、選ばれている項目。いくつも選べる並び（絞り込みなど）は null */
const activeIn = (group) => {
  const on = [...group.querySelectorAll(ACTIVE)].filter((el) => el.tagName === 'BUTTON');
  return on.length === 1 ? on[0] : null;
};
const groupOf = (button) => button.closest('nav') || button.parentElement;

export function installSegSlide() {
  if (!document.body.animate) return;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  document.addEventListener('click', (e) => {
    const button = e.target.closest?.('button');
    if (!button || !e.isTrusted || still.matches) return;
    const group = groupOf(button);
    const before = activeIn(group);
    if (!before || before === button) return;
    const from = before.getBoundingClientRect();
    requestAnimationFrame(() => {
      const after = group.isConnected ? activeIn(group) : null;
      if (after !== button) return; // 押しても印が移らなかった
      const to = after.getBoundingClientRect();
      if (!from.width || !to.width) return;
      const ghost = document.createElement('div');
      ghost.className = 'seg-ghost';
      ghost.style.borderRadius = window.getComputedStyle(after).borderRadius;
      document.body.append(ghost);
      const box = (r) => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      ghost.animate([{ ...box(from), opacity: 1 }, { ...box(to), opacity: 1, offset: 0.75 }, { ...box(to), opacity: 0 }],
        { duration: 340, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }).finished.finally(() => ghost.remove());
    });
  }, true);
}
