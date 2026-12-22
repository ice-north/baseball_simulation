#!/usr/bin/env node
// 一人用の画面が出す数と、手で直す欄（総合監査 2026-12-22）。
//   ① 社会人の「同じ地区」は地区と種別で絞り、規定はそのチームの試合数で決まる
//   ② 巡回中のスタッフが辞めたら、その派遣先が空く・お気に入りの担当から外れる
//   ③ チームランキングの勝敗に、自分のリーグを2度足さない
//   ④ 箱庭・セーブ編集の変化球は、試合が読む `pitching.arsenal` を直す
import './lib/bootstrap.mjs';
import assert from 'node:assert/strict';
import { quiet } from './lib/quiet.mjs';
import { withSeededRandom } from '../../src/game/rng.js';
import { TEAMS_DATA } from '../../src/teams-data.js';
import { WORLD_DATA } from '../../src/corporate/worldData.js';
import { CORPORATE_TEAMS } from '../../src/corporate/corporateTeamsData.js';
import { initializeCorporateGame } from '../../src/corporate/corporateInit.js';
import { releaseScout } from '../../src/corporate/scoutingSystem.js';
import { leagueTeamsOf, qualifierOf } from '../../src/components/leagueScope.js';
import { buildStandingsMap } from '../../src/components/teamRecords.js';
import { breakingSlots, editBreaking } from '../../src/game/arsenalEdit.js';

withSeededRandom(22, () => quiet(() => initializeCorporateGame(CORPORATE_TEAMS[0].id)));
const user = CORPORATE_TEAMS[0].displayName || CORPORATE_TEAMS[0].name;
const mine = TEAMS_DATA[user].corporateData;
assert.equal(mine.type, 'corporate');

// ①
const sd = { standings: [], settings: { corporateMode: true, gamesPerSeason: 0 } };
const area = leagueTeamsOf(sd, user);
assert.ok(area.has(user) && area.size > 1 && area.size < Object.keys(TEAMS_DATA).length, `① 地区で絞る ${area.size}`);
for (const n of area) assert.equal(TEAMS_DATA[n].corporateData.region, mine.region, '① 同じ地区だけ');
const [regular, sub] = TEAMS_DATA[user].players;
regular.seasonStats = { batting: { games: 10, atBats: 36 }, pitching: { games: 0, inningsPitched: 0 } };
sub.seasonStats = { batting: { games: 3, atBats: 5 }, pitching: { games: 2, inningsPitched: 30 } };
const q = qualifierOf(sd);
assert.deepEqual([q.bat(regular, user), q.bat(sub, user), q.pit(sub, user), q.pit(regular, user)], [true, false, true, false], '① 規定');

// ②
const [scout] = mine.staff;
mine.scoutTasks = { [scout.id]: { target: 'highschool' } };
mine.scoutMissions = [{ staffId: scout.id, completed: false }];
mine.favoritePlayerIds = { 5: { bonus: 7, staffId: scout.id, staffName: scout.name, staffNegotiation: 60 } };
releaseScout(TEAMS_DATA[user], scout.id);
assert.deepEqual(mine.scoutTasks, {}, '② 派遣先が空く');
assert.ok(mine.scoutMissions[0].cancelled, '② 途中の巡回は中止');
assert.deepEqual(mine.favoritePlayerIds[5], { bonus: 7, staffId: null, staffName: null, staffNegotiation: 0 }, '② ためた分は残る');

// ③
const table = [{ team: 'X', wins: 5, losses: 1 }, { team: 'Y', wins: 1, losses: 5 }];
WORLD_DATA.universityLeagues = { u: { spring: { standings: table }, fall: { standingsA: [{ team: 'Z', wins: 2, losses: 0 }] } } };
const map = buildStandingsMap({ standings: table });
assert.deepEqual([map.X.wins, map.X.losses, map.Z.wins], [5, 1, 2], '③ 1度だけ足す');

// ④
let a = [{ id: 1, type: 'straight', level: 100 }, { id: 2, type: 'slider', level: 40 }];
assert.deepEqual(breakingSlots(a).map(b => b?.type ?? null), ['slider', null, null]);
a = editBreaking(a, 0, { type: 'fork', level: 70 });
a = editBreaking(a, 1, { type: 'curve', level: 30 });
assert.deepEqual(a.map(b => [b.id, b.type, b.level]), [[1, 'straight', 100], [2, 'fork', 70], [3, 'curve', 30]], '④ 替える・足す');
assert.deepEqual(editBreaking(a, 0, { type: '' }).map(b => b.type), ['straight', 'curve'], '④ 外す');

console.log('OK 一人用の画面の数（社会人の地区と規定・巡回中の解雇・ランキングの勝敗・変化球の欄）');
