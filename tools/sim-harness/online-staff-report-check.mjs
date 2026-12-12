// 編成会議（`server/staffReport.mjs`）の重さの決まり: 1日に調べる球団は `STAFF_REPORTS_PER_DAY` まで。
// 人の球団は試合数がほぼそろっているので、区切りと開幕日に全員の番が同じ日に来る。1球団で約3.6秒かかり、
// 人が8球団なら1日の進行に約30秒足されていた（関数の上限は300秒。監査 2026-12-02）。
// 3人のリーグで、開幕から1日目は2球団・次の日に残りの1球団が調べられ、本物の成績には何も残らないことを見る。
//   node tools/sim-harness/online-staff-report-check.mjs
import assert from 'node:assert/strict';
import { quiet } from './lib/quiet.mjs';
import { createLeague, defaultPhasePlan, submitPhase, advanceLeagueDay } from '../../server/leagueEngine.mjs';
import { touchPresence } from '../../server/social.mjs';
import { STAFF_REPORTS_PER_DAY, staffReportView } from '../../server/staffReport.mjs';
import { tacticTotals, tacticRows } from '../../src/online/tacticSeason.js';

let now = new Date('2026-10-28T00:00:00Z');
const league = quiet(() => createLeague({ members: [{ userId: 'a' }, { userId: 'b' }, { userId: 'c' }], now: now.toISOString() }));
const count = () => Object.keys(league.staffReports || {}).length;
const seen = [];
for (let day = 0; day < 400 && seen.length < 3; day++) {
  if (league.status === 'waiting') {
    for (const m of league.members)
      quiet(() => submitPhase(league, m.userId, { phaseId: league.phase.id, plan: defaultPhasePlan(league, m.teamName), ready: true }, now.toISOString()));
    day--;
    continue;
  }
  const before = count();
  now = new Date(now.getTime() + 4 * 3600000);
  for (const m of league.members) touchPresence(league, m.userId, now.toISOString());
  quiet(() => advanceLeagueDay(league, `staff:${day}`, now.toISOString()));
  const after = count();
  if (after > before || seen.length) seen.push(after - before);
}
assert.ok(seen.length >= 2, `編成会議が作られなかった（${JSON.stringify(seen)}）`);
assert.ok(seen.every((n) => n <= STAFF_REPORTS_PER_DAY), `1日に ${Math.max(...seen)} 球団を調べた（上限 ${STAFF_REPORTS_PER_DAY}）`);
assert.equal(seen[0], STAFF_REPORTS_PER_DAY, '最初の日に上限まで調べていない');
assert.equal(count(), 3, '次の日に残りの球団を調べていない');

