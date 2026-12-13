// ============================================================
// 新しい見た目「動きで見る」: 時間 t に、だれが・どこで・どんな姿勢か。
//
// `playMotion.js` の軌跡としぐさ（`acts`）から、守備9人・打者と走者・審判・ベースコーチ・
// 次の打者の姿勢を決める。描くのは `motionFigure.js`（ここは canvas を触らない）。
//
// 姿勢は `{ kind, u, face: [横, 手前], dir, phase }`。
//   - `face` は体の向き（画面の右が +横、カメラの方が +手前）
//   - `dir` は投げる・捕る・滑る向き（画面の右が +1）
// ============================================================
import { BASES, CONTACT, PITCH_RELEASE, FIELDER_HOME, sample } from './playMotion.js';
import { UMPIRE_HOME as UMPIRE_SPOTS, plateUmpireSpot } from './motionField.js';
import { project } from './motionCamera.js';

/** マウンド（継投の場面で、待っている人が見る所） */
const FIELDER_MOUND = FIELDER_HOME[1];

/** 打席（右打者。本塁の三塁側） */
export const BATTER_BOX = [-1.25, 0.2];
/**
 * 打者の立つ所。右打者は三塁側（画面の左）、左打者は一塁側（`motion.hands.bats`）。
 * ⚠ 2026-12-01 いしだ「試合を見るとき、打者全員が右打席、投手全員が左投げになっています」。
 *    利き手を見ずに、打者はいつも三塁側に立ち、投手はいつも同じ形（投げる手が画面の右＝左手）で描いていた
 */
export const batterBoxOf = (motion) => (motion?.hands?.bats === 'L' ? [-BATTER_BOX[0], BATTER_BOX[1]] : BATTER_BOX);
/** 球審と塁審の定位置（動く先は `playMotion.js` の `umpires`） */
const UMPIRE_HOME = UMPIRE_SPOTS[0];
const UMPIRES = [null, UMPIRE_SPOTS[1], UMPIRE_SPOTS[2], UMPIRE_SPOTS[3]];
const COACHES = [
  [BASES[1][0] + 5.5, BASES[1][1] - 3],
  [BASES[3][0] - 5.5, BASES[3][1] - 3],
];

const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** 球場の2点を結ぶ向きを、画面の向き [横, 手前] にする */
function screenDir(from, to) {
  const a = project(from[0], from[1], 0);
  const b = project(to[0], to[1], 0);
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  return len < 1e-6 ? [0, 1] : [dx / len, dy / len];
}

/** 軌跡の速さ（m/秒）と向き */
function velocity(track, t) {
  const a = sample(track, t - 0.06);
  const b = sample(track, t + 0.06);
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { speed: d / 0.12, from: a, to: b };
}

/** しぐさが見える間（その前・後の秒） */
const ACT_WINDOW = {
  throw: [0.24, 0.42],
  scoop: [0.32, 0.22],
  'catch-high': [0.6, 0.45],
  catch: [0.3, 0.3],
  tag: [0.4, 0.4],
  stretch: [0.45, 0.35],
  dive: [0.22, 1.2],
  receive: [0.2, 0.35],
};

/** 好守で飛びついた野手が起き上がる時間（秒） */
export const DIVE_RISE = 0.35;

/** 野手のいまのしぐさ（重なったら後から始まった方） */
function actOf(motion, who, t) {
  let found = null;
  for (const a of motion.acts) {
    if (a.who !== who) continue;
    const w = ACT_WINDOW[a.kind];
    if (!w) continue;
    // `hold` はそのしぐさを続ける長さ（好守の飛びつきは、野手が次に動きだす前に起き上がる。`motionShow.js` の `withFinePlay`）
    if (t >= a.t - w[0] && t <= a.t + (a.hold ?? w[1])) found = a;
  }
  return found;
}

/** サヨナラで決まった後、野手が足を止めるまでの秒数（`walkOff.t` から。その後はうなだれる） */
const WALK_OFF_STOP = 0.4;

