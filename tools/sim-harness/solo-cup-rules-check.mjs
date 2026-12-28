#!/usr/bin/env node
// 一人用の大会と日程の決まり（総合監査 2026-12-22）。
//   ① 都市対抗の予選で采配して負けても、敗者復活に自分の試合が組まれる（任せて負けたときと同じ）
//   ② 結果は遊んだ大会にだけ書く（ほかの大会に残った「試合中」の印に書かない）
//   ③ 予選の自分の試合は、暦に出る試合ごとの日に止まる
//   ④ 1日遅れて作った日本選手権・クラブ選手権も最後まで終わる
//   ⑥ 済んだ試合にスコアボードの記録（game/cupBox.js）が付き、回の合計が得点と合う
//   ⑤ 日を進めて消化した試合もニュースに出る／点差だけから「サヨナラ」「逆転」と書かない
import './lib/bootstrap.mjs';
import assert from 'node:assert/strict';
import { withSeededRandom } from '../../src/game/rng.js';
import { advanceDate } from '../../src/season/seasonManager.js';
import { applyManagedTournamentResult, tournamentKeyOf } from '../../src/game/managedTournament.js';
import * as cup from '../../src/corporate/toshitaikou.js';
import { buildLeague } from './lib/league.mjs';
import { boxOfManagedGame, boxOfScoreOnly, withoutCupBox } from '../../src/game/cupBox.js';
import { TEAMS_DATA } from '../../src/teams-data.js';
import { boardOf, tournamentStory } from '../../src/season/dayStory.js';
import { buildLeagueTopics } from '../../src/components/dateProgress/newsFeed.js';

const REGION = 'tokai';
const day = (d) => `${d.month}/${d.day}`;
const firstMatch = (bracket, last = false) => bracket.rounds[0][last ? 'findLastIndex' : 'findIndex'](m => m.team1 && m.team2 && !m.isBye);

