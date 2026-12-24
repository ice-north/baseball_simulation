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

// --- 目立った選手: 覚醒 → 新しい球種 → 1つの能力の1番 → 合計の上位。1人1回で、札の理由が本当のこと ---
const { growthPicks, growthTotals } = await import('../../src/season/growthPicks.js');
{
  const g = (stat, before, after, isAwakening = false) => ({ stat, statName: stat, before, after, growth: after - before, isAwakening });
  const man = (id, ...growths) => ({ player: { id, name: id, position: 'short' }, growths });
  const kinds = (list) => growthPicks(list).map((p) => `${p.name}:${p.kind}`);
  const squad = [
    man('a', g('meet', 40, 43), g('power', 40, 47)), man('b', g('meet', 40, 44, true), g('power', 40, 45)),
    man('c', g('newpitch', 0, 30), g('eye', 50, 48)), man('d', g('speed', 50, 51)),
  ];
  assert.deepEqual(kinds(squad), ['b:awake', 'c:pitch', 'a:total']);
  assert.deepEqual(kinds([man('a', g('meet', 40, 43)), man('b', g('meet', 40, 45)), man('d', g('bodyStamina', 40, 49))]), ['b:stat', 'd:total', 'a:total']);
  assert.equal(growthPicks([man('a', g('meet', 40, 43)), man('b', g('meet', 40, 45))])[0].reason, 'meetの伸びがチーム1番');
  // +1 どうしは「1番」と言わず、合計で選ぶ。同じ合計なら同じ順位
  const small = growthPicks([man('a', g('meet', 40, 41)), man('b', g('meet', 40, 41)), man('c', g('meet', 40, 41), g('体力', 40, 44))]);
  assert.deepEqual(small.map((p) => p.reason), ['伸びの合計がチーム1番', '伸びの合計がチーム2番タイ', '伸びの合計がチーム2番タイ']);
  // サブ練習の球種は statName だけ。失敗は数えない。フォームの変更は覚醒に数えない
  const sub = (after, isAwakening = false) => ({ statName: '新球種', before: '-', after, growth: 0, isAwakening });
  assert.deepEqual(kinds([man('a', sub('習得失敗')), man('b', sub('カーブLv32(成功)'))]), ['b:pitch']);
  assert.deepEqual(growthTotals([man('a', sub('カーブLv32'), g('meet', 40, 42)), man('b', { statName: '打席', before: '右', after: '両', growth: 0, isAwakening: true })]),
    { people: 1, total: 2, awake: 0, pitches: 1 });
  // メインとサブで同じ能力が伸びたら、足して1つに
  const both = growthPicks([man('a', g('meet', 40, 42), g('meet', 42, 43)), man('b', g('meet', 40, 42))])[0];
  assert.deepEqual([both.name, both.before, both.after, both.growth], ['a', 40, 43, 3]);
  assert.deepEqual(growthPicks([]), []);
}

// --- 確認の窓: 1枚ずつ出す。同じ問いは二重に出さず、答えは頼んだ側へ返る ---
{
  const { ask, tell, currentAsk, answerAsk, subscribeAsk } = await import('../../src/components/shell/ask.js');
  const off = subscribeAsk(() => {});
  const a = ask({ title: '消しますか？' }), again = ask({ title: '消しますか？' }), b = tell('済みました', ['一', '二']);
  assert.equal(a, again);
  assert.equal(currentAsk().title, '消しますか？');
  answerAsk(currentAsk(), false);
  assert.equal(await a, false);
  assert.deepEqual([currentAsk().kind, currentAsk().detail], ['tell', '一\n二']);
  answerAsk(currentAsk(), true);
  assert.equal(await b, true);
  assert.equal(currentAsk(), null);
  off();
}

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

// --- シーズンの節目: 開幕・リーグの優勝・プレーオフのシリーズ ---
const { leagueCrown, openingOf } = await import('../../src/season/dayStory.js');
const { SEASON_PHASES: PH } = await import('../../src/season/seasonManager.js');
const on = (month, day) => ({ year: 2024, month, day });
const gm = (date, home, away, score, more = {}) => ({ id: `${date.month}/${date.day}`, date, home, away, phase: PH.REGULAR_SEASON,
  result: score ? { homeScore: score[0], awayScore: score[1] } : null, ...more });
