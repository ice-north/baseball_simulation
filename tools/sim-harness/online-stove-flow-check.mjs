// ストーブリーグ（契約更改とトライアウトを1つの手続きに。土 0:00〜24:00。`server/engine/stove.mjs`）の流れ。
//
// ⚠ いしだ 2026-12-12: 契約更改 12時間・トライアウト 9時間が忙しなく、昼から仕事の人がトライアウトを逃した。
// 見ること:
//   - 開くと CPU 球団の契約更改はその場で済み、人の球団は契約更改の段から始まる（画面には `…:contract`）
//   - 契約更改を確定する前にトライアウトへ出せない・確定は1回きり
//   - 確定すると解雇した選手がくじで受験者に加わる（「新」の札 `added`）。自分で解雇した選手は取り直せない
//   - リストは締め切りまで何度でも出し直せ、全員が出し終えても締め切りまで閉じない
//   - ストーブリーグの間はトレードできない
//   - 締め切りで、確定していない人は下書き（無ければ標準案）で契約更改をしてからトライアウトを行う
//   - 締め切りは土曜 24:00（JST）
import assert from 'node:assert/strict';
import './lib/bootstrap.mjs';
import {
  createLeague,
  loadLeagueWorld,
  openPhase,
  submitPhase,
  defaultPhasePlan,
  resolvePhaseNow,
  openTrade,
} from '../../server/leagueEngine.mjs';
import { captureWorld } from '../../server/worldSnapshot.mjs';
import { projectLeague } from '../../server/projection.mjs';
import { TEAMS_DATA } from '../../src/teams-data.js';
import {
  stoveStepKind,
  stoveContractId,
  ownReleaseOf,
  phaseDeadlineAt,
  jstWeekday,
} from '../../src/online/shared.js';
import { submitDefaults } from './lib/leagueDays.mjs';
import { quiet } from './lib/quiet.mjs';

const now = '2026-11-07T00:00:00.000Z'; // 土曜 9:00（JST）
const league = quiet(() => createLeague({ members: [{ userId: 'a' }, { userId: 'b' }], now }));
// 開幕前の手続き（セット選び・キャンプ）を済ませる
for (let guard = 0; league.phase && guard < 10; guard++) quiet(() => submitDefaults(league, now));
assert.equal(league.phase, null, '前提: 開幕前の手続きが済んでいない');

const [a, b] = league.members;
quiet(() => {
  loadLeagueWorld(league);
  openPhase(league, 'tryout', now, { stove: true });
  league.game = captureWorld();
});
const phase = league.phase;
assert.ok(phase?.stove && phase.kind === 'tryout', 'ストーブリーグが開かない');

// 締め切りは土曜の24:00（JST）＝日曜の0:00
assert.equal(jstWeekday(phase.deadline), 0, `締め切りが日曜0時でない: ${phase.deadline}`);
assert.equal(new Date(phase.deadline).getUTCHours(), 15, `締め切りが0時でない: ${phase.deadline}`);
assert.equal(phase.deadline, phaseDeadlineAt('tryout', now));

// CPU 球団の契約更改はその場で済み、人の球団は契約更改の段
const cpus = league.season.settings.teamNames.filter((n) => !league.members.some((m) => m.teamName === n));
assert.ok(cpus.every((n) => phase.contracts[n]), 'CPU 球団の契約更改が開いた時に済んでいない');
for (const m of league.members) {
  assert.equal(stoveStepKind(phase, m.teamName), 'contract', '人の球団が契約更改の段から始まらない');
  const view = projectLeague({ league, sessions: {}, receipts: {} }, m.userId, null, 'admin');
  assert.equal(view.phase.kind, 'contract', '画面に契約更改として見えない');
  assert.equal(view.phase.id, stoveContractId(phase), '画面の手続きの id が契約更改の段でない');
  assert.equal(view.phase.oneShot, true, '契約更改の段に「取り消せない」の印が無い');
  assert.equal(view.phase.candidates, undefined, '契約更改の段で受験者を見せた');
}

// ストーブリーグの間はトレードできない
const cpuTeam = TEAMS_DATA[cpus[0]];
assert.throws(
  () =>
    openTrade(league, a.userId, { to: cpus[0], offer: [TEAMS_DATA[a.teamName].players[0].id], want: [cpuTeam.players[0].id] }, now),
  /ストーブリーグの間はトレードできません/,
);

// 契約更改を確定する前にトライアウトへ出せない
assert.throws(
  () => submitPhase(league, a.userId, { phaseId: phase.id, plan: { rankedIds: [], count: 0 }, ready: true }, now),
  /先に契約更改を確定してください/,
);

// 下書き（ready: false）は控えるだけ（契約更改は済まない）
const draftA = defaultPhasePlan(league, a.teamName);
assert.ok(draftA.releaseIds?.length, '前提: 標準案で解雇する選手が居ない');
quiet(() => submitPhase(league, a.userId, { phaseId: stoveContractId(phase), plan: draftA, ready: false }, now));
assert.equal(stoveStepKind(league.phase, a.teamName), 'contract', '下書きで契約更改が済んだ');

