#!/usr/bin/env node
// 采配の試合を最初から最後まで進めて、自動の試合と決まりがそろっているかを見る（総合監査 2026-12-22）。
//   ① 60試合を最後まで: 打順に穴が開かない・予告先発が投げる・失点と回の得点がスコアに合う・犠飛と暴投が付く
//   ② DH に入った投手登録の選手はマウンドに立たない
//   ③ 投手の打順に出した代打に、勝ちも登板疲労も付かない
//   ④ 犠飛は打数に入らない／送球が間に合えば三塁走者はアウト
//   ⑤ 安打の進塁の判定に DH の肩を使わない  ⑥ 相手の球団の選手は代えられない
//   ⑦ 抹消中の選手は控えに出ず、抹消中・退団済みの番の先発は次の人が投げる
//   ⑧ ファウルの球で暴投は起きない  ⑨ 代走は塁の走者も代わる  ⑩ 引き継いだ走者の失点は出した投手に
//   ⑪ バントは投球ログに残る  ⑫ 控えの野手が居なければ「野手↔投手」の入れ替えを断る
//   ⑬ サヨナラは勝ち越しの点までしか入らない（本塁打は全員。自動の試合も同じ）
import './lib/bootstrap.mjs';
import assert from 'node:assert/strict';
import { buildLeague, TEAMS_DATA } from './lib/league.mjs';
import { managedGame } from './lib/managedGame.mjs';
import { LEAGUE_SETTINGS } from '../../src/teams-data.js';
import { withSeededRandom } from '../../src/game/rng.js';
import { setRecommendedLineup } from '../../src/game/autoSimulation.js';
import { ensureCompleteLineup, nextRotationStarterId } from '../../src/game/lineup.js';
import { applyPitchResult } from '../../src/game/managed/pitchResult.js';
import { advanceRunners } from '../../src/game/managed/runners.js';
import { rollWildPitch } from '../../src/game/managed/wildPitchSteal.js';
import { moundPitcherOf } from '../../src/game/managed/onField.js';
import { advanceRunners as autoAdvance } from '../../src/game/autoSim/runnerAdvance.js';
import { walkOffRunLimit } from '../../src/game/walkOffRuns.js';
import { makeRunner } from '../../src/game/baseState.js';
import { decidePitchers } from '../../src/game/pitcherDecisions.js';

const names = withSeededRandom(5, () => buildLeague(4, 28, 1));
const [h, a] = names;
const rand = Math.random;
const withRolls = (rolls, fn) => { let i = 0; Math.random = () => (i < rolls.length ? rolls[i++] : 0.5); try { return fn(); } finally { Math.random = rand; } };
const playOf = (g) => ({ count: { ...g.s.count }, outs: g.s.outs, bases: [...g.s.bases], score: { ...g.s.score }, atBatOver: false });
const orderOf = (t) => t.players.filter(p => p.battingOrder > 0).map(p => p.battingOrder).sort((x, y) => x - y).join('');
const sum = (t, f) => t.players.reduce((n, p) => n + (f(p) || 0), 0);
const total = (list) => list.reduce((n, v) => n + (v || 0), 0);

