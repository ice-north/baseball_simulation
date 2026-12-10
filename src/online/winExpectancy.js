// ============================================================
// 勝つ見込み（先方 Issue #30 の B「試合の分かれ目」）。
//
// 回・表裏・アウト・走者・点差から、本拠地の球団が勝つ見込み（引き分けは半分に数える）を出す。
// 元の表は `RUNS_AFTER`（アウト×塁ごとに、その場面から半回の終わりまでに入る点の割合）だけで、
// 残りの半回は「無死走者なし」の割合を重ねて数える（`tools/sim-harness/probe/win-table.mjs` がオンラインの
// リーグの試合から数えた表。試合の計算を変えたら数え直す）。
// ⚠ 表示だけ。試合の計算・記録には使わない
// ============================================================
import { RUNS_AFTER } from './winTable.js';

/** 9回で決まらなければ延長、12回で同点なら引き分け（オンラインは `LEAGUE_SETTINGS.maxExtraInnings = 12`） */
export const REGULATION = 9;
export const MAX_INNINGS = 12;
const SPAN = 40;

const runsOf = (outs, bases) => RUNS_AFTER[Math.min(2, Math.max(0, outs)) * 8 + ((bases || 0) & 7)];

/**
 * 本拠地の球団が勝つ見込み（0〜1）。
 * @param state `{ inning, half: 't' | 'b', outs, bases, diff: 本拠地の点 − 相手の点 }`（その場面の頭）
 */
export function homeWinChance({ inning, half, outs = 0, bases = 0, diff = 0 }) {
  // 点差ごとの割合（index = 点差 + SPAN）
  let dist = new Float64Array(SPAN * 2 + 1);
  dist[clampDiff(diff) + SPAN] = 1;
  let win = 0;
  let inn = inning;
  let h = half;
  let first = true;
  for (;;) {
    // 9回以降の裏の頭で本拠地が勝っていれば、裏はやらない
    if (h === 'b' && inn >= REGULATION) {
      for (let d = 1; d <= SPAN; d++) {
        win += dist[d + SPAN];
        dist[d + SPAN] = 0;
      }
    }
    const runs = first ? runsOf(outs, bases) : runsOf(0, 0);
    first = false;
    dist = addRuns(dist, runs, h === 'b' ? 1 : -1);
    if (h === 'b') {
      // 裏の終わり（9回以降のサヨナラも、点差の符号で同じに決まる）
      if (inn >= REGULATION) {
        for (let d = -SPAN; d <= SPAN; d++) {
          if (d > 0) win += dist[d + SPAN];
          if (d !== 0) dist[d + SPAN] = 0;
        }
        if (inn >= MAX_INNINGS) return clamp01(win + dist[SPAN] * 0.5);
      }
      inn += 1;
      h = 't';
    } else h = 'b';
    if (inn > MAX_INNINGS + 1) return clamp01(win + dist[SPAN] * 0.5);
  }
}

function addRuns(dist, runs, sign) {
  const out = new Float64Array(dist.length);
  for (let i = 0; i < dist.length; i++) {
    const p = dist[i];
    if (!p) continue;
    for (let r = 0; r < runs.length; r++) {
      const j = Math.max(0, Math.min(dist.length - 1, i + sign * r));
      out[j] += p * runs[r];
    }
  }
  return out;
}
const clampDiff = (d) => Math.max(-SPAN, Math.min(SPAN, Math.round(d) || 0));
const clamp01 = (v) => Math.max(0, Math.min(1, v));
