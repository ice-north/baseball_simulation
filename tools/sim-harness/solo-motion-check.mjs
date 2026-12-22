// 一人用の動き（モーショングラフィックス）の材料の答え合わせ:
//   試合の結果と順位の一言（src/season/dayStory.js）・伸びた選手の目玉（src/season/growthPicks.js）・
//   采配の試合の一瞬の帯（src/game/managed/playFlash.js）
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

// --- 伸びた選手の目玉: 1人1つ・覚醒が先・下がった能力と球種の習得は入れない ---
const { growthPicks } = await import('../../src/season/growthPicks.js');
const g = (stat, before, after, isAwakening = false) => ({ stat, statName: stat, before, after, growth: after - before, isAwakening });
const picks = growthPicks([
  { player: { id: 1, name: 'a' }, growths: [g('meet', 40, 43), g('power', 40, 47)] },
  { player: { id: 2, name: 'b' }, growths: [g('meet', 40, 44, true), g('power', 40, 45)] },
  { player: { id: 3, name: 'c' }, growths: [g('newpitch', 0, 30), g('eye', 50, 48)] },
  { player: { id: 4, name: 'd' }, growths: [g('speed', 50, 51)] },
  { player: { id: 5, name: 'e' }, growths: [g('speed', 50, 52)] },
]);
assert.deepEqual(picks.map((p) => [p.name, p.stat]), [['b', 'meet'], ['a', 'power'], ['e', 'speed']]);
assert.equal(growthPicks([{ player: { id: 1, name: 'a' }, growths: [g('bodyStamina', 40, 45), g('meet', 40, 43)] }])[0].stat, 'meet', '体力ばかりが目玉になる');
assert.equal(growthPicks([{ player: { id: 1, name: 'a' }, growths: [{ statName: '体力', before: 40, after: 44, growth: 4 }, g('meet', 40, 41)] }])[0].stat, 'meet', 'サブ練習の体力（stat が無い）が目玉になる');
assert.deepEqual(growthPicks([]), []);

// --- 采配の試合の帯 ---
const { playFlash } = await import('../../src/game/managed/playFlash.js');
const flash = (resultType, before, after, extra = {}) => playFlash({
  entry: { resultType, isTop: true, count: { balls: 0, strikes: 0 }, ...extra }, userSide: 'away',
  before: { away: before[0], home: before[1] }, after: { away: after[0], home: after[1] },
});
assert.equal(flash('ball', [0, 0], [0, 0]), null);
assert.equal(flash('single', [0, 0], [1, 0]).text, '先制');
assert.equal(flash('single', [1, 1], [2, 1]).text, '勝ち越し');
assert.equal(flash('single', [1, 2], [3, 2]).text, '逆転');
assert.equal(flash('single', [1, 2], [2, 2]).text, '同点');
assert.equal(flash('single', [0, 3], [1, 3]).text, '1点を返す');
assert.equal(flash('single', [3, 1], [5, 1]).text, '2点を追加');
assert.deepEqual(flash('homerun', [0, 3], [4, 3]), { text: '満塁本塁打', sub: '逆転　4 - 3', big: true, good: true });
assert.equal(flash('homerun', [0, 0], [0, 1], { isTop: false }).good, false, '相手の本塁打');
const k = { count: { balls: 1, strikes: 2 } };
assert.equal(flash('swinging_strike', [0, 0], [0, 0], k).good, false, '自分の打者の三振');
assert.equal(flash('swinging_strike', [0, 0], [0, 0], { ...k, isTop: false }).good, true, '相手の三振');
assert.equal(flash('called_strike', [0, 0], [0, 0]), null, '1ストライクで三振が出た');

// --- 大会の試合: 日程表に無いので組み合わせ表から作る ---
const { tournamentStory } = await import('../../src/season/dayStory.js');
const cup = (match, best = false) => tournamentStory({ match: { team1: 'A', team2: 'B', ...match }, title: 't', roundName: '決勝', best }, 'A');
assert.equal(cup({}), null, '決着の前に出た');
assert.equal(cup({ winner: 'A', score: [3, 1] }, true).headline, '優勝！');
assert.equal(cup({ winner: 'A', score: [3, 1] }).headline, '決勝を突破！', '地区予選の決勝で優勝と出た');
assert.deepEqual([cup({ winner: 'B', score: [0, 1] }, true).outcome, cup({ winner: 'B', score: [0, 1] }).game.result.homeScore], ['loss', 1]);

// --- 押したときの音の種類 ---
const { toneKindOf, UI_TONES } = await import('../../src/game/uiSound.js');
const tone = (className, text, more = {}) => toneKindOf({ className, text, ...more });
assert.equal(tone('btn-primary h-10', '1日進める'), 'decide');
assert.equal(tone('btn-secondary', 'キャンセル'), 'back');
assert.equal(tone('', '✕'), 'back');
assert.equal(tone('seg-on', '投手'), 'move');
assert.equal(tone('w-full', '編成', { inNav: true }), 'move');
assert.equal(tone('btn-secondary', '次の試合まで'), 'tap');
assert.equal(tone('btn-primary', '1日進める', { disabled: true }), null);
assert.equal(tone('cursor-not-allowed', '編成', { inNav: true }), null, '押しても動かない項目で鳴った');
for (const notes of Object.values(UI_TONES)) for (const [, from, to, delay, length, volume] of notes) {
  assert.ok(from > 0 && to > 0 && delay + length <= 0.2 && volume <= 0.2, '長すぎる・大きすぎる音');
}

// --- 動いた行だけを滑らせる ---
const { movedRows } = await import('../../src/components/motion/rowFlipPlan.js');
const at = (key, y, more = {}) => ({ key, el: key, y, screenY: y, isRow: true, ...more });
const slid = (b, a) => movedRows(b, a, 800).map((m) => [m.key, m.dy]);
assert.deepEqual(slid([at('a', 0), at('b', 30), at('c', 60)], [at('c', 0), at('b', 30), at('a', 60)]), [['c', 60], ['a', -60]]);
assert.deepEqual(slid([at('a', 0)], [at('a', 0), at('b', 30)]), [], '新しく入った行は滑らせない');
assert.deepEqual(slid([at('a', 0), at('a', 30)], [at('a', 60)]), [], '同じ印が2つあるのに滑った');
assert.deepEqual(slid([at('a', 2000)], [at('a', 3000)]), [], '画面の外どうしで滑った');
assert.equal(slid([at('a', 5000)], [at('a', 0)])[0][1], 420, '遠くから来る行が画面を横切る');
const badge = (key, y, row) => at(key, y, { row, isRow: false });
assert.deepEqual(slid([at('a', 0), badge('x', 0, 'a'), at('b', 30), badge('y', 30, 'b')], [at('b', 0), badge('y', 0, 'b'), at('a', 30), badge('x', 30, 'a')]),
  [['b', 30], ['a', -30]], '行に乗って動く札が、二重に動いた');
assert.equal(tone('bg-red-600 text-white px-6 rounded-lg font-bold', '抽選を行う'), 'decide');
console.log('solo-motion-check PASS');
