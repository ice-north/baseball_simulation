#!/usr/bin/env node
// 一人用の年度末に、選手と記録が消えない・増えない（総合監査 2026-12-22）。
//   大学: ① 他大学に推薦で取られた高校生は、その大学に入る  ② 推薦で確保した選手がプロに指名されたら枠が空く
//         ③ 卒業した選手がローテ・抑え・打順に残らず、先発・抑え・ベンチ登録25人が埋まる
//         ④ 監督が移籍しても、指揮していたリーグの順位で入替戦が決まる
//   社会人: ⑤ スカウトした選手は、いまの本人（成績・成長つき）が入団し、元の居場所に残らない
//           ⑥ 赤字の翌年は巡回の候補が減る  ⑦ 移籍した年に企業の戦力外を2度しない
//   独立: ⑧ 同じリーグの中の移籍で、球団の顔ぶれと規定が変わらない
//   大学のスカウト: ⑪ 選手を探しに出すと、10日ごとに狙った守備位置の候補が名簿に加わる（1組だけ・10月まで続く）
//   大学の始まり: ⑫ 打順はベンチ登録の選手から組む
//   大学の移籍: ⑬ 全国の大学から選べて、ほかの地区の在学生が本人のまま名簿に入り、翌年の打順が組める
//           ⑨ 始まりの補充が企業にも回る  ⑩ プロ指名で抜けた先発・抑えの空きは、翌年の開幕に埋まる
//   プロの指名: ⑭ 指名された選手は、年度更新まで名簿に残って抜け、11月の手続き（引退・戦力外・補強）には数えない
import './lib/bootstrap.mjs';
import assert from 'node:assert/strict';
import { quiet } from './lib/quiet.mjs';
import { withSeededRandom } from '../../src/game/rng.js';
import { TEAMS_DATA, releasedPlayersPool } from '../../src/teams-data.js';
import { addToReleasedPool } from '../../src/state/pools.js';
import { highSchoolPool, universityPool } from '../../src/state/schoolPools.js';
import { WORLD_DATA } from '../../src/corporate/worldData.js';
import { createSeasonData } from '../../src/season/seasonManager.js';
import { openSoloSeason } from '../../src/season/soloSeasonSteps.js';
import { advanceToNextYear, generateAprilHighSchoolClass } from '../../src/season/yearProgressionSystem.js';
import { processNPBDraft } from '../../src/season/npbDraft.js';
import { departProPicks, nextSeasonPlayers } from '../../src/season/proPicks.js';
import { transferManagerTo, getTransferCandidates } from '../../src/game/managerTransfer.js';
import { countUniversityStudents } from '../../src/season/schoolPool/universityYear.js';
import * as uniScout from '../../src/university/universityScout.js';
import { UNIVERSITY_TEAMS, UNIVERSITY_REGIONS } from '../../src/university/universityTeamsData.js';
import { initializeUniversityGame, getUniversityLeagueStandings } from '../../src/university/universityInit.js';
import { CORPORATE_TEAMS } from '../../src/corporate/corporateTeamsData.js';
import { initializeCorporateGame } from '../../src/corporate/corporateInit.js';
import { processCorporateRetirements, executeDepartures } from '../../src/corporate/corporateDepartures.js';
import * as scouting from '../../src/corporate/scoutingSystem.js';

const nextYear = (sd) => {
  const adv = advanceToNextYear(sd, TEAMS_DATA);
  for (const [name, team] of Object.entries(adv.updatedTeams)) TEAMS_DATA[name] = team;
  return adv;
};
const transfer = (sd, to) => {
  let out = sd;
  const r = transferManagerTo(to, { seasonData: sd, setSeasonData: (f) => { out = typeof f === 'function' ? f(out) : f; } });
  assert.ok(r.success, r.error);
  return out;
};

