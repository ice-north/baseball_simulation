#!/usr/bin/env node
// 一人用の画面が出す数と、手で直す欄（総合監査 2026-12-22）。
//   ① 社会人の「同じ地区」は地区と種別で絞り、規定はそのチームの試合数で決まる
//   ② 巡回中のスタッフが辞めたら、その派遣先が空く・お気に入りの担当から外れる
//   ③ チームランキングの勝敗に、自分のリーグを2度足さない
//   ④ 箱庭・セーブ編集の変化球は、試合が読む `pitching.arsenal` を直す
//   ⑤ 作り物の今季成績は、日付の進みに合わせた分だけ出る（本物の試合の分は割り引かない・保存する成績は変えない）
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
import { shownSeason, seasonShare, setShownDate } from '../../src/season/shownStats.js';
import { simulateParallelWorldStats } from '../../src/season/yearEnd/parallelWorldStats.js';
import { finalizePlayerSeason } from '../../src/season/yearEnd/playerSeason.js';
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

// ⑤
const other = [...area].find(n => n !== user);
withSeededRandom(23, () => simulateParallelWorldStats({ [other]: TEAMS_DATA[other] }, [], { mark: true }));
const day = (month, d) => ({ year: 2025, month, day: d });
for (const p of TEAMS_DATA[other].players) {
  const type = p.position === 'pitcher' ? 'pitching' : 'batting', vol = type === 'pitching' ? 'inningsPitched' : 'atBats';
  const full = p.seasonStats[type][vol], raw = JSON.stringify(p.seasonStats);
  assert.equal(shownSeason(p, day(4, 1))[type][vol], 0, '⑤ 開幕の日は0');
  const line = shownSeason(p, day(7, 10))[type];
  assert.ok(line[vol] <= full * 0.55 && (full < 60 || line[vol] > full * 0.4), `⑤ 7月は半分ほど ${line[vol]}/${full}`);
  assert.ok(Object.values(line).every(v => v >= 0) && (type === 'pitching' || line.hits <= line.atBats), '⑤ 負の数や打数より多い安打が出ない');
  assert.equal(shownSeason(p, day(11, 1))[type][vol], full, '⑤ シーズンの終わりは全部');
  assert.equal(shownSeason(p, null), p.seasonStats, '⑤ 日付が無ければそのまま');
  p.seasonStats[type].games += 2;
  assert.equal(shownSeason(p, day(4, 1))[type].games, 2, '⑤ 本物の試合の分はそのまま');
  p.seasonStats[type].games -= 2;
  assert.equal(JSON.stringify(p.seasonStats), raw, '⑤ 保存する成績は変わらない');
  assert.equal(finalizePlayerSeason(p, 2).previousSeasonStats.made, undefined, '⑤ 印は翌年に残らない');
}
assert.equal(seasonShare('u', day(7, 15)), 0.5, '⑤ 大学は夏で半分');
setShownDate(day(4, 1));
assert.equal(shownSeason(regular), regular.seasonStats, '⑤ 本物の成績だけの選手はそのまま');
setShownDate(null);

// --- ⑥ 大学の略称: 名前の途中で切れない（中京大が「京大」になっていた）・リーグの中で重ならない ---
const { UNIVERSITY_TEAMS, generateLeagueAbbreviations } = await import('../../src/university/universityTeamsData.js');
const byRegion = Map.groupBy(UNIVERSITY_TEAMS, t => t.region);
for (const names of [...[...byRegion.values()].map(ts => ts.map(t => t.name)), UNIVERSITY_TEAMS.map(t => t.name)]) {
  const abbr = generateLeagueAbbreviations(names);
  assert.equal(new Set(Object.values(abbr)).size, names.length, '⑥ 略称が重なった');
  for (const [name, a] of Object.entries(abbr)) assert.ok(a.length >= 3 && a.length <= 6, `⑥ 略称の長さ: ${name}=${a}`);
}
const aichi = generateLeagueAbbreviations(byRegion.get('aichi').map(t => t.name));
// 名簿をオリジナル名に書き換えた後（docs/names.md）は、実名の略称は見ない
if (aichi['中京大学']) assert.deepEqual(['中京大学', '名城大学', '中部大学', '愛知工業大学'].map(n => aichi[n]), ['中京大', '名城大', '中部大', '工業大'], '⑥');

console.log('OK 一人用の画面の数（社会人の地区と規定・巡回中の解雇・ランキングの勝敗・変化球の欄・他球団の今季成績・大学の略称）');
