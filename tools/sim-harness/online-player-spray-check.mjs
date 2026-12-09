// 選手ごとの打球方向（先方 Issue #31）の答え合わせ。
//   node tools/sim-harness/online-player-spray-check.mjs [試合日の数（既定 45）]
// 見るもの:
//   ① 区画の決め方（`src/online/sprayZones.js`）: 向きの境目が打席速報と同じ・引っ張り／流しが打者の左右で正しい・
//      両打ちは投手の逆・深さ・まとめ方
//   ② 本物の試合: 選手ごとの区画の打球数の合計＝試合の記録の「打球のある打席」の数、安打数も一致（打者・投手とも）
//   ③ C型の引っ張り型の打者は、引っ張りの割合がリーグ平均より高い（流し型は低い。くじの型のまま回す）
//   ④ 期間: 対人通算＝年ごとの和、数え始めた日が載る
//   ⑤ 移行: 版27の保存が読め、記録の無い選手は「記録なし」（項目が無い）
import { quiet } from './lib/quiet.mjs';
import assert from 'node:assert/strict';
import { createLeague, defaultPhasePlan, submitPhase, advanceLeagueDay } from '../../server/leagueEngine.mjs';
import { playerPeriods } from '../../server/recordedViews.mjs';
import { migrateLeague } from '../../src/online/leagueMigration.js';
import { ONLINE_SCHEMA } from '../../src/online/shared.js';
import { getBatterType, cSideOf } from '../../src/game/batterType.js';
import { battedBalls } from '../../src/online/gameCharts.js';
import {
  sprayDirOf,
  SPRAY_DIRS,
  pullSideOf,
  batterSideOf,
  sprayDepthOf,
  ballKindOf,
  addSprayBall,
  mergeSpray,
  sprayTotal,
  sprayView,
} from '../../src/online/sprayZones.js';

const DAYS = Number(process.argv[2]) || 45;

// ① 区画の決め方
{
  // 向きの境目（打席速報の `gapOf` と同じ。-26 以下がレフト線・-8 未満が左中間・8 以下がセンター・26 未満が右中間）
  const cases = [[-45, 0], [-26, 0], [-25.9, 1], [-8.1, 1], [-8, 2], [8, 2], [8.1, 3], [25.9, 3], [26, 4], [45, 4]];
  for (const [dir, want] of cases) assert.equal(sprayDirOf(dir), want, `向き ${dir} の区画`);
  assert.deepEqual(SPRAY_DIRS, ['レフト線', '左中間', 'センター', '右中間', 'ライト線']);
  // 右打者は三塁側（負）が引っ張り、左打者は一塁側（正）が引っ張り
  assert.equal(pullSideOf(-30, 'R'), 0, '右打者の三塁側が引っ張りでない');
  assert.equal(pullSideOf(30, 'R'), 2, '右打者の一塁側が流しでない');
  assert.equal(pullSideOf(30, 'L'), 0, '左打者の一塁側が引っ張りでない');
  assert.equal(pullSideOf(-30, 'L'), 2, '左打者の三塁側が流しでない');
  assert.equal(pullSideOf(15, 'R'), 1, '±15 の内はセンター');
  assert.equal(pullSideOf(-15, 'L'), 1);
  // 両打ちは投手の逆の打席
  assert.equal(batterSideOf('switch', 'right'), 'L');
  assert.equal(batterSideOf('switch', 'left'), 'R');
  assert.equal(batterSideOf('left', 'left'), 'L');
  assert.equal(batterSideOf(undefined, 'left'), 'R');
  // 深さ: 本塁打は柵越え・内野手は内野・外野手は外野（内野を抜けたゴロの安打は外野）
  assert.equal(sprayDepthOf({ fielder: 'left', distance: 130 }, true), 'h');
  assert.equal(sprayDepthOf({ fielder: 'short', distance: 50 }, false), 'i');
  assert.equal(sprayDepthOf({ fielder: 'center', distance: 30 }, false), 'o');
  assert.equal(sprayDepthOf({ distance: 39 }, false), 'i');
  assert.deepEqual([9.9, 10, 24.9, 25].map(ballKindOf), [0, 1, 1, 2]);
  // 積む・まとめる
  const a = addSprayBall(null, { direction: -20, distance: 80, launchAngle: 30, fielder: 'left' }, { hit: true, side: 'R' });
  addSprayBall(a, { direction: 5, distance: 20, launchAngle: 2, fielder: 'pitcher' }, { side: 'R' });
  assert.deepEqual(a, { z: { '1o': [1, 1], '2i': [1, 0] }, k: [1, 0, 1], s: [1, 1, 0] });
  const both = mergeSpray(mergeSpray(null, a), a);
  assert.deepEqual(both.z['1o'], [2, 2]);
  assert.equal(sprayTotal(both), 4);
  const view = sprayView(both);
  assert.equal(view.zones.length, 15);
  assert.equal(view.zones.find((z) => z.key === '1o').text, '左中間・外野: 2球 2安打（1.000）');
  assert.equal(view.line, '引っ張り 50%・センター 50%・流し 0%／ゴロ 50%・ライナー 0%・フライ 50%');
  assert.equal(sprayView(null), null);
  assert.equal(sprayView({}), null);
}

