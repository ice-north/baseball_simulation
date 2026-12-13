// ============================================================
// 新しい見た目「動きで見る」: 見せ方として動きに足すもの（描かない。数と軌跡だけ）。
//
// `playMotion.js` の作った動き（`motionOf`）に、記録から分かる見どころの演出を足す:
//   本塁打の「今季○号・飛距離」の行（`withHomerCaption`）、サヨナラで決まった後の集まり（`withWalkOff`。動きが長くなる）、
//   好守の飛びつき（`withFinePlay`。球の高さと捕る野手の姿勢）、きわどい判定で流す時計を止める（`closeCallOf`・`playClock`）。
// `motionPaint.js` の `makeStage` がこの順（号数 → サヨナラ → 好守）で重ね、きわどい判定を見つける。
//
// ⚠ どれも試合の結果は変えず、`Math.random` も引かない（場面から決める）。
// ⚠ 絵（canvas）も React も知らない。描くのは `motionPaint.js`、時計を進めるのは `PlayMotion.jsx`。
// ============================================================
import { sample, foulLengthOf } from './playMotion.js';
import { RELIEF_LENGTH, hasRelief } from './motionRelief.js';
import { isWalkOff, finePlay } from './playCall.js';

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
 * 決着の動きの前に流す長さ（秒）: 継投の場面（あれば頭に）＋ 切れるファウル（あれば）。
 * `makeStage` の `stage.lead` と、打席の枠を消す時（`LivePlays.jsx` の `MotionCards`）が同じ数を読む。動きは作らない
 * @param change その打席の頭の交代（`liveBoard` の `change`）
 */
export const leadOf = (scene, change = null) => (hasRelief(change) ? RELIEF_LENGTH : 0) + foulLengthOf(scene);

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