function fielderPose(motion, n, t, ball) {
  const track = motion.fielders[n];
  // ⚠ サヨナラで決まった後は、野手はその場で足を止める（中継・送球に向かう途中のまま走り続けない）。
  //    キャンプの直しで試合の中身が変わり、11回裏のサヨナラ安打で9人とも最後まで走っていて、
  //    誰もうなだれなかった（`online-motion-check`）
  const stopAt = motion.walkOff ? motion.walkOff.t + WALK_OFF_STOP : Infinity;
  const pos = sample(track, Math.min(t, stopAt));
  const v = t > stopAt ? { speed: 0, from: pos, to: pos } : velocity(track, t);
  const act = actOf(motion, n, t);
  const toBall = screenDir(pos, ball);
  const toHome = screenDir(pos, [0, 0]);
  // サヨナラ（先方 Issue #28 の4段目）: 決まった後、足を止めた野手はうなだれる（捕る・投げるしぐさより先に見る）
  if (t > stopAt) return { pos, pose: { kind: 'slump', face: [0.3, 1] } };
  if (act) {
    const [before, after] = ACT_WINDOW[act.kind];
    const u = clamp01((t - (act.t - before)) / (before + after));
    const aim = act.to ? screenDir(pos, act.to) : act.from ? screenDir(pos, act.from) : toBall;
    const dir = aim[0] >= 0 ? 1 : -1;
    // 捕るしぐさは球の方を、投げるしぐさは投げる先を向く
    const face = act.kind === 'throw' ? aim : n === 2 && act.kind === 'receive' ? [0, -1] : act.from ? aim : toBall;
    // 起き上がる（`hold` の終わりの `DIVE_RISE` 秒で体を起こす。好守の飛びつきだけ）
    const up = act.hold != null ? clamp01((t - (act.t + act.hold - DIVE_RISE)) / DIVE_RISE) : 0;
    return { pos, pose: { kind: act.kind, u, face, dir, t0: act.t, squat: n === 2 && act.kind === 'receive', up } };
  }
  if (v.speed > 0.9) return { pos, pose: { kind: 'run', phase: t * 13 + n, face: screenDir(v.from, v.to) } };
  // 継投の場面（`motionRelief.js`）: 投球の構えをせず、立ってマウンドの方を見て待つ
  if (motion.idle) return { pos, pose: { kind: 'stand', face: n === 1 ? toHome : screenDir(pos, FIELDER_MOUND), phase: t * 2 + n } };
  // ⚠ 投げる形は左投げで作ってある（こちらを向いて投げる手が画面の右）。右投げは左右を返す
  if (n === 1 && t < PITCH_RELEASE + 0.5) return { pos, pose: { kind: 'pitch', t, face: [0, 1], mirror: motion.hands?.throws !== 'L', form: motion.form || 'threeQuarter' } };
  // 本塁打を打たれた投手はうなだれる
  if (n === 1 && motion.code === '本') {
    const gone = motion.events.find((e) => e.kind === 'homer');
    if (gone && t > gone.t + 0.3) return { pos, pose: { kind: 'slump', face: [0.3, 1] } };
  }
  // サヨナラ（先方 Issue #28 の4段目）: 決まった後、止まっている野手はうなだれる
  if (motion.walkOff && t > motion.walkOff.t + 0.4) return { pos, pose: { kind: 'slump', face: [0.3, 1] } };
  if (n === 2) {
    // 捕手: 投球まではしゃがむ。打球が出たら立つ
    const up = clamp01((t - (CONTACT + 0.15)) / 0.3);
    if (up < 1 && !motion.acts.some((a) => a.who === 2 && a.kind !== 'receive' && a.t < t)) return { pos, pose: { kind: 'squat', u: up, face: [0, -1] } };
    return { pos, pose: { kind: 'stand', face: toBall } };
  }
  if (t < CONTACT + 0.12) {
    // 投球に合わせて腰を落とす
    const set = clamp01((t - (PITCH_RELEASE - 0.35)) / 0.35);
    return { pos, pose: { kind: n >= 7 ? 'ready-of' : 'ready', u: set, face: toHome, phase: t * 2 + n } };
  }
  // 塁に入った・中継に出た・逸れに備えた野手は、球が生きている間は腰を落として待つ
  const role = motion.roles?.[n];
  if ((role === 'cover' || role === 'relay' || role === 'cut' || role === 'backup') && t < motion.settle + 0.2)
    return { pos, pose: { kind: n >= 7 ? 'ready-of' : 'ready', u: 1, face: toBall, phase: t * 2 + n } };
  return { pos, pose: { kind: 'stand', face: toBall, phase: t * 2 + n } };
}

