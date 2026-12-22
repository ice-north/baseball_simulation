import { useEffect, useRef } from 'react';
import { playUiTone } from '../game/uiSound.js';
import { hasOpenModal } from './useEscapeToClose.js';

// 画面のキー操作（UI点検 S4）。日程画面の Space/Enter＝「1日進める」、采配の試合の Space/Enter＝「1球」、
// 数字キー＝配球の狙い、など。`onKey(e)` が true を返したら、そのキーの既定の動き（Space の縦送りなど）を止める。
// 'quiet' を返すと、止めたうえで音も鳴らさない（何度も続けて押す「1日進める」）。
//
// 効かないとき:
// - `active` が false（呼ぶ側の窓が開いている・処理中など）
// - Esc で閉じる窓（`useEscapeToClose` を使う窓。選手詳細・確認の帯など）が開いている
// - 入力欄・選択欄で字を打っている
// - Ctrl・Alt・⌘ との組み合わせ、押しっぱなしの繰り返し（1日ずつ勝手に進まないように）
// - Space/Enter を、画面の中のボタンに当てたまま押した（ボタン自身を押す、いつもの動きに任せる）。
//   ただし左メニュー（nav）の「いま開いている項目」（aria-current）は除く。左メニューで画面を開いたあと、
//   そのまま Space で進められるように。⚠ 以前は nav のボタンを全部除いていたので、Tab で別の項目に
//   合わせて Enter を押すと、その画面は開かず1日進んでいた（監査16）
const isTyping = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
const isControl = (el) => !!el?.closest?.('button, a[href], [role="button"], summary');

export const useKeyAction = (onKey, active = true) => {
  const ref = useRef(onKey);
  ref.current = onKey;
  useEffect(() => {
    if (!active) return undefined;
    const handler = (e) => {
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (hasOpenModal()) return;
      const t = e.target;
      if (isTyping(t)) return;
      if ((e.key === ' ' || e.key === 'Enter') && isControl(t) && !t.closest?.('nav [aria-current]')) return;
      const done = ref.current(e);
      if (!done) return;
      e.preventDefault();
      if (done === 'quiet') return;
      playUiTone(e.key === ' ' || e.key === 'Enter' ? 'decide' : e.key === 'Escape' ? 'back' : 'tap');
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [active]);
};

// キーの案内に使う小さな札（ボタンの中に置く。読み上げの名前には入れない）
export const KEY_HINT_CLASS = 'ml-1.5 px-1 rounded border border-current text-[10px] font-normal leading-tight opacity-60';

export default useKeyAction;
