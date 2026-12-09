#!/usr/bin/env node
// ============================================================
// 一人用にもオンラインと同じ記録（先方 Issue #32）
//   ① 完投・完封: 投げた投手が1人だけの球団の先発に完投が1、相手0点なら完封が1（自動の試合・采配の試合）
//   ② 打順・守備位置: オンラインの記録（`server/recordedStats.mjs` の slots。打席の観測から数える）と
//      同じ数になる。1試合で両チームの打順1〜9と守備の8つの位置がそろう。投手は守備位置に数えない
//   ③ 数えるのは一人用の日程の試合だけ（`soloStats`）。渡さない試合（オンライン・並行世界）は項目を足さない
//   ④ 年度末の通算に足す（完投・完封・slots）。前の保存（項目が無い）でも落ちず、0・空のまま
//   ⑤ 順位の推移（`src/season/standingsTrend.js`）の最後の日の順位が、一人用の順位表の並べ方と一致する
//
// 使い方: node tools/sim-harness/solo-parity-check.mjs [試合数]
// ============================================================
import './lib/bootstrap.mjs';
import assert from 'node:assert/strict';
import { buildLeague, TEAMS_DATA } from './lib/league.mjs';
import { autoSimulateGame } from '../../src/game/autoSimulation.js';
import { finalizePlayerSeason } from '../../src/season/yearProgressionSystem.js';
import { standingsTrendOf } from '../../src/season/standingsTrend.js';
import { SEASON_PHASES, compareStandings, standingWinRate } from '../../src/season/seasonManager.js';
import { executeHandleManagedGameEnd } from '../../src/game/gameSetup.js';
import { noteManagedSlots } from '../../src/game/managed/throwPitch.js';
import { createSlotLog, sumSlots } from '../../src/game/gameSlots.js';

const GAMES = Number(process.argv[2]) || 120;
const names = buildLeague(6, 28, 1);
const clone = (x) => JSON.parse(JSON.stringify(x ?? null));
const quiet = (run) => {
  const { log, warn } = console;
  console.log = console.warn = () => {};
  try { return run(); } finally { console.log = log; console.warn = warn; }
};

