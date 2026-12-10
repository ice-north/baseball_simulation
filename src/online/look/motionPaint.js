// ============================================================
// 新しい見た目「動きで見る」: 1コマを描く。
//
// `makeStage` で場面の用意（動き・カメラ・ユニフォームの色）をし、`paintFrame` が時間 t の絵を描く。
// 重ねる順: 球場（描き置き）→ スコアボードの字 → 客席のフラッシュ → 土ぼこり → 球の影 →
// 人（奥から）→ 球と尾 → 打った瞬間の光・花火 →
// 画面に貼る物（四隅の暗がり・打者の名札・点の「+1」・文字の帯）。
//
// ⚠ 動きの中身は `playMotion.js`、カメラは `motionCamera.js`、姿勢は `motionPose.js` が決める。
//    ここと `motionFigure.js`・`motionStadium.js` は描くだけ（React を知らない。検査や見本からも呼べる）。
// ============================================================
import { hash, rng } from './rng.js';
import { shade } from './art.js';
import { motionOf, foulMotionOf, sample, CONTACT, PITCH_RELEASE } from './playMotion.js';
import { reliefMotionOf } from './motionRelief.js';
import { cameraTrack, cameraAt, replayTrack, project, figureM, WORLD_W, WORLD_H, VIEW_W, VIEW_H, FIGURE_M } from './motionCamera.js';
import { actorsAt, holderAt, batterBoxOf } from './motionPose.js';
import { drawFigure, kitOf } from './motionFigure.js';
import { shadowAt } from './motionField.js';
import { paintStadium, scoreboardRect } from './motionStadium.js';
import { isWalkOff, finePlay } from './playCall.js';

const HEAD_FONT = 'LookHead, "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
const BODY_FONT = 'LookJP, "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
const NUM_FONT = 'LookNum, "Arial Narrow", Arial, sans-serif';
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOut = (v) => 1 - (1 - clamp01(v)) ** 3;
const backOut = (v) => {
  const u = clamp01(v) - 1;
  return 1 + 2.2 * u * u * u + 1.2 * u * u;
};

/** 角の丸い四角の道（`ctx.roundRect` は古い Safari に無い） */
function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---- 球場の描き置き（試合ごとに1枚。2試合ぶんまで覚える） ----
const STADIUMS = new Map();
/**
 * 球場の絵（世界の絵を `scale` 倍で描いた canvas）。
 * @returns `{ canvas, spots }` | null（canvas が使えない所）
 */
export function stadiumOf({ home, away, scene, scale, tag = '' }) {
  if (typeof document === 'undefined') return null;
  // `tag` は字が読めたかどうか（読める前に描いた絵を使い回さない）
  const key = `${home.name}|${home.c1}|${home.mono}|${away.name}|${away.c1}|${scene}|${scale}|${tag}`;
  const hit = STADIUMS.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(WORLD_W * scale);
  canvas.height = Math.round(WORLD_H * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);
  const made = { canvas, ...paintStadium(ctx, { home, away, scene }) };
  if (STADIUMS.size >= 2) STADIUMS.delete(STADIUMS.keys().next().value);
  STADIUMS.set(key, made);
  return made;
}

/**
 * 場面の用意。
 * @param scene `liveScenes` の1つ、`before` その前の塁
 * @param home, away 球団の見た目（`teamLook`）。`names` は `{ home, away }` スコアボードの短い名前
 * @param homerNo 本塁打なら今季何号か（`playCall.js` の `homerNumberOf`。記録の無い試合は null）
 */
// change: その打席の頭の交代（`liveBoard`）。投手交代なら、打席の前に継投の場面（`motionRelief.js`）を流す
export function makeStage({ scene, before, home, away, names, numbers = null, homerNo = null, change = null }) {
  const motion = withFinePlay(withWalkOff(withHomerCaption(motionOf(scene, before), scene, homerNo), scene), scene);
  const offenseHome = scene.offense === 'home';
  const off = offenseHome ? home : away;
  const def = offenseHome ? away : home;
  const kits = {
    fielder: kitOf(def, !offenseHome, 'fielder'),
    pitcher: kitOf(def, !offenseHome, 'pitcher'),
    catcher: kitOf(def, !offenseHome, 'catcher'),
    runner: kitOf(off, offenseHome, 'runner'),
    coach: kitOf(off, offenseHome, 'coach'),
    umpire: kitOf(off, false, 'umpire'),
  };
  const r = rng(hash(`fx:${scene.inning}${scene.half}:${scene.batter?.name || ''}:${scene.code}`));
  // 花火（本塁打）: 上がる場所と色
  const homer = motion.events.find((e) => e.kind === 'homer');
  const fireworks = homer
    ? Array.from({ length: 6 }, (_, i) => ({
        t: homer.t + 0.15 + i * 0.38,
        x: 110 + r() * 420,
        y: 34 + r() * 70,
        color: [off.c2, '#fde68a', '#ffffff', shade(off.c1, 0.45), '#fca5a5', off.c2][i],
        seed: Math.floor(r() * 1e6),
      }))
    : [];
  // 紙吹雪（本塁打。先方 Issue #28 の4段目）: 窓の上から舞い落ちる紙。数を絞る（スマホで重くしない）
  // ⚠ 乱数は花火・観客とは別の列から引く（前からの花火の場所・色を変えない）
  const rc = rng(hash(`confetti:${scene.inning}${scene.half}:${scene.batter?.name || ''}`));
  // サヨナラ（本塁打でない）は、決勝点が入ったところで舞う
  const burst = homer ? homer.t : motion.walkOff ? motion.walkOff.t : null;
  const confetti = burst != null
    ? Array.from({ length: CONFETTI }, (_, i) => ({
        t: burst + 0.1 + rc() * 0.9,
        x: rc() * VIEW_W,
        fall: 34 + rc() * 30,
        sway: 6 + rc() * 10,
        spin: 4 + rc() * 8,
        w: 2.4 + rc() * 2.2,
        color: [off.c1, off.c2, '#fde047', '#ffffff'][i % 4],
        seed: rc() * 6.28,
      }))
    : [];
  // 切れるファウル（ファウルのあった打席だけ。決着の打席の前に1本。先方 Issue #28）。`lead` 秒ぶん先に流し、
  // そのあと決着の動きを頭から流す（動きの時間は打席ごとに 0 から数える作りなので、2つをつなぐ）
  const foulMotion = foulMotionOf(scene, before);
  // 継投の場面（先方 Issue #30 の C）: いちばん頭に流す。カメラは頭の引いた所（9人が入る）のまま動かさない
  const reliefMotion = reliefMotionOf(scene, before, change);
  const relief = reliefMotion ? { motion: reliefMotion, camera: stillCamera(reliefMotion), length: reliefMotion.duration } : null;
  const reliefLength = relief ? relief.length : 0;
  const foul = foulMotion ? { motion: foulMotion, camera: cameraTrack(foulMotion), from: reliefLength } : null;
  const lead = reliefLength + (foul ? foulMotion.duration : 0);
  // きわどい判定で一瞬止める（流す時計だけ長くなる）
  const closeCall = closeCallOf(motion, scene);
  const freeze = closeCall ? { at: lead + closeCall.t, hold: FREEZE_HOLD, call: closeCall } : null;
  return { scene, motion, camera: cameraTrack(motion), relief, foul, lead, length: lead + motion.duration + (freeze ? freeze.hold : 0), freeze, kits, off, def, home, away, names: names || { home: '', away: '' }, numbers, offenseHome, fireworks, confetti, seed: Math.floor(r() * 1e6) };
}