// ---- 大学 ----
quiet(() => withSeededRandom(31, () => {
  const region = UNIVERSITY_REGIONS.find(r => (r.divisions || 1) >= 2);
  const started = initializeUniversityGame(UNIVERSITY_TEAMS.find(t => t.region === region.id));
  const user = started.userTeamName;
  let sd = createSeasonData(1);
  sd.settings = { universityMode: true, universityRegion: region.id, teamNames: started.allTeamNames, gamesPerSeason: 30 };
  sd.standings = getUniversityLeagueStandings(region.id, started.allTeamNames);
  openSoloSeason({ userTeamName: user, year: 1 });
  generateAprilHighSchoolClass(1);
  // ⑫ 始めた直後の打順は、ベンチ登録の25人から組む（前はベンチ外の選手が入り、日程画面に赤い知らせが出た）
  {
    const team = TEAMS_DATA[user], on = new Set(team.players.filter(p => p.isActive).map(p => p.id));
    assert.equal(on.size, 25, '⑫ 前提: 25人が登録されている');
    assert.deepEqual(team.lineupSettings.battingOrder.filter(e => !on.has(e.playerId)), [], '⑫ ベンチ外の選手が打順に入っている');
  }

  // ⑪ 選手を探しに行く
  {
    const scout = { candidates: [], recruited: [], initialized: true };
    WORLD_DATA._universityScout = scout;
    const on = (month, day) => ({ year: 2024, month, day });
    assert.equal(uniScout.canStartScoutTrip(scout, on(11, 1)), false, '⑪ 11月にも出せる');
    assert.ok(uniScout.startScoutTrip(scout, 'catcher', on(4, 25)));
    assert.equal(uniScout.startScoutTrip(scout, 'any', on(4, 26)), false, '⑪ 2組目が出た');
    const day = (d) => uniScout.processUniversityScoutDay(scout.candidates, d, 'B', 40);
    day(on(4, 30)); day(on(5, 1));
    const monthly = scout.candidates.length;
    day(on(5, 4));
    assert.equal(scout.candidates.length, monthly, '⑪ 戻る前に候補が増えた');
    day(on(5, 5));
    const found = scout.candidates.slice(monthly);
    assert.equal(found.length, uniScout.scoutTripFinds('B'), '⑪ 戻っても候補が増えない');
    assert.ok(found.every((p) => p.position === 'catcher'), '⑪ 狙った守備位置でない選手が来た');
    assert.equal(new Set(scout.candidates.map((p) => p.id)).size, scout.candidates.length, '⑪ 同じ選手が2度載った');
    assert.equal(scout._newDiscoveries, scout.candidates.length, '⑪ 月初の発見と帰りの発見が足し合わさっていない');
    assert.deepEqual([scout._trip.target, scout._trip.back.month, scout._trip.back.day], ['catcher', 5, 15], '⑪ 届けた後に、そのまま探し続けない');
    uniScout.aimScoutTrip(scout, 'pitcher');
    const seen = scout.candidates.length;
    day(on(5, 15));
    assert.ok(scout.candidates.length > seen && scout.candidates.slice(seen).every((p) => p.position === 'pitcher'), '⑪ 途中で替えた狙いで探さない');
    scout._trip.back = on(11, 3); day(on(11, 3));
    assert.equal(scout._trip, undefined, '⑪ 11月も探し続けている');
  }

  // ② いちばん上の高校生を確保しておくと、ドラフトで指名される
  const best = [...highSchoolPool.players].sort((a, b) => (b.fame || 0) - (a.fame || 0)).slice(0, 60);
  const copy = (p) => JSON.parse(JSON.stringify(p));
  WORLD_DATA._universityScout = { candidates: [], recruited: best.map(copy), initialized: true };
  const picks = processNPBDraft(TEAMS_DATA, 1, { stay: true }).draftedPlayers;
  const drafted = new Set(picks.map(d => d.playerId));
  // ⑭ 大学・社会人・独立の指名は、年度更新まで名簿に残る（抜けるのは下の `nextYear`）
  const waiting = picks.filter(d => d.source !== 'highschool');
  const everyone = () => [...Object.values(TEAMS_DATA).flatMap(t => t.players || []), ...Object.values(universityPool).flat().map(e => e.player)];
  {
    const here = new Set(everyone());
    assert.ok(waiting.length > 20 && waiting.every(d => here.has(d.player) && d.player.proPick.team === d.npbTeam), `⑭ 指名の日に抜けた ${waiting.length}`);
    const own = TEAMS_DATA[user];
    own.players[0].proPick = own.players[0].proPick || { team: 'x', round: '1位' };
    waiting.push({ playerId: own.players[0].id });
    assert.ok(own.players.length > nextSeasonPlayers(own).length && !nextSeasonPlayers(own).some(p => p.proPick), '⑭ 来季の人数に数えた');
    // 引退の年齢でも、11月の退団に回さない
    const old = Object.values(TEAMS_DATA).find(t => t.corporateData && t.players?.length)?.players[0];
    if (old) {
      const keep = [old.age, old.proPick];
      old.age = 60; old.proPick = { team: 'x', round: '1位' };
      const { retirements, aiReleases } = processCorporateRetirements(TEAMS_DATA, user);
      assert.ok(![...retirements.map(r => r.id), ...Object.values(aiReleases).flat()].includes(old.id), '⑭ 退団に回した');
      old.age = keep[0]; if (!keep[1]) delete old.proPick;
    }
  }
  const { recruited, candidates } = WORLD_DATA._universityScout;
  assert.ok(candidates.length > 0, '② 前提: 確保した選手から指名が出る');
  assert.ok(recruited.every(p => !drafted.has(p.id)) && candidates.every(p => p._npbDrafted), '② 指名された選手は確保から外れる');

  // ① 名簿を持つ大学と、持たない大学（自分のリーグの外）
  const inLeague = started.allTeamNames.find(n => n !== user);
  const outside = UNIVERSITY_TEAMS.find(t => !TEAMS_DATA[t.name]).name;
  const [p1, p2] = highSchoolPool.players;
  p1._universityReserved = inLeague; p2._universityReserved = outside;
  // ③ 先発の1人と抑えが4年生で卒業する
  const own = TEAMS_DATA[user];
  const leaving = [own.pitchingRotation.starters[0], own.pitchingRotation.closer, own.lineupSettings.battingOrder[0].playerId];
  own.players.filter(p => leaving.includes(p.id)).forEach(p => { p.universityYear = 4; });
  sd = nextYear(sd).newSeasonData;
  { const left = new Set(waiting.map(d => d.playerId)); assert.ok(!everyone().some(p => left.has(p.id) || p.proPick) && !releasedPlayersPool.some(p => left.has(p.id)), '⑭ 年度更新で抜けない'); }
  assert.ok(TEAMS_DATA[inLeague].players.some(p => p.id === p1.id && p.universityYear === 1), '① 名簿を持つ大学に入る');
  assert.ok(Object.values(universityPool).flat().some(e => e.player.id === p2.id && e.universityTeamName === outside), '① 名簿を持たない大学に入る');
  assert.ok(!highSchoolPool.players.some(p => p.id === p1.id || p.id === p2.id), '① 高校のプールに残らない');

  openSoloSeason({ userTeamName: user, year: 2, resetCondition: false, preserveUserLineup: true, snapshotYear: 2 });
  const team = TEAMS_DATA[user];
  const ids = new Set(team.players.map(p => p.id));
  const r = team.pitchingRotation;
  assert.ok(leaving.every(id => !ids.has(id)), '③ 前提: 卒業している');
  assert.ok([...r.starters, r.closer, ...r.setupMen, ...r.middleRelievers, ...team.lineupSettings.battingOrder.map(e => e.playerId)].every(id => ids.has(id)), '③ 居ない選手が残らない');
  assert.ok(r.starters.length >= 3 && new Set(r.starters).size === r.starters.length, '③ 先発が埋まる');
  assert.equal(team.players.filter(p => p.isActive !== false).length, Math.min(25, team.players.length), '③ ベンチ登録が埋まる');

  // ④ 順位を付けてから移籍する
  sd.standings.forEach((s, i) => { s.wins = 5 + i * 3; s.losses = 15 - i * 3; s.winRate = s.wins / 20; s.gamesPlayed = 20; });
  const league = WORLD_DATA.universityLeagues[region.id];
  league.fall.standings2.forEach((s, i) => { s.wins = 20 - i * 3; s.losses = i * 3; s.winRate = s.wins / 20; s.gamesPlayed = 20; });
  const last = sd.standings[0].team;
  const to = league.divTeams[2].find(n => !sd.settings.teamNames.includes(n));
  const adv = nextYear(transfer(sd, to));
  assert.equal(adv.universityPromotions.find(c => c.regionId === region.id).relegated.team, last, '④ 最下位の大学が落ちる');
  openSoloSeason({ userTeamName: to, year: 3, resetCondition: false, preserveUserLineup: true, snapshotYear: 3 });
  assert.ok(TEAMS_DATA[to].players.filter(p => p.isActive !== false).length <= 25, '④ 移った先のベンチ登録も25人まで');
  assert.ok(TEAMS_DATA[user].players.every(p => p.isActive !== false), '④ 離れた大学にベンチ外の印が残らない');

  // ⑬ 移籍先は全国の大学から選べる（前は同じ地区だけ）。ほかの地区を選ぶと、在学生がプールから名簿へ移る
  {
    const list = getTransferCandidates(to).university;
    assert.equal(list.length, UNIVERSITY_TEAMS.length - 1, '⑬ 移籍先に全国の大学が並ぶ');
    assert.equal(new Set(list.map(t => t.name)).size, list.length, '⑬ 同じ大学が2度並ぶ');
    const def = UNIVERSITY_TEAMS.find(t => t.region !== region.id && !TEAMS_DATA[t.name] && t.rank === 'A');
    const poolOf = (name) => Object.values(universityPool).flat().filter(e => e.universityTeamName === name).map(e => e.player);
    const students = poolOf(def.name);
    assert.ok(students.length > 20, '⑬ 前提: 在学生はプールに居る');
    const all = countUniversityStudents();
    const moved = transfer(adv.newSeasonData, def.name);
    assert.ok(students.every(p => TEAMS_DATA[def.name].players.includes(p)), '⑬ 在学生の本人が名簿に居る');
    assert.equal(poolOf(def.name).length, 0, '⑬ プールに残っていない');
    assert.equal(countUniversityStudents(), all, '⑬ 学生の総数は変わらない');
    assert.ok(moved.settings.teamNames.length >= 4 && moved.settings.teamNames.every(n => TEAMS_DATA[n]?.players.length >= 15), '⑬ 対戦相手にも名簿がある');
    const next = nextYear(moved);
    openSoloSeason({ userTeamName: def.name, year: 4, resetCondition: false, preserveUserLineup: true, snapshotYear: 4 });
    const own = TEAMS_DATA[def.name], ids = new Set(own.players.map(p => p.id));
    assert.ok(own.players.length >= 25 && own.players.length <= 60, `⑬ 翌年の人数 ${own.players.length}`);
    assert.ok(own.lineupSettings.battingOrder.length >= 9 && own.lineupSettings.battingOrder.every(e => ids.has(e.playerId)), '⑬ 翌年の打順が組める');
    assert.equal(next.newSeasonData.settings.teamNames[0], def.name, '⑬ 翌年は移った大学を率いる');
  }
}));