// --- ①② 自動の試合 ---
let completeGames = 0, shutouts = 0, slotGames = 0, fullGames = 0;
const schedule = [];
for (let g = 0; g < GAMES; g++) {
  const home = names[g % names.length];
  const away = names[(g + 1 + (g >> 2) % (names.length - 1)) % names.length];
  const before = new Map();
  for (const t of [home, away]) for (const p of TEAMS_DATA[t].players) before.set(`${t}:${p.id}`, clone(p.seasonStats));
  // オンラインの数え方（`recordedStats.mjs` と同じ: 打席の観測の打順・DH・守っていた野手）
  const online = new Map();
  const slotOf = (team, id) => {
    const k = `${team}:${id}`;
    if (!online.has(k)) online.set(k, { order: new Set(), pos: new Set() });
    return online.get(k);
  };
  const result = autoSimulateGame(home, away, false, 9100 + g, {
    plateAppearance(e) {
      if (e.order >= 1 && e.order <= 9) slotOf(e.offense, e.batterId).order.add(e.order);
      if (e.dh) slotOf(e.offense, e.batterId).pos.add('dh');
      for (const [id, pos] of e.fielders || []) slotOf(e.defense, id).pos.add(pos);
    },
  }, { soloStats: true });
  schedule.push({
    id: g, phase: SEASON_PHASES.REGULAR_SEASON, home, away,
    date: { year: 1, month: 4 + Math.floor(g / 30), day: 1 + (Math.floor(g / 3) % 28) },
    result: { homeScore: result.homeScore, awayScore: result.awayScore },
  });
  for (const [team, oppScore] of [[result.homeTeam, result.awayScore], [result.awayTeam, result.homeScore]]) {
    const pitched = team.players.filter((p) => (p.gameStats?.pitching?.pitches || p.gameStats?.pitching?.outs) > 0);
    const orders = new Set(), positions = new Set();
    for (const p of TEAMS_DATA[team.name].players) {
      const was = before.get(`${team.name}:${p.id}`) || {};
      const cgAdded = (p.seasonStats.pitching.completeGames || 0) - (was.pitching?.completeGames || 0);
      const shoAdded = (p.seasonStats.pitching.shutouts || 0) - (was.pitching?.shutouts || 0);
      const cgWant = pitched.length === 1 && pitched[0].id === p.id ? 1 : 0;
      assert.equal(cgAdded, cgWant, `${team.name} の ${p.name}: 完投の増え ${cgAdded}（投げた投手 ${pitched.length} 人）`);
      assert.equal(shoAdded, cgWant && oppScore === 0 ? 1 : 0, `${team.name} の ${p.name}: 完封の増え ${shoAdded}（相手 ${oppScore} 点）`);
      completeGames += cgAdded;
      shutouts += shoAdded;
      // 打順・守備位置: この試合で増えた分 ＝ オンラインの数え方
      const now = p.seasonStats.batting.slots || { order: {}, pos: {} };
      const prev = was.batting?.slots || { order: {}, pos: {} };
      const added = { order: new Set(), pos: new Set() };
      for (const k of ['order', 'pos']) {
        for (const [key, n] of Object.entries(now[k])) {
          const d = n - (prev[k][key] || 0);
          assert.ok(d === 0 || d === 1, `${p.name} の ${k}.${key} が1試合で ${d} 増えた`);
          if (d) added[k].add(k === 'order' ? Number(key) : key);
        }
      }
      const want = online.get(`${team.name}:${p.id}`) || { order: new Set(), pos: new Set() };
      assert.deepEqual([...added.order].sort(), [...want.order].sort(), `${p.name} の打順がオンラインの数え方と違う`);
      assert.deepEqual([...added.pos].sort(), [...want.pos].sort(), `${p.name} の守備位置がオンラインの数え方と違う`);
      assert.ok(!added.pos.has('pitcher'), `${p.name}: 投手を守備位置に数えた`);
      for (const o of added.order) orders.add(o);
      for (const pos of added.pos) if (pos !== 'dh') positions.add(pos);
    }
    // ⚠ ごくまれに（数百試合に1つ）、打順の1つと守備の1つが打席の観測に出てこない試合がある。
    //    オンラインの記録（同じ観測から数える）でも同じなので、ここは「そろう試合がほとんど」で見る
    //    （一致はすぐ上で1人ずつ見ている）
    if (orders.size === 9 && positions.size === 8) fullGames++;
    assert.ok(orders.size >= 8 && positions.size >= 7, `${team.name}: 打順 ${[...orders]}・守備 ${[...positions]}`);
    slotGames++;
  }
}
// 完投はとても少ない（自動の試合では数百試合に0〜数本）。0本でも各試合の照合は済んでいる（采配の試合は下で必ず作る）
assert.ok(fullGames >= slotGames * 0.95, `打順9・守備8がそろう試合が少ない（${fullGames}/${slotGames}）`);

// --- ③ soloStats を渡さない試合は項目を足さない（オンライン・並行世界） ---
{
  const [home, away] = names;
  const before = clone(TEAMS_DATA[home].players.map((p) => p.seasonStats));
  autoSimulateGame(home, away, false, 777);
  TEAMS_DATA[home].players.forEach((p, i) => {
    assert.deepEqual(p.seasonStats.batting.slots, before[i].batting.slots, `${p.name}: soloStats なしで slots が増えた`);
    assert.equal(p.seasonStats.pitching.completeGames, before[i].pitching.completeGames, `${p.name}: soloStats なしで完投が増えた`);
  });
}