const table = [{ team: 'B', wins: 1, losses: 2, winRate: 1 / 3 }, { team: 'A', wins: 2, losses: 1, winRate: 2 / 3 }];
const crownOf = (schedule, settings, rows = table, me = 'B') => leagueCrown({ schedule, settings, standings: rows, currentDate: on(5, 1) }, rows, me);
const uniMode = { universityMode: true };
const spring = [gm(on(4, 6), 'A', 'B', [2, 1], { season: 'spring' })];
const fallGame = (score) => gm(on(9, 7), 'A', 'B', score, { season: 'fall' });
assert.equal(crownOf([...spring, gm(on(4, 7), 'A', 'B', null)], uniMode), null, '試合が残っているのに優勝が出た');
{
  const c = crownOf([...spring, fallGame(null)], uniMode);
  assert.deepEqual([c.team, c.title, c.own, c.ownRank, c.date.day], ['A', '春季リーグ優勝', false, 2, 6]);
}
assert.equal(crownOf([...spring, fallGame([1, 0])], uniMode, table, 'A').title, '秋季リーグ優勝');
assert.equal(crownOf([...spring, fallGame(null)], uniMode, table.map((r) => ({ ...r, wins: 0, losses: 0, winRate: 0 }))), null, '秋季の順位表に替わった後に春季の優勝が出た');
assert.equal(crownOf(spring, {}).title, 'レギュラーシーズン1位');
assert.equal(crownOf([], { corporateMode: true }), null, '日程の無い社会人');
const po = (day, home, away, score) => gm(on(10, day), home, away, score, { phase: PH.PLAYOFFS, playoffRound: 'final', seriesId: 'final', id: day });
const finals = (...scores) => [...spring, po(10, 'A', 'B', scores[0]), po(11, 'B', 'A', scores[1]), po(12, 'A', 'B', scores[2])];
assert.equal(crownOf(finals([0, 1], null, null), {}), null, '決着の前に優勝が出た');
{
  const c = crownOf(finals([0, 1], [3, 2], null), {});
  assert.deepEqual([c.team, c.title, c.own, c.date.day], ['B', 'プレーオフ優勝', true, 11], '1位でない球団がプレーオフを勝った');
}
const poStory = (scores, id, me = 'B') => matchStory(finals(...scores), table, id, me, []);
assert.deepEqual([poStory([[0, 1], null, null], 10).headline, poStory([[0, 1], null, null], 10).title], ['1勝0敗', 'プレーオフ 決勝']);
assert.equal(poStory([[0, 1], [3, 2], null], 11).headline, '優勝！');
assert.equal(poStory([[0, 1], [3, 2], null], 11, 'A').headline, '決勝で敗れる');
const opens = (date, schedule, settings = uniMode) => openingOf({ schedule, settings, year: 2, currentDate: date });
const both = [gm(on(4, 6), 'A', 'B', null), fallGame(null)];
assert.deepEqual([opens(on(4, 6), both).text, opens(on(4, 6), both).sub], ['春季リーグ開幕', '2年目のシーズンが始まります']);
assert.equal(opens(on(4, 5), both), null);
assert.equal(opens(on(4, 6), [...spring, fallGame(null)]), null, '開幕戦の後にまた出た');
assert.equal(opens(on(9, 7), [...spring, fallGame(null)]).text, '秋季リーグ開幕');
assert.equal(opens(on(4, 6), [gm(on(4, 6), 'A', 'B', null)], {}).text, '開幕');

// --- 順位の1年: 日ごとの順位表・見どころ・最終順位の表と合わないときは出さない ---
const { seasonRace } = await import('../../src/season/seasonRace.js');
{
  // B が開幕4連敗の後に6連勝して、A を抜く
  const results = ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B', 'B', 'B'];
  const schedule = results.map((w, i) => gm(on(4, i + 1), 'A', 'B', w === 'A' ? [1, 0] : [0, 1]));
  const rows = [{ team: 'B', wins: 6, losses: 4, draws: 0 }, { team: 'A', wins: 4, losses: 6, draws: 0 }];
  const before = structuredClone(schedule);
  const extra = [gm(on(9, 1), 'A', 'B', [1, 0], { season: 'fall' }), gm(on(10, 1), 'A', 'B', [1, 0], { phase: PH.PLAYOFFS }), gm(on(4, 20), 'A', 'B', null)];
  const r = seasonRace([...schedule, ...extra].reverse(), rows, 'B');
  assert.equal(r.frames.length, 10);
  assert.deepEqual([r.frames[3].rows[0].team, r.frames[3].rows[1].behind, r.frames[9].rows[0].team, r.maxWins], ['A', 4, 'B', 6]);
  assert.deepEqual(r.moments.map((m) => [m.label, m.value, m.at]), [['ここから巻き返し', '2位 → 1位', 7], ['首位に立った日', '4/9', 8], ['最大の連勝', '6連勝', 9]]);
  assert.deepEqual(schedule, before, '日程表を書き換えた');
  assert.deepEqual(seasonRace(schedule, rows, 'A').moments.map((m) => m.label), ['首位に立った日', '最大の連勝']);
  assert.equal(seasonRace(schedule.slice(1), rows, 'B'), null, '最終順位と合わないのに出た');
  assert.equal(seasonRace([], rows, 'B'), null, '日程の無い社会人');
  assert.equal(seasonRace([...schedule, ...extra], [{ ...rows[1], wins: 1, losses: 0 }, { ...rows[0], wins: 0, losses: 1 }], 'B', { fall: true }).frames.length, 1);
}