/** 動かないカメラ（頭の引いた所のまま。継投の場面） */
function stillCamera(motion) {
  const [first] = cameraTrack({ ...motion, duration: 0 });
  return [first, [motion.duration, first[1], first[2], first[3]]];
}

/** 紙吹雪の枚数（本塁打だけ） */
export const CONFETTI = 56;
/** 紙吹雪が舞う長さ（秒） */
const CONFETTI_LIFE = 3.4;

/**
 * 本塁打の大きな文字の下に、今季何号と飛距離の行（`note`）を足す（先方 Issue #28 の4段目「今季○号」「飛距離○m」）。
 * ⚠ 上の行（ツーランなど）に足すと横に長くなり、右上のスコアボードに重なる。下に別の行で出す。
 * 号数は記録のある試合だけ、飛距離は記録の打球（`batted.dist`）。どちらも無ければそのまま
 */
export function withHomerCaption(motion, scene, homerNo) {
  const dist = Number.isFinite(scene?.batted?.dist) ? Math.round(scene.batted.dist) : null;
  if (!homerNo && !dist) return motion;
  const marks = motion.marks.map((m) =>
    m.tone === 'homer'
      ? { ...m, note: [homerNo ? `今季${homerNo}号` : null, dist ? `飛距離${dist}m` : null].filter(Boolean).join('　') }
      : m,
  );
  return { ...motion, marks };
}

/** サヨナラで決まった後に見せる長さ（秒。集まる人と大きな文字） */
export const WALK_OFF_HOLD = 3.6;
// 大きな文字の上の小さな行（「サヨナラ」は大きな文字にあるので、何で決まったかだけ）
const WALK_OFF_SUB = { 本: 'ホームラン', 安: 'タイムリー', 二: 'タイムリーツーベース', 三: 'タイムリースリーベース', 四: '押し出し', 死: '押し出し' };

/**
 * サヨナラ（先方 Issue #28 の4段目）の印を動きに足す: `walkOff` `{ t: 決勝点が入る時, side: 攻める側のベンチ（本拠地 +1） }`、
 * 「サヨナラ！」の大きな文字、決まった後に見せる長さ。サヨナラでなければそのまま。
 * ⚠ 動きの計算（`playMotion.js`）は場面の点差を見ない。サヨナラかどうかは実況と同じ `isWalkOff` で決める
 */
export function withWalkOff(motion, scene) {
  if (!scene || !isWalkOff(scene) || !motion.scoreTimes?.length) return motion;
  const off = scene.offense;
  const def = off === 'home' ? 'away' : 'home';
  // 決勝点 = 前に出た点（同点から1点目・1点差から2点目…）
  // ⚠ 本塁打は走者が打った直後から本塁へ向かうので、走者の生還は球がスタンドに入る前になる。
  //    本塁打は打者が本塁を踏む時（いちばん後に入る点）を決勝点の時にする
  const need = Math.max(1, scene.scoreBefore[def] - scene.scoreBefore[off] + 1);
  const t = scene.code === '本' ? motion.scoreTimes[motion.scoreTimes.length - 1] : motion.scoreTimes[Math.min(need, motion.scoreTimes.length) - 1];
  const side = off === 'home' ? 1 : -1;
  const sub = WALK_OFF_SUB[scene.code] || null;
  // 「タイムリー」「n点」の帯は外す（何で決まったかは「サヨナラ！」の上の行に出す。帯が後から出てサヨナラの文字を隠さない）
  const marks = [...motion.marks.filter((m) => m.tone !== 'run'), { t: t + 0.25, text: 'サヨナラ！', tone: 'walkoff', sub }].sort((a, b) => a.t - b.t);
  return { ...motion, marks, walkOff: { t, side }, duration: Math.max(motion.duration, t + WALK_OFF_HOLD) };
}

/** きわどい判定とみなす、走者の滑りこみと送球の着く時の差（秒） */
export const CLOSE_GAP = 0.2;
/** きわどい判定で止めている長さ（秒。流す時計で数える。動きの時間は止まる） */
export const FREEZE_HOLD = 0.6;

/**
 * きわどい判定（先方 Issue #28 の4段目「走塁」）: 本塁への滑りこみと返球・盗塁を刺す送球が、ほぼ同時に塁へ着く場面。
 * `{ t: 止める時, base, out, x, y }`、無ければ null。止める時は、滑りこみと球の真ん中で、アウトなら球が着く前（タッチ・審判のしぐさ・「アウト」の文字の前）、
 * セーフなら走者が着く前（点が入る前）。結果が出る前の一瞬で止める。
 * ⚠ スローのリプレイには戻さない（#147 でやめた）。止めるのは流す側の時計だけ（`playClock`）で、動きの時間は変えない
 */
export function closeCallOf(motion, scene) {
  let best = null;
  for (const th of motion.throws || []) {
    if (th.wild || !th.base || th.base === 1) continue;
    // 本塁と、盗塁を刺す送球だけ（ほかの塁の刺殺は数が多いので、見どころに絞る）
    if (th.base !== 4 && scene?.code !== '刺') continue;
    for (const r of motion.runners) {
      if (!r.slide) continue;
      const arrive = r.slide[1];
      const p = sample(r.track, arrive);
      if (Math.hypot(p[0] - th.to[0], p[1] - th.to[1]) > 3) continue;
      const gap = Math.abs(arrive - th.end);
      if (gap > CLOSE_GAP || (best && best.gap <= gap)) continue;
      const out = r.outAt != null;
      const mid = (arrive + th.end) / 2;
      // ⚠ アウトは球が着く直前（着いた時に捕手のタッチと審判のしぐさが始まる）、セーフは走者が着く直前（点が入る前）
      best = { gap, t: Math.min(mid, (out ? th.end : arrive) - 0.02), base: th.base, out, x: th.to[0], y: th.to[1] };
    }
  }
  if (!best) return null;
  const { gap, ...call } = best;
  return call;
}

/**
 * 流す時計 `t`（`stage.length` まで）を、描く動きの時間へ写す。きわどい判定の所で `FREEZE_HOLD` 秒だけ止める。
 * `{ t: 描く時, frozen: 止めている割合 0〜1 | null }`。リプレイは止めない
 */
export function playClock(stage, t, replay = false) {
  const f = stage.freeze;
  if (replay || !f || t < f.at) return { t, frozen: null };
  if (t < f.at + f.hold) return { t: f.at, frozen: (t - f.at) / f.hold };
  return { t: t - f.hold, frozen: null };
}

