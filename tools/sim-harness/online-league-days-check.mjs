// 検査でリーグを日ごとに進める道具（`lib/leagueDays.mjs` の `runLeagueDays`）の検査。
// ⚠ 手続き待ちのまま標準案を出しても何も変わらないと、日を進めない枝を永久に回って検査が固まっていた（監査26。
//    参加者が居ないリーグなど）。固まらずに、何の手続きで止まったかを言って落ちること。
//   node tools/sim-harness/online-league-days-check.mjs
import assert from 'node:assert/strict';
import { runLeagueDays } from './lib/leagueDays.mjs';

// 参加者が居ないまま手続き待ち: 標準案を出す人が居ないので進まない
const league = {
  status: 'waiting',
  members: [],
  phase: { id: 'draft:1', kind: 'draft', submissions: {} },
  season: { year: 1, results: [] },
};
assert.throws(
  () => runLeagueDays(league, { now: '2026-04-01T00:00:00Z', key: 'stuck', maxDays: 3 }),
  /draft:1.*進まない/,
  '手続きが進まないのに止まらない',
);
// 止める条件が先に真なら、手続き待ちでも何もせずに返る（番人が先に落ちない）
const out = runLeagueDays(league, { now: '2026-04-01T00:00:00Z', key: 'stuck', maxDays: 3, stopFirst: true, stop: () => true });
assert.equal(out.days, 0);

console.log('online-league-days-check PASS（手続きが進まないときは固まらずに落ちる）');