function runnerPose(motion, r, t, ball) {
  let pos = sample(r.track, t);
  const v = velocity(r.track, t);
  const batter = r.start === 0 && motion.batter;
  const leave = r.track.length > 1 ? r.track[1][0] : Infinity;
  let alpha = 1;
  if (r.appear != null && t < r.appear) alpha = 0;
  if (r.outAt != null) alpha = Math.min(alpha, 1 - clamp01((t - r.outAt - 0.8) / 0.5));
  if (r.homeAt != null) alpha = Math.min(alpha, 1 - clamp01((t - r.homeAt - 0.7) / 0.5));
  if (batter && t < leave + 0.3) {
    // 打席の中 → 走りだすまでに本塁の線へ寄る
    const out = clamp01((t - leave) / 0.3);
    const box = batterBoxOf(motion);
    if (out <= 0) pos = [box[0], box[1], 0];
    else pos = [box[0] + (pos[0] - box[0]) * out, box[1] + (pos[1] - box[1]) * out, 0];
    if (out <= 0) {
      const b = motion.batter;
      // ⚠ 左打者は打席の中の姿勢だけ左右を返す（`mirror`。人形の形は右打者で作ってある）。
      //    走りだした後は向きを動きから決めるので返さない
      const mirror = motion.hands?.bats === 'L';
      if (b.bunt) return { pos, alpha, pose: { kind: 'bunt', u: clamp01((t - (PITCH_RELEASE - 0.3)) / 0.3), face: [0.2, -1], mirror } };
      if (b.hbp && t >= CONTACT) return { pos, alpha, pose: { kind: 'flinch', u: clamp01((t - CONTACT) / 0.3), face: [-0.6, 0.6], mirror } };
      if (r.outAt != null && r.track.length < 2 && t > r.outAt + 0.45) return { pos, alpha, pose: { kind: 'slump', face: [0.5, 0.6], bat: true, mirror } };
      return { pos, alpha, pose: { kind: 'bat', t, swingAt: b.swingAt, whiff: !!b.whiff, face: [0.85, -0.4], mirror } };
    }
  }
  const face = v.speed > 0.6 ? screenDir(v.from, v.to) : null;
  // 継投の場面（`motionRelief.js`）: 塁に立ってマウンドの方を見て待つ
  if (motion.idle) return { pos, alpha, pose: { kind: 'stand', face: screenDir(pos, FIELDER_MOUND), phase: t * 2 + r.start } };
  if (r.slide && t >= r.slide[0] && t <= r.slide[1] + 0.45) {
    const base = sample(r.track, r.slide[1]);
    const d = screenDir(sample(r.track, r.slide[0] - 0.2), base);
    return { pos, alpha, pose: { kind: 'slide', u: clamp01((t - r.slide[0]) / (r.slide[1] - r.slide[0])), face: d, dir: d[0] >= 0 ? 1 : -1, up: clamp01((t - r.slide[1] - 0.15) / 0.3) } };
  }
  if (r.homeAt != null && t >= r.homeAt) return { pos, alpha, pose: { kind: 'cheer', phase: (t - r.homeAt) * 10, face: [0, 1] } };
  // サヨナラが決まったら、塁で止まった打者・走者も両手を上げる
  // ⚠ 動きを終えた人だけ（一塁を回って戻る間の止まりで手を上げない）
  if (motion.walkOff && t >= motion.walkOff.t + 0.2 && r.outAt == null && t >= r.track[r.track.length - 1][0])
    return { pos, alpha, pose: { kind: 'cheer', phase: (t - motion.walkOff.t) * 10 + r.start, face: [0, 1] } };
  if (r.outAt != null && t >= r.outAt + 0.3 && v.speed < 2) return { pos, alpha, pose: { kind: 'slump', face: face || [0, 1] } };
  const jog = motion.code === '本' || motion.code === '四' || motion.code === '死';
  if (v.speed > 0.9) return { pos, alpha, pose: { kind: jog ? 'trot' : 'run', phase: t * (jog ? 11 : 14) + r.start, face } };
  // 塁の上: 投球までは離れて構え、あとは球を見る
  if (r.start > 0 && t < CONTACT + 0.2) return { pos, alpha, pose: { kind: 'lead', face: screenDir(pos, [0, 9]), phase: t * 3 + r.start } };
  return { pos, alpha, pose: { kind: 'stand', face: screenDir(pos, ball), phase: t * 2 + r.start } };
}

