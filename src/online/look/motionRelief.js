// ============================================================
// 「動きで見る」の継投の場面（先方 Issue #30 の C）: 投手が代わった打席の頭に、代わった投手がベンチの方から
// マウンドへ駆けてくる短い場面を足す。捕手もマウンドへ寄って迎える。打者・走者・野手は待っている。
//
// 形は `motionOf`・`foulMotionOf` と同じ（`motionPaint.js` の `makeStage` が、決着の打席の前に流す）。
// `idle` の印で、姿勢（`motionPose.js`）は投球・打撃の構えをせずに立って待つ・駆ける形になる。
// ⚠ 記録にあるのは「この打席から投手が違う」ことだけ（`liveBoard` の `change`）。出てくる所は見せ方として決める
//    （守る側のベンチの方。本拠地は一塁側・ビジターは三塁側）。乱数は引かない
// ============================================================
import { BASES, FIELDER_HOME, UMPIRE_HOME, plateUmpireSpot, P, C, clamp } from './motionField.js';

/** 継投の場面の長さ（秒） */
export const RELIEF_LENGTH = 3;
/** 投手が駆けだす時・マウンドに着く時（秒） */
const RUN_FROM = 0.25;
const ARRIVE = 2.4;

/** 継投の場面を流すか（投手交代で、代わった投手の名前がある）。打席の枠の出す時間もこれで合わせる */
export const hasRelief = (change) => change?.kind === 'pitcher' && !!change.to?.name;

/**
 * 継投の場面の動き。`change` は `liveBoard` の場面の頭の交代（`{ kind: 'pitcher', from, to }`）。投手交代でなければ null。
 * @param scene `liveScenes` の1つ（守る側・投手の利き手）
 * @param before その場面の前の塁（走者を塁に立たせる）
 */
export function reliefMotionOf(scene, before = 0, change = null) {
  if (!scene || !hasRelief(change)) return null;
  const mound = FIELDER_HOME[P];
  // 守る側のベンチの方（一塁側が正）。本拠地が守るなら一塁側、ビジターが守るなら三塁側
  const side = scene.offense === 'home' ? -1 : 1;
  // ⚠ 近くから駆けてくる（遠くからだと場面が延びる・速く走りすぎる）。秒速8m ほど
  const from = [side * 16, 11];
  const fielders = FIELDER_HOME.map((p) => (p ? [[0, p[0], p[1], 0]] : null));
  fielders[P] = [
    [0, from[0], from[1], 0],
    [RUN_FROM, from[0], from[1], 0],
    [ARRIVE, mound[0], mound[1], 0],
  ];
  // 捕手がマウンドの手前まで出て迎える
  const plate = FIELDER_HOME[C];
  const meet = [mound[0] - side * 0.4, mound[1] - 2.2];
  fielders[C] = [
    [0, plate[0], plate[1], 0],
    [0.5, plate[0], plate[1], 0],
    [2.6, meet[0], meet[1], 0],
  ];
  // 塁の走者は塁に立って待つ（打者は出てこない。打席の外で待っている）
  const runners = [];
  for (let b = 1; b <= 3; b++) {
    if (!(before & (1 << (b - 1)))) continue;
    runners.push({ start: b, target: b, track: [[0, BASES[b][0], BASES[b][1], 0]], outAt: null, homeAt: null, slide: null });
  }
  const umpires = UMPIRE_HOME.map((home, i) => [[0, ...(i === 0 ? plateUmpireSpot(scene.batterBats) : home), 0]]);
  // 球は代わった投手が持って駆けてくる（グラブの高さ。持っている人の手に描かれる）
  const ball = fielders[P].map(([t, x, y]) => [t, x, y, 1]);
  const sub = `${change.from?.name ? `${change.from.name} → ` : ''}${change.to.name}`;
  return {
    duration: RELIEF_LENGTH,
    settle: 0,
    ball,
    fielders,
    umpires,
    runners,
    // 打者は打席の外で待っている（名札・次の打者の絵を出さない）
    batter: null,
    hands: { bats: scene.batterBats === 'L' ? 'L' : 'R', throws: scene.pitcherThrows === 'L' ? 'L' : 'R' },
    form: 'threeQuarter',
    acts: [],
    events: [],
    marks: [{ t: clamp(0.3, 0, RELIEF_LENGTH), text: 'ピッチャー交代', tone: 'walk', sub }],
    throws: [],
    roles: Array(10).fill(null),
    backups: [],
    scoreTimes: [],
    main: null,
    code: '継',
    // 姿勢は立って待つ・駆ける形だけ（`motionPose.js`）
    idle: true,
    guessed: false,
  };
}
