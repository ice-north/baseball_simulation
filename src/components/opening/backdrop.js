// 導入画面の後ろで動き続ける絵（タイトルの枠・選ぶ画面の流れる字）。1枚の canvas に描く。
// ⚠ 大きな要素を CSS で動かし続けない（枠9枚で毎秒60コマが10コマ、流れる字5行で24コマに落ちた。2026-12-27 実測）
import { calmMotion } from './Opening.jsx';

const SLOW = 40; // 1コマの平均がこれ（ミリ秒）より長い端末では、動かすのをやめて止まった絵にする

/** `draw(c, 幅, 高さ, 秒, 前回と縮尺が変わったか)` を毎コマ呼ぶ。返り値は止める関数 */
export function playBackdrop(canvas, draw, { maxDpr = 1.5, watch = true } = {}) {
  const c = canvas.getContext('2d'), still = calmMotion();
  let raf = 0, last = 0, frames = 0, spent = 0;
  const frame = (now) => {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
    const W = Math.round(w * dpr), H = Math.round(h * dpr), fresh = canvas.width !== W || canvas.height !== H;
    if (fresh) { canvas.width = W; canvas.height = H; }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (W && H) draw(c, w, h, now / 1000, fresh);
    // 開いた直後の忙しい間は数えない。隠れていた間の長い1コマも数えない
    const gap = now - last; last = now; frames += 1;
    if (frames > 60 && gap < 500) spent += gap;
    if (still || (watch && frames === 150 && spent / 90 > SLOW)) return;
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}

/** タイトル: 奥から手前へ抜けていくストライクゾーン。9枚が14秒で1周 */
export function drawZones(c, w, h, t) {
  const wide = window.innerWidth > 767, vw = window.innerWidth / 100, vh = window.innerHeight / 100;
  const zw = wide ? vh * 120 : vw * 100, zh = wide ? vh * 150 : vw * 124;
  c.clearRect(0, 0, w, h);
  c.strokeStyle = '#6f97bd'; c.lineWidth = 3;
  for (let i = 0; i < 9; i += 1) {
    const p = (t / 14 + i / 9) % 1, k = 0.03 + p * 1.47;
    c.save();
    c.globalAlpha = p < 0.3 ? (p / 0.3) * 0.55 : 0.55 - ((p - 0.3) / 0.7) * 0.25;
    c.translate(w / 2, h / 2); c.scale(k, k); c.rotate(((24 - p * 30) * Math.PI) / 180);
    c.strokeRect(-zw / 2, -zh / 2, zw, zh);
    c.restore();
  }
}

/** 選ぶ画面: 球界の名前の輪郭が、1行おきに逆へゆっくり流れる。字は1回だけ描いて、写しを並べる */
export function wordsDrawer(word) {
  let tile = null, step = 0, shown = '';
  return (c, w, h, t, fresh) => {
    const k = c.getTransform().a, size = (h / 1.25) * 0.21, row = (h / 1.25) * 0.25;
    if (fresh || !tile) {
      const pen = document.createElement('canvas').getContext('2d'), { color, fontFamily } = window.getComputedStyle(c.canvas);
      const font = `900 ${size}px ${fontFamily}`;
      pen.font = font; step = Math.round(pen.measureText(`${word}　`).width * k);
      pen.canvas.width = step; pen.canvas.height = Math.ceil(size * 1.2 * k);
      pen.scale(k, k); pen.font = font; pen.textBaseline = 'middle'; pen.strokeStyle = color; pen.lineWidth = 2; pen.lineJoin = 'round';
      pen.strokeText(word, 0, size * 0.6);
      tile = pen.canvas; shown = '';
    }
    const speed = (step * 12 * 0.32) / 70, run = Math.round(t * speed) % step;
    if (`${run}` === shown) return; // 1画素も動かないコマは描かない
    shown = `${run}`;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    for (let i = 0; i < 5; i += 1) {
      const y = Math.round((i * row - (h / 1.25) * 0.04 - size * 0.1) * k);
      for (let x = i % 2 ? run - step : -run; x < c.canvas.width; x += step) c.drawImage(tile, x, y);
    }
  };
}
