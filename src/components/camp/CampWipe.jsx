import { useLayoutEffect, useRef } from 'react';

// クールの切り替わりの面（見た目と動きは camp.css の .camp-wipe）。濃くなって入り、覆いきってから左へ抜ける。
// 面がまだ薄いあいだに次の画面が透けて先に読めてしまうので、覆いきるまで下を隠し、下の動き（数字・札）もそこから始める。
// 隠すのは見た目だけで、操作は止めない
const COVERED = 640; // ms。camp-wipe の 36%（覆いきる）と 58%（抜けはじめる）の間

export function CampWipe({ children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const wipe = ref.current;
    if (!wipe?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const hides = [];
    for (let el = wipe.nextElementSibling; el; el = el.nextElementSibling) {
      for (const move of el.getAnimations({ subtree: true })) move.currentTime = -COVERED;
      hides.push(el.animate([{ opacity: 0 }, { opacity: 0 }], { duration: COVERED }));
    }
    return () => hides.forEach((hide) => hide.cancel());
  }, []);
  return <div ref={ref} className="camp-wipe" aria-hidden="true"><b>{children}</b></div>;
}