// 確定（その場で済む）
const before = league.phase.candidates.length;
const releasedIds = [...draftA.releaseIds];
quiet(() => submitPhase(league, a.userId, { phaseId: stoveContractId(phase), plan: draftA, ready: true }, now));
assert.equal(stoveStepKind(league.phase, a.teamName), 'tryout', '確定したのにトライアウトの段にならない');
assert.ok(
  TEAMS_DATA[a.teamName].players.every((p) => !releasedIds.includes(p.id)),
  '確定した解雇が名簿に反映されていない',
);
// 確定は1回きり
assert.throws(
  () => submitPhase(league, a.userId, { phaseId: stoveContractId(phase), plan: draftA, ready: true }, now),
  /このイベントは終了しています/,
);
// 加わった受験者には「新」の印（くじなので0人のこともある。加わった人は必ず印付き）
const added = league.phase.candidates.slice(before);
assert.ok(added.every((c) => league.phase.added?.[c.id]), '途中で加わった受験者に印が無い');
assert.ok(added.every((c) => releasedIds.includes(c.id)), '確定した解雇以外の選手が加わった');

// 自分で解雇した選手は取り直せない（画面に出さず、出しても弾く）
const viewA = projectLeague({ league, sessions: {}, receipts: {} }, a.userId, null, 'admin');
assert.equal(viewA.phase.kind, 'tryout');
assert.ok(
  viewA.phase.candidates.every((c) => !releasedIds.includes(c.id)),
  '自分で解雇した選手が自分の受験者に出た',
);
const own = league.phase.candidates.find((c) => ownReleaseOf(c, a.teamName, league.season.year));
if (own)
  assert.throws(
    () => submitPhase(league, a.userId, { phaseId: phase.id, plan: { rankedIds: [own.id], count: 1 }, ready: true }, now),
    /希望順位に無効/,
  );

// リストは何度でも出し直せ、全員が出しても締め切りまで閉じない
const listA = defaultPhasePlan(league, a.teamName);
quiet(() => submitPhase(league, a.userId, { phaseId: phase.id, plan: listA, ready: true }, now));
const shorter = { rankedIds: listA.rankedIds.slice(0, 1), count: Math.min(1, listA.count) };
quiet(() => submitPhase(league, a.userId, { phaseId: phase.id, plan: shorter, ready: true }, now));
assert.deepEqual(league.phase.submissions[a.userId].plan.rankedIds, shorter.rankedIds, '出し直したリストが残っていない');
quiet(() => {
  submitPhase(league, b.userId, { phaseId: stoveContractId(phase), plan: defaultPhasePlan(league, b.teamName), ready: true }, now);
  submitPhase(league, b.userId, { phaseId: league.phase.id, plan: defaultPhasePlan(league, b.teamName), ready: true }, now);
});
assert.ok(league.phase?.stove, '全員が出し終えたら締め切りの前に閉じた');

// 締め切り（いま締め切る）でトライアウトを行う。自分で解雇した選手は取らない
const rosterBefore = TEAMS_DATA[a.teamName].players.length;
quiet(() => resolvePhaseNow(league, now));
assert.equal(league.phase, null, '締め切りでストーブリーグが閉じない');
assert.equal(league.season._stoveDone, true, '済んだ印が無い（11/10 にトライアウトが開いてしまう）');
assert.ok(TEAMS_DATA[a.teamName].players.length >= rosterBefore, 'トライアウトで入っていない');
for (const name of league.season.settings.teamNames)
  assert.ok(
    TEAMS_DATA[name].players.every((p) => !(p.previousTeam === name && p.releasedYear === league.season.year && p.isReleasedCandidate)),
    `${name} が自分で解雇した選手を取り直した`,
  );

// 締め切りまで確定しなかった人は、下書き（無ければ標準案）で契約更改をしてから決まる
{
  const second = quiet(() => createLeague({ members: [{ userId: 'c' }], now }));
  for (let guard = 0; second.phase && guard < 10; guard++) quiet(() => submitDefaults(second, now));
  quiet(() => {
    loadLeagueWorld(second);
    openPhase(second, 'tryout', now, { stove: true });
    second.game = captureWorld();
  });
  const c = second.members[0];
  const keep = { releaseIds: [] };
  quiet(() => submitPhase(second, c.userId, { phaseId: stoveContractId(second.phase), plan: keep, ready: false }, now));
  const size = TEAMS_DATA[c.teamName].players.length;
  quiet(() => resolvePhaseNow(second, now));
  assert.equal(second.phase, null);
  assert.ok(TEAMS_DATA[c.teamName].players.length >= size, '下書き（誰も解雇しない）で決まらず、標準案で解雇された');
}

console.log(
  'online-stove-flow-check PASS（CPU の契約更改は開いた時 / 契約更改の段で見せる / 確定は1回きり・その場で済む / 解雇した選手がくじで加わる・新の印 / 自分で解雇した選手は取れない / リストは何度でも・締め切りまで閉じない / トレード不可 / 締め切りで下書きの契約更改 / 土曜24時）',
);