/**
 * 時間 t の人たち。
 * @param info `{ offenseHome }` 攻撃が本拠地の球団か（次の打者の立つ側）
 * @returns `[{ key, pos: [x, y], kit: 'def'|'off'|'ump'|'coach', role, pose, alpha }]`
 */
export function actorsAt(motion, t, info = {}) {
  const out = [];
  const ball = sample(motion.ball, t);
  for (let n = 1; n <= 9; n++) {
    const f = fielderPose(motion, n, t, ball);
    out.push({ key: `f${n}`, pos: f.pos, kit: 'def', role: n === 2 ? 'catcher' : n === 1 ? 'pitcher' : 'fielder', pose: f.pose, alpha: 1, hasBall: false });
  }
  motion.runners.forEach((r, i) => {
    const p = runnerPose(motion, r, t, ball);
    if (p.alpha > 0) out.push({ key: `r${i}`, pos: p.pos, kit: 'off', role: 'runner', pose: p.pose, alpha: p.alpha, start: r.start });
  });
  // 審判の居る所（`motion.umpires`。古い形の動きには無いので定位置）と、動いているときの走る姿勢
  const umpire = (i) => {
    const track = motion.umpires?.[i];
    if (!track) return { pos: i ? UMPIRES[i] : plateUmpireSpot(motion.hands?.bats), run: null };
    const v = velocity(track, t);
    return { pos: sample(track, t).slice(0, 2), run: v.speed > 0.9 ? { kind: 'trot', phase: t * 10 + i, face: screenDir(v.from, v.to) } : null };
  };
  // 球審: 投球まで構える。三振と本塁のアウトで拳を上げ、滑りこんでセーフなら両手を広げる
  const punch = motion.events.find((e) => (e.kind === 'punch' || (e.kind === 'out' && e.base === 4)) && t >= e.t && t <= e.t + 0.9);
  const safeHome = motion.runners.find((r) => r.slide && r.homeAt != null && t >= r.slide[1] && t <= r.slide[1] + 0.9);
  const u0 = umpire(0);
  out.push({
    key: 'u0',
    pos: u0.pos,
    kit: 'ump',
    role: 'umpire',
    pose: punch
      ? { kind: 'call-out', u: clamp01((t - punch.t) / 0.25), face: punch.kind === 'punch' ? [0.3, -1] : screenDir(u0.pos, BASES[0]) }
      : safeHome
        ? { kind: 'call-safe', u: clamp01((t - safeHome.slide[1]) / 0.2), face: screenDir(u0.pos, BASES[0]) }
        : t < CONTACT + 0.25 && !motion.idle
          ? { kind: 'ready', u: 1, face: [0, -1] }
          : u0.run || { kind: 'stand', face: screenDir(u0.pos, ball) },
    alpha: 1,
  });
  // 塁審: 自分の塁のアウトで拳、滑りこんでセーフなら両手を広げる
  for (let b = 1; b <= 3; b++) {
    const { pos, run } = umpire(b);
    const call = motion.events.find((e) => e.kind === 'out' && e.base === b && t >= e.t + 0.05 && t <= e.t + 1);
    const base = BASES[b];
    const safe = motion.runners.find((r) => r.slide && r.outAt == null && r.target === b && t >= r.slide[1] && t <= r.slide[1] + 0.9);
    // ファウルの合図（切れるファウル。`foulMotionOf`）: 線の塁審が両手を上げる
    const foulCall = motion.events.find((e) => e.kind === 'foul' && e.base === b && t >= e.t && t <= e.t + 1.4);
    out.push({
      key: `u${b}`,
      pos,
      kit: 'ump',
      role: 'umpire',
      pose: foulCall
        ? { kind: 'call-foul', u: clamp01((t - foulCall.t) / 0.25), face: [0, -1] }
        : call
        ? { kind: 'call-out', u: clamp01((t - call.t - 0.05) / 0.25), face: screenDir(pos, base) }
        : safe
          ? { kind: 'call-safe', u: clamp01((t - safe.slide[1]) / 0.2), face: screenDir(pos, base) }
          : t < CONTACT && !motion.idle
            ? { kind: 'ready-of', u: 1, face: screenDir(pos, [0, 0]) }
            : run || { kind: 'stand', face: screenDir(pos, ball) },
      alpha: 1,
    });
  }
  // ベースコーチ: 本塁へ向かう走者がいれば三塁コーチが腕を回す
  const sending = motion.runners.some((r) => r.target === 4 && r.homeAt != null && t < r.homeAt - 0.4 && t > (r.track[1]?.[0] ?? 0) && motion.code !== '本');
  COACHES.forEach((pos, i) => {
    out.push({
      key: `c${i}`,
      pos,
      kit: 'coach',
      role: 'coach',
      pose: i === 1 && sending ? { kind: 'wave', phase: t * 10, face: [0.6, 0.6], dir: 1 } : { kind: 'stand', face: screenDir(pos, t < CONTACT ? [0, 9] : ball), phase: t * 2 + i },
      alpha: 1,
    });
  });
  // 本塁打の出迎え（先方 Issue #28 の4段目）: 球がスタンドに入ったらベンチから3人が本塁のそばへ出て、
  // 打者が本塁を踏むところで両手を上げて迎える（ハイタッチ）
  for (const g of greetersAt(motion, t, info)) out.push(g);
  // サヨナラ: ベンチから全員が飛び出して、ベンチ前（本塁のそば）に集まる
  for (const g of mobAt(motion, t)) out.push(g);
  // 次の打者（自軍のベンチの前で素振り）
  if (motion.batter) {
    const side = info.offenseHome ? 1 : -1;
    // サヨナラが決まったら、次の打者も素振りをやめて両手を上げる
    const won = motion.walkOff && t >= motion.walkOff.t + 0.3;
    const pose = won ? { kind: 'cheer', phase: t * 10, face: [-side * 0.6, 0.6] } : { kind: 'deck', phase: t * 1.4, face: [-side * 0.5, -0.8] };
    out.push({ key: 'deck', pos: [side * 11, -6.5], kit: 'off', role: 'runner', pose, alpha: 1 });
  }
  return out;
}