// ① 
for (const useDH of [false, true]) {
  LEAGUE_SETTINGS.useDH = useDH;
  let flies = 0, wild = 0;
  withSeededRandom(21, () => {
    for (let i = 0; i < 30; i++) {
      Object.values(TEAMS_DATA).forEach(t => t.players?.forEach(p => { p.fatigue = 0; }));
      const g = managedGame(names[i % 4], names[(i + 1) % 4]);
      const starters = [g.s.homeTeam, g.s.awayTeam].map(t => t.players.find(p => (useDH ? p._isStartingPitcher : p.battingOrder === 9)));
      assert.ok(g.finish(), '試合が終わらない');
      const { homeTeam, awayTeam, score, inningScores, extraInningScores } = g.s;
      for (const [t, side, other, starter] of [[homeTeam, 'home', 'away', starters[0]], [awayTeam, 'away', 'home', starters[1]]]) {
        assert.equal(orderOf(t), '123456789', `打順に穴が開いた（DH ${useDH}・${i}試合目）`);
        assert.equal(sum(t, p => p.stats?.pitching?.runsAllowed), score[other], '投手の失点の合計が相手の得点と合わない');
        assert.equal(total(inningScores[side]) + total(extraInningScores[side]), score[side], '回の得点の合計がスコアと合わない');
        assert.ok(t.players.find(p => p.id === starter.id).stats?.pitching?.pitches > 0, `予告先発が投げていない（DH ${useDH}）`);
        flies += sum(t, p => p.gameStats.sacrificeFlies);
        wild += sum(t, p => p.stats?.pitching?.wildPitches);
      }
    }
  });
  assert.ok(flies > 0, '采配の試合で犠飛が1つも付かない');
  assert.ok(wild > 0, '采配の試合で暴投が1つも付かない');
  console.log(`  ① DH ${useDH ? 'あり' : 'なし'}: 30試合（犠飛 ${flies}・暴投 ${wild}）`);
}

// ② 
{
  LEAGUE_SETTINGS.useDH = true;
  const U = TEAMS_DATA[h];
  setRecommendedLineup(U, h);
  const next = nextRotationStarterId(U);
  const twoWay = U.players.find(p => p.position === 'pitcher' && p.id !== next);
  U.lineupSettings.battingOrder.find(e => e.position === 'dh').playerId = twoWay.id;
  U.players = [twoWay, ...U.players.filter(p => p !== twoWay)];
  assert.ok(ensureCompleteLineup(U, true));
  const g = managedGame(h, a, { auto: false });
  assert.equal(moundPitcherOf(g.s.homeTeam)?.id, next, 'DH の投手がマウンドに立っている');
  delete U.lineupSettings;
  LEAGUE_SETTINGS.useDH = false;
}

// ③
{
  const g = managedGame(h, a, { user: h, auto: false });
  Object.assign(g.s, { inning: 7, isTopInning: false, score: { home: 1, away: 1 } });
  const starter = moundPitcherOf(g.s.homeTeam);
  starter.stats = { pitching: { outs: 21, pitches: 90 } };
  g.observe();
  g.s.homeTeam = { ...g.s.homeTeam, currentBatterOrder: 9 };
  const hitter = g.s.homeTeam.players.find(p => !p.isStarter && p.position !== 'pitcher');
  g.sub('home', starter.id, hitter.id);
  g.ctx().applyCpuTactics();
  g.s.score = { home: 2, away: 1 };
  g.observe();
  const reliever = g.s.homeTeam.players.find(p => !p.isStarter && !p.hasSubbedOut && p.position === 'pitcher');
  const fatigue = TEAMS_DATA[h].pitchingRotation.reliefFatigue ||= {};
  delete fatigue[hitter.id]; delete fatigue[reliever.id];
  g.sub('home', hitter.id, reliever.id);
  Object.assign(g.s, { inning: 8, isTopInning: true });
  g.mem.current.atBatSeq++;
  g.ctx().applyCpuTactics();
  g.observe();
  g.s.homeTeam.players.find(p => p.id === reliever.id).stats = { pitching: { outs: 6, pitches: 20 } };
  const d = decidePitchers({ finalScore: g.s.score, appearances: g.log.appearances, lastLead: g.log.lastLead,
    outsOf: (side, id) => g.s[`${side}Team`].players.find(p => p.id === id)?.stats?.pitching?.outs || 0 });
  assert.equal(d.win, starter.id, '勝ちが先発に付かない');
  assert.equal(d.save, reliever.id, 'セーブが救援に付かない');
  assert.equal(fatigue[hitter.id], undefined, '代打の野手に登板疲労が付いた');
  assert.equal(fatigue[reliever.id], 50, '救援に登板疲労が付かない');
}