/** 好守で飛びついて捕るとき、球を捕る高さ（m。腹ばいのグラブの高さ）と、足元からグラブまでの横の長さ（m） */
const DIVE_CATCH_Z = 0.45;
const DIVE_REACH = 2.2;
/** 倒れていられる長さがこれより短いなら飛びつかない（文字だけ。倒れてすぐ起きると転んだように見える） */
const DIVE_HOLD_MIN = 0.75;

/**
 * 好守（先方 Issue #28 の4段目）の見せ方を動きに足す: 全力で追って捕った外野フライ（`playCall.js` の `finePlay`）を、
 * 最後に飛びついて捕る形にし、芝のしぶき（`divot`）と「ファインプレー」の小さな文字を出す。好守でなければそのまま。
 * ⚠ 捕った野手がすぐ投げる（タッチアップの返球など）ときは、起き上がる間が無いので飛びつかない（文字だけ）。
 * ⚠ 試合の結果・動きの時間は変えない（捕る時・場所はそのまま。しぐさと球の高さと飾りだけ）
 */
export function withFinePlay(motion, scene) {
  if (!scene || !finePlay(scene, motion)) return motion;
  const { fielder, t } = motion.main;
  const catchAct = motion.acts.find((a) => a.who === fielder && a.kind.startsWith('catch') && Math.abs(a.t - t) < 0.05);
  const spot = motion.main.at;
  const throwAfter = motion.acts.find((a) => a.who === fielder && a.kind === 'throw' && a.t > t - 0.05);
  // 「ファインプレー」は投げた後（投げなければ捕った少し後）。「アウト」の文字を少し見せてから
  const mark = { t: throwAfter ? Math.max(t + 0.7, throwAfter.until ?? throwAfter.t + 0.3) : t + 0.7, text: 'ファインプレー', tone: 'fine' };
  const marks = [...motion.marks, mark].sort((a, b) => a.t - b.t);
  const fine = { t, fielder, dive: false };
  // 倒れていられる長さ: 野手が次に動きだす（チェンジでベンチへ・次の守備へ）か投げる前までに、起き上がり終える
  const track = motion.fielders[fielder];
  let moveAt = t + 1.2;
  for (let s = t + 0.05; s <= t + 1.2; s += 0.05) {
    const p = sample(track, s);
    if (Math.hypot(p[0] - spot[0], p[1] - spot[1]) > 0.15) {
      moveAt = s - 0.05;
      break;
    }
  }
  // 投げずに動きだす（チェンジでベンチへ引き上げる）なら、その野手だけ動きだしを起き上がった後へずらす
  //（球を持って帰るなら球も一緒に）。ずらさないと、倒れた姿のまま地面を滑って見えた
  let fielders = motion.fielders;
  let carried = motion.ball;
  if (!throwAfter && moveAt < t + 1.2) {
    const delay = t + 1.2 - moveAt;
    const holds = (p) => Math.hypot(p[1] - sample(track, p[0])[0], p[2] - sample(track, p[0])[1]) < 1.2;
    carried = motion.ball.map((p) => (p[0] > moveAt && holds(p) ? [p[0] + delay, p[1], p[2], p[3]] : p)).sort((a, b) => a[0] - b[0]);
    // ⚠ 止まっている点を足す（足さないと、動きだす前の点とずらした点の間をゆっくり滑る）
    const still = sample(track, moveAt);
    fielders = motion.fielders.map((tr, n) =>
      n === fielder
        ? [...tr.filter((p) => p[0] <= moveAt), [moveAt, still[0], still[1], 0], [moveAt + delay, still[0], still[1], 0], ...tr.filter((p) => p[0] > moveAt).map((p) => [p[0] + delay, p[1], p[2], p[3]])]
        : tr,
    );
    moveAt = t + 1.2;
  }
  const hold = Math.min(moveAt, throwAfter ? throwAfter.t - 0.3 : Infinity, motion.duration - 0.05) - t;
  if (!catchAct || hold < DIVE_HOLD_MIN) return { ...motion, marks, finePlay: fine };
  // 飛びつく向き: 人形の飛びつく形は画面の左右だけなので、走ってきた向きの左右（球場の x）へ飛ぶ。
  // しぶきも同じ向きへ（走る向きが手前でも、体と同じ側へ跳ねる）
  const before = sample(motion.fielders[fielder], t - 0.35);
  const ux = spot[0] - before[0] < 0 ? -1 : 1;
  const uy = 0;
  const acts = motion.acts.map((a) => (a === catchAct ? { ...a, kind: 'dive', to: [spot[0] + ux * 3, spot[1] + uy * 3], hold } : a));
  // 球はのばしたグラブ（体の先）で捕る
  const glove = [spot[0] + ux * DIVE_REACH, spot[1]];
  const ball = carried.map((p) => (Math.abs(p[0] - t) < 1e-6 ? [p[0], glove[0], glove[1], Math.min(p[3], DIVE_CATCH_Z)] : p));
  // 起き上がるとグラブ（球）は体へ戻る（足さないと、球だけが地面に残って落としたように見えた）
  if (!ball.some((p) => p[0] > t + 1e-6 && p[0] <= t + hold + 1e-6)) {
    const back = sample(fielders[fielder], t + hold);
    ball.push([t + hold, back[0], back[1], 1.0]);
    ball.sort((a, b) => a[0] - b[0]);
  }
  const events = [
    ...motion.events.map((e) => (e.kind === 'catch' && Math.abs(e.t - t) < 0.05 ? { ...e, x: glove[0], y: glove[1], z: DIVE_CATCH_Z } : e)),
    { t: t + 0.12, kind: 'divot', x: spot[0] + ux * 1.2, y: spot[1] + uy * 1.2, ux, uy },
  ].sort((a, b) => a.t - b.t);
  return { ...motion, fielders, acts, ball, events, marks, finePlay: { ...fine, dive: true, hold } };
}

/** 紙吹雪（窓に貼る。本塁打のあと3秒ほど） */
function paintConfetti(ctx, stage, t) {
  if (!stage.confetti?.length) return;
  for (const c of stage.confetti) {
    const age = t - c.t;
    if (age < 0 || age > CONFETTI_LIFE) continue;
    const y = -6 + age * c.fall;
    if (y > VIEW_H + 6) continue;
    const x = c.x + Math.sin(age * 2.4 + c.seed) * c.sway;
    const flip = Math.cos(age * c.spin + c.seed);
    const h = c.w * 0.6 * Math.abs(flip) + 0.3;
    ctx.save();
    ctx.globalAlpha = 1 - clamp01((age - CONFETTI_LIFE + 0.6) / 0.6);
    ctx.fillStyle = c.color;
    ctx.translate(x, y);
    ctx.rotate(age * c.spin * 0.4 + c.seed);
    ctx.fillRect(-c.w / 2, -h / 2, c.w, h);
    ctx.restore();
  }
}

/** 絵の座標 → 画面（窓）の座標 */
const toView = (cam, p) => [(p[0] - cam.x) * cam.zoom + VIEW_W / 2, (p[1] - cam.y) * cam.zoom + VIEW_H / 2];

