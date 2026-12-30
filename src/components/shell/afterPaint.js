// 重い計算の前に、押した反応を1コマ描く。
// ⚠ 押した処理の中で試合や一覧の計算をすると、終わるまで画面が固まり、押せたのかも分からない
//    （遅いスマホで1〜2秒。2026-12-30 に公開版で実測）。測るのは tools/public/tap-check.mjs
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

const SHOWN = 50; // ミリ秒（3コマ分。混んでいる端末でも出るように）

/** 次の1コマが画面に出た後に `fn` を呼ぶ。返り値は取り消す関数 */
export function afterPaint(fn) {
  // 描いたすぐ後に計算を始めると、その1コマが画面に出ないまま固まることがあった（実測）。出る分だけ空ける
  let timer = 0;
  const frame = requestAnimationFrame(() => { timer = setTimeout(fn, SHOWN); });
  return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
}

/**
 * `[待っているか, run]`。`run(fn)` は1コマ描いてから `fn` を呼ぶ。待っている間の2回目は捨てる。
 * 画面を離れたら呼ばない
 */
export function useAfterPaint() {
  const [busy, setBusy] = useState(false);
  const cancel = useRef(null);
  useEffect(() => () => { cancel.current?.(); cancel.current = null; }, []);
  const run = useCallback((fn) => {
    if (cancel.current) return;
    setBusy(true);
    cancel.current = afterPaint(() => { cancel.current = null; setBusy(false); fn(); });
  }, []);
  return [busy, run];
}

/** いつ呼んでも、いちばん新しい描画の `fn` を呼ぶ関数（1コマ待つ間に古くならないように） */
export function useLatest(fn) {
  const live = useRef(fn);
  useLayoutEffect(() => { live.current = fn; });
  return useCallback((...args) => live.current(...args), []);
}
