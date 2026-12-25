// 一人用のトライアウトの候補の見方（`src/season/tryoutEval.js`）と、キャンプの「何を」の選択肢（`src/season/campTargets.js`）。
import assert from 'node:assert/strict';
import { groupOf, overallOf, promiseOf, sortCandidates, standingOf, talentOf } from '../../src/season/tryoutEval.js';
import { draftCall, draftWords } from '../../src/season/draftCall.js';
import { pitchTargets, subTargets } from '../../src/season/campTargets.js';
import { SUB_TRAINING_MENUS } from '../../src/season/campTraining.js';
import { generateScoutComment } from '../../src/game/scoutComment.js';

const fielder = (id, position, v, extra = {}) => ({ id, name: `選手${id}`, position, age: 20, batting: { meet: v, power: v, bats: 'right' }, physical: { speed: v, arm: v }, fielding: { defense: v }, ...extra });
const pitcher = (id, velocity, control) => ({ id, name: `投手${id}`, position: 'pitcher', age: 22, pitching: { velocity, control, stamina: 100, form: 'sidearm', secondAffinity: 'fork', arsenal: [{ type: 'straight', level: 50 }, { type: 'slider', level: 40 }, { type: 'curve', level: 100 }] } });

// うちで何番手か: 同じ組だけに混ぜ、同じ選手を二重に数えない
const squad = [fielder('a', 'first', 60), fielder('b', 'short', 40), fielder('c', 'left', 90), pitcher('d', 150, 80)];
const second = fielder('x', 'third', 50);
assert.deepEqual([standingOf(second, squad).rank, standingOf(second, squad).of], [2, 3], '内野手3人の2番手にならない');
assert.equal(standingOf(second, [...squad, second]).of, 3, '自分を二重に数えている');
assert.equal(standingOf(pitcher('y', 120, 30), squad).rank, 2);
assert.deepEqual([standingOf(fielder('z', 'catcher', 50), squad).rank, standingOf(fielder('z', 'catcher', 50), squad).of], [1, 1]);
assert.equal(groupOf('second'), 'infielder');
assert.equal(overallOf(second), 50);
assert.deepEqual(sortCandidates(squad.slice(0, 3), 'meet', 'desc').map((p) => p.id), ['c', 'a', 'b']);
assert.deepEqual(sortCandidates(squad.slice(0, 3), 'meet', 'asc').map((p) => p.id), ['b', 'a', 'c']);

// 投手と野手が混ざった一覧: 投手の能力で並べたら、向きによらず野手は後ろ（逆も同じ）
const mixed = [...squad, pitcher('e', 120, 30)];
assert.deepEqual(sortCandidates(mixed, 'velocity', 'desc').map((p) => p.id).slice(0, 2), ['d', 'e']);
assert.deepEqual(sortCandidates(mixed, 'velocity', 'asc').map((p) => p.id).slice(0, 2), ['e', 'd']);
assert.deepEqual(sortCandidates(mixed, 'meet', 'asc').map((p) => p.id).slice(0, 3), ['b', 'a', 'c']);
assert.equal(sortCandidates(mixed, 'mental', 'desc').length, mixed.length);
assert.deepEqual(sortCandidates([fielder('x', 'third', 50), fielder('w', 'third', 70)], 'rank', 'asc', squad).map((p) => p.id), ['w', 'x'], '「うちで何番手か」の順にならない');
// ドラフト会議の読み上げ
assert.equal(draftCall('ドラフト1位'), '第一巡選択希望選手');
assert.equal(draftCall('ドラフト10位'), '第十巡選択希望選手');
assert.equal(draftCall('育成12位'), '育成第十二巡選択希望選手');
assert.equal(draftCall('育成20位'), '育成第二十巡選択希望選手');
const said1 = (scene, round, info) => draftWords(scene, round, info).join('');
const chosen = { name: '佐藤 太郎', position: '投手', teamName: '東海大相模高' };
assert.equal(said1('call', 'ドラフト1位', { club: '読売', open: true, pick: chosen }), '第一巡選択希望選手、読売、佐藤太郎、投手、東海大相模高校。');
assert.equal(said1('call', 'ドラフト1位', { club: '読売', open: false, pick: chosen }), '第一巡選択希望選手、読売、', '札が開く前に名前を読んでいる');
assert.equal(said1('call', 'ドラフト6位', { club: '読売', open: true, pick: null }), '第六巡選択希望選手、読売、選択終了。');
assert.equal(said1('all', 'ドラフト6位', { count: 8, done: 2 }), '8球団の第六巡選択希望選手が、出そろいました。2球団が選択終了です。');
assert.equal(said1('all', '育成3巡目', { count: 0, done: 1 }), '1球団が選択終了です。');
assert.equal(said1('start', '育成1巡目', { toIku: true }), '全球団が選択終了となりました。続いて、育成選手の選択に移ります。');
const lots = [{ name: '佐藤 太郎', teams: 3, club: '読売' }, { name: '鈴木 次郎', teams: 2, club: '阪神' }];
assert.equal(said1('clash', 'ドラフト1位', { lots }), '佐藤太郎選手に3球団、鈴木次郎選手に2球団が競合しました。抽選を行います。');
assert.equal(said1('drawn', 'ドラフト1位', { lots }), '佐藤太郎選手は読売、鈴木次郎選手は阪神が、交渉権を獲得しました。');

// 伸びしろの札は、スカウトが言ったときだけ（言わないのに出すと、隠れた素質が漏れる）
assert.equal(promiseOf({ potentialHint: '', potentialLevel: 4 }), null, 'スカウトが言っていない伸びしろを出している');
let said = 0;
for (let i = 0; i < 300; i++) {
  const c = generateScoutComment({ ...fielder(i, 'left', 50), growthPotential: 0.5 + (i % 10) / 10, physical: { speed: 50, arm: 50, muscle: 20 + (i % 8) * 10, dexterity: 20 + (i % 7) * 11 } });
  assert.equal(Boolean(promiseOf(c)), Boolean(c.potentialHint), `伸びしろの札と言葉が合わない: ${c.potentialHint}`);
  assert.equal(Boolean(talentOf(c)), Boolean(c.talentHint));
  if (/線が細|不器用/.test(c.talentHint)) assert.equal(talentOf(c).key, 'weak', c.talentHint);
  else if (c.talentHint) assert.equal(talentOf(c).key, 'good', c.talentHint);
  if (promiseOf(c)) said++;
}
assert.ok(said > 30, '伸びしろの札が一度も出ていない');

// キャンプの対象: 今の形・100まで伸びた球・自分の守備位置は選ばせない
const p = pitcher('p', 140, 50);
assert.deepEqual(subTargets(p, 'breaking').options.map((o) => o.value), ['', 'slider']);
assert.ok(!subTargets(p, 'form_change').options.some((o) => o.value === 'sidearm'));
assert.equal(subTargets(p, 'form_change').store, 'form');
assert.equal(subTargets(second, 'form_change').store, 'stance');
assert.equal(subTargets(second, 'breaking'), null);
assert.ok(!subTargets(second, 'subposition').options.some((o) => o.value === 'third'));
assert.ok(!subTargets(second, 'switch_hit').options.some((o) => o.value === 'right'));
assert.match(pitchTargets(p, ['fork'])[0].label, /適性/);
for (const k of Object.keys(SUB_TRAINING_MENUS)) for (const who of [p, second]) subTargets(who, k)?.options.forEach((o) => assert.ok(o.label, `${k} の選択肢に名前が無い`));
console.log('solo-tryout-check: OK');