// --- トーナメント表の自分の道 ---
const { championPath } = await import('../../src/components/dateProgress/bracketPath.js');
{
  const place = { teamY: (r, m, top) => r * 100 + m * 10 + (top ? 0 : 5), midY: (r, m) => r * 100 + m * 10 + 2, left: 0, step: 10, tail: 3 };
  const bracket = [
    [{ team1: 'A', team2: 'B', winner: 'A' }, { team1: 'C', isBye: true, winner: 'C' }],
    [{ team1: 'A', team2: 'C', winner: 'C' }],
  ];
  assert.equal(championPath(bracket, 'A', place), 'M0 0 H5 V2 H10', '負けた回の手前で止まる');
  assert.equal(championPath(bracket, 'C', place), 'M0 12 H10 H15 V102 H18', '不戦の回から優勝まで1本');
  assert.equal(championPath(bracket, 'B', place), null);
  assert.equal(championPath(bracket, 'Z', place), null);
}

// --- 打席の数字 ---
const { plateNumbers } = await import('../../src/game/managed/plateNumbers.js');
{
  const bat = (gameStats) => ({ id: 1, name: '山田', seasonStats: { batting: { atBats: 100, hits: 28, homeruns: 3 } }, gameStats });
  const arm = (pitching) => ({ id: 2, name: '佐藤', seasonStats: { pitching: { inningsPitched: 27, earnedRuns: 3 } }, stats: { pitching } });
  const teams = (b, p) => ({ away: { players: [b] }, home: { players: [p] } });
  const start = teams(bat({}), arm({ outs: 0 }));
  const hr = plateNumbers(start, teams(bat({ atBats: 1, hits: 1, homeruns: 1, rbis: 1, atBatResults: ['本塁打'] }), arm({ outs: 0, earnedRuns: 1 })));
  assert.deepEqual(hr.batter.numbers.map((n) => [n.label, n.from, n.to, n.better]), [['打率', '.280', '.287', true], ['本塁打', '3', '4', true], ['打点', '0', '1', true]]);
  assert.deepEqual(hr.pitcher.numbers[0], { label: '防御率', from: '3.00', to: '4.00', better: false });
  assert.equal(plateNumbers(start, teams(bat({}), arm({ outs: 0, pitches: 1 }))), null, '打席の途中で出た');
  const walk = plateNumbers(start, teams(bat({ atBatResults: ['四球'] }), arm({ outs: 0, walks: 1 })));
  assert.deepEqual([walk.batter.result, walk.batter.numbers[0].better, walk.pitcher.numbers[0].better], ['四球', null, null]);
  assert.equal(plateNumbers(teams({ id: 1, name: 'x' }, arm({})), teams({ id: 1, name: 'x', gameStats: { atBats: 1, hits: 0, atBatResults: ['ゴロ'] } }, arm({ outs: 1 }))).batter.numbers[0].from, '.---');
}
// --- サヨナラと、あと1人 ---
const { isWalkOff, lastOutOf } = await import('../../src/game/managed/playFlash.js');
{
  const sc = (home, away) => ({ home, away });
  const end = { inning: 9, isTopInning: false, gameOver: true, before: sc(2, 2), after: sc(3, 2) };
  assert.equal(isWalkOff(end), true);
  assert.equal(isWalkOff({ ...end, gameOver: false }), false);
  assert.equal(isWalkOff({ ...end, before: sc(3, 2), after: sc(3, 2) }), false, '点が動いていない');
  assert.equal(isWalkOff({ ...end, isTopInning: true }), false);
  const hr = playFlash({ entry: { resultType: 'homerun', isTop: false }, before: sc(1, 2), after: sc(3, 2), userSide: 'home', walkOff: true });
  assert.deepEqual([hr.text, hr.finale, hr.good], ['サヨナラ本塁打', true, true]);
  const last = { mustWin: true, inning: 9, isTopInning: true, gameOver: false, outs: 2, score: sc(3, 2), userSide: 'home' };
  assert.equal(lastOutOf(last), 'win');
  assert.equal(lastOutOf({ ...last, userSide: 'away' }), 'loss');
  assert.equal(lastOutOf({ ...last, isTopInning: false }), null, '9回裏にホームが勝っていることはない');
  assert.equal(lastOutOf({ ...last, isTopInning: false, score: sc(1, 2) }), 'loss');
  for (const no of [{ mustWin: false }, { inning: 8 }, { outs: 1 }, { gameOver: true }, { score: sc(2, 2) }]) assert.equal(lastOutOf({ ...last, ...no }), null, JSON.stringify(no));
}

