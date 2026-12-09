// ============================================================
// 選手ごとの打球方向（先方 Issue #31）。区画の決め方の**正本**。
// サーバーの記録（`server/recordedStats.mjs` の `record.spray`・`record.sprayAllowed`）と、
// 画面（`PlayerDetailBody.jsx` の `PlayerSpray`・`GameCharts.jsx` の `SprayZoneChart`）の両方がここを読む。React を知らない（アプリへ写しやすく）。
//
// 保存の形（0 の区画・0 の数は書かない。足すだけ）:
//   { z: { '<向き><深さ>': [打球数, 安打数] }, k: [ゴロ, ライナー, フライ], s: [引っ張り, センター, 流し] }
//   向きは 0 レフト線・1 左中間・2 センター・3 右中間・4 ライト線、深さは i 内野・o 外野・h 柵越え。
//   例 '1o' = 左中間の外野。
// ⚠ 打球の向きは -45（三塁線）〜 45（一塁線）の度。左が負。
// ⚠ 数えるのは前へ飛んだ打席だけ（バント・四死球・三振は数えない）。
// ============================================================

/** 向き（区切りは打席速報の `playByPlay.js` の `gapOf` と同じ） */
export const SPRAY_DIRS = ['レフト線', '左中間', 'センター', '右中間', 'ライト線'];
/** 向きの区切りの度（左から）。区画の扇の辺 */
export const SPRAY_DIR_EDGES = [-45, -26, -8, 8, 26, 45];
/** 深さ */
export const SPRAY_DEPTHS = { i: '内野', o: '外野', h: '柵越え' };
export const SPRAY_DEPTH_KEYS = ['i', 'o', 'h'];
/** 打球の種類（打ち出しの角度。10 未満はゴロ＝`simulation-logic.js` の `isGrounder`、25 未満はライナー） */
export const BALL_KINDS = ['ゴロ', 'ライナー', 'フライ'];
/** 引っ張り／流しの区切り（度。打者から見て ±15 の外） */
export const PULL_EDGE = 15;
export const SIDE_NAMES = ['引っ張り', 'センター', '流し'];

const INFIELD = new Set(['pitcher', 'catcher', 'first', 'second', 'third', 'short']);
const OUTFIELD = new Set(['left', 'center', 'right']);

/** 向きの番号（0〜4）。`gapOf` と同じ境目 */
export function sprayDirOf(dir) {
  if (dir <= -26) return 0;
  if (dir < -8) return 1;
  if (dir <= 8) return 2;
  if (dir < 26) return 3;
  return 4;
}

/**
 * 深さ。本塁打は柵越え、ほかは処理した野手（内野手か外野手か）。野手が分からなければ飛距離（40m 未満は内野。
 * `simulation-logic.js` の内野の担当と同じ）。⚠ 内野を抜けたゴロの安打は外野手が処理するので外野に入る
 */
export function sprayDepthOf({ fielder, distance }, homerun) {
  if (homerun) return 'h';
  if (INFIELD.has(fielder)) return 'i';
  if (OUTFIELD.has(fielder)) return 'o';
  return (distance || 0) < 40 ? 'i' : 'o';
}

/** 打球の種類の番号（0 ゴロ・1 ライナー・2 フライ） */
export function ballKindOf(launchAngle) {
  const a = launchAngle || 0;
  return a < 10 ? 0 : a < 25 ? 1 : 2;
}

/**
 * その打席で打者がどちらの打席に立ったか（'L' | 'R'）。両打ちは投手の逆（右投手なら左打席）
 * @param bats 打者の `batting.bats`（'left' | 'switch' | ほか＝右）
 * @param pitcherThrows 投手の投げる手（'left' | ほか＝右）
 */
export function batterSideOf(bats, pitcherThrows) {
  if (bats === 'left') return 'L';
  if (bats === 'switch') return pitcherThrows === 'left' ? 'R' : 'L';
  return 'R';
}

/** 引っ張り（0）・センター（1）・流し（2）。右打者は三塁側（負）が引っ張り */
export function pullSideOf(dir, side) {
  const toward = side === 'L' ? dir : -dir;
  return toward > PULL_EDGE ? 0 : toward < -PULL_EDGE ? 2 : 1;
}

/**
 * 1つの打球を積む（`spray` を書き換えて返す。無ければ作る）
 * @param ball { direction, distance, launchAngle, fielder }（試合の観測の `result.batted`）
 * @param o { hit, homerun, side }
 */