withSeededRandom(12, () => {
  // ① 采配で初戦に負けてから、残りを日ごとに進める（自分の試合は勝つ）
  const td = cup.generateToshitaikou({ calendarYear: 2024 });
  const q = td.qualifiers[REGION];
  const matchIdx = firstMatch(q.mainBracket);
  const { team1: user, team2: rival } = q.mainBracket.rounds[0][matchIdx];
  td.userRegionId = REGION; td.generated = true;
  let sd = { currentDate: { ...cup.getTournamentDatesForCalendar(td, user).find(x => x.isUserMatch).date }, toshitaikou: { ...td, pendingMatch: { regionId: REGION, roundIdx: 0, matchIdx, bracketType: 'main' } },
    nihonSenshuken: { pendingMatch: { bracketType: 'nihon_senshuken', roundIdx: 0, matchIdx: 0 }, mainTournament: { bracket: { rounds: [[{ team1: 'A', team2: 'B' }]] } } } };
  sd = applyManagedTournamentResult(sd, tournamentKeyOf({ bracketType: 'main' }), { winnerName: rival, scoreArr: [1, 3] });
  assert.equal(sd.nihonSenshuken.mainTournament.bracket.rounds[0][0].winner, undefined, '② ほかの大会には書かない');
  assert.equal(sd.toshitaikou.pendingMatch, null, '② 遊んだ大会の印は消える');
  assert.notEqual(q.phase, 'done', '① 負けただけで予選が最後まで消化されない');
  let own = 0;
  for (let d = sd.currentDate; d.month < 7; d = advanceDate(d, 1)) {
    const m = cup.getUserMatchOnDate(sd.toshitaikou, d, user);
    if (m) { own += 1; cup.recordResult(m.bracketType === 'losers' ? q.losersBracket : q.mainBracket, m.roundIdx, m.matchIdx, user, [3, 1]); }
    cup.simulateQualifierOnDate(q, d, user);
  }
  assert.equal(q.phase, 'done', '① 予選は日を進めれば終わる');
  assert.ok(own > 0, '① 敗者復活に自分の試合が組まれる');
  assert.ok(q.qualifiedTeams.includes(user), '① 敗者復活を勝ち抜けば代表になる');

  // ③ 1回戦の最後の試合（ラウンドの初日とは別の日）
  const t2 = cup.generateToshitaikou({ calendarYear: 2024 });
  const b2 = t2.qualifiers[REGION].mainBracket;
  const late = b2.rounds[0][firstMatch(b2, true)].team1;
  t2.userRegionId = REGION; t2.generated = true;
  const shown = cup.getTournamentDatesForCalendar(t2, late).filter(x => x.isUserMatch).map(x => day(x.date));
  const stops = [];
  for (let d = { ...b2.roundDates[0] }, i = 0; i < 12; i++, d = advanceDate(d, 1)) if (cup.getUserMatchOnDate(t2, d, late)) stops.push(day(d));
  assert.deepEqual(stops, shown.slice(0, stops.length), '③ 止まる日と暦の日が同じ');
  assert.equal(stops.length, 1, '③ 1回戦は1日だけ');

  // ④ 9/2 に作り、その日から消化する
  for (const [make, type] of [[cup.generateNihonSenshuken, 'corporate'], [cup.generateClubSenshuken, 'club']]) {
    const t = make({ calendarYear: 2024, today: { year: 2024, month: 9, day: 2 } });
    for (let d = { year: 2024, month: 9, day: 2 }; d.month < 12; d = advanceDate(d, 1)) {
      cup.simulateNihonSenshukenOnDate(t, d, null);
      if (t.phase === 'qualifiers_done' && !t.mainTournament) { t.mainTournament = cup.createSenshukenMainTournament(t.qualifiers, 2024, type); t.phase = 'main'; }
    }
    assert.ok(t.phase === 'done' && t.champion, `④ ${type} の選手権が終わる`);
  }

  // ⑤
  const [h, a] = buildLeague(4, 24, 1);
  const base = { settings: { teamNames: [h, a] }, standings: [], schedule: [], currentDate: { year: 2024, month: 5, day: 2 } };
  const skipped = { home: h, away: a, date: { year: 2024, month: 5, day: 1 }, result: { homeScore: 12, awayScore: 1 } };
  const played = { home: h, away: a, date: skipped.date, homeScore: 12, awayScore: 1 };
  const texts = (r) => buildLeagueTopics({ ...base, results: [r] }, h).map(t => t.text).join('\n');
  for (const [name, r] of [['任せた試合', skipped], ['采配した試合', played]]) assert.match(texts(r), /11点差の大勝/, `⑤ ${name}がニュースに出る`);
  assert.doesNotMatch(texts({ ...played, homeScore: 5, awayScore: 4 }) + texts({ ...played, homeScore: 7, awayScore: 4 }), /サヨナラ|逆転/, '⑤ 点差だけで書かない');

  // ⑥ 名簿のある球団どうし（安打・投手も）・名簿の無い球団（回の得点だけ）・采配の試合
  const sum = (list) => list.reduce((n, v) => n + v, 0);
  const fits = (m, label) => {
    const v = boardOf(m);
    assert.ok(v.line, `⑥ ${label}: 回ごとの得点が無い`);
    for (const s of ['home', 'away']) assert.equal(sum(v.line[s]), v.score[s], `⑥ ${label}: 回の合計が得点と違う`);
    assert.equal(v.score.home > v.score.away, m.winner === v.home, `⑥ ${label}: 勝った側が逆`);
    return v;
  };
  let ties = 0;
  for (let i = 0; i < 60; i++) {
    const br = cup.createBracket([h, a]);
    const r = cup.simulateQuickMatch({ name: h, rank: 'B' }, { name: a, rank: 'B' });
    cup.recordResult(br, 0, 0, r.winner, r.score, r.box);
    const v = fits(br.rounds[0][0], '自動');
    assert.ok(v.hits.home >= v.homers.filter(x => x.team === v.home).length);
    if (v.line.home.length === 13) { ties += 1; assert.equal(v.pitchers.length, 0); } else assert.ok(v.pitchers.length >= 2, '⑥ 勝敗の投手が無い');
  }
  assert.ok(TEAMS_DATA[h] && ties >= 0);
  // 0対0で終わった試合も、本物の試合の記録（安打・失策）のままタイブレークで決める
  {
    const zeros = Array(9).fill(0);
    const r = cup.settleAutoGame({ homeScore: 0, awayScore: 0, lineScore: { away: zeros, home: zeros }, homeTeam: TEAMS_DATA[h], awayTeam: TEAMS_DATA[a] }, { name: h, rank: 'B' }, { name: a, rank: 'B' });
    const v = fits({ team1: h, team2: a, ...r }, '0対0');
    assert.deepEqual([v.line.home.length, v.line.away.length, !!v.hits], [10, 10, true], '⑥ 0対0の試合の記録が捨てられた');
  }
  { const br = cup.createBracket(['甲', '乙']); withoutCupBox(() => cup.autoPlayBracket(br, { 甲: { name: '甲' }, 乙: { name: '乙' } })); assert.equal(br.rounds[0][0].winner && br.rounds[0][0].box, undefined, '⑥ オンラインの保存に残る'); }
  const names = q.mainBracket.rounds.flat().filter(m => m.winner && !m.isBye && m.box);
  assert.ok(names.length > 5);
  names.forEach(m => fits(m, '名簿なし'));
  assert.deepEqual(boxOfScoreOnly('甲', '乙', 5, 3), boxOfScoreOnly('甲', '乙', 5, 3), '⑥ 同じ試合で割り振りが変わる');
  const side = (name) => ({ name, players: [{ id: name, name: `${name}投手`, gameStats: { homeruns: 1 } }] });
  const box = boxOfManagedGame({ homeTeam: side('B'), awayTeam: side('A'), innings: { away: [0, 1, 0, 0, 0, 0, 0, 0, 0], home: [1, 0, 0, 0, 0, 0, 0, 0, 0] }, extraInnings: { away: [0, null], home: [0, null] },
    hits: { away: 3, home: 4 }, errors: { away: 1, home: 0 }, score: { away: 1, home: 1 }, extra: { away: 2, home: 0 } });
  const mine = fits({ team1: 'A', team2: 'B', winner: 'A', score: [3, 1], box }, '采配');
  assert.deepEqual([mine.line.home.length, mine.hits.home, mine.errors.away, mine.homers.length], [11, 4, 1, 2]);
  assert.equal(boardOf({ team1: 'A', team2: 'B', winner: 'A', score: [3, 1] }).line, null, '⑥ 記録の無い古い試合は合計だけ');
  assert.equal(tournamentStory({ match: { team1: 'A', team2: 'B', winner: 'A', score: [3, 1], box }, title: 't', roundName: '1回戦' }, 'A').game.result.lineScore.away.length, 11);
  console.log(`   1試合の記録 約${Math.round(JSON.stringify(q.mainBracket.rounds.flat().find(m => m.box)).length)}〜${JSON.stringify(cup.simulateQuickMatch({ name: h }, { name: a }).box).length}字`);
});
// ⑦ 上の帯の「次の試合」: 相手がまだ決まっていない試合（シードで勝者待ち）と、大学の全国大会も数える（監査 2026-12-28）
{
  const { nextFixtureOf } = await import('../../src/components/dateProgress/nextFixture.js');
  const day = (d) => ({ year: 2024, month: 4, day: d });
  const bracket = { rounds: [[{ team1: 'B', team2: 'C', winner: null }], [{ team1: 'A', team2: null, winner: null }]], matchDates: [[day(6)], [day(7)]], teamCount: 4 };
  const base = { currentDate: day(1) };
  const seeded = nextFixtureOf({ ...base, regionalTournament: { generated: true, phase: 'main', userRegionId: 's', brackets: { s: { regionName: '四国', bracket, teamDefsMap: {} } } } }, 'A', null);
  assert.deepEqual([seeded?.days, seeded?.away, seeded?.home], [6, null, 'A'], '⑦ 勝者待ちの試合が「次の試合」に出ない');
  const uni = nextFixtureOf({ ...base, universityChampionship: { generated: true, phase: 'main', bracket } }, 'B', null);
  assert.deepEqual([uni?.days, uni?.away], [5, 'C'], '⑦ 大学の全国大会が「次の試合」に出ない');
  assert.equal(nextFixtureOf({ ...base, universityChampionship: { generated: true, phase: 'done', bracket } }, 'B', null), null, '⑦ 終わった大会を数えた');
}
console.log('OK 一人用の大会と日程の決まり（敗者復活・書く大会・止まる日・遅れて作った大会・ニュース）');
