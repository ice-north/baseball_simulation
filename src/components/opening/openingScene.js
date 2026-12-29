// 一人用のオープニングの絵。時刻 `t`（秒）だけで1枚が決まる（乱数も前のコマの覚えも使わない）ので、
// どの時刻でも描けて、飛ばしても止めても崩れない。並べるのは `Opening.jsx`。
//   「野球界を支えているのは…」「アマチュアだ！」（時刻は負）→ 球が迫る → 打って画面が割れる → 打球が球場を越える → 3つの球界 → 題字 → 斜めに開いてタイトル画面

export const AT = { from: -3.9, answer: -1.9, go: -0.45, crack: 2.0, worlds: 4.1, title: 6.2, reveal: 7.6, end: 8.3 };
const WORLD_S = (AT.title - AT.worlds) / 3;
/** 3つの球界。色は「はじめ方を選ぶ」画面（`select.css` の --tone）と同じ */
export const WORLDS = [
  { name: '大学', line: '4年間で、名を残せ。', tone: '#ffb020' },
  { name: '社会人', line: '負けたら、終わり。', tone: '#7cbcff' },
  { name: '独立リーグ', line: 'ここから、プロへ。', tone: '#34d399' },
];
const HEAD = "'Title Head', 'Opening Head', 'Hiragino Sans', 'Yu Gothic', sans-serif";
const NUM = "'Solo Num', 'Arial Narrow', sans-serif";
const INK = '#0e2438', NIGHT = '#143250', TURF = '#2fa866', SAND = '#e9b872', PAPER = '#f4f1e8', RED = '#e2402f';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const lerp = (a, b, p) => a + (b - a) * p;
const outExpo = (p) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p));
const outCubic = (p) => 1 - (1 - p) ** 3;
const inCubic = (p) => p ** 3;
const inOut = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
/** 番号から決まる、ばらけた 0〜1 */
const scatter = (i, k = 1) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

const fill = (c, w, h, color) => { c.fillStyle = color; c.fillRect(0, 0, w, h); };
/** 幅 `width` に収まる字の大きさ */
const fit = (c, text, family, weight, width, max) => {
  c.font = `${weight} 100px ${family}`;
  return Math.min(max, (width / c.measureText(text).width) * 100);
};

// ---- 球 ----
const SEAM = Array.from({ length: 120 }, (_, i) => {
  const a = (i / 120) * Math.PI * 4, A = 0.42;
  const phi = Math.PI / 2 - (Math.PI / 2 - A) * Math.cos(a), lam = a / 2 + A * Math.sin(2 * a);
  return [Math.sin(phi) * Math.cos(lam), Math.sin(phi) * Math.sin(lam), Math.cos(phi)];
});
export function drawBall(c, x, y, r, spin) {
  if (r < 0.5) return;
  const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.65, '#f3f0e6'); g.addColorStop(1, '#b9c0c6');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  if (r < 6) return;
  // 縫い目: 球の面の1本の線を回して、手前を向いた所だけ描く
  const cs = Math.cos(spin), sn = Math.sin(spin), ct = Math.cos(0.5), st = Math.sin(0.5);
  const pts = SEAM.map(([a, b, d]) => {
    const b2 = b * cs - d * sn, d2 = b * sn + d * cs;
    return [a * ct - b2 * st, a * st + b2 * ct, d2];
  });
  c.strokeStyle = RED; c.lineCap = 'round';
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    if (p[2] < 0 || q[2] < 0) continue;
    c.lineWidth = r * 0.022 * (0.4 + p[2]);
    c.beginPath(); c.moveTo(x + p[0] * r, y + p[1] * r); c.lineTo(x + q[0] * r, y + q[1] * r); c.stroke();
    // 糸: 縫い目に直角の短い線
    const dx = q[0] - p[0], dy = q[1] - p[1], n = Math.hypot(dx, dy) || 1, len = 0.07 * p[2];
    c.lineWidth = r * 0.028 * p[2];
    c.beginPath();
    c.moveTo(x + (p[0] - (dy / n) * len - (dx / n) * len * 0.5) * r, y + (p[1] + (dx / n) * len - (dy / n) * len * 0.5) * r);
    c.lineTo(x + p[0] * r, y + p[1] * r);
    c.lineTo(x + (p[0] + (dy / n) * len - (dx / n) * len * 0.5) * r, y + (p[1] - (dx / n) * len - (dy / n) * len * 0.5) * r);
    c.stroke();
  }
}

