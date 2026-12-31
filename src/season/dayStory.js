// 自分の試合があった日の「何が変わったか」をまとめる（日程画面の結果の動き `MatchReel.jsx` と、順位の一言 `StandingHeadline.jsx`）。
// 読むだけで、状態は変えない。
import { getModeCapabilities } from '../game/modeCapabilities.js';
import { getRoundName } from '../corporate/toshitaikou.js';
import { compareStandings, decideSeriesWinner, getPlayoffChampion, SEASON_PHASES } from './seasonManager.js';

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

/** サヨナラ勝ち（裏の攻撃で、並びかリードされた所から勝ち越した）か完封勝ちなら、その言葉。どちらでもなければ null */
function winWord(game, team) {
  const { homeScore, awayScore, lineScore } = game.result;
  if (outcomeOf(game, team) !== 'win') return null;
  const home = lineScore?.home || [];
  const last = home.length === (lineScore?.away || []).length ? home.at(-1) : 0;
  if (game.home === team && last > 0 && homeScore - last <= awayScore) return 'サヨナラ';
  return Math.min(homeScore, awayScore) === 0 ? '完封' : null;
}

/** 日をまとめて進めた間の自分の試合（`from` の日から `to` の前の日まで。古い順）と、勝敗の数 */
export function digestOf(schedule, team, from, to) {
  const games = (schedule || [])
    .filter((g) => played(g) && (g.home === team || g.away === team) && dayKey(g.date) >= dayKey(from) && dayKey(g.date) < dayKey(to))
    .sort((a, b) => dayKey(a.date) - dayKey(b.date))
    .map((g) => ({ id: g.id, date: g.date, away: g.away, home: g.home, awayScore: g.result.awayScore, homeScore: g.result.homeScore,
      outcome: outcomeOf(g, team), word: winWord(g, team) }));
  const count = (kind) => games.filter((g) => g.outcome === kind).length;
  return { games, wins: count('win'), losses: count('loss'), draws: count('draw') };
}

