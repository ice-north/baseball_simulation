// ============================================================
// 順位の推移グラフの計算（先方 Issue #26 の5）。画面は `StandingsTrend.jsx`（描くだけ）。
//
// 入力はビューの `standingsTrend[部]`（サーバーの `standingsTrendOf`）。React を知らない。
// ⚠ 順位の並べ方はサーバーが今の順位表と同じ関数で決める。ここでは並べ直さない。
// ============================================================

/** 月*100+日 → 「4/12」 */
export const dayText = (day) => `${Math.floor(day / 100)}/${day % 100}`;

/**
 * 押して選んだ日（`{ year, i }`。`year` は選んだときの年）を、いまの日の並びの番号にする。
 * 選んでいない・年が変わった・並びが短くなった（範囲の外）なら右端（いま）。
 * ⚠ 監査25: 選んだ番号を抑えずに使っていて、前の年の100日目を選んだまま年度が変わると、
 *    新しい年の開幕日に点が無く（undefined の .x）画面ごと落ちた。年は日では見分けられない
 *    （開幕日は毎年同じ）ので、選んだときの年を持つ
 */
export function pickedDay(pick, days, year) {
  const last = (days?.length || 0) - 1;
  if (!pick || pick.year !== year || !Number.isInteger(pick.i) || pick.i < 0 || pick.i > last) return last;
  return pick.i;
}

/**
 * グラフの点。横は日の番号（0 … n-1）、縦は順位（1 が上）。
 * @returns `{ days, teams: [{ team, points: [{ x, y, rank, wins, losses }] }] }`（右端の順位の順）。
 *   日が1つも無ければ null
 */
export function trendLines(series, width, height, pad = { left: 8, right: 8, top: 8, bottom: 8 }) {
  const days = series?.days || [];
  const names = Object.keys(series?.teams || {});
  if (!days.length || !names.length) return null;
  const n = days.length;
  const inner = { w: width - pad.left - pad.right, h: height - pad.top - pad.bottom };
  const x = (i) => pad.left + (n === 1 ? inner.w / 2 : (inner.w * i) / (n - 1));
  const y = (rank) =>
    pad.top + (names.length === 1 ? inner.h / 2 : (inner.h * (rank - 1)) / (names.length - 1));
  const teams = names
    .map((team) => {
      const s = series.teams[team];
      return {
        team,
        points: days.map((_, i) => ({
          x: x(i),
          y: y(s.r[i]),
          rank: s.r[i],
          wins: s.w[i],
          losses: s.l[i],
        })),
      };
    })
    .sort((a, b) => a.points[n - 1].rank - b.points[n - 1].rank);
  return { days, teams };
}

/** その日（番号）の順位の並び。`gap` はすぐ上の球団とのゲーム差（順位表の「差」と同じ。1位は null） */
export function dayRows(series, index) {
  const rows = Object.keys(series?.teams || {})
    .map((team) => {
      const s = series.teams[team];
      return { team, rank: s.r[index], wins: s.w[index], losses: s.l[index] };
    })
    .sort((a, b) => a.rank - b.rank);
  return rows.map((row, i) => ({
    ...row,
    gap: i === 0 ? null : (rows[i - 1].wins - row.wins + (row.losses - rows[i - 1].losses)) / 2,
  }));
}