/** 出迎えの人の数・出てくる所と並ぶ所（本塁の自軍のベンチ側。次の打者の素振りの場所より本塁寄り） */
export const GREETERS = 3;
const greetSpots = (side) => Array.from({ length: GREETERS }, (_, i) => ({
  // ⚠ 次の打者（[±11, −6.5] で素振り）の前を通らないよう、それより本塁寄りから出る
  from: [side * (8.6 + i * 0.7), -4.4 - i * 0.35],
  to: [side * (2.3 + i * 1.25), -1.3 - i * 0.55],
}));

/** 出迎えの人が本塁のそばまで歩く時間（秒） */
const GREET_WALK = 2.2;

/**
 * 本塁打の出迎えの人（`actorsAt` が足す）。本塁打でなければ空。
 * 球がスタンドに入った 0.5 秒後に出て、歩いて本塁のそばへ。着いた後に本塁を踏む人（走者も打者も）ごとに、
 * 踏む 0.5 秒前から 1.4 秒後まで両手を上げる（打者の後は最後まで）
 */
export function greetersAt(motion, t, info = {}) {
  const homer = motion.code === '本' ? motion.events.find((e) => e.kind === 'homer') : null;
  // ⚠ サヨナラの本塁打は、ベンチの全員が出てくる（`mobAt`）。3人の出迎えは出さない
  if (!homer || motion.walkOff) return [];
  const t0 = homer.t + 0.5;
  if (t < t0) return [];
  const batter = motion.runners.find((r) => r.start === 0);
  const home = batter?.homeAt ?? motion.duration;
  const scored = motion.runners.filter((r) => r.start !== 0 && r.homeAt != null).map((r) => r.homeAt);
  const side = info.offenseHome ? 1 : -1;
  return greetSpots(side).map(({ from, to }, i) => {
    const u = clamp01((t - t0 - i * 0.12) / GREET_WALK);
    const pos = [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u];
    const walking = u > 0 && u < 1;
    const five = (t >= home - 0.5 && t <= home + 1.4) || scored.some((s) => t >= s - 0.5 && t <= s + 1.4);
    return {
      key: `g${i}`,
      pos,
      kit: 'off',
      role: 'runner',
      pose: walking
        ? { kind: 'trot', phase: t * 10 + i, face: screenDir(from, to) }
        : five
          ? { kind: 'cheer', phase: t * 9 + i, face: screenDir(pos, BASES[0]) }
          : { kind: 'stand', face: screenDir(pos, BASES[0]), phase: t * 2 + i },
      alpha: clamp01((t - t0 - i * 0.12) / 0.3),
    };
  });
}