/** 順位表の中の自分の順位（1から）。まだ1試合もしていなければ null */
export function rankOf(rows, team) {
  const at = [...(rows || [])].sort(compareStandings).findIndex((r) => r.team === team && (r.wins || 0) + (r.losses || 0) + (r.draws || 0) > 0);
  return at < 0 ? null : at + 1;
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
  if (game.phase === SEASON_PHASES.PLAYOFFS) return { ...story, ...seriesStory(schedule, game, team) };
  if (!inTable.has(game.home) || !inTable.has(game.away)) return story;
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

/** プレーオフの1試合の後のシリーズの様子（勝ち抜け・敗退・何勝何敗） */
function seriesStory(schedule, game, team) {
  const all = schedule.filter((g) => g.seriesId === game.seriesId && g.phase === SEASON_PHASES.PLAYOFFS);
  const final = game.playoffRound === 'final';
  const title = `プレーオフ ${final ? '決勝' : '準決勝'}`;
  const winner = decideSeriesWinner(all);
  if (winner) return { title, headline: winner === team ? (final ? '優勝！' : '決勝へ進出！') : `${final ? '決勝' : '準決勝'}で敗れる` };
  const done = all.filter((g) => played(g) && dayKey(g.date) <= dayKey(game.date)).map((g) => outcomeOf(g, team));
  return { title, headline: `${done.filter((o) => o === 'win').length}勝${done.filter((o) => o === 'loss').length}敗` };
}

/** 半期の試合（大学の秋季とそれ以外）を、プレーオフを除いて */
const halfOf = (schedule, fall) => (schedule || []).filter((g) => g.phase !== SEASON_PHASES.PLAYOFFS && (g.season === 'fall') === fall);
const hasBegun = (games) => games.some((g) => g.result);

/**
 * 自分のリーグの優勝が決まったとき（全試合が終わった・プレーオフの決勝が決着した）の {key, date, team, title, ...}。まだなら null。
 * `rows` は自分のリーグの順位表。大会しかない社会人は、日程表が無いので出ない
 */
export function leagueCrown(seasonData, rows, userTeam) {
  const schedule = seasonData?.schedule || [];
  const { university, leaguePlayoffs } = getModeCapabilities(seasonData?.settings);
  const make = (kind, games, row, title) => {
    if (!row) return null;
    const table = [...rows].sort(compareStandings);
    const own = table.findIndex((r) => r.team === userTeam);
    const date = games.filter((g) => g.result).map((g) => g.date).sort((a, b) => dayKey(a) - dayKey(b)).at(-1);
    return { key: `${userTeam}-${kind}-${dayKey(date)}`, date, team: row.team, title, own: row.team === userTeam,
      wins: row.wins || 0, losses: row.losses || 0, draws: row.draws || 0, ownRank: own < 0 ? null : own + 1 };
  };
  const playoffs = schedule.filter((g) => g.phase === SEASON_PHASES.PLAYOFFS);
  if (playoffs.length > 0) {
    const winner = getPlayoffChampion(schedule);
    const row = winner && ((seasonData.standings || []).find((r) => r.team === winner) || { team: winner });
    return winner ? make('playoff', playoffs, row, 'プレーオフ優勝') : null;
  }
  const fall = university && hasBegun(halfOf(schedule, true));
  const games = halfOf(schedule, fall);
  if (games.length === 0 || games.some((g) => !g.result) || !rows?.length) return null;
  const top = [...rows].sort(compareStandings)[0];
  if (!(top.wins > 0)) return null; // 春季が終わって、秋季の順位表に替わった後
  return make(fall ? 'fall' : 'season', games, top, university ? `${fall ? '秋季' : '春季'}リーグ優勝` : leaguePlayoffs ? 'レギュラーシーズン1位' : 'リーグ優勝');
}

/** 今日が開幕の日なら {key, text, sub}。違えば null */
export function openingOf(seasonData) {
  const schedule = seasonData?.schedule || [];
  const today = dayKey(seasonData?.currentDate);
  const { university } = getModeCapabilities(seasonData?.settings);
  const first = (games) => games.length > 0 && !hasBegun(games) && Math.min(...games.map((g) => dayKey(g.date))) === today;
  const year = `${seasonData?.year || seasonData?.settings?.year || 1}年目`;
  const kinds = [
    [halfOf(schedule, false), university ? '春季リーグ開幕' : '開幕', `${year}のシーズンが始まります`],
    [halfOf(schedule, true), '秋季リーグ開幕', `${year}の秋`],
    [schedule.filter((g) => g.phase === SEASON_PHASES.PLAYOFFS), 'プレーオフ開幕', '優勝をかけた戦い'],
  ];
  const hit = kinds.find(([games]) => first(games));
  return hit ? { key: `${hit[1]}-${today}`, text: hit[1], sub: hit[2] } : null;
}

/** 大会の試合を、スコアボードに出す形（先攻・後攻）にする。`match.box`（`game/cupBox.js`）の無い古い試合は `line` が null */
export function boardOf(match) {
  const box = match.box || {};
  const homeIsFirst = box.home ? box.home === match.team1 : false;
  const [home, away] = homeIsFirst ? [match.team1, match.team2] : [match.team2, match.team1];
  const score = homeIsFirst ? { home: match.score[0], away: match.score[1] } : { home: match.score[1], away: match.score[0] };
  const team = { home, away };
  return { home, away, score, line: box.line || null, hits: box.hits || null, errors: box.errors || null,
    pitchers: [['勝', box.win], ['敗', box.lose], ['S', box.save]].filter(([, name]) => name),
    homers: (box.hr || []).map(([side, name, count]) => ({ team: team[side], name, count })) };
}

/**
 * 大会の自分の試合のまとめ（日程表には無いので、組み合わせ表の `match` から作る）。まだ決着していなければ null。
 * `best`: 勝てばその大会の優勝になる試合か（地区予選の決勝は違う）
 */
export function tournamentStory({ match, title, roundName, best }, team) {
  if (!match?.winner || !match.score) return null;
  const won = match.winner === team;
  const b = boardOf(match), box = match.box || {};
  const pitcher = (name) => (name ? { name } : null);
  return {
    game: { away: b.away, home: b.home, result: { awayScore: b.score.away, homeScore: b.score.home, lineScore: b.line,
      decisions: { winningPitcher: pitcher(box.win), losingPitcher: pitcher(box.lose), savePitcher: pitcher(box.save) } } },
    outcome: won ? 'win' : 'loss', ranks: null, streak: { kind: null, count: 0 }, title,
    champion: won && !!best,
    headline: won ? (best ? '優勝！' : `${roundName}を突破！`) : `${roundName}で敗れる`,
  };
}

const PLACES = ['準優勝', 'ベスト4', 'ベスト8', 'ベスト16'];

/**
 * 負けて自分の大会が終わったときのまとめ。まだ続く（敗者復活がある・勝った・出場権を取った・決まっていない）なら null。
 * `source`: 地区予選（`mainBracket`・`losersBracket`・`slots`・`qualifiedTeams`・`phase`）か、本戦の `{ mainBracket }`
 * @returns `{ headline, title, games: [{ round, opponent, own, other, won }] }`
 */
export function tournamentExit({ source, qualifier, title }, team) {
  const played = (bracket, prefix) => (bracket?.rounds || []).flatMap((round, r) => round
    .filter((m) => m.winner && m.score && !m.isBye && (m.team1 === team || m.team2 === team))
    .map((m) => {
      const [own, other] = m.team1 === team ? m.score : [m.score[1], m.score[0]];
      return { round: `${prefix}${getRoundName(bracket, r)}`, opponent: m.team1 === team ? m.team2 : m.team1, own, other,
        won: m.winner === team, left: bracket.rounds.length - 1 - r };
    }));
  const main = played(source?.mainBracket, '');
  const second = played(source?.losersBracket, '敗者復活 ');
  const games = [...main, ...second];
  const last = games.at(-1);
  if (!last || last.won) return null;
  if (qualifier) {
    if ((source.qualifiedTeams || []).includes(team)) return null;
    // 予選が済んでいなければ、負けた回から先に出場の枠が残っていないときだけ終わりとみなす
    const seats = (source.slots || 1) - 1;
    if (source.phase !== 'done' && seats > 0 && (second.length === 0 || 2 ** last.left < seats)) return null;
  }
  const place = !games.some((g) => g.won) ? '初戦' : qualifier ? `地区予選 ${last.round}` : PLACES[last.left] || last.round;
  return { title, headline: `${place}で終わる`, games: games.map(({ left: _left, ...g }) => g) };
}
