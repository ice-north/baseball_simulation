import { useEffect, useRef } from 'react';
import { drawZones, playBackdrop, wordsDrawer } from './backdrop.js';

/** タイトルの後ろの枠 */
export function Zones() {
  const ref = useRef(null);
  useEffect(() => playBackdrop(ref.current, drawZones), []);
  return <canvas ref={ref} className="title-tunnel" aria-hidden="true" />;
}

/** 選ぶ画面の後ろを流れる字。字のファイルが届いてから描く */
export function DriftWords({ word }) {
  const ref = useRef(null);
  useEffect(() => {
    let stop = null, gone = false;
    const start = () => { if (!gone) stop = playBackdrop(ref.current, wordsDrawer(word), { maxDpr: 1 }); };
    document.fonts.load(`900 40px ${window.getComputedStyle(ref.current).fontFamily}`, word).then(start, start);
    return () => { gone = true; stop?.(); };
  }, [word]);
  return <div className="pick-words" aria-hidden="true"><canvas ref={ref} data-word={word} /></div>;
}