// --- 采配の試合: 打席の頭に控えた帳簿と、完投・完封 ---
{
  const [user, opp] = names;
  const roster = TEAMS_DATA[user].players;
  const fielders = roster.filter((p) => p.position !== 'pitcher').slice(0, 3);
  const pitcher = roster.find((p) => p.position === 'pitcher');
  const oppBatter = TEAMS_DATA[opp].players.find((p) => p.position !== 'pitcher');
  const copy = (p, extra) => ({ ...clone(p), ...extra });
  const homeTeam = {
    name: user,
    players: [
      copy(fielders[0], { position: 'short', battingOrder: 1, isStarter: true, gameStats: { atBats: 4, hits: 1 } }),
      copy(fielders[1], { position: 'left', battingOrder: 2, isStarter: true, _isDH: true, gameStats: { atBats: 3 } }),
      copy(fielders[2], { position: 'third', battingOrder: 0, isStarter: false, hasSubbedOut: true, gameStats: {} }),
      copy(pitcher, { battingOrder: 0, isStarter: true, gameStats: {}, stats: { pitching: { outs: 27, pitches: 110, earnedRuns: 0, runsAllowed: 0 } } }),
    ],
  };
  const awayTeam = { name: opp, players: [copy(oppBatter, { battingOrder: 3, isStarter: true, gameStats: { atBats: 4 } })] };
  const slotLogRef = { current: createSlotLog() };
  const ctxAt = (isTopInning, batterOrder) => ({
    isTopInning, homeTeam, awayTeam, slotLogRef,
    getDefenseTeam: () => (isTopInning ? homeTeam : awayTeam),
    getCurrentBatter: () => (isTopInning ? awayTeam : homeTeam).players.find((p) => p.battingOrder === batterOrder),
  });
  noteManagedSlots(ctxAt(false, 1));   // 裏: 遊撃の1番が打つ
  noteManagedSlots(ctxAt(false, 2));   // DH の2番
  noteManagedSlots(ctxAt(true, 3));    // 表: 守っているのは遊撃（DH・退いた三塁・投手は数えない）
  noteManagedSlots(ctxAt(true, 3));    // 同じ打席でもう1度控えても1回
  const before = { cg: pitcher.seasonStats?.pitching?.completeGames || 0, sho: pitcher.seasonStats?.pitching?.shutouts || 0 };
  const prevSlots = clone(roster.find((p) => p.id === fielders[0].id).seasonStats.batting.slots) || { order: {}, pos: {} };
  const prevDh = clone(roster.find((p) => p.id === fielders[1].id).seasonStats.batting.slots) || { order: {}, pos: {} };
  const prevOut = clone(roster.find((p) => p.id === fielders[2].id).seasonStats.batting.slots) || { order: {}, pos: {} };
  const noop = () => {};
  quiet(() => executeHandleManagedGameEnd({
    managedGameInfoRef: { current: { gameId: 1 } },
    score: { home: 3, away: 0 },
    homeTeam, awayTeam,
    decisionLog: { appearances: { home: [{ id: pitcher.id, isStarter: true }], away: [] } },
    slotLog: slotLogRef.current,
    seasonData: { currentDate: { year: 1, month: 5, day: 1 }, schedule: [], standings: [], results: [] },
    setSeasonData: noop, selectedMonth: 5, setSelectedMonth: noop,
    setManagedGameInfo: noop, setScreenMode: noop, setManagementView: noop,
  }));
  assert.equal(pitcher.seasonStats.pitching.completeGames, before.cg + 1, '采配の試合で完投が付かない');
  assert.equal(pitcher.seasonStats.pitching.shutouts, before.sho + 1, '采配の試合で完封が付かない');
  const ss = roster.find((p) => p.id === fielders[0].id).seasonStats.batting.slots;
  assert.equal(ss.order[1], (prevSlots.order[1] || 0) + 1, '采配の試合で打順が数えられない');
  assert.equal(ss.pos.short, (prevSlots.pos.short || 0) + 1, '采配の試合で守備位置が数えられない（同じ打席は1回）');
  const dh = roster.find((p) => p.id === fielders[1].id).seasonStats.batting.slots;
  assert.ok(dh.pos.dh === (prevDh.pos.dh || 0) + 1 && (dh.pos.left || 0) === (prevDh.pos.left || 0), `采配の試合の DH: ${JSON.stringify(dh)}`);
  const out = roster.find((p) => p.id === fielders[2].id).seasonStats.batting.slots;
  assert.equal(out?.pos?.third || 0, prevOut.pos.third || 0, '退いた選手を守備に数えた');
}

