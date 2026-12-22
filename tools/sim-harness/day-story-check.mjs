// 日程画面の、試合の結果の動き（MatchReel）と順位の一言の材料（src/season/dayStory.js）の答え合わせ。
import './lib/bootstrap.mjs';
import assert from 'node:assert/strict';
const { matchStory, gamesBetween } = await import('../../src/season/dayStory.js');
const { compareStandings, standingWinRate } = await import('../../src/season/seasonManager.js');

const teams = ['A', 'B', 'C', 'D'];
let id = 0;
const game = (day, home, away, h, a, extra = {}) => ({ id: ++id, date: { year: 2024, month: 4, day }, home, away, phase: 'regular_season', result: { homeScore: h, awayScore: a }, ...extra });
const tableOf = (games) => {
  const rows = new Map(teams.map((t) => [t, { team: t, wins: 0, losses: 0, draws: 0 }]));
  for (const { home, away, result: r } of games) {
    if (r.homeScore === r.awayScore) { rows.get(home).draws++; rows.get(away).draws++; }
    else { rows.get(r.homeScore > r.awayScore ? home : away).wins++; rows.get(r.homeScore > r.awayScore ? away : home).losses++; }
  }
  return [...rows.values()].map((r) => ({ ...r, winRate: standingWinRate(r) })).sort(compareStandings);
};
const past = [game(1, 'A', 'B', 3, 1), game(1, 'C', 'D', 2, 0), game(2, 'A', 'C', 1, 4), game(2, 'B', 'D', 5, 0)];
const today = [game(3, 'A', 'C', 6, 2), game(3, 'B', 'D', 0, 0)];
const all = [...past, ...today];
const after = tableOf(all), copy = structuredClone(after);
const order = (games) => tableOf(games).map((r) => r.team);

const before = order(past);
// 首位の C を倒して入れ替わる
const up = matchStory(all, after, today[0].id, 'A', before);
assert.equal(up.outcome, 'win');
assert.equal(up.ranks.find((r) => r.team === 'A').to, 0);
assert.equal(up.headline, '首位に浮上！');
assert.deepEqual(up.ranks.map((r) => r.from).sort(), [0, 1, 2, 3], '前の順位が重なった');
assert.match(matchStory(all, after, today[0].id, 'C', before).headline, /位に後退$/);
assert.equal(matchStory(all, after, today[1].id, 'B', before).outcome, 'draw');

assert.deepEqual(after, copy, '元の順位表を書き換えた');
// 同率の並びは、進める直前に画面に出ていた順をそのまま使う
assert.equal(matchStory(all, after, today[0].id, 'A', ['C', 'B', 'D', 'A']).ranks.find((r) => r.team === 'A').from, 3);

// 開幕戦は順位の上下を言わない。連勝・連敗は春季と秋季をまたがない
const first = [past[0], past[1]];
assert.equal(matchStory(first, tableOf(first), past[0].id, 'A', before).headline, '1位スタート');
const fall = game(20, 'A', 'B', 1, 0, { season: 'fall' });
assert.equal(matchStory([...all, fall], after, fall.id, 'A', before).streak.count, 1);

// 順位の付かない試合・中止・無い試合
assert.equal(matchStory([...all, game(9, 'A', 'B', 1, 0, { phase: 'playoffs' })], after, id, 'A', before).ranks, null);
assert.equal(matchStory([game(9, 'A', 'B', 0, 0, { result: { cancelled: true } })], after, id, 'A', before), null);
assert.equal(matchStory(all, after, 999, 'A', before), null);
assert.equal(gamesBetween({ wins: 5, losses: 3 }, { wins: 4, losses: 3 }), 0.5);
console.log('day-story-check PASS');