// ② 本物の試合
let now = new Date('2026-10-28T00:00:00Z');
const league = quiet(() => createLeague({ members: [{ userId: 'a' }], now: now.toISOString() }));
const resolve = () => {
  for (const m of league.members)
    quiet(() =>
      submitPhase(league, m.userId, { phaseId: league.phase.id, plan: defaultPhasePlan(league, m.teamName), ready: true }, now.toISOString()),
    );
};
const season = () => league.records?.seasons?.[league.season.year];
let days = 0;
while (days < DAYS) {
  if (league.status === 'waiting') {
    resolve();
    continue;
  }
  now = new Date(now.getTime() + 4 * 3600000);
  quiet(() => advanceLeagueDay(league, `spray:${days}`, now.toISOString()));
  days++;
}
const games = Object.values(season()?.games || {});
assert.ok(games.length >= 40, `前提: 試合が足りない（${games.length}試合）`);
assert.ok(season().sprayFrom?.month, '数え始めた日が年の記録に無い');

// 試合の記録の打席の行（打球のある行）から、選手（記録の鍵）ごとの打球数・安打数を数え直す
const expect = new Map();
const bump = (key, field, n = 1) => {
  if (!expect.has(key)) expect.set(key, { balls: 0, hits: 0 });
  expect.get(key)[field] += n;
};
let rows = 0;
for (const game of games) {
  // 打球の行の打者（`battedBalls` と同じ読み方。名前でなく鍵で数えるので行を自分で読む）
  for (const [key, list] of Object.entries(game.plays || {})) {
    const team = key.endsWith('b') ? game.home : game.away;
    for (const row of list) {
      if (!Array.isArray(row) || row[0] == null) continue;
      const [index, code, , , , pos, dir] = row;
      if (!Number.isInteger(pos) || !Number.isFinite(dir)) continue;
      const who = game.teams[team][index];
      assert.ok(who, `${game.gameId}: 打者の番号 ${index} が箱に居ない`);
      bump(who.key, 'balls');
      if (['本', '三', '二', '安'].includes(code)) bump(who.key, 'hits');
      rows++;
    }
  }
  assert.equal(
    battedBalls(game).length,
    Object.values(game.plays || {}).flat().filter((r) => Array.isArray(r) && r[0] != null && Number.isInteger(r[5]) && Number.isFinite(r[6])).length,
  );
}
const records = Object.values(season().players);
let checked = 0;
for (const r of records) {
  const e = expect.get(r.key) || { balls: 0, hits: 0 };
  const total = sprayTotal(r.spray);
  assert.equal(total, e.balls, `${r.name}: 区画の打球数 ${total} が打球のある打席 ${e.balls} と違う`);
  const hits = Object.values(r.spray?.z || {}).reduce((t, [, h]) => t + h, 0);
  assert.equal(hits, e.hits, `${r.name}: 区画の安打 ${hits} が打球のある安打 ${e.hits} と違う`);
  if (r.spray) {
    assert.equal(r.spray.k.reduce((a, b) => a + b, 0), total, `${r.name}: 打球の種類の数が合わない`);
    assert.equal(r.spray.s.reduce((a, b) => a + b, 0), total, `${r.name}: 引っ張り／流しの数が合わない`);
    for (const [k, [n, h]] of Object.entries(r.spray.z)) assert.ok(n > 0 && h <= n, `${r.name}: 区画 ${k} が [${n},${h}]`);
    checked++;
  }
}
assert.ok(checked >= 100, `前提: 打球のある打者が少ない（${checked}人）`);
// 投手の側は、全投手の合計＝全打者の合計（同じ打球を両側から数える）
const sumOf = (name) => records.reduce((t, r) => t + sprayTotal(r[name]), 0);
assert.equal(sumOf('sprayAllowed'), sumOf('spray'), '打たれた打球の合計が打った打球の合計と違う');
assert.equal(sumOf('spray'), rows, '打った打球の合計が試合の記録の打球の行と違う');
const hitsOf = (name) => records.reduce((t, r) => t + Object.values(r[name]?.z || {}).reduce((a, [, h]) => a + h, 0), 0);
assert.equal(hitsOf('sprayAllowed'), hitsOf('spray'), '打たれた安打の合計が打った安打の合計と違う');