// 今季の采配の成績（代打・継投。先方 Issue #30 の B）: 2回目の調べまで進めて、数と文を見る
for (let day = 0; day < 60 && Object.values(league.staffReports || {}).some((r) => r.round < 3); day++) {
  now = new Date(now.getTime() + 4 * 3600000);
  for (const m of league.members) touchPresence(league, m.userId, now.toISOString());
  quiet(() => advanceLeagueDay(league, `staff2:${day}`, now.toISOString()));
}
const season = league.records.seasons[league.season.year];
const names = league.season.settings.teamNames;
const t0 = Date.now();
const totals = tacticTotals(season, names);
const took = Date.now() - t0;
// 継投の失点は試合を記録するときに数えて置く（`box.relief`）。置いた数と、打席の記録から数え直した数が同じこと
//（置いていない古い試合はその場で数える。2026-12-11 毎晩チェック: 調べのたびに全試合を数え直していた）
const played = Object.values(season.games).filter((g) => g.plays);
assert.ok(played.length > 0 && played.every((g) => g.relief), '記録した試合に継投の失点（relief）が置かれていない');
assert.deepEqual(
  tacticTotals({ ...season, games: Object.fromEntries(Object.entries(season.games).map(([k, g]) => [k, { ...g, relief: undefined }])) }, names),
  totals,
  '置いた継投の失点と、打席の記録から数え直した数が違う',
);
// 継投の回数は、試合の記録の投手交代（`pitcherChanges`）と同じ。ただし打者に投げる前に同じ半回のうちに
// また代わった投手（代打が出た投手の代わりにいったん入り、すぐクローザーへ代わるなど）は、打席の記録に出ないので1回に数える
const changes = Object.fromEntries(names.map((n) => [n, [0, 0]]));
for (const g of Object.values(season.games)) {
  if (!g.plays) continue;
  const list = g.pitcherChanges || [];
  list.forEach((c, i) => {
    if (!(c.team in changes)) return;
    changes[c.team][0]++;
    const next = list.slice(i + 1).find((x) => x.team === c.team);
    if (next && next.inning === c.inning && next.isTop === c.isTop && next.out === c.in) changes[c.team][1]++;
  });
}
for (const n of names) {
  const [all, chained] = changes[n];
  assert.ok(totals[n].relief.n <= all && totals[n].relief.n >= all - chained, `${n} の継投の回数 ${totals[n].relief.n} が投手交代の記録（${all}、続けて代わった ${chained}）と合わない`);
}
assert.ok(names.some((n) => totals[n].pinch.pa > 0), '代打の打席が1つも数えられていない');
assert.ok(names.every((n) => totals[n].pinch.h <= totals[n].pinch.ab && totals[n].pinch.ab <= totals[n].pinch.pa));
const member = league.members[0].teamName;
const view = staffReportView(league, member);
assert.deepEqual(view.tactics.map((r) => r.key), ['pinch', 'relief'], '編成会議に代打・継投の行が無い');
assert.match(view.tactics[0].text, /^代打: (まだ代打の打数がありません。|\d+打席・\d+打数\d+安打で打率)/);
assert.match(view.tactics[1].text, /^継投: (まだ|\d+回。代えた回の、代えた後の失点は平均\d+\.\d\d点（CPU球団の平均 \d+\.\d\d点）。)/);
// 文の分かれ道（打数・回数が少ない／上／下／ぶれの中）
const rowsOf = (pinch, relief) => tacticRows({ pinch, relief }).map((r) => r.text);
assert.match(rowsOf({ pa: 5, ab: 4, h: 1, cpuAb: 400, cpuH: 100 }, { n: 3, runs: 1, sq: 1, cpuN: 300, cpuRuns: 150 })[0], /まだ打数が少なく/);
assert.match(rowsOf({ pa: 60, ab: 50, h: 25, cpuAb: 400, cpuH: 100 }, { n: 0, runs: 0, sq: 0, cpuN: 0, cpuRuns: 0 })[0], /平均より打っています/);
assert.match(rowsOf({ pa: 60, ab: 50, h: 2, cpuAb: 400, cpuH: 100 }, { n: 0, runs: 0, sq: 0, cpuN: 0, cpuRuns: 0 })[0], /平均より打てていません/);
assert.match(rowsOf({ pa: 60, ab: 50, h: 13, cpuAb: 400, cpuH: 100 }, { n: 40, runs: 4, sq: 4, cpuN: 300, cpuRuns: 150 })[1], /平均より抑えています/);
assert.match(rowsOf({ pa: 60, ab: 50, h: 13, cpuAb: 400, cpuH: 100 }, { n: 40, runs: 20, sq: 40, cpuN: 300, cpuRuns: 150 })[1], /ぶれ（±0\.\d\d点）の中/);
// 失点が全部0でも幅は0にならない（CPU の平均を分散の下限に）
assert.match(rowsOf({ pa: 60, ab: 50, h: 13, cpuAb: 400, cpuH: 100 }, { n: 12, runs: 0, sq: 0, cpuN: 300, cpuRuns: 150 })[1], /平均より抑えています/);
assert.match(rowsOf({ pa: 12, ab: 12, h: 0, cpuAb: 400, cpuH: 0 }, { n: 0, runs: 0, sq: 0, cpuN: 0, cpuRuns: 0 })[0], /平均と同じです/);
assert.deepEqual(tacticRows(null), []);
console.log(`online-staff-report-check PASS（1日に${STAFF_REPORTS_PER_DAY}球団まで・残りは次の日・采配の成績 ${Object.keys(season.games).length}試合を ${took}ms）`);