// --- 大会の終わり: 敗者復活がある・出場権を取ったときは出さない。得点の向き ---
const { tournamentExit } = await import('../../src/season/dayStory.js');
const { recordResult } = await import('../../src/corporate/toshitaikou.js');
{
  const empty = () => ({ team1: null, team2: null, winner: null, loser: null, score: null, isBye: false });
  const cup = (names) => {
    const rounds = [];
    for (let n = names.length / 2; n >= 1; n /= 2) rounds.push(Array.from({ length: n }, empty));
    rounds[0].forEach((m, i) => { m.team1 = names[i * 2]; m.team2 = names[i * 2 + 1]; });
    return { rounds, champion: null };
  };
  const eight = ['X', 'A', 'B', 'C', 'D', 'E', 'F', 'G'];
  const b = cup(eight);
  recordResult(b, 0, 0, 'A', [5, 1]); // 采配の試合は [自分, 相手] で来る
  assert.deepEqual(b.rounds[0][0].score, [1, 5], '勝った側（下のチーム）の得点の向き');
  assert.equal(tournamentExit({ source: { mainBracket: b }, title: 'T' }, 'A'), null, '勝ち残っているのに出た');
  recordResult(b, 0, 1, 'B', [2, 0]);
  recordResult(b, 1, 0, 'B', [0, 3]);
  const exit = tournamentExit({ source: { mainBracket: b }, title: 'T' }, 'A');
  assert.equal(exit.headline, 'ベスト4で終わる');
  assert.deepEqual(exit.games.map((g) => [g.round, g.opponent, g.own, g.other, g.won]), [['準々決勝', 'X', 5, 1, true], ['準決勝', 'B', 0, 3, false]]);
  assert.equal(tournamentExit({ source: { mainBracket: b }, title: 'T' }, 'X').headline, '初戦で終わる');
  const q = (o) => tournamentExit({ source: { mainBracket: b, losersBracket: null, qualifiedTeams: [], phase: 'main', ...o }, qualifier: true, title: 'T' }, 'A');
  assert.equal(q({ slots: 1 }).headline, '地区予選 準決勝で終わる');
  assert.equal(q({ slots: 2 }), null, '敗者復活が残っている');
  assert.equal(q({ slots: 2, phase: 'done' }).headline, '地区予選 準決勝で終わる');
  assert.equal(q({ slots: 2, phase: 'done', qualifiedTeams: ['A'] }), null, '出場権を取った');
  const l = cup(['A', 'X', 'C', 'D']);
  recordResult(l, 0, 0, 'A', [1, 0]); recordResult(l, 0, 1, 'C', [1, 0]); recordResult(l, 1, 0, 'C', [0, 1]);
  assert.equal(q({ slots: 2, losersBracket: l, phase: 'losers' }).headline, '地区予選 敗者復活 決勝で終わる');
  assert.equal(q({ slots: 3, losersBracket: l, phase: 'losers' }), null, '敗者復活の2位までが出場する');
}