// ③ C型の打ち分けの癖が見える
const players = new Map();
for (const team of Object.values(league.game.teams)) for (const p of team.players) players.set(p.id, p);
const share = (list) => {
  const s = list.reduce((t, r) => [0, 1, 2].map((i) => t[i] + (r.spray?.s?.[i] || 0)), [0, 0, 0]);
  const n = s[0] + s[1] + s[2];
  return { pull: s[0] / n, oppo: s[2] / n, n };
};
const all = share(records.filter((r) => r.spray));
const cPull = share(records.filter((r) => r.spray && getBatterType(players.get(r.id)) === 'C' && cSideOf(players.get(r.id)) > 0));
const cOppo = share(records.filter((r) => r.spray && getBatterType(players.get(r.id)) === 'C' && cSideOf(players.get(r.id)) < 0));
assert.ok(cPull.n >= 200, `前提: C型の引っ張り型の打球が少ない（${cPull.n}）`);
assert.ok(cPull.pull > all.pull, `C型の引っ張り型の引っ張り ${cPull.pull.toFixed(3)} がリーグ平均 ${all.pull.toFixed(3)} より高くない`);
if (cOppo.n >= 100)
  assert.ok(cOppo.oppo > all.oppo, `C型の流し型の流し ${cOppo.oppo.toFixed(3)} がリーグ平均 ${all.oppo.toFixed(3)} より高くない`);

// ④ 期間: 対人通算＝年ごとの和（前の年の記録を今季の写しで作って、通算が2倍になるか）
const year = league.season.year;
const fake = structuredClone(season());
fake.year = year - 1;
fake.sprayFrom = { month: 4, day: 1 };
league.records.seasons[year - 1] = fake;
const sample = records.find((r) => sprayTotal(r.spray) >= 20);
const team = sample.teams[0];
const player = players.get(sample.id);
assert.ok(player, `前提: ${sample.name} が球団に居ない`);
const periods = quiet(() => playerPeriods(league, team, player));
const byId = Object.fromEntries(periods.map((p) => [p.id, p]));
assert.ok(byId.current.spray, '今季の期間に打球方向が無い');
assert.ok(byId[`online:${year - 1}`]?.spray, '年ごとの期間に打球方向が無い');
assert.equal(sprayTotal(byId.career.spray), sprayTotal(byId.current.spray) + sprayTotal(byId[`online:${year - 1}`].spray), '対人通算が年ごとの和でない');
assert.deepEqual(byId.career.spray.s, byId.current.spray.s.map((n) => n * 2));
assert.equal(byId.career.sprayFrom.year, year - 1, '通算の数え始めた日がいちばん早い年でない');
assert.equal(byId.current.sprayFrom.year, year);
// 今季の期間の数は記録をそのまま写したもの（記録を書き換えていない）
assert.notEqual(byId.current.spray, sample.spray);
assert.deepEqual(byId.current.spray, sample.spray);
delete league.records.seasons[year - 1];

// ⑤ 移行: 版27の保存（打球方向が無い）は段を当てて読め、記録の無い選手は項目が無い
{
  const old = structuredClone(league);
  old.schema = 27;
  for (const r of Object.values(old.records.seasons[year].players)) {
    delete r.spray;
    delete r.sprayAllowed;
  }
  delete old.records.seasons[year].sprayFrom;
  const { applied } = migrateLeague(old);
  assert.equal(old.schema, ONLINE_SCHEMA);
  assert.ok(applied.some((a) => a.startsWith('27→28')), '27→28 の段が当たっていない');
  const p = Object.values(old.game.teams).flatMap((t) => t.players).find((x) => x.id === sample.id);
  const cur = quiet(() => playerPeriods(old, team, p)).find((x) => x.id === 'current');
  assert.equal(cur.spray, undefined, '記録の無い選手に打球方向が出ている');
  assert.equal(cur.sprayFrom, undefined, '数えていないのに数え始めた日がある');
}

console.log(
  `online-player-spray-check OK（${games.length}試合・打球${rows}・打者${checked}人・引っ張り 平均${(all.pull * 100).toFixed(1)}% / C引っ張り型${(cPull.pull * 100).toFixed(1)}%（${cPull.n}球）/ C流し型の流し${(cOppo.oppo * 100).toFixed(1)}%・平均${(all.oppo * 100).toFixed(1)}%）`,
);
