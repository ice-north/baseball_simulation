import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

// クールの切り替わりの面（見た目と動きは camp.css の .camp-wipe）。右から斜めに入って画面を覆い、同じ向きのまま左へ抜ける。
// 入ってくる間は前の画面を残し、覆いきったところで中身を替える（先に替えると、面が来る前に次の画面が見えてしまう）。
const COVER = 460; // ms。覆いきるまで（camp-wipe-in の 0.42s より少し長く）
const HOLD = 300; // ms。覆ってから抜けはじめるまで（camp-wipe-out の遅れ）。次の画面の動き（数字・札）もここから始める

// 使い方: const [wipe, sweep] = useCampWipe(); 押したら sweep('第1クールの成果', 中身を替える処理)、画面には {wipe} を置く
export function useCampWipe() {
  const [band, setBand] = useState(null); // { id, label, out }
  const timer = useRef(null);
  const count = useRef(0);
  useEffect(() => () => { clearTimeout(timer.current); timer.current = null; }, []);
  const sweep = useCallback((label, swap) => {
    if (timer.current) return; // 覆っている途中の二度押しで、練習を2回走らせない
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { swap(); return; }
    count.current += 1;
    const id = count.current;
    setBand({ id, label, out: false });
    timer.current = setTimeout(() => {
      timer.current = null;
      swap();
      setBand({ id, label, out: true });
    }, COVER);
  }, []);
  const wipe = band && <CampWipe key={band.id} out={band.out} onGone={() => setBand((now) => (now?.id === band.id ? null : now))}>{band.label}</CampWipe>;
  return [wipe, sweep];
}

function CampWipe({ out, onGone, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (!out || !ref.current?.getAnimations) return;
    for (let el = ref.current.nextElementSibling; el; el = el.nextElementSibling) {
      for (const move of el.getAnimations({ subtree: true })) move.currentTime = -HOLD;
    }
  }, [out]);
  return (
    <div ref={ref} className={`camp-wipe${out ? ' is-out' : ''}`} aria-hidden="true" onAnimationEnd={(e) => { if (e.animationName === 'camp-wipe-out') onGone(); }}>
      <b>{children}</b>
    </div>
  );
}
