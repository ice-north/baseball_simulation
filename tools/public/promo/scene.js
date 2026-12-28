// 紹介動画の1コマ。時刻 `t`（秒）と、撮ってあるゲーム画面のコマだけで決まる（乱数なし）。横長も縦長も同じ関数で描く。
//   オープニング（文字 → 投球 → 打球 → 3つの球界）→ ゲーム画面の5つの章 → 題字とアドレス
//   `scene.js?play` で読むと、オープニングを使わない版（言葉ひとつ → 「選ぶ。」を足した6つの章 → 題字とアドレス）
import { AT, drawBall, drawOpening } from '/src/components/opening/openingScene.js';

const HEAD = "'Opening Head'", NUM = "'Solo Num'", TEXT = "'Hiragino Sans', 'Noto Sans CJK JP', 'IPAGothic', sans-serif";
const INK = '#0e2438', NIGHT = '#143250', PAPER = '#f4f1e8', AMBER = '#ffb020', SKY = '#7cbcff', MINT = '#34d399', RED = '#e2402f';
export const BEAT = 0.4;
const PLAY = new URL(import.meta.url).searchParams.has('play');
const OPEN = PLAY ? 1.6 : AT.title - AT.from; // 10.1秒
/** 章。`from` は撮ったコマの始め、`last` は撮った最後のコマ、`hold` はその前に止めておくコマ数、`at` は寄る場所（0〜1）、`zoom` は寄り始めと終わり */
const CHAPTERS = [
  ...(PLAY ? [{ clip: 'select', last: 124, word: '選ぶ。', line: '大学・社会人・独立。好きなチームで。', tone: MINT, beats: 12, from: 0, hold: 34, at: [0.5, 0.5], zoom: [1, 1.08], tall: [0.3, 1] }] : []),
  { clip: 'tryout', last: 124, word: '見つける。', line: 'トライアウトで、まだ見ぬ才能を。', tone: AMBER, beats: 8, from: 28, at: [0.42, 0.62], zoom: [1.12, 1.32], tall: [0.4, 1.02] },
  { clip: 'camp', last: 124, word: '鍛える。', line: '練習は、ひとりずつ決められる。', tone: SKY, beats: 8, from: 20, at: [0.4, 0.38], zoom: [1, 1.18], tall: [0.36, 1] },
  { clip: 'order', last: 124, word: '並べる。', line: '打順も守りも、自分の手で。', tone: MINT, beats: 8, from: 26, at: [0.42, 0.55], zoom: [1.15, 1.35], tall: [0.5, 1.05] },
  { clip: 'game', last: 129, word: '采配する。', line: '1球ごとに、指示を出す。', tone: RED, light: true, beats: 8, from: 0, hold: 26, at: [0.5, 0.5], zoom: [1.25, 1.5], tall: [0.5, 1.05] },
  { clip: 'draft', last: 229, word: '送り出す。', line: '育てた選手を、プロの舞台へ。', tone: AMBER, beats: 12, from: 104, at: [0.78, 0.6], zoom: [1.12, 1.24], tall: [0.66, 0.95] },
];
let at = OPEN;
for (const c of CHAPTERS) { c.start = at; at += c.beats * BEAT; c.end = at; }
export const END = at, TOTAL = END + 5.4, FPS = 30;
const GAME = CHAPTERS.find((c) => c.clip === 'game'), LAST = CHAPTERS[CHAPTERS.length - 1];
export const MARKS = { first: PLAY ? 0 : OPEN - 8, answer: AT.answer - AT.from, go: AT.go - AT.from, crack: AT.crack - AT.from, worlds: AT.worlds - AT.from, open: OPEN, end: END, total: TOTAL, homer: GAME.start + (GAME.hold + 7) / FPS, chapters: CHAPTERS.map((c) => c.start) };

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), seg = (t, a, b) => clamp((t - a) / (b - a)), lerp = (a, b, p) => a + (b - a) * p;
const out = (p) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p)), inOut = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
const fit = (c, text, family, weight, width, max) => { c.font = `${weight} 100px ${family}`; return Math.min(max, (width / c.measureText(text).width) * 100); };
/** 右から走る斜めの面 */
const slash = (c, w, h, p) => { const lean = h * 0.3, x = lerp(w + lean, -lean, p); c.beginPath(); c.moveTo(x + lean, 0); c.lineTo(w * 2 + lean, 0); c.lineTo(w * 2, h); c.lineTo(x, h); c.closePath(); };
/** 左へ抜ける斜めの面（残っている側） */
const leaving = (c, w, h, p) => { const lean = h * 0.3, x = lerp(w + lean, -lean, p); c.beginPath(); c.moveTo(-w, 0); c.lineTo(x + lean, 0); c.lineTo(x, h); c.lineTo(-w, h); c.closePath(); };
/** 1字ずつ叩きつける1行（中央そろえ） */
function slam(c, text, x, y, size, t, gap = 0.05) {
  c.font = `900 ${size}px ${HEAD}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  let left = x - c.measureText(text).width / 2;
  [...text].forEach((ch, i) => {
    const q = seg(t, i * gap, i * gap + 0.22), cw = c.measureText(ch).width;
    if (q > 0) { const k = lerp(2.6, 1, out(q)); c.save(); c.globalAlpha = clamp(q * 4); c.translate(left + cw / 2, y); c.scale(k, k); c.fillText(ch, 0, 0); c.restore(); }
    left += cw;
  });
}

/** ゲーム画面を枠いっぱいに。`at` を真ん中へ寄せながら、はみ出さない所で止める */
function screen(c, img, box, chapter, p, tall) {
  if (!img) return;
  const cover = Math.max(box.w / img.width, box.h / img.height), z = tall ? lerp(chapter.tall[1], chapter.tall[1] * 1.08, p) : lerp(...chapter.zoom, p);
  const k = cover * Math.max(1, z), W = img.width * k, H = img.height * k, fx = tall ? chapter.tall[0] : lerp(0.5, chapter.at[0], p);
  const x = clamp(box.w / 2 - fx * W, box.w - W, 0), y = clamp(box.h / 2 - lerp(0.5, chapter.at[1], p) * H, box.h - H, 0);
  c.save(); c.beginPath(); c.rect(box.x, box.y, box.w, box.h); c.clip(); c.drawImage(img, box.x + x, box.y + y, W, H); c.restore();
}

function chapter(c, w, h, ch, t, img) {
  const k = t - ch.start, tall = h > w, text = ch.light ? PAPER : INK;
  const fill = () => { c.fillStyle = ch.tone; c.fillRect(0, 0, w, h); };
  const reveal = inOut(seg(k, 0.72, 1.12)), p = seg(t, ch.start + 0.7, ch.end + 0.3);
  if (reveal > 0) {
    if (tall) { c.fillStyle = NIGHT; c.fillRect(0, 0, w, h); }
    const box = tall ? { x: 0, y: h * 0.3, w, h: h * 0.5 } : { x: 0, y: 0, w, h };
    screen(c, img, box, ch, p, tall);
    // 縦長: 画面の上下を斜めに切り、上に大きい字を置く
    if (tall) {
      const s = w * 0.07;
      c.fillStyle = ch.tone; c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); c.lineTo(w, box.y - s * 0.2); c.lineTo(0, box.y + s); c.closePath(); c.fill();
      c.fillStyle = NIGHT; c.beginPath(); c.moveTo(0, box.y + box.h); c.lineTo(w, box.y + box.h - s * 1.2); c.lineTo(w, h); c.lineTo(0, h); c.closePath(); c.fill();
      c.fillStyle = text; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `900 ${w * 0.17}px ${HEAD}`; c.fillText(ch.word, w / 2, h * 0.185);
      c.fillStyle = PAPER; const size = fit(c, ch.line, HEAD, 900, w * 0.88, w * 0.06); c.font = `900 ${size}px ${HEAD}`; c.fillText(ch.line, w / 2, h * 0.865);
    } else {
      // 横長: 左下に、斜めの板。字の面は後から追う
      const H = h * 0.15, y = h * 0.8, big = H * 0.62, small = H * 0.3;
      c.font = `900 ${big}px ${HEAD}`; const a = c.measureText(ch.word).width + H * 0.9;
      c.font = `900 ${small}px ${HEAD}`; const b = c.measureText(ch.line).width + H * 0.7;
      const p1 = out(seg(k, 1.0, 1.4)), p2 = out(seg(k, 1.1, 1.55)), plate = (x0, x1, color) => { c.fillStyle = color; c.beginPath(); c.moveTo(x0 + H * 0.3, y); c.lineTo(x1 + H * 0.3, y); c.lineTo(x1, y + H); c.lineTo(x0, y + H); c.closePath(); c.fill(); };
      c.textBaseline = 'middle'; c.textAlign = 'left';
      if (p2 > 0) { const x = lerp(-b, a, p2); plate(a - H * 0.4, x + b, INK); c.save(); c.beginPath(); c.rect(a, y, Math.max(0, x + b - a), H); c.clip(); c.fillStyle = PAPER; c.font = `900 ${small}px ${HEAD}`; c.fillText(ch.line, x + H * 0.42, y + H * 0.53); c.restore(); }
      if (p1 > 0) { const x = lerp(-a - H, 0, p1); plate(x - H, x + a, ch.tone); c.fillStyle = text; c.font = `900 ${big}px ${HEAD}`; c.fillText(ch.word, x + H * 0.42, y + H * 0.53); }
    }
  }
  // 言葉の面: 右から入り、左へ抜ける
  if (reveal < 1) {
    c.save();
    if (reveal > 0) { leaving(c, w, h, reveal); c.clip(); }
    const inn = out(seg(k, 0, 0.35));
    c.save(); slash(c, w, h, inn); c.fillStyle = INK; c.fill(); c.restore();
    slash(c, w, h, out(seg(k, 0.05, 0.4))); c.clip(); fill();
    c.fillStyle = text; slam(c, ch.word, w / 2, h / 2, fit(c, ch.word, HEAD, 900, w * 0.8, h * 0.3), k - 0.1);
    c.restore();
  }
}

/** オープニングを使わない版の出だし。止まった1枚目（一覧の小さい絵）でも読めるように、最初の言葉は置いてある */
function hook(c, w, h, t) {
  const tall = h > w, a = '今日から、', b = '監督。', cut = inOut(seg(t, 0.35, 0.75)), size = fit(c, a, HEAD, 900, w * (tall ? 0.86 : 0.62), h * 0.3);
  c.fillStyle = PAPER; c.fillRect(0, 0, w, h); c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `900 ${size}px ${HEAD}`; c.fillText(a, w / 2 + size * 0.2, h / 2);
  if (cut <= 0) return;
  c.save(); slash(c, w, h, cut); c.clip(); c.fillStyle = RED; c.fillRect(0, 0, w, h);
  c.fillStyle = PAPER; const big = fit(c, b, HEAD, 900, w * (tall ? 0.86 : 0.7), h * 0.56); slam(c, b, w / 2 + big * 0.2, h / 2, big, t - 0.55, 0.12); c.restore();
}

function ending(c, w, h, t) {
  const k = t - END, tall = h > w, s = Math.hypot(w, h), cx = w / 2;
  c.save(); slash(c, w, h, out(seg(k, 0, 0.4))); c.fillStyle = NIGHT; c.fill(); c.clip();
  // 奥から抜けてくるストライクゾーン
  c.save(); c.translate(cx, h * 0.42); c.strokeStyle = SKY;
  for (let i = 0; i < 7; i += 1) { const d = ((i + k * 0.35) % 7) / 7, z = 0.12 + d * d * 1.5; c.save(); c.rotate(0.16 - d * 0.1); c.globalAlpha = 0.3 * Math.sin(d * Math.PI); c.lineWidth = 3; c.strokeRect(-s * 0.3 * z, -s * 0.36 * z, s * 0.6 * z, s * 0.72 * z); c.restore(); }
  c.restore();
  const lines = tall ? ['NEXT', 'STAGE'] : ['NEXT STAGE'], size = fit(c, lines[lines.length - 1], HEAD, 900, w * (tall ? 0.84 : 0.76), h * 0.3), top = h * (tall ? 0.27 : 0.27);
  c.fillStyle = PAPER; lines.forEach((l, i) => slam(c, l, cx, top + i * size * 0.95, size, k - 0.2 - i * 0.2, 0.045));
  const y = top + (lines.length - 1) * size * 0.95 + size * 0.56, bar = w * (tall ? 0.84 : 0.76), x = cx - bar / 2;
  [[AMBER, 1], [SKY, 0.82], [MINT, 0.64]].forEach(([color, r], i) => { const q = out(seg(k, 0.65 + i * 0.07, 1.15 + i * 0.07)), t0 = s * 0.007, yy = y + i * t0 * 1.6; c.fillStyle = color; c.beginPath(); c.moveTo(x + t0, yy); c.lineTo(x + t0 + bar * r * q, yy); c.lineTo(x + bar * r * q, yy + t0); c.lineTo(x, yy + t0); c.closePath(); c.fill(); });
  // 球: 右から転がってきて、棒の先で止まる
  const b = out(seg(k, 0.8, 1.6)), r = s * 0.036; drawBall(c, lerp(w + r * 2, x + bar - r, b), y + r * 0.9, r, 6 + (1 - b) * 14 + k * 0.6);
  const rise = (from) => out(seg(k, from, from + 0.45));
  const a = rise(1.3), sub = fit(c, '監督になって、日本一へ。', HEAD, 900, w * (tall ? 0.8 : 0.42), h * 0.08), y1 = y + s * (tall ? 0.115 : 0.105);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.globalAlpha = a; c.fillStyle = PAPER; c.font = `900 ${sub}px ${HEAD}`; c.fillText('監督になって、日本一へ。', cx, y1 + (1 - a) * 40);
  // アドレスの板
  const u = rise(1.75), url = 'nextstage-baseball.pages.dev', us = fit(c, url, NUM, 700, w * (tall ? 0.8 : 0.5), h * 0.085), uw = (c.font = `700 ${us}px ${NUM}`, c.measureText(url).width) + us * 1.3, uh = us * 1.55, y2 = y1 + sub * 0.85 + uh * 0.75;
  c.globalAlpha = 1; c.save(); c.translate(cx, y2); c.beginPath(); c.moveTo(-uw / 2 + uh * 0.2, -uh / 2); c.lineTo(-uw / 2 + uh * 0.2 + uw * u, -uh / 2); c.lineTo(-uw / 2 - uh * 0.2 + uw * u, uh / 2); c.lineTo(-uw / 2 - uh * 0.2, uh / 2); c.closePath(); c.fillStyle = AMBER; if (u > 0) c.fill(); c.clip();
  if (u > 0) { c.fillStyle = INK; c.font = `700 ${us}px ${NUM}`; c.fillText(url, 0, us * 0.04); } c.restore();
  const n = rise(2.1), ns = fit(c, '無料・登録なし　ブラウザですぐ遊べます', HEAD, 900, w * (tall ? 0.84 : 0.46), h * 0.05);
  c.globalAlpha = n; c.fillStyle = '#c7d9ea'; c.font = `900 ${ns}px ${HEAD}`; c.fillText('無料・登録なし　ブラウザですぐ遊べます', cx, y2 + uh * 0.5 + ns * 1.4 + (1 - n) * 30);
  c.globalAlpha = 1; c.restore();
}

/** `t` に要るゲーム画面のコマ（最大2枚） */
export function clipsAt(t) {
  const i = CHAPTERS.findIndex((c) => t >= c.start && t < c.end), pick = (c) => `${c.clip}/${String(clamp(c.from + Math.floor((t - c.start) * FPS + 1e-6) - (c.hold || 0), 0, c.last)).padStart(4, '0')}.jpg`;
  if (i < 0) return t >= END && t < END + 0.5 ? [pick(LAST)] : [];
  return [pick(CHAPTERS[i]), ...(i && t < CHAPTERS[i].start + 0.45 ? [pick(CHAPTERS[i - 1])] : [])];
}
export function drawFrame(c, w, h, t, images) {
  const i = CHAPTERS.findIndex((ch) => t >= ch.start && t < ch.end);
  if (t < OPEN) return PLAY ? hook(c, w, h, t) : drawOpening(c, w, h, t + AT.from);
  if (i === 0 && t < CHAPTERS[0].start + 0.45) { if (PLAY) hook(c, w, h, t); else drawOpening(c, w, h, AT.title - 0.001); }
  else if (i > 0 && t < CHAPTERS[i].start + 0.45) chapter(c, w, h, CHAPTERS[i - 1], t, images[1]);
  else if (i < 0 && t < END + 0.5) chapter(c, w, h, LAST, t, images[0]);
  if (i >= 0) return chapter(c, w, h, CHAPTERS[i], t, images[0]);
  return ending(c, w, h, t);
}