const fly = { type: 'out', isOutfieldFly: true, fieldingPosition: 'center', description: 'フライアウト', tagupThrowbackChance: 0.5 };
const runnerFrom = (g, order, chargedTo = null) => makeRunner(g.s.awayTeam.players.find(p => p.battingOrder === order), 'away', false, chargedTo);
// ④
for (const [roll, expected] of [[0.99, { away: 1, outs: 1, atBats: 0, sf: 1 }], [0.01, { away: 0, outs: 2, atBats: 1, sf: 0 }]]) {
  const g = managedGame(h, a);
  g.s.bases = [false, false, runnerFrom(g, 3)];
  const play = playOf(g);
  withRolls([roll], () => applyPitchResult(g.ctx(), play, fly, {}));
  const stats = g.s.awayTeam.players.find(p => p.battingOrder === 1).gameStats;
  assert.deepEqual({ away: play.score.away, outs: play.outs, atBats: stats.atBats, sf: stats.sacrificeFlies || 0 }, expected);
  assert.equal(play.bases[2], false);
}

// ⑤
{
  LEAGUE_SETTINGS.useDH = true;
  const assists = (dhArm) => withSeededRandom(3, () => {
    const g = managedGame(h, a);
    const team = g.s.homeTeam;
    const dh = team.players.find(p => p._isDH);
    dh.position = 'center'; dh.physical = { ...dh.physical, arm: dhArm };
    team.players = [...team.players.filter(p => p !== dh), dh];
    let out = 0;
    for (let i = 0; i < 2000; i++) { g.s.bases = [false, makeRunner(team.players[0], 'away'), false]; out += advanceRunners(g.ctx(), 'single', 'center').outsMade; }
    return out;
  });
  assert.equal(assists(1), assists(100), '守っていない DH の肩で補殺が変わる');
  LEAGUE_SETTINGS.useDH = false;
}

// ⑥・⑨
{
  const g = managedGame(h, a, { user: h, auto: false });
  const opp = g.s.awayTeam.players.find(p => p.battingOrder === 4);
  g.sub('away', opp.id, g.s.awayTeam.players.find(p => !p.isStarter).id);
  assert.equal(g.s.awayTeam.players.find(p => p.battingOrder === 4).id, opp.id, '相手の球団の選手を代えられた');
  g.s.isTopInning = false;
  const out = g.s.homeTeam.players.find(p => p.battingOrder === 2);
  const inn = g.s.homeTeam.players.find(p => !p.isStarter && p.position !== 'pitcher');
  g.s.bases = [makeRunner(out, 'home', true, 77), false, false];
  g.sub('home', out.id, inn.id);
  assert.deepEqual([g.s.bases[0].id, g.s.bases[0].onError, g.s.bases[0].chargedTo], [inn.id, true, 77], '代走が塁の走者にならない');
}

// ⑦
{
  const U = TEAMS_DATA[h];
  setRecommendedLineup(U, h);
  const rotation = U.pitchingRotation;
  const index = rotation.currentStarterIndex || 0;
  const id = rotation.starters[index];
  const benched = U.players.find(p => p.id === id);
  benched.isActive = false;
  assert.ok(ensureCompleteLineup(U, false));
  let g = managedGame(h, a);
  assert.equal(moundPitcherOf(g.s.homeTeam).id, nextRotationStarterId(U));
  assert.ok(!g.s.homeTeam.players.some(p => p.id === id), '抹消中の選手が試合に居る');
  delete benched.isActive;
  rotation.starters[index] = 99999999;   // 退団して名簿に居ない
  g = managedGame(h, a);
  assert.equal(moundPitcherOf(g.s.homeTeam)?.id, nextRotationStarterId(U), '退団した選手の番で投手が居ない');
  assert.equal(orderOf(g.s.homeTeam), '123456789');
  rotation.starters[index] = id;
  delete U.lineupSettings;
}

// ⑧
{
  const g = managedGame(h, a);
  g.s.bases = [false, false, runnerFrom(g, 3)];
  const play = playOf(g);
  withRolls([0, 0.99], () => rollWildPitch(g.ctx(), play, { result: { type: 'foul_2strike' }, batter: { speed: 50 }, pitcher: { control: 50, velocity: 140 }, defense: {} }));
  assert.equal(play.score.away, 0, 'ファウルの球で暴投が起きた');
}

