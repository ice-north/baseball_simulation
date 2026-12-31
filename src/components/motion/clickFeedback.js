// 押した手ごたえ（一人用）: 効果音と、押した所から広がる輪。
// 画面ごとに付けて回らず、ページ全体の click を1か所で受ける（新しいボタンにも自然に付く）。
import { playUiTone, toneKindOf, warmUiSound } from '../../game/uiSound.js';
import './motion.css';

const PRESSABLE = 'button, a[href], [role="button"], summary, select, input[type="checkbox"], input[type="radio"], .cursor-pointer';

function ring(x, y, kind) {
  const el = document.createElement('span');
  el.className = `click-ring is-${kind}`;
  el.setAttribute('aria-hidden', 'true');
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  // ⚠ #root の外に置く（#root には自動倍率の zoom が掛かり、中に置くと押した所からずれる）
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 450);
}

export function installClickFeedback() {
  setTimeout(warmUiSound, 1500);
  // ⚠ 先に受ける（capture）。中で stopPropagation しているボタンと、押すと消えるボタンでも取りこぼさない
  document.addEventListener('click', (e) => {
    const el = e.isTrusted && e.target.closest?.(PRESSABLE);
    if (!el) return;
    const kind = toneKindOf({
      className: el.getAttribute('class') || '', text: el.textContent.slice(0, 20), label: el.getAttribute('aria-label') || '',
      inNav: !!el.closest('nav'), disabled: el.matches(':disabled, [aria-disabled="true"]'),
    });
    if (!kind) return;
    if (!el.closest('[data-quiet]')) playUiTone(kind); // data-quiet: 何度も続けて押すボタン（1日進める）は鳴らさない
    if (e.detail > 0) ring(e.clientX, e.clientY, kind); // キーで押したときは場所が無い
  }, true);
}
