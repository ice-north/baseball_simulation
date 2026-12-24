// 一人用のキャンプの「まとめて決める」（src/season/campBulk.js）。
// 1. ある組に当てた方針・同じ練習が、ほかの組の選手を1人も動かさない（投手を組んだ後に野手をまとめて変えても投手が残る）
// 2. タブを移した投手は、移した先の組に入る
// 3. 次のクールで引き直すのは方針に任せた選手だけ。同じ練習を当てた選手・個別に替えた選手は残る
// 4. まとめて当てられる練習が実際にあり、組に合わないもの（野手に投げ込み）が無い
import assert from 'node:assert/strict';
import {
  CAMP_GROUP_KEYS, applyCampMenu, applyCampPolicy, bulkMainMenus, bulkSubMenus, campPolicyOf, changedInGroup,
  groupPlanLabel, groupPlanText, initialCampPlan, refreshCampPlan,
} from '../../src/season/campBulk.js';
import { SUB_TRAINING_MENUS, TRAINING_MENUS } from '../../src/season/campTraining.js';
import { DIRECTIONS, PHASES, resolveTraining } from '../../src/season/trainingPolicy.js';

const make = (id, position, n) => ({
  id, position, age: 20,
  batting: { meet: 30 + n * 7, power: 60 - n * 5, eye: 40 + n, bunt: 30 }, physical: { speed: 35 + n * 6, arm: 70 - n * 4, bodyStamina: 50, recovery: 50, muscle: 50 },
  fielding: { defense: 45 + n * 3 }, catching: { lead: 40 },
  pitching: position === 'pitcher' ? { velocity: 135 + n, control: 30 + n * 9, stamina: 60, spinRate: 50, arsenal: [{ type: 'slider', level: 30 }] } : undefined,
});
const pitchers = [0, 1, 2, 3].map(n => make(`p${n}`, 'pitcher', n));
const catchers = [0, 1].map(n => make(`c${n}`, 'catcher', n));
const infield = ['first', 'second', 'third', 'short'].map((pos, n) => make(`i${n}`, pos, n));
const outfield = ['left', 'center', 'right'].map((pos, n) => make(`o${n}`, pos, n));
const groups = { pitcher: pitchers, catcher: catchers, infield, outfield };
const all = Object.values(groups).flat();
const others = (key) => all.filter(p => !groups[key].includes(p));
const pick = (plan, list) => list.map(p => [p.id, plan.main[p.id], plan.sub[p.id], plan.byPolicy.main[p.id], plan.byPolicy.sub[p.id], plan.policies[p.id]]);

const first = initialCampPlan(all);
for (const key of CAMP_GROUP_KEYS) assert.equal(changedInGroup(first, groups[key], key), 0, `${key}: 始めの印と練習が違う`);

// 1. 投手を1人ずつまで組んでから、野手の3組へ順にすべての方針・練習を当てる
let base = applyCampPolicy(first, pitchers, ['pitcher'], 'sharpen', 'skill');
base = applyCampMenu(base, pitchers, 'pitcher', 'sub', 'breaking');
base = { ...base, main: { ...base.main, p1: 'newpitch' } };
for (const key of CAMP_GROUP_KEYS) {
  const kept = pick(base, others(key));
  const check = (plan, what) => {
    assert.deepEqual(pick(plan, others(key)), kept, `${key} の${what}が、ほかの組の選手を動かした`);
    for (const k of CAMP_GROUP_KEYS) if (k !== key) assert.deepEqual(plan.groups[k], base.groups[k], `${key} の${what}で ${k} の印が変わった`);
    assert.ok(groupPlanLabel(plan, key) && !/undefined/.test(groupPlanText(plan, key)), `${key} の${what}の言葉`);
  };
  for (const dir of [...Object.keys(DIRECTIONS), 'wish']) for (const phase of Object.keys(PHASES)) {
    const plan = applyCampPolicy(base, groups[key], [key], dir, phase);
    check(plan, `方針 ${dir}・${phase}`);
    assert.equal(changedInGroup(plan, groups[key], key), 0);
    for (const p of groups[key]) {
      const e = campPolicyOf(plan, p);
      assert.deepEqual({ main: plan.main[p.id], sub: plan.sub[p.id] }, (({ main, sub }) => ({ main, sub }))(resolveTraining(p, e.direction, e.phase)));
    }
  }
  // 4.
  for (const [kind, keys, menus] of [['main', bulkMainMenus(key), TRAINING_MENUS], ['sub', bulkSubMenus(key), SUB_TRAINING_MENUS]]) for (const menu of keys) {
    assert.ok(menus[menu], `${menu} という練習が無い`);
    if (kind === 'main') assert.notEqual(menus[menu].category, key === 'pitcher' ? 'batting' : 'pitching', `${key} に合わない練習 ${menu}`);
    const plan = applyCampMenu(base, groups[key], key, kind, menu);
    check(plan, `練習 ${menu}`);
    assert.ok(groups[key].every(p => plan[kind][p.id] === menu));
  }
}
assert.equal(base.main.p1, 'newpitch', '当てる前の割り当てを書き換えた');
assert.equal(changedInGroup(base, pitchers, 'pitcher'), 1, '選手ごとに替えた人数');

// 2.
const moved = applyCampMenu(base, [...infield, pitchers[3]], 'infield', 'main', 'fielding');
assert.equal(moved.main.p3, 'fielding');
assert.equal(moved.main.p1, 'newpitch');

// 3. 能力が入れ替わった後
let plan = applyCampPolicy(first, all, CAMP_GROUP_KEYS, 'sharpen', 'skill');
plan = applyCampMenu(plan, outfield, 'outfield', 'main', plan.main.o0); // 方針と同じ練習を選んでも、選んだものとして残る
plan = { ...plan, main: { ...plan.main, i0: 'intensive_eye' } };
const grown = all.map((p, n) => (p.position === 'pitcher' ? { ...p, pitching: { ...p.pitching, control: 90 - p.pitching.control, velocity: 270 - p.pitching.velocity } }
  : { ...p, batting: { ...p.batting, meet: 95 - p.batting.meet, eye: 20 + n }, physical: { ...p.physical, speed: 95 - p.physical.speed }, fielding: { defense: 90 - p.fielding.defense } }));
const next = refreshCampPlan(plan, grown);
assert.equal(next.main.i0, 'intensive_eye');
for (const p of outfield) assert.equal(next.main[p.id], plan.main[p.id], '同じ練習を当てた選手が、次のクールで方針に戻った');
for (const p of grown.filter(q => !q.id.startsWith('o') && q.id !== 'i0')) assert.equal(next.main[p.id], resolveTraining(p, 'sharpen', 'skill').main);
assert.ok(grown.some(p => next.main[p.id] !== plan.main[p.id]), '引き直しで変わる選手がいない（検査になっていない）');

console.log('solo-camp-bulk-check PASS');
