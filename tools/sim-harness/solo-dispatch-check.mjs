// 派遣（一人用のキャンプ）の結果が、ゲームが読む場所へ書かれるか。
// 2026-12-25 まで、大学への派遣は精神・プロ意識・盗塁を誰も読まない場所へ足し、表に無い球種を覚えさせていた
import './lib/bootstrap.mjs';
import assert from 'node:assert/strict';
import { SRC } from './lib/bootstrap.mjs';
const { resolveDispatchTraining } = await import(SRC + '/season/dispatchSystem.js');
const { PITCH_TYPES } = await import(SRC + '/season/campTraining.js');
const { normalizePlayer } = await import(SRC + '/game/saveMigration.js');

const base = (position) => ({
  id: 1, name: '検査', age: 20, position, dispatchedThisCamp: 'university', dispatchOutcome: 'success',
  batting: { meet: 40, power: 40, eye: 40, steal: 40 }, physical: { speed: 40, arm: 60, bodyStamina: 50, recovery: 50 },
  fielding: { defense: 40 }, personality: { mental: 40, discipline: 40 }, positionFitness: {},
  ...(position === 'pitcher' ? { pitching: { velocity: 130, control: 40, stamina: 80, arsenal: [{ id: 1, type: 'straight', level: 50 }] } } : {}),
});
let learned = 0;
for (let i = 0; i < 400; i++) {
  for (const position of ['pitcher', 'short']) {
    const p = base(position);
    const { growthReport } = resolveDispatchTraining(p);
    assert.ok(p.personality.mental > 40 && p.personality.discipline > 40, '精神・プロ意識が伸びていない');
    assert.equal(growthReport.find((r) => r.statName === 'プロ意識').after, p.personality.discipline, '結果の表と本人の値が違う');
    if (position === 'short') assert.ok(p.batting.steal > 40 && p.fielding.steal === undefined, '盗塁が伸びていない');
    for (const ball of p.pitching?.arsenal || []) {
      if (ball.type === 'straight') continue;
      learned += 1;
      assert.ok(PITCH_TYPES.includes(ball.type), `表に無い球種を覚えた: ${ball.type}`);
    }
  }
}
assert.ok(learned > 20, '新しい球種を一度も覚えていない');
// 前に覚えてしまった球種は、読み込むときに近い球種へ寄せる（同じ球種が2つにならない）
const old = base('pitcher');
old.pitching.arsenal.push({ type: 'shoot', level: 40 }, { type: 'shuuto', level: 20 }, { type: 'palmball', level: 30 });
assert.deepEqual((normalizePlayer(old) ?? old).pitching.arsenal.map((b) => b.type), ['straight', 'shoot', 'palm']);
console.log('solo-dispatch-check PASS');