// ⑩
{
  const g = managedGame(h, a);
  const now = moundPitcherOf(g.s.homeTeam);
  const before = g.s.homeTeam.players.find(p => p.position === 'pitcher' && p.id !== now.id);
  g.s.bases = [false, false, runnerFrom(g, 3, before.id)];
  applyPitchResult(g.ctx(), playOf(g), { type: 'homerun', description: '本塁打' }, {});
  const runs = (id) => g.s.homeTeam.players.find(p => p.id === id).stats?.pitching?.runsAllowed || 0;
  assert.deepEqual([runs(before.id), runs(now.id)], [1, 1], '引き継いだ走者の失点が、出した投手に付かない');
}

// ⑪
for (const roll of [0.05, 0.5, 0.75, 0.99]) {
  const g = managedGame(h, a, { auto: false });
  withRolls([roll], () => g.bunt());
  assert.ok(g.s.gameLog.some(l => l.isSpecial && /バント|スクイズ|犠打/.test(l.description)), 'バントが投球ログに残らない');
}

// ⑫
{
  const g = managedGame(h, a, { user: h, auto: false });
  const fielder = g.s.homeTeam.players.find(p => p.battingOrder === 5);
  TEAMS_DATA[h].pitchingRotation.pitcherRoles = { ...TEAMS_DATA[h].pitchingRotation.pitcherRoles, [fielder.id]: 'long' };
  g.s.homeTeam.players.forEach(p => { if (!p.isStarter && p.position !== 'pitcher') p.hasSubbedOut = true; });
  g.sub('home', fielder.id, moundPitcherOf(g.s.homeTeam).id);
  assert.equal(orderOf(g.s.homeTeam), '123456789', '控えが居ないのに入れ替えて打順に穴が開いた');
}

// ⑬
{
  const full = (g) => [3, 4, 5].map(o => makeRunner(g.s.homeTeam.players.find(p => p.battingOrder === o), 'home'));
  const at = (type, { inning = 9, home = 2, away = 2, top = false } = {}) => {
    const g = managedGame(h, a);
    Object.assign(g.s, { inning, isTopInning: top, score: { home, away } });
    g.s.bases = full(g);
    const play = playOf(g);
    const off = top ? 'awayTeam' : 'homeTeam';
    const batter = g.s[off].players.find(p => p.battingOrder === g.s[off].currentBatterOrder).id;
    applyPitchResult(g.ctx(), play, { type, description: type, extraAdvance: type !== 'homerun' }, {});
    const lost = sum(g.s[top ? 'homeTeam' : 'awayTeam'], p => p.stats?.pitching?.runsAllowed);
    return [play.score.home - home + play.score.away - away, g.s[off].players.find(p => p.id === batter).gameStats.rbis, lost, play.bases.filter(Boolean).length];
  };
  assert.deepEqual(at('double'), [1, 1, 1, 3], '同点の裏は1点だけ');
  assert.deepEqual(at('single', { away: 3 }), [2, 2, 2, 2], '1点差の裏は2点まで');
  assert.deepEqual(at('triple', { inning: 12, away: 5 }), [3, 3, 3, 1], '3点差の裏は3点入って同点');
  assert.deepEqual(at('homerun'), [4, 4, 4, 0], '本塁打は全員が生還');
  assert.deepEqual(at('double', { inning: 8 }), [3, 3, 3, 1], '8回は全員が生還');
  assert.deepEqual(at('double', { top: true }), [3, 3, 3, 1], '表は全員が生還');
  const men = [{ id: 1 }, { id: 2 }, { id: 3 }];
  for (const type of ['single', 'double', 'triple']) {
    const r = autoAdvance(type, men, {}, { id: 9 }, true, null, 0, walkOffRunLimit({ inning: 9, isTopInning: false, score: { home: 0, away: 0 } }));
    assert.deepEqual([r.runsScored, r.scored.map(p => p.id), r.bases.map(p => p.id)], [1, [3], [9, 1, 2]], `自動の試合の${type}`);
  }
}
console.log('managed-rules-check: OK');
