// 自分の試合があった日の「何が変わったか」をまとめる（日程画面の結果の動き `MatchReel.jsx` と、順位の一言 `StandingHeadline.jsx`）。
// 読むだけで、状態は変えない。
import { compareStandings, SEASON_PHASES } from './seasonManager.js';

const dayKey = (d) => (d ? (d.year || 0) * 10000 + d.month * 100 + d.day : 0);
const played = (g) => !!g?.result && !g.result.cancelled;

/** ゲーム差（a が上なら正） */
export const gamesBetween = (a, b) => (((a?.wins || 0) - (b?.wins || 0)) - ((a?.losses || 0) - (b?.losses || 0))) / 2;

/** 自チームから見た結果。'win' | 'loss' | 'draw' */
export function outcomeOf(game, team) {
  const { homeScore, awayScore } = game.result;
  if (homeScore === awayScore) return 'draw';
  return (homeScore > awayScore) === (game.home === team) ? 'win' : 'loss';
}

/** 自チームの済んだ試合の結果を古い順に（大学の春季・秋季は分ける。プレーオフは入れない） */
export function outcomesOf(schedule, team, { until = null, fall = false } = {}) {
  return (schedule || [])
    .filter((g) => played(g) && g.phase !== SEASON_PHASES.PLAYOFFS && (g.home === team || g.away === team)
      && (g.season === 'fall') === fall && (!until || dayKey(g.date) <= dayKey(until)))
    .sort((a, b) => dayKey(a.date) - dayKey(b.date))
    .map((g) => outcomeOf(g, team));
}

/** 最後から続いている同じ結果の数 */
export function streakOf(outcomes) {
  const kind = outcomes.at(-1) ?? null;
  let count = 0;
  for (let i = outcomes.length - 1; i >= 0 && outcomes[i] === kind; i--) count += 1;
  return { kind, count };
}

/**
 * 1試合分のまとめ。`orderBefore` は進める直前の順位表の並び（球団名）。
 * ⚠ 前の順位を勝敗から計算し直さないこと（同率の並びが画面に出ていた順位と食い違い、4位から上がったのに「3位のまま」と出る）。
 * 順位の付かない試合（プレーオフ・順位表に居ない相手）は `ranks` が null
 */
export function matchStory(schedule, rows, gameId, team, orderBefore) {
  const game = (schedule || []).find((g) => g.id === gameId);
  if (!played(game)) return null;
  const outcome = outcomeOf(game, team);
  const story = {
    game, outcome, ranks: null, headline: null,
    streak: streakOf(outcomesOf(schedule, team, { until: game.date, fall: game.season === 'fall' })),
  };
  const inTable = new Set((rows || []).map((r) => r.team));
  if (game.phase === SEASON_PHASES.PLAYOFFS || !inTable.has(game.home) || !inTable.has(game.away)) return story;
  const after = [...rows].sort(compareStandings);
  const from = new Map(orderBefore.filter((t) => inTable.has(t)).map((t, i) => [t, i]));
  story.ranks = after.map((r, i) => ({ team: r.team, wins: r.wins || 0, losses: r.losses || 0, from: from.get(r.team), to: i }));
  const own = story.ranks.find((r) => r.team === team);
  // 開幕戦の前は全チームが同率なので、順位の上下は言わない
  const opening = after.every((r) => (r.wins || 0) + (r.losses || 0) + (r.draws || 0) <= 1);
  story.headline = opening || own.from === own.to
    ? `${own.to + 1}位${opening ? 'スタート' : 'のまま'}`
    : own.to < own.from ? (own.to === 0 ? '首位に浮上！' : `${own.to + 1}位に浮上！`) : `${own.to + 1}位に後退`;
  return story;
}

/**
 * 大会の自分の試合のまとめ（日程表には無いので、組み合わせ表の `match` から作る）。まだ決着していなければ null。
 * `best`: 勝てばその大会の優勝になる試合か（地区予選の決勝は違う）
 */
export function tournamentStory({ match, title, roundName, best }, team) {
  if (!match?.winner || !match.score) return null;
  const won = match.winner === team;
  return {
    game: { away: match.team1, home: match.team2, result: { awayScore: match.score[0], homeScore: match.score[1] } },
    outcome: won ? 'win' : 'loss', ranks: null, streak: { kind: null, count: 0 }, title,
    headline: won ? (best ? '優勝！' : `${roundName}を突破！`) : `${roundName}で敗れる`,
  };
}
