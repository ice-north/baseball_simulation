// 順位の1年（シーズン終了の画面 `components/motion/SeasonRace.jsx`）の材料。日程表の結果から、試合のあった日ごとの順位表を作り直す。
// 読むだけで、状態は変えない。
import { compareStandings, SEASON_PHASES, standingWinRate } from './seasonManager.js';
import { gamesBetween, outcomeOf } from './dayStory.js';

const dayKey = (d) => (d.year || 0) * 10000 + d.month * 100 + d.day;
const label = (d) => `${d.month}/${d.day}`;
const WARM_UP = 0.2; // 開幕すぐの順位は1試合で入れ替わるので、見どころに数えない

/**
 * @param finalRows 画面に出ている最終順位（並びもこのとおりに終わる）
 * @param fall 大学の秋季か
 * @returns `{ frames: [{ date, rows: [{ team, wins, losses, draws, rank, behind }] }], moments: [{ at, label, value, sub }], maxWins }`。
 *   日程表の結果と最終順位の勝敗が合わないとき（試合の記録が無い社会人など）は、作り話になるので null
 */
export function seasonRace(schedule, finalRows, userTeam, { fall = false } = {}) {
  const order = new Map((finalRows || []).map((r, i) => [r.team, i]));
  const games = (schedule || []).filter((g) => g.result && !g.result.cancelled && g.phase !== SEASON_PHASES.PLAYOFFS
    && (g.season === 'fall') === fall && order.has(g.home) && order.has(g.away))
    .sort((a, b) => dayKey(a.date) - dayKey(b.date));
  if (order.size < 2 || games.length === 0) return null;

  const table = new Map([...order.keys()].map((team) => [team, { team, wins: 0, losses: 0, draws: 0 }]));
  const add = { win: 'wins', loss: 'losses', draw: 'draws' };
  const frames = [];
  let place = order; // 同率は前の日の並びのまま（並んだだけでは抜いたことにしない）
  games.forEach((g, i) => {
    for (const team of [g.home, g.away]) table.get(team)[add[outcomeOf(g, team)]] += 1;
    if (games[i + 1] && dayKey(games[i + 1].date) === dayKey(g.date)) return;
    const rows = [...table.values()].map((r) => ({ ...r, winRate: standingWinRate(r) }))
      .sort((a, b) => compareStandings(a, b) || place.get(a.team) - place.get(b.team));
    place = new Map(rows.map((r, rank) => [r.team, rank]));
    frames.push({ date: g.date, rows: rows.map((r, rank) => ({ ...r, rank, behind: gamesBetween(rows[0], r) })) });
  });

  const last = frames.at(-1);
  if (finalRows.some((r) => ['wins', 'losses', 'draws'].some((k) => (r[k] || 0) !== table.get(r.team)[k]))) return null;
  // 終わりの並びは、下の最終順位の表とそろえる（同率のとき）
  last.rows = finalRows.map((r, rank) => ({ ...last.rows.find((x) => x.team === r.team), rank }));
  return { frames, moments: order.has(userTeam) ? momentsOf(frames, games, userTeam) : [], maxWins: Math.max(...last.rows.map((r) => r.wins), 1) };
}

/** 自分の球団の見どころ（起きた順）。`at` は何コマ目に出すか */
function momentsOf(frames, games, team) {
  const ranks = frames.map((f) => f.rows.find((r) => r.team === team).rank);
  const from = Math.min(Math.floor(frames.length * WARM_UP), frames.length - 1);
  const frameOf = (date) => frames.findIndex((f) => dayKey(f.date) === dayKey(date));
  const moments = [];

  let run = [], best = [];
  for (const g of games.filter((x) => x.home === team || x.away === team)) {
    run = outcomeOf(g, team) === 'win' ? [...run, g] : [];
    if (run.length > best.length) best = run;
  }
  if (best.length >= 3) moments.push({ at: frameOf(best.at(-1).date), label: '最大の連勝', value: `${best.length}連勝`, sub: `${label(best[0].date)}〜${label(best.at(-1).date)}` });

  let top = ranks.findIndex((r, i) => i >= from && r === 0);
  if (top >= 0) {
    while (top > 0 && ranks[top - 1] === 0) top -= 1;
    moments.push({ at: top, label: '首位に立った日', value: label(frames[top].date), sub: `のべ${ranks.filter((r) => r === 0).length}試合日` });
  }

  const worst = Math.max(...ranks.slice(from));
  if (worst > ranks.at(-1)) {
    const at = ranks.lastIndexOf(worst);
    moments.push({ at, label: 'ここから巻き返し', value: `${worst + 1}位 → ${ranks.at(-1) + 1}位`, sub: `${label(frames[at].date)}から` });
  }
  return moments.sort((a, b) => a.at - b.at);
}