/** サヨナラでベンチから出てくる人の数・集まる所（本塁の自軍のベンチ側） */
export const MOB = 8;
/** 集まる輪の中心（`side` は自軍のベンチの側。本拠地は +1） */
export const mobCenter = (side) => [side * 2.8, -2.3];
const mobSpots = (side) => {
  const [cx, cy] = mobCenter(side);
  return Array.from({ length: MOB }, (_, i) => {
    const a = (i / MOB) * Math.PI * 2 + 0.3;
    const r = 1.1 + (i % 2) * 0.5;
    return {
      // ⚠ 次の打者（[±11, −6.5]）より本塁寄りから出る
      from: [side * (8.4 + (i % 4) * 0.8), -4.3 - Math.floor(i / 4) * 0.9],
      to: [cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.6],
    };
  });
};
/** ベンチから輪まで走る時間（秒） */
const MOB_RUN = 1.1;

/**
 * サヨナラで集まる人（`actorsAt` が足す。`motion.walkOff` は `motionShow.js` の `withWalkOff` が付ける）。
 * 決勝点が入る少し前（本塁打は打者が本塁を踏む前に間に合うよう早め）にベンチを飛び出し、走って輪に集まり、
 * あとは最後まで両手を上げて跳ねる
 */
export function mobAt(motion, t) {
  const w = motion.walkOff;
  if (!w) return [];
  const t0 = w.t - (motion.code === '本' ? 1.3 : 0.2);
  if (t < t0) return [];
  return mobSpots(w.side).map(({ from, to }, i) => {
    const u = clamp01((t - t0 - i * 0.07) / MOB_RUN);
    const pos = [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u];
    return {
      key: `w${i}`,
      pos,
      kit: 'off',
      role: 'runner',
      pose: u < 1 ? { kind: 'run', phase: t * 14 + i, face: screenDir(from, to) } : { kind: 'cheer', phase: t * 11 + i * 0.9, face: screenDir(pos, mobCenter(w.side)) },
      alpha: clamp01((t - t0 - i * 0.07) / 0.25),
    };
  });
}

/** 球を持っている野手の番号（球が手の中にある間は球を描かない）。持っていなければ 0 */
export function holderAt(motion, t) {
  if (t < PITCH_RELEASE - 0.02) return 1;
  // 好守で飛びつく野手は、グラブに入るまで球を隠さない（足元の近くを通る球が、捕る前に消えて見えた）
  const fine = motion.finePlay?.dive && t < motion.finePlay.t ? motion.finePlay.fielder : 0;
  const ball = sample(motion.ball, t);
  const a = sample(motion.ball, t - 0.08);
  const b = sample(motion.ball, t + 0.08);
  // 球が動いていない・野手と一緒に動いている
  for (let n = 1; n <= 9; n++) {
    if (n === fine) continue;
    const p = sample(motion.fielders[n], t);
    if (Math.hypot(p[0] - ball[0], p[1] - ball[1]) < 1.1 && ball[2] < 2.6 && Math.hypot(b[0] - a[0], b[1] - a[1]) < 1.6) return n;
  }
  return 0;
}

export const MOTION_SPOTS = { UMPIRE_HOME, UMPIRES, COACHES, FIELDER_HOME };