// --- 送り出し ---
const { graduationSendOff, departureSendOff, finalSeniors } = await import('../../src/season/sendOffs.js');
{
  const report = {
    graduated: [
      { name: '社', team: 'A', position: 'pitcher', path: 'corporate', nextYearTeam: 'JR四国', careerStats: { batting: {}, pitching: { wins: 8 } } },
      { name: '引', team: 'A', position: 'catcher', path: 'retired', careerStats: { batting: { hits: 45, homeruns: 0 }, pitching: {} } },
      { name: '他', team: 'B', position: 'catcher', path: 'retired' },
    ],
    npbDrafted: [{ name: '指', team: 'A', position: 'short', npbTeam: '読売', draftRound: '3位' }, { name: '外', team: 'B', npbTeam: '阪神' }],
  };
  assert.deepEqual(graduationSendOff(report, 'A').map((p) => [p.name, p.to, p.note, !!p.lead]),
    [['引', '野球を引退', '通算45安打', false], ['社', 'JR四国', '通算8勝', false], ['指', '読売', '3位', true]]);
  // 守備位置の名前（POSITION_NAMES の鍵と同じもの）が全部そろっている
  const { POSITION_NAMES } = await import('../../src/utils/constants.js');
  for (const position of Object.keys(POSITION_NAMES)) assert.ok(departureSendOff({ released: [{ id: 1, name: 'x', position }] })[0].role, `${position} の名前が無い`);
  assert.deepEqual(finalSeniors({ players: [{ name: '四', universityYear: 4 }, { name: '三', universityYear: 3 }] }, report.npbDrafted, 'A'), ['指', '四'], '指名されて名簿から消えた4年生');
  assert.deepEqual(graduationSendOff({}, 'A'), []);
  const p = (id, age) => ({ id, name: `p${id}`, age, position: 'pitcher' });
  assert.deepEqual(departureSendOff({ released: [p(1, 25)], retired: [p(2, 36), p(3, 38)], staff: new Set([3]) }).map((x) => x.to), ['退団', '現役を引退', '引退し、コーチへ']);
}
// --- 球団の色: 札の字も、画面の地とカードの上の字も読める。対戦の2色は似ない ---
const { TEAM_TONES, teamTone, versusTones } = await import('../../src/season/teamTone.js');
const { SKIES, monthTurn } = await import('../../src/season/monthTurn.js');
{
  const lum = (hex) => {
    const [r, g, b] = hex.slice(1).match(/../g).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const long = (h) => (h.length === 4 ? `#${[...h.slice(1)].map((c) => c + c).join('')}` : h);
  for (const t of TEAM_TONES) {
    assert.ok(ratio(long(t.on), long(t.solid)) >= 4.5, `${t.key} の札の字が読めない ${ratio(long(t.on), long(t.solid)).toFixed(2)}`);
    for (const ground of ['#183450', '#2a4866']) assert.ok(ratio(long(t.accent), ground) >= 4.5, `${t.key} の字が ${ground} の上で読めない`);
  }
  const names = ['早稲田大学', '慶應義塾大学', '明治大学', '法政大学', '立教大学', '東京大学', '徳島インディゴソックス', '愛媛マンダリンパイレーツ', '香川オリーブガイナーズ', '高知ファイティングドッグス'];
  for (const a of names) for (const b of names) {
    if (a === b) continue;
    const [x, y] = versusTones(a, b, b);
    assert.notEqual(x.key, y.key, `${a} と ${b} が同じ色`);
    assert.equal(y.key, teamTone(b).key, `自分の球団の色が変わった（${b}）`);
  }
  // 月ごとの空は明るさがそろっていて、白い字が読める
  assert.equal(Object.keys(SKIES).length, 12);
  for (const [m, [sky]] of Object.entries(SKIES)) assert.ok(ratio(sky, '#ffffff') >= 5.4 && ratio(sky, '#ffffff') <= 7, `${m}月の空の明るさ ${ratio(sky, '#ffffff').toFixed(2)}`);
}

// --- 月の変わり目: 先月の勝敗と、先月に入る前からの順位の動き ---
{
  const at = (id, month, day, home, away, h, a, more = {}) => ({ id, date: { year: 1, month, day }, home, away, result: { homeScore: h, awayScore: a }, ...more });
  const schedule = [at(1, 4, 1, 'A', 'B', 0, 1), at(2, 4, 1, 'C', 'D', 1, 0), at(3, 4, 2, 'A', 'C', 0, 1),
    at(4, 5, 1, 'A', 'B', 2, 0), at(5, 5, 2, 'A', 'D', 2, 0), at(6, 5, 3, 'A', 'C', 3, 0), at(7, 5, 3, 'B', 'D', 1, 1)];
  const rows = tableOf(schedule);
  const see = (month, more = schedule) => monthTurn({ schedule: more, currentDate: { year: 1, month, day: 1 } }, rows, 'A');
  assert.deepEqual(see(6).record, { wins: 3, losses: 0, draws: 0 });
  assert.deepEqual(see(6).ranks, { from: 3, to: 2 });
  assert.deepEqual([see(5).record, see(5).ranks.from], [{ wins: 0, losses: 2, draws: 0 }, null], '最初の月は、前の順位を言わない');
  assert.deepEqual([see(8).record, see(8).ranks], [null, null], '試合の無かった月');
  assert.equal(monthTurn({ schedule, currentDate: { year: 2, month: 1, day: 1 } }, rows, 'A').last, 12);
  assert.equal(see(6, schedule.slice(0, 6)).ranks, null, '順位表と合わない日程で順位を言った');
}

// --- 試合の見せ場: 走者の動き・打球・熱 ---
const { flightOf, heatOf, runnerMoves } = await import('../../src/game/managed/fieldShow.js');
{
  assert.ok(heatOf({ inning: 9, bases: [true, true, true], score: { home: 1, away: 1 } }) > heatOf({ inning: 2, bases: [false, false, false], score: { home: 0, away: 6 } }));
  const on = (...ids) => ids.map((x) => (x ? { id: x } : null));
  const moves = (...args) => runnerMoves(...args).map((m) => `${m.id}:${m.from}-${m.to}`).sort();
  assert.deepEqual(moves(on('a', null, 'c'), on('x', 'a', null), { runs: 1 }), ['a:1-2', 'c:3-4', 'x:0-1'], '単打で三塁走者が生還');
  assert.deepEqual(moves(on('a', null, null), on(null, null, null)), [], 'アウトになった走者が走った');
  assert.deepEqual(moves(on('a', null, null), on(null, null, null), { runs: 2, homer: true }), ['a:1-4', 'batter:0-4']);
  assert.deepEqual(moves(on('a', null, null), on('z', null, null), { special: true }), [], '代走が本塁から走った');
  assert.equal(flightOf(null, 'ball') ?? null, null, '打っていないのに打球が出た');
}
// --- 就任の案内: 選手がちょうど1回ずつ並び、次に始まることに合った一言が出る ---
const { briefingOf } = await import('../../src/season/briefing.js');
{
  const positions = ['pitcher', 'catcher', 'first', 'short', 'left', 'center', 'dh'];
  const players = positions.map((position, i) => ({ id: i, position, batting: { meet: 40 + i, power: 40 }, pitching: { velocity: 140, control: 50 } }));
  const camp = briefingOf({ teamName: '法政大学', players, next: 'camp' });
  assert.equal(camp.title, '法政大学の監督となりました');
  assert.match(camp.sub, /所属している選手を確認して、キャンプへ/);
  assert.deepEqual(camp.groups.flatMap((g) => g.players.map((p) => p.id)).sort(), players.map((p) => p.id));
  assert.equal(camp.stars.size, 3);
  assert.match(briefingOf({ teamName: '徳島', players: [], next: 'tryout' }).sub, /トライアウトで選手を集め/);
  assert.equal(briefingOf({ teamName: '徳島', players, next: 'camp', drafted: true }).title, '7人の選手がそろいました');
}
// --- オープニング: どの時刻・どの画面の形でも、座標が数になっていて、同じ時刻は同じ絵 ---
const { AT, drawOpening } = await import('../../src/components/opening/openingScene.js');
{
  const film = (w, h, t, letters) => {
    const log = [];
    const stop = { addColorStop: () => {} };
    const ctx = new Proxy({}, {
      get: (o, k) => (k in o ? o[k] : k === 'measureText' ? (s) => ({ width: [...s].length * 60 }) : /Gradient$/.test(k) ? () => stop
        : (...a) => { for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${w}x${h} の ${t} 秒: ${k} に数でない値`); log.push(k, ...a); }),
      set: (o, k, v) => { if (k === 'lineWidth') assert.ok(Number.isFinite(v), `${t} 秒の線の太さ`); o[k] = v; return true; },
    });
    drawOpening(ctx, w, h, t, letters);
    return log;
  };
  const letters = [...'NEXTSTAGE'].map((ch, i) => ({ ch, x: 500 + i * 50, y: 120, size: 72, font: '900 72px sans-serif' }));
  for (const [w, h] of [[1440, 900], [390, 844], [2560, 1080]]) for (let t = AT.from; t <= AT.end; t += 0.05) assert.ok(film(w, h, t, letters).length > 0);
  film(1440, 900, AT.title + 0.5, []); // 題字の場所が読めなくても落ちない
  assert.deepEqual(film(1440, 900, 3.3, letters), film(1440, 900, 3.3, letters));
}
console.log('solo-motion-check PASS');
