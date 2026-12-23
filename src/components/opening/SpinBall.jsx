// タイトル画面の、ゆっくり回り続けるボール（オープニングと同じ球）
import { useEffect, useRef } from 'react';
import { drawBall } from './openingScene.js';

export function SpinBall({ still }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current, c = canvas.getContext('2d');
    let raf = 0;
    const frame = (now) => {
      const size = Math.round(canvas.clientWidth * Math.min(2, window.devicePixelRatio || 1));
      if (canvas.width !== size) { canvas.width = size; canvas.height = size; }
      c.clearRect(0, 0, size, size);
      drawBall(c, size / 2, size / 2, size * 0.485, 1.1 + now / 2600);
      if (!still) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [still]);
  return <canvas ref={ref} className="title-ball" aria-hidden="true" />;
}