/** 奥から手前へ抜けていくストライクゾーン。`run` で進み、`twist` でねじれる */
function tunnel(c, w, h, run, twist, alpha) {
  const s = Math.hypot(w, h), zw = s * 0.055, zh = s * 0.068;
  c.save(); c.translate(w / 2, h / 2); c.strokeStyle = '#dbeafe';
  for (let i = 0; i < 26; i += 1) {
    const depth = i + 1 - ((run * 34) % 1), k = 11 / depth;
    c.save(); c.rotate(0.05 * depth * twist); c.globalAlpha = clamp((1 - depth / 26) * 0.75) * alpha;
    c.lineWidth = Math.max(1, k * 0.9);
    c.strokeRect(-zw * k, -zh * k, zw * k * 2, zh * k * 2); c.restore();
  }
  c.restore();
}

// ---- 0. 言葉（0秒より前） ----
/** 1字ずつ、下（`dir` が -1 なら上）からせり上がる1行。右端の x を返す */
function rising(c, text, x, y, size, t, from, gap, dir = 1) {
  c.font = `900 ${size}px ${HEAD}`; c.textAlign = 'left'; c.textBaseline = 'middle';
  [...text].forEach((ch, i) => {
    const q = outExpo(seg(t, from + i * gap, from + 0.45 + i * gap)), cw = c.measureText(ch).width;
    c.save(); c.beginPath(); c.rect(x - size * 0.1, y - size * 0.62, cw + size * 0.2, size * 1.24); c.clip();
    c.fillText(ch, x, y + (1 - q) * size * 1.25 * dir); c.restore();
    x += cw;
  });
  return x;
}
function words(c, w, h, t) {
  const s = Math.hypot(w, h);
  // 問い: 紙の白に濃紺の字。縦に長い画面では2行に分ける。「…」は1つずつ打つ
  fill(c, w, h, PAPER);
  const lines = h > w ? ['野球界を', '支えているのは'] : ['野球界を支えているのは'], tail = lines[lines.length - 1];
  const size = fit(c, `${tail}ああ`, HEAD, 900, w * 0.86, h * 0.14);
  c.fillStyle = INK; c.font = `900 ${size}px ${HEAD}`;
  const left = (w - c.measureText(tail).width - size * 1.3) / 2, top = h / 2 - ((lines.length - 1) * size * 1.4) / 2;
  let end = 0, n = 0;
  lines.forEach((l, i) => { end = rising(c, l, left, top + i * size * 1.4, size, t, AT.from + 0.15 + n * 0.045, 0.045); n += l.length; });
  for (let i = 0; i < 3; i += 1) {
    const q = outExpo(seg(t, AT.answer - 0.95 + i * 0.22, AT.answer - 0.7 + i * 0.22));
    c.fillStyle = WORLDS[i].tone; c.beginPath(); c.arc(end + size * (0.3 + i * 0.4), top + (lines.length - 1) * size * 1.4 + size * 0.3, size * 0.11 * q, 0, 7); c.fill();
  }
  // 答え: 琥珀の面が走り、1字ずつ叩きつける。「！」の点は野球の球
  const a = AT.answer;
  if (t < a) return;
  c.save(); slash(c, w, h, outExpo(seg(t, a, a + 0.4))); c.fillStyle = INK; c.fill(); c.restore();
  c.save(); slash(c, w, h, outExpo(seg(t, a + 0.06, a + 0.46))); c.fillStyle = WORLDS[0].tone; c.fill(); c.restore();
  const go = seg(t, AT.go, 0), text = 'アマチュアだ', big = fit(c, `${text}ア`, HEAD, 900, w * 0.9, h * 0.4), y = h / 2;
  c.font = `900 ${big}px ${HEAD}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  const wide = c.measureText(text).width, x0 = (w - wide - big * 0.62) / 2;
  // 抜けるとき、字は左へ流れながら、次の場面の斜めの面に消される
  const leave = -inCubic(go) * (w + big);
  let x = x0;
  [...text].forEach((ch, i) => {
    const from = a + 0.14 + i * 0.07, q = seg(t, from, from + 0.24), cw = c.measureText(ch).width;
    if (q > 0) { c.save(); c.translate(x + cw / 2 + leave, y); const k = lerp(4, 1, outExpo(q)); c.scale(k, k); c.globalAlpha = clamp(q * 4); c.fillStyle = INK; c.fillText(ch, 0, 0); c.restore(); }
    x += cw;
  });
  const hit = a + 0.62, q = seg(t, hit, hit + 0.2), bx = x + big * 0.34, by = y + big * 0.31;
  if (q > 0) {
    const drop = (1 - outExpo(q)) * -h * 0.7;
    c.save(); c.translate(bx + leave, y + drop); c.beginPath();
    c.moveTo(-big * 0.06, -big * 0.44); c.lineTo(big * 0.19, -big * 0.44); c.lineTo(big * 0.07, big * 0.13); c.lineTo(-big * 0.08, big * 0.13); c.closePath();
    c.fillStyle = RED; c.fill(); c.restore();
  }
  if (go > 0) { c.save(); slash(c, w, h, inOut(go)); c.clip(); pitch(c, w, h, 0, false); c.restore(); }
  if (q > 0) {
    // 球だけが残って、次の場面の奥（画面の真ん中）へ吸い込まれる
    const k = inOut(go);
    drawBall(c, lerp(bx, w / 2, k), lerp(by + (1 - outExpo(q)) * -h * 0.7, h / 2, k), lerp(big * 0.12, s * 0.004, k), t * 9);
  }
}

// ---- 1. 球が迫る ----
function pitch(c, w, h, t, ball = true) {
  const s = Math.hypot(w, h), p = clamp(t / AT.crack);
  const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, s * 0.6);
  g.addColorStop(0, '#2d6293'); g.addColorStop(1, NIGHT);
  fill(c, w, h, g);
  // 進み方: 速く入り、当たる直前だけ止まったように遅くなる
  const run = t < 1.35 ? inOut(t / 1.35) * 0.9 : lerp(0.9, 1, (t - 1.35) / 0.65);
  tunnel(c, w, h, run, 1 - run, clamp(t / 0.3));
  c.save(); c.translate(w / 2, h / 2); c.strokeStyle = '#dbeafe';
  // 流れる光の筋
  for (let i = 0; i < 46; i += 1) {
    const a = scatter(i) * Math.PI * 2, q = (scatter(i, 2) + run * (2.4 + scatter(i, 3) * 2)) % 1, r = q ** 2 * s * 0.6;
    const len = (0.03 + 0.16 * q) * s * (t < 1.35 ? 1 : 0.25);
    c.globalAlpha = q * 0.65; c.lineWidth = 1 + q * 3;
    c.beginPath(); c.moveTo(Math.cos(a) * r, Math.sin(a) * r); c.lineTo(Math.cos(a) * (r + len), Math.sin(a) * (r + len)); c.stroke();
  }
  c.restore();
  // 球速
  const speed = Math.round(152 * outCubic(seg(t, 0.1, 1.35)));
  const size = fit(c, '152', NUM, 700, w * 0.86, h * 0.72);
  c.save(); c.translate(w / 2, h / 2); c.scale(1 + 0.12 * p, 1 + 0.12 * p); c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `700 ${size}px ${NUM}`; c.globalAlpha = 0.9 * seg(t, 0.1, 0.4);
  c.lineWidth = Math.max(2, size * 0.008); c.strokeStyle = '#ffffff'; c.strokeText(String(speed), 0, size * 0.04);
  c.fillStyle = `rgba(255,255,255,${0.1 + 0.9 * seg(t, 1.3, 1.36) * (1 - seg(t, 1.4, 1.75) * 0.75)})`; c.fillText(String(speed), 0, size * 0.04);
  c.font = `700 ${size * 0.13}px ${NUM}`; c.fillStyle = '#fff'; c.textAlign = 'right'; c.fillText('km/h', Math.min(size * 0.72, w * 0.42), size * 0.5);
  c.restore();
  const r = s * (0.004 + 0.13 * inCubic(clamp(t / 1.35)) + 0.05 * seg(t, 1.35, 1.88) + 1.1 * inCubic(seg(t, 1.86, AT.crack)));
  if (ball) drawBall(c, w / 2, h / 2 + s * 0.02 * Math.sin(p * 3), r, t < 1.35 ? t * 17 : 1.35 * 17 + (t - 1.35) * 2.6);
}

/** 打った瞬間: 画面が白い破片に割れて飛ぶ */
function shards(c, w, h, t) {
  const p = seg(t, AT.crack, AT.crack + 0.75);
  if (p >= 1) return;
  const s = Math.hypot(w, h), n = 18, rings = [0, 0.16, 0.38, 1.1];
  const angle = (i) => ((i % n) + scatter(i % n, 5) * 0.6) * ((Math.PI * 2) / n);
  c.save(); c.translate(w / 2, h / 2);
  for (let k = 0; k < 3; k += 1) for (let i = 0; i < n; i += 1) {
    const id = k * n + i, a = angle(i), b = angle(i + 1) + (i === n - 1 ? Math.PI * 2 : 0), m = (a + b) / 2;
    const out = outCubic(p) * s * (0.25 + scatter(id, 6) * 0.6) + p * p * s * 0.35, r0 = rings[k] * s, r1 = rings[k + 1] * s, cr = (r0 + r1) / 2;
    c.save(); c.translate(Math.cos(m) * (cr + out), Math.sin(m) * (cr + out)); c.rotate((scatter(id, 7) - 0.5) * 5 * p);
    const k2 = 1 - p * 0.65; c.scale(k2, k2 * Math.cos(p * 2.4 * scatter(id, 8)));
    const at = (r, q) => [Math.cos(q) * r - Math.cos(m) * cr, Math.sin(q) * r - Math.sin(m) * cr];
    c.beginPath(); c.moveTo(...at(r0, a)); c.lineTo(...at(r1, a)); c.lineTo(...at(r1, b)); c.lineTo(...at(r0, b)); c.closePath();
    c.fillStyle = scatter(id, 9) < 0.16 ? RED : scatter(id, 9) < 0.45 ? '#d5dde4' : '#ffffff'; c.fill(); c.restore();
  }
  c.restore();
}

// ---- 2. 打球が球場を越える（3Dの線画） ----
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** カメラ `eye` から `look` を見て、[x, y, 奥行き] に写す */
export function camera(eye, look, w, h) {
  const f = norm(sub(look, eye)), r = norm(cross([0, 1, 0], f)), u = cross(f, r), k = Math.max(h, w * 0.7) * 0.95;
  return (p) => { const d = sub(p, eye), z = dot(d, f); return [w / 2 + (dot(d, r) / z) * k, h / 2 - (dot(d, u) / z) * k, z]; };
}
const polar = (deg, m, y = 0) => [Math.sin((deg * Math.PI) / 180) * m, y, Math.cos((deg * Math.PI) / 180) * m];
const fence = (deg, y = 0) => polar(deg, 99 + 23 * Math.cos((deg * Math.PI) / 90) ** 2, y);
const ballAt = (p) => polar(-16, 150 * p, 1 + 42 * 4 * p * (1 - p * 0.93) * 0.93);
const FULL = 134; // 距離の数字の行き着く先

function flight(c, w, h, t) {
  fill(c, w, h, PAPER);
  const p = seg(t, AT.crack, AT.worlds), fly = outCubic(seg(t, AT.crack + 0.02, AT.worlds - 0.1)) * 0.98;
  const ball = ballAt(fly), up = inOut(clamp(p * 1.1));
  const eye = [lerp(2, 62, up), lerp(2.2, 58, up), lerp(-13, -16, up)];
  const see = camera(eye, [ball[0] * 0.7, ball[1] * lerp(0.52, 0.5, up), Math.max(12, ball[2] * lerp(1, 0.8, up))], w, h);
  const line = (points, color, width, close = false) => {
    c.beginPath(); let pen = false;
    for (const q of points) { const [x, y, z] = see(q); if (z < 0.6) { pen = false; continue; } if (pen) c.lineTo(x, y); else c.moveTo(x, y); pen = true; }
    if (close) c.closePath();
    c.strokeStyle = color; c.lineWidth = width; c.lineJoin = 'round'; c.stroke();
  };
  const draw = outExpo(seg(t, AT.crack + 0.05, AT.crack + 0.9)), u = Math.min(w, h) / 900 + 0.35;
  const area = (points, color) => {
    // 目の後ろへ回った角は、手前の面で切る
    const near = 0.6, f = norm(sub([ball[0] * 0.7, ball[1] * lerp(0.52, 0.5, up), Math.max(12, ball[2] * lerp(1, 0.8, up))], eye)), out = [];
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length], za = dot(sub(a, eye), f) - near, zb = dot(sub(b, eye), f) - near;
      if (za >= 0) out.push(a);
      if (za * zb < 0) { const k = za / (za - zb); out.push(a.map((v, n) => lerp(v, b[n], k))); }
    });
    c.beginPath(); out.forEach((q, i) => { const [x, y] = see(q); if (i) c.lineTo(x, y); else c.moveTo(x, y); }); c.closePath(); c.fillStyle = color; c.fill();
  };
  const fan = (m) => [polar(0, 0), ...Array.from({ length: 25 }, (_, i) => (m ? polar(-45 + i * 3.75, m * draw) : fence(-45 + i * 3.75).map((v) => v * draw)))];
  area(fan(0), TURF); area(fan(46), SAND);
  area([polar(0, 2), polar(43, 25.5), polar(0, 36), polar(-43, 25.5)].map((q) => q.map((v) => v * draw)), TURF);
  // 距離の輪と、方角の線
  for (let m = 15; m <= 165; m += 15) line(Array.from({ length: 31 }, (_, i) => polar(-60 + i * 4 * draw, m)), 'rgba(14,36,56,0.16)', 1.2 * u);
  for (let a = -60; a <= 60; a += 15) line(Array.from({ length: 12 }, (_, i) => polar(a, 3 + i * 14.6 * draw)), 'rgba(14,36,56,0.16)', 1.2 * u);
  // 白線・塁・柵
  for (const a of [-45, 45]) line(Array.from({ length: 24 }, (_, i) => polar(a, (99 / 23) * i * draw)), INK, 4 * u);
  line([polar(0, 0), polar(45, 27.4 * draw), polar(0, 38.8 * draw), polar(-45, 27.4 * draw), polar(0, 0)], INK, 4 * u);
  line(Array.from({ length: 25 }, (_, i) => polar(-45 + i * 3.75, 45 * draw)), 'rgba(14,36,56,0.45)', 2.5 * u);
  for (let i = 0; i <= 36; i += 1) {
    const a = -45 + i * 2.5, rise = 7 * outExpo(seg(t, AT.crack + 0.35 + i * 0.012, AT.crack + 0.95 + i * 0.012));
    line([fence(a), fence(a, rise)], INK, 1.8 * u);
    if (i < 36) line([fence(a, rise), fence(a + 2.5, rise)], INK, 4 * u);
  }
  // 打球の線: 後ろほど細い
  const N = 60; let last = null;
  c.lineCap = 'round'; c.strokeStyle = RED;
  for (let i = 0; i <= N; i += 1) {
    const q = see(ballAt((fly * i) / N));
    if (last && q[2] > 0.6 && last[2] > 0.6) { c.lineWidth = (3 + 19 * (i / N)) * u; c.beginPath(); c.moveTo(last[0], last[1]); c.lineTo(q[0], q[1]); c.stroke(); }
    last = q;
  }
  const [bx, by, bz] = see(ball);
  c.fillStyle = INK; c.beginPath(); c.arc(bx, by, clamp(2600 / bz, 16, 60) * u + 3 * u, 0, 7); c.fill();
  drawBall(c, bx, by, clamp(2600 / bz, 16, 60) * u, t * 14);
  // 影
  const foot = see([ball[0], 0, ball[2]]);
  if (foot[2] > 0.6) { c.fillStyle = 'rgba(14,36,56,0.28)'; c.beginPath(); c.ellipse(foot[0], foot[1], 13 * u, 5 * u, 0, 0, 7); c.fill(); }
  // 飛距離
  const size = Math.min(w * 0.25, h * 0.3), meters = Math.round(FULL * clamp((150 * fly) / FULL)), far = meters >= FULL;
  c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = far ? RED : INK; c.font = `700 ${size}px ${NUM}`;
  const x = w * 0.06, y = h * 0.07 + size * 0.72; c.fillText(String(meters), x, y);
  const nw = c.measureText(String(meters)).width; c.font = `700 ${size * 0.4}px ${NUM}`; c.fillText('m', x + nw + size * 0.06, y);
}

// ---- 3. 3つの球界 ----
/** 右から入る斜めの面。`p` 0→1 で画面を覆う */
function slash(c, w, h, p) {
  const lean = h * 0.36, x = lerp(w + lean, -lean, p);
  c.beginPath(); c.moveTo(x + lean, 0); c.lineTo(w * 2 + lean, 0); c.lineTo(w * 2, h); c.lineTo(x, h); c.closePath();
}
function world(c, w, h, i, t) {
  const { name, line, tone } = WORLDS[i], from = AT.worlds + i * WORLD_S, wipe = outExpo(seg(t, from, from + 0.42)), k = t - from;
  c.save(); slash(c, w, h, wipe); c.fillStyle = PAPER; c.fill();
  slash(c, w, h, outExpo(seg(t, from + 0.05, from + 0.47))); c.fillStyle = tone; c.fill(); c.clip();
  // 地に流れる輪郭の字
  const row = h / 4.2; c.font = `900 ${row * 0.86}px ${HEAD}`; c.textAlign = 'left'; c.textBaseline = 'middle';
  c.strokeStyle = 'rgba(14,36,56,0.2)'; c.lineWidth = 2;
  const unit = c.measureText(`${name}　`).width || row;
  for (let j = 0; j < 5; j += 1) {
    const move = (j % 2 ? 1 : -1) * k * row * 1.6;
    for (let x = ((move % unit) - unit) % unit - unit; x < w + unit; x += unit) c.strokeText(name, x, row * (j + 0.35));
  }
  const size = fit(c, name, HEAD, 900, w * 0.84, h * 0.5), chars = [...name];
  c.font = `900 ${size}px ${HEAD}`; c.fillStyle = INK;
  let x = (w - c.measureText(name).width) / 2 - k * size * 0.08;
  chars.forEach((ch, n) => {
    const q = outExpo(seg(t, from + 0.1 + n * 0.035, from + 0.5 + n * 0.035)), cw = c.measureText(ch).width;
    c.save(); c.beginPath(); c.rect(x - size * 0.1, h * 0.46 - size * 0.62, cw + size * 0.2, size * 1.24); c.clip();
    c.fillText(ch, x, h * 0.46 + (1 - q) * size * 1.2 * (n % 2 ? 1 : -1)); c.restore();
    x += cw;
  });
  // 一言は、紺の札で左から
  const ls = fit(c, line, HEAD, 900, w * 0.7, Math.min(h * 0.075, 64)), q = outExpo(seg(t, from + 0.2, from + 0.55));
  c.font = `900 ${ls}px ${HEAD}`; const lw = c.measureText(line).width + ls * 1.6, lx = (w - lw) / 2, ly = h * 0.46 + size * 0.5 + ls * 1.5;
  c.save(); c.beginPath(); c.rect(lx - ls, ly - ls * 1.1, (lw + ls * 2) * q, ls * 2.2); c.clip();
  c.transform(1, 0, -0.2, 1, ly * 0.2, 0); c.fillStyle = INK; c.fillRect(lx, ly - ls, lw, ls * 2);
  c.transform(1, 0, 0.2, 1, -ly * 0.2, 0); c.fillStyle = tone; c.fillText(line, lx + ls * 0.8, ly + ls * 0.04); c.restore();
  c.restore();
}

// ---- 4. 題字 ----
/** `letters`: タイトル画面の題字の1字ずつの場所 `[{ ch, x, y, size }]`（x・y は字の真ん中） */
function title(c, w, h, t, places) {
  // まず画面の真ん中に大きく置き、開くときにタイトル画面の題字の場所へ縮む
  const go = inOut(seg(t, AT.reveal - 0.25, AT.end - 0.2)), big = places.length ? Math.min(h * 0.34, w / (places.length * 0.79)) : 0;
  const letters = places.map((l, i) => {
    const size = lerp(big, l.size, go);
    return { ...l, size, x: lerp(w / 2 + (i - (places.length - 1) / 2) * big * 0.66 + (i > 3 ? 0.14 : -0.14) * big, l.x, go), y: lerp(h * 0.5, l.y, go), font: l.font.replace(/[\d.]+px/, `${size}px`) };
  });
  const open = inOut(seg(t, AT.reveal, AT.end)), s = Math.hypot(w, h);
  const lean = h * 0.36;
  c.save();
  // 紺の地は、終わりに斜めの割れ目から左右へ開く
  const cover = outExpo(seg(t, AT.title, AT.title + 0.4));
  for (const side of [-1, 1]) {
    const dx = side * open * (w / 2 + lean);
    c.beginPath();
    if (side < 0) { c.moveTo(-w, 0); c.lineTo(w / 2 + lean / 2 + dx + 1, 0); c.lineTo(w / 2 - lean / 2 + dx + 1, h); c.lineTo(-w, h); }
    else { c.moveTo(w * 2, 0); c.lineTo(w / 2 + lean / 2 + dx, 0); c.lineTo(w / 2 - lean / 2 + dx, h); c.lineTo(w * 2, h); }
    c.closePath();
    if (cover < 1) { c.save(); slash(c, w, h, cover); c.clip(); c.beginPath(); c.rect(0, 0, w, h); c.fillStyle = NIGHT; c.fill(); c.restore(); }
    else { c.fillStyle = NIGHT; c.fill(); if (open > 0) { c.strokeStyle = '#fff'; c.lineWidth = 5; c.stroke(); } }
  }
  if (open <= 0) tunnel(c, w, h, seg(t, AT.title, AT.reveal) * 0.5, 0.4, 0.4 * cover);
  // 3つの色の帯が題字の高さを走り抜ける
  const mid = letters.reduce((a, l) => a + l.y, 0) / (letters.length || 1) || h * 0.4;
  WORLDS.forEach(({ tone }, i) => {
    const a = AT.title + 0.12 + i * 0.07, head = outCubic(seg(t, a, a + 0.55)), tail = inOut(seg(t, a + 0.2, a + 0.75)), th = s * 0.075, y = mid + (i - 1) * th * 1.25;
    if (tail >= 1) return;
    const skew = th * 0.36;
    c.beginPath(); c.moveTo(w * 1.1 * tail + skew, y - th / 2); c.lineTo(w * 1.1 * head + skew, y - th / 2); c.lineTo(w * 1.1 * head - skew, y + th / 2); c.lineTo(w * 1.1 * tail - skew, y + th / 2); c.closePath();
    c.fillStyle = tone; c.fill();
  });
  // 1字ずつ、手前から落ちてくる
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  letters.forEach(({ ch, x, y, size, font, base = 0.36 }, i) => {
    const a = AT.title + 0.3 + i * 0.06, q = seg(t, a, a + 0.3);
    if (q <= 0) return;
    const k = lerp(7, 1, outExpo(q));
    c.save(); c.translate(x, y); c.scale(k, k); c.globalAlpha = clamp(q * 3) * (1 - seg(t, AT.end - 0.2, AT.end));
    c.font = font; c.fillStyle = PAPER; c.fillText(ch, 0, size * base);
    const flash = 1 - seg(t, a + 0.14, a + 0.45);
    if (flash > 0) { c.globalAlpha *= flash; c.fillStyle = WORLDS[i % 3].tone; c.fillText(ch, 0, size * base); }
    c.restore();
  });
  // 最後の1字が落ちた所から広がる輪
  const ring = seg(t, AT.title + 0.95, AT.title + 1.5);
  if (ring > 0 && ring < 1) { c.globalAlpha = 1 - ring; c.strokeStyle = '#fff'; c.lineWidth = 6 * (1 - ring) + 1; c.beginPath(); c.ellipse(w / 2, mid, outCubic(ring) * s * 0.6, outCubic(ring) * s * 0.2, 0, 0, 7); c.stroke(); }
  c.restore();
}

/** 時刻 `t` の1枚を描く。`AT.reveal` から後は、開いた所が透けて下の画面が見える */
export function drawOpening(c, w, h, t, letters = []) {
  c.clearRect(0, 0, w, h);
  c.save();
  // 打った瞬間と題字がそろった瞬間だけ、画面が短く揺れる
  const shake = (at, amp) => { const p = t - at; return p < 0 || p > 0.35 ? 0 : amp * (1 - p / 0.35) * Math.sin(p * 95); };
  const j = shake(AT.crack, h * 0.022) + shake(AT.title + 0.95, h * 0.008) + shake(AT.answer + 0.68, h * 0.014);
  // 揺れたときに端が切れないよう、少し大きく描く
  if (j) { const k = 1 + (Math.abs(j) * 2.4) / Math.min(w, h); c.translate(w / 2, h / 2); c.scale(k, k); c.translate(-w / 2, -h / 2); }
  if (t < 0) { if (j) c.translate(0, j); words(c, w, h, t); } else if (t < AT.crack) pitch(c, w, h, t);
  else if (t < AT.title + 0.4) {
    if (j) c.translate(j, j * 0.6);
    if (t < AT.worlds + 0.42) flight(c, w, h, t);
    const now = Math.floor((t - AT.worlds) / WORLD_S);
    for (let i = Math.max(0, now - 1); i <= Math.min(2, now); i += 1) if (t >= AT.worlds) world(c, w, h, i, t);
    shards(c, w, h, t);
  }
  if (t >= AT.title) { if (j && t >= AT.title + 0.4) c.translate(0, j); title(c, w, h, t, letters); }
  c.restore();
}