function paintBoardText(ctx, stage, t) {
  const { scene, motion, names, home, away } = stage;
  const [x, y, w, h] = scoreboardRect();
  const scored = motion.scoreTimes.filter((s) => s <= t).length;
  const score = { ...scene.scoreBefore };
  score[scene.offense] += scored;
  const outs = Math.min(scene.outs, scene.outsBefore + motion.marks.filter((m) => m.tone === 'out' && m.t <= t).length);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const row = h / 2;
  ctx.textBaseline = 'middle';
  [
    ['away', away, names.away],
    ['home', home, names.home],
  ].forEach(([side, look, name], i) => {
    const cy = y + row * (i + 0.5);
    ctx.fillStyle = look.c1;
    ctx.fillRect(x + 3, cy - row * 0.34, 3.2, row * 0.68);
    ctx.fillStyle = look.c2;
    ctx.fillRect(x + 6.2, cy - row * 0.34, 1, row * 0.68);
    // 攻撃中の側に印
    if (scene.offense === side) {
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.moveTo(x + 9.5, cy - 2.6);
      ctx.lineTo(x + 13, cy);
      ctx.lineTo(x + 9.5, cy + 2.6);
      ctx.fill();
    }
    ctx.fillStyle = '#e5e7eb';
    ctx.font = `700 ${row * 0.5}px ${BODY_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(name, x + 15, cy + 0.3, w * 0.4);
    ctx.fillStyle = '#fbbf24';
    ctx.font = `700 ${row * 0.78}px ${NUM_FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(score[side]), x + w * 0.66, cy + 0.6);
  });
  // 回とアウト
  ctx.strokeStyle = 'rgba(148,163,184,0.35)';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.7, y + 3);
  ctx.lineTo(x + w * 0.7, y + h - 3);
  ctx.stroke();
  ctx.fillStyle = '#e5e7eb';
  ctx.textAlign = 'center';
  ctx.font = `700 ${row * 0.46}px ${BODY_FONT}`;
  ctx.fillText(`${scene.inning}回${scene.half === 't' ? '表' : '裏'}`, x + w * 0.85, y + row * 0.5);
  for (let i = 0; i < 2; i++) {
    ctx.fillStyle = i < outs ? '#ef4444' : '#27303f';
    ctx.beginPath();
    ctx.arc(x + w * 0.85 + (i - 0.5) * row * 0.52, y + row * 1.5, row * 0.17, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** 客席のフラッシュ（点が入った・本塁打のあと） */
function paintFlashes(ctx, stage, spots, t) {
  const { motion } = stage;
  let power = 0;
  for (const e of motion.events) {
    if (e.kind === 'homer' && t >= e.t) power = Math.max(power, 1 - clamp01((t - e.t - 2.4) / 1.2));
    if (e.kind === 'score' && t >= e.t) power = Math.max(power, 0.5 * (1 - clamp01((t - e.t - 0.6) / 0.8)));
  }
  if (power <= 0 || !spots.length) return;
  const frame = Math.floor(t * 14);
  const r = rng(stage.seed + frame * 7919);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const n = Math.round(46 * power);
  for (let i = 0; i < n; i++) {
    const [x, y] = spots[Math.floor(r() * spots.length)];
    const s = 0.7 + r() * 1.5;
    ctx.fillStyle = `rgba(255,255,240,${0.55 + r() * 0.45})`;
    ctx.fillRect(x - s / 2, y - s / 2, s, s);
    ctx.fillStyle = 'rgba(255,255,240,0.2)';
    ctx.fillRect(x - s * 1.6, y - 0.2, s * 3.2, 0.4);
  }
  ctx.restore();
}

/**
 * 客席の応援（点が入った・本塁打のあと）。攻める側の色のタオルが上下に揺れる（先方 Issue #17 の3段目「得点の瞬間に客席を揺らす」）。
 * ⚠ 客席の一部（決まった並び）だけ。乱数は場面の種から（開き直しても同じ）
 */
function paintCheer(ctx, stage, spots, t) {
  const { motion } = stage;
  let power = 0;
  for (const e of motion.events) {
    if (e.kind === 'homer' && t >= e.t) power = Math.max(power, clamp01((t - e.t) / 0.4) * (1 - clamp01((t - e.t - 3.2) / 1.2)));
    if (e.kind === 'score' && t >= e.t) power = Math.max(power, 0.75 * clamp01((t - e.t) / 0.3) * (1 - clamp01((t - e.t - 1.4) / 0.9)));
  }
  // サヨナラ（先方 Issue #28 の4段目）: 打った瞬間から客席がざわめき、決まったら最後まで総立ちで揺れる
  const walkOff = motion.walkOff;
  if (walkOff && t >= CONTACT) power = Math.max(power, t < walkOff.t ? 0.55 * clamp01((t - CONTACT) / 0.5) : 1);
  if (power <= 0 || !spots.length) return;
  const r = rng(stage.seed + 104729);
  const colors = [stage.off.c1, stage.off.c2, '#ffffff'];
  const big = walkOff && t >= walkOff.t ? 1.6 : 1;
  const n = Math.min(spots.length, walkOff ? 240 : 160);
  ctx.save();
  for (let i = 0; i < n; i++) {
    const [x, y] = spots[Math.floor(r() * spots.length)];
    const phase = r() * Math.PI * 2;
    const c = colors[Math.floor(r() * colors.length)];
    const lift = Math.abs(Math.sin(t * 9 + phase)) * 2.2 * power * big;
    const sway = Math.sin(t * 6 + phase) * 0.8 * power;
    ctx.globalAlpha = 0.85 * power;
    ctx.fillStyle = c;
    ctx.fillRect(x - 1 + sway, y - 1.6 - lift, 2, 1.2);
  }
  ctx.restore();
}

/** 本塁への滑りこみの土煙: 長さ（秒）・粒の数・広がり・舞い上がる高さの倍率 */
const HOME_DUST = { life: 1.3, n: 16, spread: 2.3, rise: 2 };

/** 土ぼこり（弾んだ所・滑りこんだ塁）と、好守で飛びついた所の芝のしぶき */
function paintDust(ctx, stage, t) {
  for (const e of stage.motion.events) {
    if (e.kind === 'divot') {
      paintDivot(ctx, e, t);
      continue;
    }
    if (e.kind !== 'bounce' && e.kind !== 'slide') continue;
    // 本塁への滑りこみは土煙を大きく・長く（先方 Issue #28 の4段目「走塁」）
    const home = e.kind === 'slide' && Math.hypot(e.x, e.y) < 1.5;
    const life = home ? HOME_DUST.life : e.kind === 'slide' ? 0.85 : 0.5;
    const age = t - e.t;
    if (age < 0 || age > life) continue;
    const u = age / life;
    const r = rng(hash(`dust:${e.t}:${e.x}`));
    const n = home ? HOME_DUST.n : e.kind === 'slide' ? 9 : 5;
    const [sx, sy, s] = project(e.x, e.y, 0);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const d = (0.3 + r() * 1.3) * (home ? HOME_DUST.spread : e.kind === 'slide' ? 1.5 : 0.8) * easeOut(u);
      const rise = (0.2 + r() * 0.9) * u * (home ? HOME_DUST.rise : e.kind === 'slide' ? 1.3 : 0.7);
      // 本塁の土煙は土より明るい色（土の上でも煙と分かる）
      ctx.fillStyle = home ? `rgba(246,232,210,${0.78 * (1 - u)})` : `rgba(226,196,160,${0.55 * (1 - u)})`;
      ctx.beginPath();
      ctx.arc(sx + Math.cos(a) * d * s, sy + Math.sin(a) * d * s * 0.4 - rise * s, s * (home ? 0.5 + 0.8 * u : 0.25 + 0.55 * u) * (0.6 + r() * 0.7) * (home ? 1.4 : 1), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** 芝のしぶき（好守で飛びついた所。滑った向きへ芝と土のかけらが跳ねる） */
const DIVOT_LIFE = 0.9;
function paintDivot(ctx, e, t) {
  const age = t - e.t;
  if (age < 0 || age > DIVOT_LIFE) return;
  const u = age / DIVOT_LIFE;
  const r = rng(hash(`divot:${e.t}:${e.x}`));
  const [sx, sy, s] = project(e.x, e.y, 0);
  // 内野の土の上（投手板から約29mの円の中）なら土、外なら芝が多く跳ねる
  const dirt = Math.hypot(e.x, e.y - 18.4) < 29;
  for (let i = 0; i < 22; i++) {
    // 滑った向き（前）へ広がる。高く跳ねて落ちる
    const spread = (r() - 0.5) * 1.6;
    const ax = e.ux * Math.cos(spread) - e.uy * Math.sin(spread);
    const ay = e.ux * Math.sin(spread) + e.uy * Math.cos(spread);
    const d = (0.6 + r() * 2.6) * easeOut(u);
    const [px, py] = project(e.x + ax * d, e.y + ay * d, 0);
    const up = (0.8 + r() * 1.4) * 4 * u * (1 - u);
    const grass = dirt ? i % 4 === 0 : i % 3 !== 0;
    // ⚠ 芝の上の芝のかけらは同じ色だと見えないので、明るい黄緑にして黒いふちを付ける
    ctx.fillStyle = grass ? `rgba(190,242,100,${0.95 * (1 - u * u)})` : `rgba(120,80,45,${0.95 * (1 - u * u)})`;
    const w = s * (grass ? 0.34 : 0.4) * (0.6 + r() * 0.8);
    ctx.strokeStyle = `rgba(11,18,32,${0.5 * (1 - u * u)})`;
    ctx.lineWidth = s * 0.05;
    ctx.strokeRect(px - w / 2, py - up * s - w / 2, w, w * (grass ? 1.8 : 1));
    ctx.fillRect(px - w / 2, py - up * s - w / 2, w, w * (grass ? 1.8 : 1));
  }
  // 滑った跡の土けむり
  ctx.fillStyle = dirt ? `rgba(226,196,160,${0.6 * (1 - u)})` : `rgba(226,214,180,${0.4 * (1 - u)})`;
  ctx.beginPath();
  ctx.ellipse(sx, sy, s * (0.6 + 1.2 * u), s * (0.25 + 0.4 * u), 0, 0, Math.PI * 2);
  ctx.fill();
}

/** 球（影・尾・球）。野手が持っている間は描かない */
function paintBall(ctx, stage, t, zoom) {
  const { motion } = stage;
  if (holderAt(motion, t)) return;
  const b = sample(motion.ball, t);
  // 影は照明の向きへ、高いほど遠く・大きく・薄く落ちる（高さが分かる。先方 Issue #28 の4段目「球場の空気」）。
  // 高く上がっても見失わない濃さと大きさは残す
  const z = Math.max(0, b[2] || 0);
  const [gx, gy, gs] = project(...shadowAt(b[0], b[1], z), 0);
  const spread = 1 + Math.min(1.2, z * 0.04);
  ctx.fillStyle = `rgba(0,0,0,${0.42 - Math.min(0.12, z * 0.006)})`;
  ctx.beginPath();
  ctx.ellipse(gx, gy, Math.max(gs * 0.45 * spread, 1.6 / zoom), Math.max(gs * 0.17 * spread, 0.7 / zoom), 0, 0, Math.PI * 2);
  ctx.fill();
  const [bx, by, bs] = project(b[0], b[1], b[2]);
  // 打った瞬間は球を大きく描き、白い輪で知らせてから元の大きさへ戻す（見失わないように。先方 Issue #21）。
  // ふだんも画面で直径3画素より小さくしない
  const hit = motion.events.some((e) => e.kind === 'contact') && t >= CONTACT && t < CONTACT + HIT_POP ? 1 - (t - CONTACT) / HIT_POP : 0;
  const rad = Math.max(bs * 0.36, 1.6 / zoom) * (1 + 0.9 * hit * hit);
  if (hit > 0) {
    ctx.strokeStyle = `rgba(255,255,255,${0.85 * hit})`;
    ctx.lineWidth = 1.2 / zoom;
    ctx.beginPath();
    ctx.arc(bx, by, rad * (1.6 + 3.2 * (1 - hit)), 0, Math.PI * 2);
    ctx.stroke();
  }
  // 尾（少し前の位置をつないで、先ほど細く薄く）
  const gold = motion.code === '本' && t > CONTACT;
  let prev = [bx, by];
  for (let k = 1; k <= 9; k++) {
    const tt = t - k * 0.022;
    if (tt < PITCH_RELEASE) break;
    const q = sample(motion.ball, tt);
    const [qx, qy] = project(q[0], q[1], q[2]);
    ctx.strokeStyle = gold ? `rgba(253,224,71,${0.5 * (1 - k / 10)})` : `rgba(255,255,255,${0.42 * (1 - k / 10)})`;
    ctx.lineWidth = rad * 1.7 * (1 - k / 11);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(prev[0], prev[1]);
    ctx.lineTo(qx, qy);
    ctx.stroke();
    prev = [qx, qy];
  }
  ctx.fillStyle = '#0b1220';
  ctx.beginPath();
  ctx.arc(bx, by, rad * 1.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(bx, by, rad, 0, Math.PI * 2);
  ctx.fill();
  if (rad * zoom > 1.6) {
    // 縫い目（飛んでいる間は回す。向きは時刻だけで決めるので、同じ時刻なら同じ絵）
    const spin = t * BALL_SPIN;
    const tilt = Math.cos(t * BALL_SPIN * 0.37);
    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, rad, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(bx, by);
    ctx.rotate(spin);
    ctx.scale(1, 0.55 + 0.45 * Math.abs(tilt));
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = rad * 0.22;
    ctx.beginPath();
    ctx.arc(-rad * 0.9, 0, rad * 0.8, -0.8, 0.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rad * 0.9, 0, rad * 0.8, Math.PI - 0.8, Math.PI + 0.8);
    ctx.stroke();
    ctx.restore();
  }
}

/** 打った瞬間に球を大きく見せる長さ（秒） */
const HIT_POP = 0.55;

/** 球の回る速さ（ラジアン／秒。本物ほど速いと目で追えないので、回って見える程度に落とす） */
const BALL_SPIN = 26;

/** 打った瞬間の光・捕った輪 */
function paintSparks(ctx, stage, t) {
  for (const e of stage.motion.events) {
    const age = t - e.t;
    if (age < 0) continue;
    if (e.kind === 'contact' && age < 0.22) {
      const u = age / 0.22;
      const [sx, sy, s] = project(e.x, e.y, 1);
      const R = s * (e.big ? 3.4 : 2.2) * (0.5 + u);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255,244,200,${1 - u})`;
      ctx.lineWidth = s * 0.28 * (1 - u) + 0.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + 0.3;
        const r0 = R * (i % 2 ? 0.35 : 0.2);
        const r1 = R * (i % 2 ? 0.75 : 1.15);
        ctx.moveTo(sx + Math.cos(a) * r0, sy + Math.sin(a) * r0);
        ctx.lineTo(sx + Math.cos(a) * r1, sy + Math.sin(a) * r1);
      }
      ctx.stroke();
      ctx.fillStyle = `rgba(255,255,255,${0.9 * (1 - u)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, R * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (e.kind === 'catch' && age < 0.3) {
      const u = age / 0.3;
      const [sx, sy, s] = project(e.x, e.y, e.z || 1.4);
      ctx.strokeStyle = `rgba(255,255,255,${0.9 * (1 - u)})`;
      ctx.lineWidth = s * 0.2 * (1 - u) + 0.15;
      ctx.beginPath();
      ctx.arc(sx, sy, s * (0.5 + 1.8 * easeOut(u)), 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

/** 花火（本塁打）。夜空に上がって開く */
function paintFireworks(ctx, stage, t) {
  if (!stage.fireworks.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (const f of stage.fireworks) {
    const age = t - f.t;
    if (age < 0 || age > 1.7) continue;
    const r = rng(f.seed);
    if (age < 0.28) {
      // 上がる筋
      const u = age / 0.28;
      ctx.strokeStyle = 'rgba(255,240,200,0.8)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y + 70 * (1 - u) + 10);
      ctx.lineTo(f.x, f.y + 70 * (1 - u));
      ctx.stroke();
      continue;
    }
    const u = (age - 0.28) / 1.42;
    const spread = easeOut(u * 1.6);
    const fade = 1 - clamp01((u - 0.45) / 0.55);
    const glow = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 46);
    glow.addColorStop(0, `rgba(255,255,255,${0.16 * fade})`);
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(f.x - 46, f.y - 46, 92, 92);
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2 + r() * 0.2;
      const len = (20 + r() * 20) * spread;
      const drop = 14 * u * u;
      const x = f.x + Math.cos(a) * len;
      const y = f.y + Math.sin(a) * len * 0.9 + drop;
      const x0 = f.x + Math.cos(a) * len * 0.78;
      const y0 = f.y + Math.sin(a) * len * 0.78 * 0.9 + drop * 0.8;
      ctx.globalAlpha = fade * (0.55 + r() * 0.45);
      ctx.strokeStyle = i % 3 ? f.color : '#ffffff';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** 文字の帯の色（調子ごと） */
function ribbonColors(tone, stage) {
  // アウトは中継のテロップの形（白い板に赤の差し色。暗い板は芝の上で濁って見えた。先方 Issue #21）
  if (tone === 'out') return { fill: '#f8fafc', bar: '#dc2626', text: '#b91c1c' };
  if (tone === 'run') return { fill: '#f59e0b', bar: '#fef3c7', text: '#1c1917' };
  if (tone === 'walk') return { fill: '#1e3a5f', bar: '#7dd3fc', text: '#e0f2fe' };
  if (tone === 'error') return { fill: '#7c2d12', bar: '#fdba74', text: '#ffedd5' };
  // 好守は金色の板（本塁打の金と同じ系統で、小さな帯）
  if (tone === 'fine') return { fill: '#facc15', bar: '#0b1220', text: '#1c1917' };
  return { fill: stage.off.c1, bar: stage.off.c2, text: '#ffffff' };
}

/** 大きな文字（斜めの帯が左から入る。本塁打は中央に大きく） */
function paintMarks(ctx, stage, t) {
  const loud = (m) => m.tone === 'homer' || m.tone === 'walkoff';
  const live = stage.motion.marks.filter((m) => m.text && t >= m.t && t < m.t + (m.tone === 'walkoff' ? WALK_OFF_HOLD : loud(m) ? 3 : 1.5));
  if (!live.length) return;
  // サヨナラの文字は、後から出た印（アウトなど）があっても出したまま
  const m = live.find((x) => x.tone === 'walkoff') || live[live.length - 1];
  const age = t - m.t;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (loud(m)) {
    const walkOff = m.tone === 'walkoff';
    const pop = backOut(age / 0.35);
    // サヨナラは決まった後の見せる長さの終わりまで出したまま（動きの終わりで止まった絵にも残す）
    const out = walkOff ? 1 : 1 - clamp01((age - 2.6) / 0.4);
    ctx.globalAlpha = clamp01(age / 0.12) * out;
    // ⚠ 本塁打は球場全体が映る場面。上のスコアボードに重ねない。
    //    サヨナラは本塁に寄った場面で、下に集まる人がいるので上に出す
    ctx.translate(VIEW_W / 2, VIEW_H * (walkOff ? 0.27 : 0.62));
    ctx.rotate(-0.05);
    ctx.scale(pop, pop);
    // 後ろの光の筋
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6 + age * 0.5;
      const g = ctx.createLinearGradient(0, 0, Math.cos(a) * 190, Math.sin(a) * 190);
      g.addColorStop(0, walkOff ? 'rgba(255,255,255,0.3)' : 'rgba(253,224,71,0.34)');
      g.addColorStop(1, walkOff ? 'rgba(255,255,255,0)' : 'rgba(253,224,71,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a - 0.09) * 190, Math.sin(a - 0.09) * 190);
      ctx.lineTo(Math.cos(a + 0.09) * 190, Math.sin(a + 0.09) * 190);
      ctx.fill();
    }
    ctx.restore();
    ctx.font = `900 ${walkOff ? 56 : 50}px ${HEAD_FONT}`;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#0b1220';
    ctx.strokeText(m.text, 0, 0);
    ctx.lineWidth = 5;
    ctx.strokeStyle = stage.off.c1;
    ctx.strokeText(m.text, 0, 0);
    const gold = ctx.createLinearGradient(0, -26, 0, 26);
    // サヨナラは白から赤（本塁打の金と見分ける）
    gold.addColorStop(0, walkOff ? '#ffffff' : '#fffbeb');
    gold.addColorStop(0.5, walkOff ? '#fecaca' : '#fde047');
    gold.addColorStop(1, walkOff ? '#ef4444' : '#f59e0b');
    ctx.fillStyle = gold;
    ctx.fillText(m.text, 0, 0);
    if (m.sub) {
      ctx.font = `900 20px ${HEAD_FONT}`;
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#0b1220';
      ctx.strokeText(m.sub, 0, -48);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(m.sub, 0, -48);
    }
    if (m.note) {
      ctx.font = `900 18px ${HEAD_FONT}`;
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#0b1220';
      ctx.strokeText(m.note, 0, 46);
      ctx.fillStyle = '#fde68a';
      ctx.fillText(m.note, 0, 46);
    }
    ctx.restore();
    return;
  }
  const c = ribbonColors(m.tone, stage);
  const slide = backOut(age / 0.26);
  const out = clamp01((age - 1.25) / 0.25);
  ctx.globalAlpha = clamp01(age / 0.1) * (1 - out);
  ctx.font = `900 25px ${HEAD_FONT}`;
  // 添え書き（三振の「空振り三振」など）は大きな字の右に小さく
  const mainW = ctx.measureText(m.text).width;
  ctx.font = `900 15px ${HEAD_FONT}`;
  const subW = m.sub ? ctx.measureText(m.sub).width + 12 : 0;
  ctx.font = `900 25px ${HEAD_FONT}`;
  const w = Math.max(150, mainW + subW + 76);
  const h = 42;
  const cx = VIEW_W / 2 - (1 - slide) * 120 + out * 60;
  const cy = VIEW_H - 62;
  const skew = 14;
  const shape = (inset) => {
    ctx.beginPath();
    ctx.moveTo(cx - w / 2 + skew + inset, cy - h / 2 + inset);
    ctx.lineTo(cx + w / 2 + skew - inset, cy - h / 2 + inset);
    ctx.lineTo(cx + w / 2 - skew - inset, cy + h / 2 - inset);
    ctx.lineTo(cx - w / 2 - skew + inset, cy + h / 2 - inset);
    ctx.closePath();
  };
  // 影は短く濃く（ぼやけた影で板が濁らないように）
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.save();
  ctx.translate(2, 3);
  shape(0);
  ctx.fill();
  ctx.restore();
  shape(0);
  ctx.fillStyle = c.fill;
  ctx.fill();
  ctx.save();
  shape(0);
  ctx.clip();
  // 左の差し色と、上半分の照り
  ctx.fillStyle = c.bar;
  ctx.beginPath();
  ctx.moveTo(cx - w / 2 - skew, cy - h / 2);
  ctx.lineTo(cx - w / 2 + skew + 13, cy - h / 2);
  ctx.lineTo(cx - w / 2 - skew + 13, cy + h / 2);
  ctx.lineTo(cx - w / 2 - skew - 14, cy + h / 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fillRect(cx - w, cy - h / 2, w * 2, h * 0.46);
  ctx.restore();
  shape(0);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = c.text;
  const x0 = cx + 8 - subW / 2;
  if (m.flip) {
    // 逆 K（見逃し三振）: 字を左右に返す
    ctx.save();
    ctx.translate(x0, 0);
    ctx.scale(-1, 1);
    ctx.fillText(m.text, 0, cy + 1.5);
    ctx.restore();
  } else ctx.fillText(m.text, x0, cy + 1.5);
  if (m.sub) {
    ctx.font = `900 15px ${HEAD_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(m.sub, x0 + mainW / 2 + 12, cy + 2.5);
  }
  ctx.restore();
}

// 四隅を暗くする輪（毎コマ作らず、絵ごとに1つ）
const vignettes = new WeakMap();
function vignetteOf(ctx) {
  let vg = vignettes.get(ctx);
  if (!vg) {
    vg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H * 0.52, VIEW_H * 0.42, VIEW_W / 2, VIEW_H * 0.52, VIEW_W * 0.68);
    vg.addColorStop(0, 'rgba(3,7,20,0)');
    vg.addColorStop(1, 'rgba(3,7,20,0.5)');
    vignettes.set(ctx, vg);
  }
  return vg;
}


/** 打者の名札（投球の前だけ） */
function paintNameTag(ctx, stage, cam, t) {
  const name = stage.scene.batter?.name;
  if (!name || !stage.motion.batter) return;
  const alpha = clamp01(t / 0.25) * (1 - clamp01((t - (CONTACT - 0.15)) / 0.2));
  if (alpha <= 0) return;
  const box = batterBoxOf(stage.motion);
  const p = project(box[0], box[1], FIGURE_M + 0.5);
  const [vx, vy] = toView(cam, p);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `700 12px ${BODY_FONT}`;
  const w = ctx.measureText(name).width + 20;
  const x = Math.max(6, Math.min(VIEW_W - w - 6, vx - w / 2 - 26));
  const y = Math.max(6, vy - 22);
  ctx.fillStyle = 'rgba(11,18,32,0.82)';
  rounded(ctx, x, y, w, 20, 4);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = stage.off.c2;
  ctx.fillRect(x, y, 4, 20);
  ctx.restore();
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, x + 11, y + 10.5);
  ctx.restore();
}

/** 点が入った時に本塁から上がる「+1」 */
function paintScorePops(ctx, stage, cam, t) {
  const p = toView(cam, project(0, 0, 2.5));
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 22px ${NUM_FONT}`;
  ctx.lineJoin = 'round';
  for (const st of stage.motion.scoreTimes) {
    const age = t - st;
    if (age < 0 || age > 1) continue;
    ctx.globalAlpha = clamp01(age / 0.1) * (1 - clamp01((age - 0.65) / 0.35));
    const y = p[1] - 14 - 26 * easeOut(age);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#0b1220';
    ctx.strokeText('+1', p[0], y);
    ctx.fillStyle = '#fde047';
    ctx.fillText('+1', p[0], y);
  }
  ctx.restore();
}

/**
 * 時間 t の絵を描く。
 * @param ctx 画面の canvas（幅 `width` 画素。縦は 9/16）
 * @param stadium `stadiumOf` の返り値
 */
/**
 * リプレイのときの帯（左上の「REPLAY」と理由）と、絵の縁の暗い帯
 */
function paintReplayBadge(ctx, reason, t) {
  ctx.save();
  // 上下の帯（映画のような黒い縁）
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  ctx.fillRect(0, 0, VIEW_W, 22);
  ctx.fillRect(0, VIEW_H - 22, VIEW_W, 22);
  // 「REPLAY」の札（点滅する赤い丸）
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = Math.floor(t * 2) % 2 ? 'rgba(239,68,68,0.45)' : '#ef4444';
  ctx.beginPath();
  ctx.arc(16, 11, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 13px LookHead, sans-serif';
  ctx.fillText('REPLAY', 26, 11.5);
  if (reason) {
    ctx.font = '700 11px LookJP, sans-serif';
    ctx.fillStyle = '#fde68a';
    ctx.fillText(reason, 88, 11.5);
  }
  // ⚠ 下の帯は窓の下の釦（もう一度・×2）と重なるので、字は上の帯の右に置く
  ctx.textAlign = 'right';
  ctx.font = '700 11px LookJP, sans-serif';
  ctx.fillStyle = 'rgba(248,250,252,0.8)';
  ctx.fillText('スロー', VIEW_W - 12, 11.5);
  ctx.restore();
}

/**
 * 時間 t の1コマを描く。
 * @param replay リプレイ（スロー）で描くなら理由の文字（`playCall.js` の `replayReasonOf`）。カメラを寄せ、帯を出す
 */
export function paintFrame(ctx, stage, stadium, t, width, { replay = null, still = false, frozen = null } = {}) {
  // 切れるファウルを流している間は、その動きで描く（ファウルの後は決着の動きの頭から）
  // 継投の場面（あれば頭に）→ 切れるファウル（あれば）→ 決着の動き
  if (stage.relief && !replay && t < stage.relief.length) return paintMotion(ctx, { ...stage, motion: stage.relief.motion, camera: stage.relief.camera, fireworks: [], confetti: [] }, stadium, t, width, {});
  if (stage.foul && !replay && t < stage.lead) return paintMotion(ctx, { ...stage, motion: stage.foul.motion, camera: stage.foul.camera, fireworks: [], confetti: [] }, stadium, t - (stage.foul.from || 0), width, {});
  return paintMotion(ctx, stage, stadium, t - (replay ? 0 : stage.lead || 0), width, { replay, still, frozen: replay ? null : frozen });
}

/** きわどい判定で止めている間に寄る強さ（窓の倍率に掛ける分）と、塁の方へ寄せる割合 */
const FREEZE_ZOOM = 0.16;
const FREEZE_PULL = 0.35;

/**
 * きわどい判定で止めている間のカメラ: 塁の方へ少し寄る。前半で寄り、終わり際に戻る（動きだす時にカメラが跳ばない）。
 * `frozen` は止めている割合（0〜1）
 */
export function freezeCamera(cam, call, frozen) {
  const k = easeOut(frozen / 0.45) * (1 - easeOut((frozen - 0.75) / 0.25));
  const [bx, by] = project(call.x, call.y, 0);
  return { ...cam, zoom: cam.zoom * (1 + FREEZE_ZOOM * k), x: cam.x + (bx - cam.x) * FREEZE_PULL * k, y: cam.y + (by - 6 - cam.y) * FREEZE_PULL * k };
}

function paintMotion(ctx, stage, stadium, t, width, { replay = null, still = false, frozen = null } = {}) {
  const { motion } = stage;
  const S = width / VIEW_W;
  // ⚠ リプレイのカメラは流すときに1度だけ作る（ふだんは作らない）
  if (replay && !stage.replayCamera) stage.replayCamera = replayTrack(motion);
  let cam = cameraAt(replay ? stage.replayCamera : stage.camera, t);
  // きわどい判定で止めている間: 塁の方へ少し寄る（止まった絵に寄っていく）
  const call = frozen != null ? stage.freeze?.call : null;
  if (call) cam = freezeCamera(cam, call, frozen);
  // 強い当たりで画面が少しゆれる
  let shakeX = 0;
  let shakeY = 0;
  const hitE = motion.events.find((e) => e.kind === 'contact' && e.big && t >= e.t && t < e.t + 0.22);
  if (hitE) {
    const k = 1 - (t - hitE.t) / 0.22;
    shakeX = Math.sin(t * 90) * 2.2 * k;
    shakeY = Math.cos(t * 70) * 1.6 * k;
  }
  ctx.setTransform(S * cam.zoom, 0, 0, S * cam.zoom, S * (VIEW_W / 2 - cam.x * cam.zoom + shakeX), S * (VIEW_H / 2 - cam.y * cam.zoom + shakeY));
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(stadium.canvas, 0, 0, WORLD_W, WORLD_H);
  paintBoardText(ctx, stage, t);
  paintCheer(ctx, stage, stadium.spots, t);
  paintFlashes(ctx, stage, stadium.spots, t);
  paintDust(ctx, stage, t);
  // 打者が置いたバット
  const batter = motion.runners.find((r) => r.start === 0);
  if (batter && batter.track.length > 1 && t > batter.track[1][0] + 0.15 && !motion.batter?.bunt) {
    const a = project(-2.3, 0.1, 0);
    const b = project(-1.35, 0.75, 0);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0b1220';
    ctx.lineWidth = a[2] * 0.2;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
    ctx.strokeStyle = '#e2bd83';
    ctx.lineWidth = a[2] * 0.11;
    ctx.stroke();
  }
  // 人（奥から手前へ）
  const actors = actorsAt(motion, t, { offenseHome: stage.offenseHome }).sort((a, b) => b.pos[1] - a.pos[1]);
  for (const a of actors) {
    const [sx, sy, s] = project(a.pos[0], a.pos[1], 0);
    const h = s * figureM(a.pos[1]);
    const kit = a.kit === 'ump' ? stage.kits.umpire : a.kit === 'coach' ? stage.kits.coach : a.kit === 'off' ? stage.kits.runner : stage.kits[a.role] || stage.kits.fielder;
    // 背番号は打者・走者だけ（背中が映るのは塁へ走る人。守る人は本塁の方を向いている）
    const number = a.kit === 'off' && a.start != null ? (stage.numbers?.[a.start] ?? null) : null;
    // 影は照明の向きへ（頭の高さの影が落ちる所までの画面の向き）
    const tip = project(...shadowAt(a.pos[0], a.pos[1], figureM(a.pos[1])), 0);
    drawFigure(ctx, sx, sy, h, kit, a.pose, { alpha: a.alpha, px: h * cam.zoom * S, mirror: !!a.pose?.mirror, number, shadow: [tip[0] - sx, tip[1] - sy] });
  }
  paintBall(ctx, stage, t, cam.zoom);
  paintSparks(ctx, stage, t);
  paintFireworks(ctx, stage, t);

  // ---- 画面に貼る物 ----
  ctx.setTransform(S, 0, 0, S, 0, 0);
  ctx.fillStyle = vignetteOf(ctx);
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // 本塁打が入った瞬間の光
  const homer = motion.events.find((e) => e.kind === 'homer');
  if (homer && t >= homer.t && t < homer.t + 0.35) {
    ctx.fillStyle = `rgba(255,250,220,${0.4 * (1 - (t - homer.t) / 0.35)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  if (call) paintFreeze(ctx, frozen);
  paintNameTag(ctx, stage, cam, t);
  paintScorePops(ctx, stage, cam, t);
  if (!replay && !still) paintConfetti(ctx, stage, t);
  paintMarks(ctx, stage, t);
  if (replay) paintReplayBadge(ctx, replay, t);
}

/**
 * きわどい判定で止めている間の絵: 止めた瞬間の白い光と、四隅のかぎの枠（カメラの止め絵の印）。
 * 文字は出さない（判定はこの後のしぐさと「アウト」・点で見せる）
 */
function paintFreeze(ctx, frozen) {
  if (frozen < 0.2) {
    ctx.fillStyle = `rgba(255,255,255,${0.42 * (1 - frozen / 0.2)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  const a = Math.min(1, frozen / 0.15) * (frozen > 0.85 ? (1 - frozen) / 0.15 : 1);
  const m = 14;
  const len = 26;
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${0.85 * a})`;
  ctx.lineWidth = 3;
  ctx.lineCap = 'square';
  ctx.beginPath();
  for (const [x, y, dx, dy] of [
    [m, m, 1, 1],
    [VIEW_W - m, m, -1, 1],
    [m, VIEW_H - m, 1, -1],
    [VIEW_W - m, VIEW_H - m, -1, -1],
  ]) {
    ctx.moveTo(x, y + dy * len);
    ctx.lineTo(x, y);
    ctx.lineTo(x + dx * len, y);
  }
  ctx.stroke();
  ctx.restore();
}
