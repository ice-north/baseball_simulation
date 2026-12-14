// プールが尽きたときだけ動く選手の作り方（大学の新入生・独立の新人）の検査。
// ⚠ どちらも別の作り方を持っていて、名前が NaN・直球の無い持ち球・存在しないフォーム名になり、
//    打者の型と重い球も付かなかった（監査26）。ふだんは通らない道なので、ここで直に呼んで確かめる。
//   node tools/sim-harness/fallback-player-check.mjs
import assert from 'node:assert/strict';
import { withSeededRandom } from '../../src/game/rng.js';
import { generateFreshmanPlayer, generateIndependentNewcomer } from '../../src/season/rosterProgression.js';
import { HEAVY_BALL_SPIN_MAX } from '../../src/game/heavyBall.js';

const FORMS = ['overhand', 'threeQuarter', 'sidearm', 'submarine'];
const HANDS = ['left', 'right'];

function assertPlayer(p, label) {
  assert.equal(typeof p.name, 'string', `${label}: 名前が文字列でない（${p.name}）`);
  assert.ok(p.name.trim().length >= 2 && !/NaN|undefined/.test(p.name), `${label}: 名前が変（${p.name}）`);
  assert.ok(['A', 'B', 'C', 'D'].includes(p.batting?.batterType), `${label}: 打者の型が無い`);
  for (const [group, keys] of Object.entries({
    batting: ['meet', 'power', 'eye', 'steal', 'bunt'],
    physical: ['speed', 'arm', 'bodyStamina', 'recovery'],
    fielding: ['defense'],
    pitching: ['velocity', 'control', 'stamina', 'spinRate'],
  })) {
    for (const k of keys) assert.ok(Number.isFinite(p[group]?.[k]), `${label}: ${group}.${k} が数でない（${p[group]?.[k]}）`);
  }
  assert.ok(Number.isFinite(p.age) && Number.isFinite(p.growthPotential), `${label}: 年齢・伸びしろが数でない`);
  assert.ok(HANDS.includes(p.physical.throws), `${label}: 投げる手が physical に無い`);
  assert.ok([...HANDS, 'switch'].includes(p.batting.bats), `${label}: 打つ手が batting に無い（${p.batting.bats}）`);
  assert.ok(FORMS.includes(p.pitching.form), `${label}: 投げ方の名前が無い（${p.pitching.form}）`);
  assert.ok(Array.isArray(p.pitching.arsenal) && p.pitching.arsenal.some((a) => a.type === 'straight'), `${label}: 持ち球に直球が無い`);
  assert.ok(p.positionFitness && Number.isFinite(p.positionFitness[p.position]), `${label}: 本職の守備適性が無い`);
  // 重い球の印は、回転が線以下で生まれた投手に付く
  if (p.position === 'pitcher' && p.pitching.spinRate <= HEAVY_BALL_SPIN_MAX) assert.equal(p.pitching.heavyBall, true, `${label}: 重い球の印が無い`);
}

withSeededRandom(2026, () => {
  const N = 400;
  let heavy = 0;
  const types = new Set();
  for (let i = 0; i < N; i++) {
    const f = generateFreshmanPlayer(900000 + i);
    assertPlayer(f, `大学の新入生${i}`);
    assert.equal(f.age, 19, '大学の新入生は19歳');
    const rank = 'SABCD'[i % 5];
    const n = generateIndependentNewcomer(910000 + i, rank);
    assertPlayer(n, `独立の新人${i}`);
    assert.ok(n.age >= 18 && n.age <= 22, `独立の新人の年齢 ${n.age}`);
    assert.ok(Array.isArray(n.careerHistory), '独立の新人に経歴が無い');
    for (const p of [f, n]) { types.add(p.batting.batterType); if (p.pitching.heavyBall) heavy++; }
  }
  assert.equal(types.size, 4, `打者の型が4つ出ない（${[...types].join('')}）`);
  assert.ok(heavy > 0, '重い球の投手が1人も生まれない');
  console.log(`fallback-player-check PASS（大学の新入生・独立の新人 各${N}人: 名前・打者の型・能力が数・利き手と持ち球の形・重い球 ${heavy}人）`);
});
