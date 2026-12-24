// 大会の試合の記録（スコアボードに出すぶんだけ）。組み合わせ表の `match.box` に置く。年度が替わると組み合わせ表ごと無くなる。
//   { home: 後攻の球団名, line: { away: [回ごとの得点], home: [...] }, hits, errors: { away, home }, win, lose, save: 投手名, hr: [[球団の側, 選手名, 本数]] }
// ⚠ 2026-12-24 より前に済んだ試合には無い（読む側は合計の得点だけを出す）。名簿の無い球団どうしの試合は line だけを持つ。
import { decidePitchers } from './pitcherDecisions.js';

// オンラインも裏で社会人の大会を回すが、スコアボードは見せない。保存が膨らむだけなので残さない
let keep = true;
export const keepsCupBox = () => keep;
/** `run` の間に済んだ大会の試合には、スコアボードの記録を残さない（サーバーが使う） */
export function withoutCupBox(run) {
  const before = keep;
  keep = false;
  try { return run(); } finally { keep = before; }
}

const SIDES = ['away', 'home'];
const sum = (list) => list.reduce((n, v) => n + (v || 0), 0);

function boxOf({ home, line, score, statsOf, pitchers }) {
  const box = { home };
  // 合計と合わない回の得点は出さない
  if (SIDES.every((s) => sum(line[s]) === score[s])) box.line = { away: [...line.away], home: [...line.home] };
  if (statsOf) {
    box.hits = {}; box.errors = {}; box.hr = [];
    for (const s of SIDES) {
      const rows = statsOf(s);
      box.hits[s] = sum(rows.map((r) => r.hits));
      box.errors[s] = sum(rows.map((r) => r.errors));
      for (const r of rows) if (r.homeruns > 0) box.hr.push([s, r.name, r.homeruns]);
    }
  }
  for (const key of ['win', 'lose', 'save']) if (pitchers?.[key]) box[key] = pitchers[key];
  return box;
}

/** 自動の試合の結果（`autoSimulateGame`）から。`extra`: 同点の後のタイブレークの得点 { away, home }（無ければ null） */
export function boxOfAutoGame(result, homeName, extra = null) {
  const line = { away: [...result.lineScore.away], home: [...result.lineScore.home] };
  const score = { away: result.awayScore, home: result.homeScore };
  if (extra) for (const s of SIDES) { line[s].push(extra[s]); score[s] += extra[s]; }
  const team = { away: result.awayTeam, home: result.homeTeam };
  const d = extra ? null : result.decisions; // 同点の試合には勝敗の投手がいない
  return boxOf({
    home: homeName, line, score,
    statsOf: (s) => team[s].players.map((p) => ({ name: p.name, hits: p.gameStats?.batting?.hits, homeruns: p.gameStats?.batting?.homeruns, errors: p.gameStats?.fielding?.errors })),
    pitchers: { win: d?.winningPitcher?.name, lose: d?.losingPitcher?.name, save: d?.savePitcher?.name },
  });
}

/** 采配の試合から。`innings`・`extraInnings` は画面の掲示板の得点（まだの回は null） */
export function boxOfManagedGame({ homeTeam, awayTeam, innings, extraInnings, hits, errors, score, decisionLog, extra = null }) {
  const team = { away: awayTeam, home: homeTeam };
  const line = {}, total = { ...score };
  for (const s of SIDES) {
    line[s] = [...(innings?.[s] || []), ...(extraInnings?.[s] || [])].filter((v) => v !== null && v !== undefined);
    if (extra) { line[s].push(extra[s]); total[s] += extra[s]; }
  }
  const find = (id) => (id == null ? undefined : [...homeTeam.players, ...awayTeam.players].find((p) => p.id === id)?.name);
  const d = !extra && decisionLog ? decidePitchers({
    finalScore: score, appearances: decisionLog.appearances, lastLead: decisionLog.lastLead,
    outsOf: (s, id) => team[s].players.find((p) => p.id === id)?.stats?.pitching?.outs || 0,
  }) : null;
  const box = boxOf({
    home: homeTeam.name, line, score: total,
    statsOf: (s) => team[s].players.map((p) => ({ name: p.name, homeruns: p.gameStats?.homeruns })),
    pitchers: d?.winSide ? { win: find(d.win), lose: find(d.loss), save: find(d.save) } : null,
  });
  // 安打と失策は掲示板に出ていた数のまま
  box.hits = { away: hits?.away || 0, home: hits?.home || 0 };
  box.errors = { away: errors?.away || 0, home: errors?.home || 0 };
  return box;
}

/**
 * 名簿の無い球団の試合（強さだけで決めた得点）を、回に割り振る。
 * 乱数は引かない（同じ試合ならいつも同じ。引くと、ほかの試合の結果まで変わる）
 */
export function boxOfScoreOnly(homeName, awayName, homeScore, awayScore) {
  let seed = 7;
  for (const c of `${homeName}|${awayName}|${homeScore}-${awayScore}`) seed = (Math.imul(seed, 31) + c.codePointAt(0)) >>> 0;
  const next = (n) => { seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 3266489917) >>> 0; return seed % n; };
  const split = (runs, innings) => {
    const list = Array(innings).fill(0);
    for (let left = runs; left > 0;) { const n = Math.min(left, 1 + next(3)); list[next(innings)] += n; left -= n; }
    return list;
  };
  // 後攻が勝っていれば9回裏は無い
  return { home: homeName, line: { away: split(awayScore, 9), home: split(homeScore, homeScore > awayScore ? 8 : 9) } };
}