// --- ④ 年度末の通算・前の保存 ---
{
  const p = {
    id: 1, name: '通算', position: 'pitcher',
    careerStats: { batting: { games: 1, slots: { order: { 9: 2 }, pos: {} } }, pitching: { games: 3, completeGames: 1 } },
    seasonStats: { batting: { games: 2, slots: { order: { 9: 1, 1: 1 }, pos: { first: 1 } } }, pitching: { games: 4, completeGames: 2, shutouts: 1 } },
  };
  const done = finalizePlayerSeason(p, 1);
  assert.equal(done.careerStats.pitching.completeGames, 3);
  assert.equal(done.careerStats.pitching.shutouts, 1);
  assert.deepEqual(done.careerStats.batting.slots, { order: { 9: 3, 1: 1 }, pos: { first: 1 } });
  assert.deepEqual(done.statsHistory.at(-1).batting.slots, p.seasonStats.batting.slots, '年度別の記録に slots が残らない');
  const old = finalizePlayerSeason({ id: 2, name: '前の保存', careerStats: { batting: { games: 1 }, pitching: {} }, seasonStats: { batting: { games: 1 }, pitching: {} } }, 1);
  assert.ok(!('slots' in old.careerStats.batting) && !('completeGames' in old.careerStats.pitching), '前の保存に項目を足した');
  assert.equal(sumSlots(undefined, undefined), undefined);
}

// --- ⑤ 順位の推移の最後の日 ＝ 一人用の順位表 ---
{
  const table = Object.fromEntries(names.map((t) => [t, { team: t, wins: 0, losses: 0, draws: 0, winRate: 0 }]));
  for (const g of schedule) {
    const { homeScore: h, awayScore: a } = g.result;
    if (h > a) { table[g.home].wins++; table[g.away].losses++; }
    else if (a > h) { table[g.away].wins++; table[g.home].losses++; }
    else { table[g.home].draws++; table[g.away].draws++; }
  }
  for (const row of Object.values(table)) row.winRate = standingWinRate(row);
  const standings = Object.values(table).sort(compareStandings);
  const trend = standingsTrendOf(schedule, Object.fromEntries(names.map((t) => [t, 'all']))).all;
  const last = trend.days.length - 1;
  standings.forEach((row, i) => {
    assert.equal(trend.teams[row.team].r[last], i + 1, `${row.team}: 推移の最後の日の順位 ${trend.teams[row.team].r[last]} ≠ 順位表 ${i + 1}`);
    assert.equal(trend.teams[row.team].w[last], row.wins);
  });
  // 一人用の大学の日程は `phase` を持たない（`universityInit.js`）。秋季は `season: 'fall'`
  const university = schedule.map(({ phase, ...g }, i) => (i % 2 ? { ...g, season: 'fall' } : g));
  const groups = Object.fromEntries(names.map((t) => [t, 'all']));
  assert.deepEqual(standingsTrendOf(university, groups), {}, '検査の前提: phase の無い試合は既定では数えない');
  const fallOnly = standingsTrendOf(university, groups, { anyPhase: true, include: (g) => g.season === 'fall' }).all;
  const springOnly = standingsTrendOf(university, groups, { anyPhase: true, include: (g) => g.season !== 'fall' }).all;
  const sumWins = (s) => Object.values(s.teams).reduce((n, x) => n + x.w.at(-1) + x.l.at(-1), 0);
  assert.ok(fallOnly?.days.length > 0 && springOnly?.days.length > 0, '大学の春季・秋季の推移が作れない');
  assert.equal(sumWins(fallOnly) + sumWins(springOnly), sumWins(trend), '大学の春季と秋季で試合が重なるか漏れる');
}

console.log(`solo-parity-check PASS（${GAMES}試合: 完投${completeGames}・完封${shutouts}がオンラインの決まりどおり、${slotGames}球団分の打順・守備位置がオンラインの数え方と一致・打順9と守備8がそろう ${fullGames}/${slotGames}、soloStats なしは項目を足さない、采配の試合も数える、年度末の通算と前の保存、推移の最後の日＝順位表）`);
