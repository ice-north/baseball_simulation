// 打者の型（生まれつきの個性。`src/game/batterType.js`）の検査。
// ⚠ いしだ 2026-12-07「打者タイプは能力によって変わらない。その人の個性とします」「Aが10％、B～Dは30％ずつ」。
//   node tools/sim-harness/batter-type-check.mjs
import assert from 'node:assert/strict';
import { getBatterType, assignBatterType, freezeBatterType, batterTypeByAbility, BATTER_TYPE_SHARE } from '../../src/game/batterType.js';
import { createCandidatePlayer } from '../../src/season/playerFactory.js';
import { MIGRATIONS } from '../../src/online/leagueMigration.js';
import { ONLINE_SCHEMA } from '../../src/online/shared.js';
import { migrateSaveData } from '../../src/game/saveMigration.js';

// 1. 生まれる選手の割合は A1割・B〜D3割ずつ（くじは名前と id から。Math.random を引かない）
{
  const counts = { A: 0, B: 0, C: 0, D: 0 };
  const N = 4000;
  for (let i = 0; i < N; i++) {
    const p = createCandidatePlayer({ id: 50000 + i, position: i % 3 ? 'short' : 'pitcher' });
    assert.ok(['A', 'B', 'C', 'D'].includes(p.batting.batterType), '生まれた選手に型が無い');
    counts[p.batting.batterType]++;
  }
  for (const [t, share] of Object.entries(BATTER_TYPE_SHARE))
    assert.ok(Math.abs(counts[t] / N - share) < 0.03, `${t}型の割合 ${(counts[t] / N * 100).toFixed(1)}%（${share * 100}%のはず）`);
  console.log(`  生まれた${N}人: ${Object.entries(counts).map(([t, n]) => `${t} ${(n / N * 100).toFixed(1)}%`).join(' ')}`);
  // 同じ選手なら同じ型（くじは名前と id）
  const a = { id: 7, name: '山田 太郎', batting: { meet: 40, power: 40, eye: 40 } };
  const b = { id: 7, name: '山田 太郎', batting: { meet: 90, power: 10, eye: 10 } };
  assignBatterType(a); assignBatterType(b);
  assert.equal(a.batting.batterType, b.batting.batterType, '同じ選手の型が能力で変わった');
}

// 2. 能力が伸びても型は変わらない
{
  const p = { id: 1, name: 'x', batting: { meet: 30, power: 30, eye: 30, batterType: 'B' } };
  assert.equal(getBatterType(p), 'B');
  p.batting.meet = 95;
  assert.equal(getBatterType(p), 'B', 'ミートが伸びたら型が変わった');
  // 型を持たない選手（一人用の作り付けの選手など）は前の決め方
  const old = { batting: { meet: 70, power: 40, eye: 40 } };
  assert.equal(getBatterType(old), 'A');
  assert.equal(getBatterType({ batting: { meet: 40, power: 60, eye: 40 } }), 'C');
}

// 3. 前からいる選手は、いまの能力で決まる型で固定する（オンライン版26→27・一人用 2.19.0）
{
  assert.ok(ONLINE_SCHEMA >= 27);
  const step = MIGRATIONS.find((s) => s.from === 26 && s.to === 27);
  assert.ok(step, '版26→27の段が無い');
  const fielder = (meet, power, eye) => ({ position: 'short', batting: { meet, power, eye } });
  const league = {
    game: {
      teams: { A: { players: [fielder(70, 40, 40), fielder(40, 60, 40), { ...fielder(40, 40, 40), batting: { meet: 40, power: 40, eye: 40, batterType: 'A' } }] } },
      released: [fielder(40, 40, 60)],
      pools: { highSchool: { players: [fielder(30, 50, 30)] } },
    },
    packs: [{ players: [fielder(50, 50, 50)] }],
  };
  step.apply(league);
  step.apply(league);
  assert.deepEqual(league.game.teams.A.players.map((p) => p.batting.batterType), ['A', 'C', 'A'], '固定の型が違う（持っている型を書き換えた？）');
  assert.equal(league.game.released[0].batting.batterType, 'B');
  assert.equal(league.game.pools.highSchool.players[0].batting.batterType, 'C');
  assert.equal(league.packs[0].players[0].batting.batterType, 'D');
  const p = fielder(70, 40, 40);
  assert.equal(freezeBatterType(p), true);
  p.batting.meet = 10;
  assert.equal(getBatterType(p), 'A', '固定した後に能力で変わった');
  assert.equal(batterTypeByAbility(p), 'B'); // 能力だけで見ると B（選球眼の方が勝る）

  const save = { version: '2.18.1', teamsData: { A: { players: [fielder(70, 40, 40), fielder(40, 40, 60)] } } };
  const { data, applied } = migrateSaveData(save);
  assert.ok(applied.includes('2.19.0'), '一人用の移行 2.19.0 が当たらない');
  assert.deepEqual(data.teamsData.A.players.map((x) => x.batting.batterType), ['A', 'B']);
}

console.log('batter-type-check PASS（生まれる割合 A1割・B〜D3割・同じ選手は同じ型・能力が伸びても変わらない・前からいる選手は能力の型で固定・オンライン版27と一人用2.19.0）');