// ---- 社会人 ----
quiet(() => withSeededRandom(32, () => {
  const started = initializeCorporateGame(CORPORATE_TEAMS.find(t => t.type !== 'club'));
  const user = started.userTeamName;
  const own = TEAMS_DATA[user];
  let sd = createSeasonData(1);
  sd.settings = { corporateMode: true, teamNames: [user], allCorporateTeamNames: started.allTeamNames };
  openSoloSeason({ userTeamName: user, year: 1 });
  generateAprilHighSchoolClass(1);

  // ⑨
  const joined = Object.values(TEAMS_DATA).filter(t => t.corporateData?.type === 'corporate' && t.players?.some(p => p.careerHistory?.some(c => c.type === 'corporate_join')));
  assert.ok(joined.length > 20, `⑨ 企業に補充が回る ${joined.length}`);
  // ⑩ 先発1人と抑えが指名されて年の終わりに抜ける。開幕に空きが埋まり、残った先発の並びは変わらない
  {
    const keep = JSON.stringify([own.players.length, own.pitchingRotation]);
    const r = own.pitchingRotation, n = r.starters.length, gone = [r.starters[1], r.closer], rest = r.starters.filter(id => !gone.includes(id));
    const all = own.players;
    own.players.filter(p => gone.includes(p.id)).forEach(p => { p.proPick = { team: 'x', round: '1位' }; });
    departProPicks({ [user]: own });
    openSoloSeason({ userTeamName: user, year: 1, preserveUserLineup: true });
    const ids = new Set(own.players.map(p => p.id));
    assert.deepEqual(r.starters.slice(0, rest.length), rest, '⑩ 残った先発はそのまま');
    assert.ok(r.starters.length === n && new Set(r.starters).size === n && r.starters.every(id => ids.has(id)) && ids.has(r.closer), '⑩ 先発と抑えが埋まる');
    all.forEach(p => { delete p.proPick; });
    own.players = all; own.pitchingRotation = JSON.parse(keep)[1];
  }

  // ③ 誰も抜けていなければ、自分で組んだ役割は変わらず、新しい投手だけが中継ぎに入る
  const plan = own.pitchingRotation;
  plan.starters = plan.starters.slice(0, 4);
  const benched = plan.middleRelievers.pop();   // 「役割なし」にした投手
  delete plan.pitcherRoles[benched];
  const mine = JSON.stringify([plan.starters, plan.closer, plan.setupMen]);
  const rookie = { ...JSON.parse(JSON.stringify(own.players.find(p => p.position === 'pitcher'))), id: 999999901, name: '新人 投手' };
  own.players.push(rookie);
  openSoloSeason({ userTeamName: user, year: 1, preserveUserLineup: true });
  assert.equal(JSON.stringify([plan.starters, plan.closer, plan.setupMen]), mine, '③ 組んだ役割は変わらない');
  assert.ok(plan.middleRelievers.includes(rookie.id) && plan.pitcherRoles[rookie.id], '③ 新しい投手は中継ぎに入る');
  assert.ok(!plan.middleRelievers.includes(benched), '③ 「役割なし」はそのまま');

  // ⑥ 同じ巡回を、罰のある年とない年で
  const staff = own.corporateData.staff[0];
  const found = (penalty, seed) => withSeededRandom(seed, () => {
    own.corporateData.scoutPenalty = penalty; own.corporateData.scoutMissions = [];
    assert.ok(scouting.dispatchScout(own, 'corporate', staff.id, { year: 2024, month: 4, day: 5 }).success);
    scouting.checkScoutMissionCompletion(own, { year: 2024, month: 5, day: 5 }, 1);
    return scouting.getScoutedCandidates(own);
  });
  assert.ok(found(3, 5).length < found(0, 5).length, '⑥ 赤字の翌年は候補が減る');

  // ⑤ 調べた後に本人が成績と成長を積み、戦力外で自由契約になってから入団する
  const [target] = found(0, 6);
  const from = Object.values(TEAMS_DATA).find(t => t.players.some(p => p.id === target.id && p.name === target.name));
  const live = from.players.find(p => p.id === target.id);
  live.seasonStats.batting.atBats = 321;
  from.players = from.players.filter(p => p !== live);
  addToReleasedPool(live);
  target.recruitRate = 95; target._rivals = [];
  while (!scouting.negotiateWithCompetition(own, target, own, 1).success);
  const got = own.players.find(p => p.id === target.id);
  assert.equal(got.seasonStats.batting.atBats, 321, '⑤ いまの本人が入る');
  assert.ok(!releasedPlayersPool.some(p => p.id === target.id), '⑤ 自由契約に残らない');
  assert.equal(got.careerHistory.at(-1).year, 1, '⑤ 経歴に入団の年が付く');

  // ⑦ 戦力外の画面を済ませてから独立へ移る。年度更新の中で企業から抜けるのは引退の人だけ
  const { retirements, aiReleases } = processCorporateRetirements(TEAMS_DATA, user);
  executeDepartures(TEAMS_DATA, retirements.map(x => x.id), aiReleases, 1);
  const firms = Object.entries(TEAMS_DATA).filter(([, t]) => t.corporateData?.type !== 'club' && t.corporateData && !t.independentLeagueId);
  const before = firms.map(([name, t]) => [name, t.players.map(p => [p.id, p.name])]);
  sd = transfer(sd, Object.keys(TEAMS_DATA).find(n => TEAMS_DATA[n].independentLeagueId));
  const adv = nextYear(sd);
  const retired = new Set(adv.retirements.map(x => x.name));
  const gone = before.flatMap(([name, list]) => { const now = new Set(TEAMS_DATA[name].players.map(p => p.id)); return list.filter(([id, name]) => !now.has(id) && !retired.has(name)); });
  assert.ok(gone.length < before.length * 0.2, `⑦ 企業から余分に抜けた選手 ${gone.length}人`);

  // ⑧ 球団を改名・追加した独立リーグの中で移る
  const names = Object.keys(TEAMS_DATA).filter(n => TEAMS_DATA[n].independentLeagueId).slice(0, 6);
  const settings = { teamNames: names, teamsCount: 6, teamAbbreviations: ['A', 'B', 'C', 'D', 'E', 'F'], gamesPerSeason: 44, useDH: true, leagueFormat: 'two', leagueNames: ['東', '西'] };
  const moved = transfer({ ...createSeasonData(2), settings }, names[4]).settings;
  assert.deepEqual(moved.teamNames, [names[4], names[3], names[5], names[0], names[1], names[2]], '⑧ 顔ぶれと2リーグの分け方はそのまま');
  assert.deepEqual([moved.gamesPerSeason, moved.useDH, moved.leagueNames, moved.teamAbbreviations.join('')], [44, true, ['西', '東'], 'EDFABC'], '⑧ 規定はそのまま');
}));
// ⑨ 社会人（決まった試合数が無い）のタイトルの規定は、実際に戦った試合数から数える。1打席だけの選手は首位打者にならない
{
  const { processSeasonEnd } = await import('../../src/season/yearProgressionSystem.js');
  const { OK, ERA } = { OK: 'レギュラー', ERA: '主戦' };
  const man = (name, bat, pit = {}) => ({ id: name, name, position: 'left', seasonStats: { batting: { games: 0, atBats: 0, hits: 0, homeruns: 0, rbis: 0, stolenBases: 0, ...bat }, pitching: { inningsPitched: 0, earnedRuns: 0, wins: 0, strikeouts: 0, saves: 0, ...pit } } });
  const team = { players: [man('代打', { games: 1, atBats: 1, hits: 1 }, { inningsPitched: 3 }), man(OK, { games: 10, atBats: 40, hits: 12 }), man(ERA, { games: 5 }, { inningsPitched: 90, earnedRuns: 8, wins: 3 })] };
  const awards = quiet(() => processSeasonEnd({ year: 1, settings: { teamNames: ['X'] }, standings: [] }, { X: team }));
  assert.equal(awards.battingChampion?.name, OK, '⑨ 1打席だけの選手が首位打者になる');
  assert.equal(awards.eraChampion?.name, ERA, '⑨ 1回だけ投げた投手が最優秀防御率になる');
}
console.log('OK 一人用の年度末（推薦の行き先・指名された確保・卒業の後の投手・移籍と入替・スカウトの本人・赤字の罰・戦力外は1度・同じリーグの移籍）');
