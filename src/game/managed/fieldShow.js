// 采配の試合の見せ場の材料（`components/motion/PlayField.jsx` が描く）: 打球の飛び先・走者の動き・場面の熱さ。
// 読むだけで、試合の計算も乱数も使わない。

// 図の座標（200×180。本塁が下の真ん中）。内野が潰れないよう、近くを広げ、遠くを詰める
const HOME = { x: 100, y: 164 };
const far = (m) => 140 * (Math.max(0, m) / 122) ** 0.8;
export function fieldPoint(direction, meters) {
  const a = (direction * Math.PI) / 180, r = far(meters);
  return { x: +(HOME.x + Math.sin(a) * r).toFixed(1), y: +(HOME.y - Math.cos(a) * r).toFixed(1) };
}
/** 本塁・一塁・二塁・三塁・本塁（走者の通り道） */
export const BASE_POINTS = [fieldPoint(0, 0), fieldPoint(45, 27.4), fieldPoint(0, 38.8), fieldPoint(-45, 27.4), fieldPoint(0, 0)];
/** 柵（両翼99m・中堅122m） */
export const FENCE = Array.from({ length: 19 }, (_, i) => fieldPoint(-45 + i * 5, 99 + 23 * Math.cos(((-45 + i * 5) * Math.PI) / 90) ** 2));

/** 打球1つの線。上がった打球は弧、ゴロはまっすぐ。`batted` は1球の計算の `{ direction, distance, launchAngle }` */
export function flightOf(batted, type) {
  if (!batted || !Number.isFinite(batted.direction) || !Number.isFinite(batted.distance)) return null;
  const homer = type === 'homerun';
  const end = fieldPoint(batted.direction, Math.min(148, Math.max(6, batted.distance)));
  const up = Math.max(0, Math.min(50, batted.launchAngle || 0));
  const lift = up < 10 ? 0 : (up / 50) * far(batted.distance) * 0.55;
  const mid = { x: (HOME.x + end.x) / 2, y: (HOME.y + end.y) / 2 - lift };
  return {
    d: `M${HOME.x} ${HOME.y} Q${mid.x.toFixed(1)} ${mid.y.toFixed(1)} ${end.x} ${end.y}`,
    end, homer, hit: homer || ['single', 'double', 'triple'].includes(type),
    ms: Math.round(260 + far(batted.distance) * (lift ? 2.6 : 1.2)),
  };
}

const idOf = (v) => (v && typeof v === 'object' ? v.id : null);
/**
 * 前の塁と今の塁を見比べた、走者の動き。`[{ id, from, to }]`（0=本塁の打席、1〜3=塁、4=生還）。
 * アウトになった走者は入れない（塁から消える）。`runs` はこのプレーで入った点。
 */
export function runnerMoves(before, after, { runs = 0, homer = false, special = false } = {}) {
  const at = new Map((after || []).map((v, i) => [idOf(v), i + 1]).filter(([id]) => id != null));
  const moves = [];
  let left = runs;
  for (let i = 2; i >= 0; i -= 1) {
    const id = idOf(before?.[i]);
    if (id == null) continue;
    if (at.has(id)) { if (at.get(id) > i + 1) moves.push({ id, from: i + 1, to: at.get(id) }); }
    else if (left > 0) { moves.push({ id, from: i + 1, to: 4 }); left -= 1; }
  }
  const was = new Set((before || []).map(idOf));
  for (const [id, to] of at) {
    // 代走は塁の上で入れ替わるだけ（本塁から走らせない）
    if (!was.has(id) && !(special && runs === 0 && idOf(before?.[to - 1]) != null && !at.has(idOf(before[to - 1])))) moves.push({ id, from: 0, to });
  }
  if (homer) moves.push({ id: 'batter', from: 0, to: 4 });
  return moves;
}

/** 場面の熱さ 0〜3: 得点圏・満塁・終盤の接戦で1つずつ上がる */
export function heatOf({ inning, bases, score }) {
  const [first, second, third] = bases || [];
  const gap = Math.abs((score?.home || 0) - (score?.away || 0));
  return Math.min(3, Number(!!(second || third)) + Number(!!(first && second && third))
    + Number(inning >= 7 && gap <= 2) + Number(inning >= 9 && gap <= 1));
}
