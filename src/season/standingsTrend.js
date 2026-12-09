// ============================================================
// 順位の推移（先方 Issue #26 の5・#32 の3）。試合の終わった日ごとに、まとまり（部・リーグ）ごとの順位を並べ直す。
// オンライン（`server/standingsTrend.mjs` が部と `compareLeagueStanding` を渡す）と一人用
// （`dateProgress/LeagueStandings.jsx` がリーグと `compareStandings` を渡す）で同じ計算を使う。
//
// ⚠ 保存は足さない。日程の各試合の `result` から作る（レギュラーシーズンだけ。
//    順位表の `updateStandings` はプレーオフの試合を数えない）。
// ⚠ 勝率・同率の並べ方は**今の順位表と同じ関数**を渡す（`standingWinRate` と `compare`）。
//    別の式を書くと、グラフの右端と順位表が食い違う。
// ⚠ 乱数を引かない。同じ日程からは同じ結果。
// ============================================================
import { SEASON_PHASES, standingWinRate, compareStandings } from './seasonManager.js';

const dayKey = (d) => (d?.month || 0) * 100 + (d?.day || 0);
const orderKey = (d) => (d?.year || 0) * 10000 + dayKey(d);

/**
 * @param schedule 日程（`season.schedule`）
 * @param teamGroups `{ 球団: まとまりの鍵 }`
 * @param options.groups まとまりの鍵の並び（この順に作る。無ければ teamGroups に出てくる順）
 * @param options.compare 順位表と同じ並べ方（既定は一人用の `compareStandings`）
 * @param options.include 数える試合を絞る（大学の春季・秋季など。既定は全部）
 * @param options.anyPhase 段（`phase`）を見ない。一人用の大学の日程は `phase` を持たない（リーグ戦だけの日程。`universityInit.js`）
 * @returns `{ [まとまりの鍵]: { days: [月*100+日], teams: { 球団: { r: [順位], w: [勝], l: [敗] } } } }`
 *   `days` と各配列は同じ長さ。試合が1つも終わっていなければ空の `{}`
 */
export function standingsTrendOf(schedule = [], teamGroups = {}, { groups = null, compare = compareStandings, include = null, anyPhase = false } = {}) {
  const played = (schedule || [])
    .filter(
      (g) =>
        g && (anyPhase || g.phase === SEASON_PHASES.REGULAR_SEASON) &&
        g.result &&
        g.date &&
        g.home !== 'TBD' &&
        g.away !== 'TBD' &&
        (!include || include(g)),
    )
    .sort((a, b) => orderKey(a.date) - orderKey(b.date) || (a.id || 0) - (b.id || 0));
  if (!played.length) return {};

  const record = {};
  for (const team of Object.keys(teamGroups)) record[team] = { team, wins: 0, losses: 0, draws: 0, winRate: 0 };
  const out = {};
  for (const id of groups || [...new Set(Object.values(teamGroups))]) {
    const names = Object.keys(teamGroups).filter((t) => teamGroups[t] === id);
    if (!names.length) continue;
    out[id] = {
      days: [],
      teams: Object.fromEntries(names.map((t) => [t, { r: [], w: [], l: [] }])),
    };
  }

  const snapshot = (day) => {
    for (const series of Object.values(out)) {
      const names = Object.keys(series.teams);
      const rows = names.map((t) => record[t]).sort(compare);
      series.days.push(day);
      rows.forEach((row, i) => {
        const s = series.teams[row.team];
        s.r.push(i + 1);
        s.w.push(row.wins);
        s.l.push(row.losses);
      });
    }
  };

  let current = null;
  let currentDay = 0;
  for (const g of played) {
    const key = orderKey(g.date);
    if (current != null && key !== current) snapshot(currentDay);
    current = key;
    currentDay = dayKey(g.date);
    const { homeScore: h, awayScore: a } = g.result;
    const home = record[g.home];
    const away = record[g.away];
    if (!home || !away) continue;
    if (h > a) {
      home.wins++;
      away.losses++;
    } else if (a > h) {
      away.wins++;
      home.losses++;
    } else {
      home.draws++;
      away.draws++;
    }
    home.winRate = standingWinRate(home);
    away.winRate = standingWinRate(away);
  }
  if (current != null) snapshot(currentDay);
  return out;
}