export function addSprayBall(spray, ball, { hit = false, homerun = false, side = 'R' } = {}) {
  const out = spray || {};
  const key = `${sprayDirOf(ball.direction)}${sprayDepthOf(ball, homerun)}`;
  const zones = (out.z ||= {});
  const cell = (zones[key] ||= [0, 0]);
  cell[0] += 1;
  if (hit) cell[1] += 1;
  addAt((out.k ||= [0, 0, 0]), ballKindOf(ball.launchAngle), 1);
  addAt((out.s ||= [0, 0, 0]), pullSideOf(ball.direction, side), 1);
  return out;
}
const addAt = (list, i, n) => {
  list[i] = (list[i] || 0) + n;
};

/** 期間をまとめるとき（年ごと → 通算）。`target` を書き換えて返す */
export function mergeSpray(target, spray) {
  if (!spray?.z) return target;
  const out = target || {};
  const zones = (out.z ||= {});
  for (const [key, [n, h]] of Object.entries(spray.z)) {
    const cell = (zones[key] ||= [0, 0]);
    cell[0] += n || 0;
    cell[1] += h || 0;
  }
  for (const name of ['k', 's']) {
    const into = (out[name] ||= [0, 0, 0]);
    (spray[name] || []).forEach((n, i) => addAt(into, i, n || 0));
  }
  return out;
}

/** 区画の打球数の合計（＝数えた打球の数） */
export const sprayTotal = (spray) =>
  Object.values(spray?.z || {}).reduce((t, [n]) => t + (n || 0), 0);

const pct = (n, total) => (total > 0 ? Math.round((100 * (n || 0)) / total) : 0);
const rate = (h, n) => (n > 0 ? h / n : 0);
/** .389 の形（1 は 1.000） */
export const rateText = (r) => (r >= 1 ? '1.000' : r.toFixed(3).replace(/^0/, ''));

/**
 * 画面に出す形。打球が無ければ `null`。
 * @returns {{ total, hits, zones: {key, dir, depth, label, balls, hits, rate, share, text}[], kinds: number[], sides: number[], line: string }}
 *   `share` はいちばん多い区画を 1 とした割合（塗りの濃さ）。`kinds`・`sides` は % （四捨五入）
 */
export function sprayView(spray) {
  const total = sprayTotal(spray);
  if (!total) return null;
  const zones = [];
  let most = 0;
  for (let dir = 0; dir < SPRAY_DIRS.length; dir++)
    for (const depth of SPRAY_DEPTH_KEYS) {
      const [balls = 0, hits = 0] = spray.z[`${dir}${depth}`] || [];
      most = Math.max(most, balls);
      const label = `${SPRAY_DIRS[dir]}・${SPRAY_DEPTHS[depth]}`;
      zones.push({
        key: `${dir}${depth}`,
        dir,
        depth,
        label,
        balls,
        hits,
        rate: rate(hits, balls),
        text: balls ? `${label}: ${balls}球 ${hits}安打（${rateText(rate(hits, balls))}）` : `${label}: なし`,
      });
    }
  for (const z of zones) z.share = most ? z.balls / most : 0;
  const kindsTotal = (spray.k || []).reduce((a, b) => a + (b || 0), 0);
  const sidesTotal = (spray.s || []).reduce((a, b) => a + (b || 0), 0);
  const kinds = BALL_KINDS.map((_, i) => pct(spray.k?.[i], kindsTotal));
  const sides = SIDE_NAMES.map((_, i) => pct(spray.s?.[i], sidesTotal));
  const hits = zones.reduce((t, z) => t + z.hits, 0);
  return {
    total,
    hits,
    zones,
    kinds,
    sides,
    line:
      SIDE_NAMES.map((name, i) => `${name} ${sides[i]}%`).join('・') +
      '／' +
      BALL_KINDS.map((name, i) => `${name} ${kinds[i]}%`).join('・'),
  };
}

/**
 * 安打の割合の段（0〜4。色の段）。打球の安打率はおおよそ .300 前後
 * （0: .150 未満・1: .250 未満・2: .350 未満・3: .500 未満・4: それ以上）
 */
export function hitRateBand(r) {
  return r < 0.15 ? 0 : r < 0.25 ? 1 : r < 0.35 ? 2 : r < 0.5 ? 3 : 4;
}
