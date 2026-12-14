// 打者の型（生まれつきの個性。`src/game/batterType.js`）の検査。
// ⚠ いしだ 2026-12-07「打者タイプは能力によって変わらない。その人の個性とします」「Aが10％、B～Dは30％ずつ」。
//   node tools/sim-harness/batter-type-check.mjs
import assert from 'node:assert/strict';
import { getBatterType, assignBatterType, freezeBatterType, batterTypeByAbility, BATTER_TYPE_SHARE, typeTraitsAt, cSideOf, pinCSide } from '../../src/game/batterType.js';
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

// 4. 型ごとの長所と短所（いしだ 2026-12-08「それぞれ一長一短」）。場面で効く向きを確かめる
{
  const at = (type, s) => typeTraitsAt({ type, ...s });
  // A型: いつも早打ちで長打が少ない。高めの直球に強く、低めの変化球に泳ぐ
  assert.ok(at('A', {}).swing > 1 && at('A', {}).power < 0);
  assert.ok(at('A', { row: 0, isBreaking: false }).meet > at('A', { row: 2 }).meet, 'A型が高めの直球に強くない');
  assert.ok(at('A', { row: 4, isBreaking: true }).level < 0, 'A型が低めの変化球に泳がない');
  // B型: 低めのボール球を追わない・低めいっぱいの球に手が出ない
  assert.ok(at('B', { row: 4, inZone: false }).swing < 1, 'B型が低めのボール球を追っている');
  assert.ok(at('B', { row: 3, inZone: true }).swing < 1, 'B型が低めいっぱいに手を出している');
  assert.equal(at('B', { row: 2, inZone: true }).swing, 1);
  // C型: 長打が多く打率が低い。低めをすくい上げ、高めの直球は打ち上げる
  assert.ok(at('C', {}).power > 0 && at('C', {}).meet < 0);
  assert.ok(at('C', { row: 4 }).angle > 0, 'C型が低めをすくい上げない');
  assert.ok(at('C', { row: 0, isBreaking: false }).angle > 0, 'C型が高めの直球を打ち上げない');
  // D型: ヤマが当たれば長打、外せば凡退。高めの抜け球を逃さない
  assert.ok(at('D', { guessed: true, guessRight: true }).power > 0);
  assert.ok(at('D', { guessed: true, guessRight: false }).meet < 0);
  assert.equal(at('D', { guessed: false }).meet, 0, 'D型のヤマの効きが、張らない球にも出ている');
  assert.ok(at('D', { row: 0, isBreaking: true }).power > 0, 'D型が抜け球を逃している');
  // C型の打ち分けの癖は選手ごとに決まっていて、引っ張りが7割ほど
  let pull = 0;
  for (let i = 0; i < 2000; i++) if (cSideOf({ id: i, name: `選手${i}` }) === 1) pull++;
  assert.ok(pull / 2000 > 0.65 && pull / 2000 < 0.75, `C型の引っ張りの割合 ${(pull / 20).toFixed(1)}%`);
  assert.equal(cSideOf({ id: 5, name: 'x' }), cSideOf({ id: 5, name: 'x' }));
}

// 5. C型の癖は選手が覚える。id を振り直しても変わらない（監査26。前は id と名前から毎回求めていて、振り直すと引き直された）
{
  // 生まれたときは覚えさせない（世界を作るときの id の付け直しで、固定の種の結果が変わる。`cSideOf` の注）
  let rerolled = 0;
  for (let i = 0; i < 200; i++) {
    const p = { id: 70000 + i, name: `打者${i}`, batting: { meet: 40, power: 40, eye: 40 } };
    assignBatterType(p);
    assert.equal(p.batting.cSide, undefined, '生まれたときに癖を書いた');
    // id を振り直す前に覚えさせれば、振り直しても変わらない（一人用のトレード）
    const before = cSideOf(p);
    assert.equal(pinCSide(p), true);
    assert.equal(p.batting.cSide, before, '覚えた癖が、名前と id から決まる値と違う');
    p.id += 500000;
    assert.equal(cSideOf(p), before, 'id を振り直したら癖が変わった');
    if (cSideOf({ id: p.id, name: p.name }) !== before) rerolled++;
  }
  // 覚えていなければ引き直されていた選手が居る（この検査が意味を持つこと）
  assert.ok(rerolled > 40, `覚えていなければ癖が変わっていた選手が少なすぎる（${rerolled}人）`);
  // 前からいる選手（癖を覚えていない）は今までどおり。振り直す前に覚えさせれば残る
  const old = { id: 9, name: '前からの選手', batting: { meet: 40, power: 60, eye: 40, batterType: 'C' } };
  const side = cSideOf(old);
  assert.equal(old.batting.cSide, undefined, '読むだけで癖を書いた');
  assert.equal(pinCSide(old), true);
  assert.equal(pinCSide(old), false);
  old.id = 123456;
  assert.equal(cSideOf(old), side);
  // 変な値は読まない
  assert.equal(cSideOf({ id: 5, name: 'x', batting: { cSide: 0 } }), cSideOf({ id: 5, name: 'x' }));
}

console.log('batter-type-check PASS（長所と短所の向き・C型の打ち分けの癖（id を振り直しても変わらない）・生まれる割合 A1割・B〜D3割・同じ選手は同じ型・能力が伸びても変わらない・前からいる選手は能力の型で固定・オンライン版27と一人用2.19.0）');
