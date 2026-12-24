// 一人用のオープニング（約12秒）。初めて開いたときに1回だけ流し、タイトル画面の「オープニング」でもう一度見られる。
// 絵は `openingScene.js`。どこを押しても・どのキーでも終わる（下のボタンは押されない）。
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AT, drawOpening } from './openingScene.js';
import './opening.css';

const SEEN = 'baseballSim_opening_seen';
export const calmMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** 初めて開いたか。覚えられない環境では毎回流れてしまうので、流さない */
export function isFirstVisit() {
  try { return localStorage.getItem(SEEN) === null && !calmMotion(); } catch { return false; }
}
const remember = () => { try { localStorage.setItem(SEEN, '1'); } catch { /* 覚えられなくても遊べる */ } };

/** 題字の1字ずつの場所を、絵の座標で読む（画面の縮小にも、2行への折り返しにもついていく） */
function lettersOf(heading, canvas) {
  const text = heading?.firstChild;
  if (!text) return [];
  const box = canvas.getBoundingClientRect(), k = canvas.clientWidth / box.width, { fontSize, fontFamily, fontWeight } = window.getComputedStyle(heading);
  const range = document.createRange(), size = parseFloat(fontSize), font = `${fontWeight} ${size}px ${fontFamily}`;
  // 字の枠の真ん中から、字の足元まで（書体ごとに違う）
  const c = canvas.getContext('2d');
  c.save(); c.font = font;
  const m = c.measureText('N'), base = (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 / size;
  c.restore();
  return [...text.data].flatMap((ch, i) => {
    if (!ch.trim()) return [];
    range.setStart(text, i); range.setEnd(text, i + 1);
    const r = range.getBoundingClientRect();
    return [{ ch, x: (r.left + r.width / 2 - box.left) * k, y: (r.top + r.height / 2 - box.top) * k, size, font, base }];
  });
}

/** `heading`: タイトル画面の題字（ref）、`onReveal`: 下の画面が見え始める、`onEnd`: 終わった・飛ばした */
export function Opening({ heading, onReveal, onEnd }) {
  const ref = useRef(null);
  const calls = useRef({});
  calls.current = { onReveal, onEnd };
  useEffect(() => {
    const canvas = ref.current, c = canvas.getContext('2d');
    let raf = 0, start = null, shown = false, over = false, lost = 0, prev = 0;
    const end = () => { if (over) return; over = true; cancelAnimationFrame(raf); remember(); calls.current.onEnd(); };
    const frame = (now) => {
      start ??= now;
      // 重くてコマが飛んだ・別のタブを見ていた間は、時計を進めない（見せ場を飛ばさない）
      if (prev && now - prev > 120) lost += now - prev - 16;
      prev = now;
      const t = AT.from + (now - start - lost) / 1000, w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = Math.round(w * dpr), H = Math.round(h * dpr);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (t >= AT.reveal && !shown) { shown = true; canvas.parentElement.classList.add('is-open'); calls.current.onReveal(); }
      if (t >= AT.end) { end(); return; }
      drawOpening(c, w, h, t, t >= AT.title ? lettersOf(heading.current, canvas) : []);
      raf = requestAnimationFrame(frame);
    };
    const go = () => { if (!over && !raf) raf = requestAnimationFrame(frame); };
    // 字がそろってから始める。届かなくても、待つのは少しだけ
    const wait = setTimeout(go, 900);
    Promise.all([document.fonts.load("900 40px 'Opening Head'", '大'), document.fonts.load("700 40px 'Solo Num'", '1')]).then(go, go);
    const skip = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /^F\d/.test(e.key)) return; // 読み直しなど、ブラウザの操作はそのまま通す
      e.preventDefault(); e.stopPropagation(); end();
    };
    window.addEventListener('keydown', skip, true);
    return () => { over = true; clearTimeout(wait); cancelAnimationFrame(raf); window.removeEventListener('keydown', skip, true); };
  }, [heading]);
  // 終わりの合図は click（pointerdown で消すと、続く click が下のボタンに当たる）
  return createPortal(
    <div className="opening" data-testid="opening" data-quiet onClick={() => { remember(); calls.current.onEnd(); }}>
      <canvas ref={ref} aria-hidden="true" />
      <button type="button" data-quiet>スキップ</button>
    </div>, document.body);
}
