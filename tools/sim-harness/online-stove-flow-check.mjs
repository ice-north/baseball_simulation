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
//   - 契約更改を確定していない球団が取り残されない（監査26）: CPU に戻した球団・開いた後に解雇を任せた人は
//     その場で済む。締め切りを過ぎて定期処理より先に閉じる道でも、契約更改を先に済ませる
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
  releaseMember,
  updateStaffModes,
} from '../../server/leagueEngine.mjs';
import { captureWorld } from '../../server/worldSnapshot.mjs';
import { stoveAddPasses, STOVE_ADD_SHARE } from '../../server/engine/stove.mjs';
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
// ⚠ **くじに通る選手を必ず混ぜる**（監査26）。標準案の解雇だけだと、種によっては誰もくじに通らず、
//    下の「新の印」「自分で解雇した選手は出ない・取れない」が何も見ないまま通っていた
const standardA = defaultPhasePlan(league, a.teamName);
assert.ok(standardA.releaseIds?.length, '前提: 標準案で解雇する選手が居ない');
const passing = TEAMS_DATA[a.teamName].players
  .filter((p) => (p.age || 20) < 33 && !standardA.releaseIds.includes(p.id) && stoveAddPasses(phase.id, p.id))
  .slice(0, 2)
  .map((p) => p.id);
assert.equal(passing.length, 2, '前提: くじに通る33歳未満の選手が2人居ない');
const draftA = { ...standardA, releaseIds: [...standardA.releaseIds, ...passing] };
// 加わるはずの選手（33歳未満で、くじに通る）と、加わらないはずの選手
const expectAdded = TEAMS_DATA[a.teamName].players
  .filter((p) => draftA.releaseIds.includes(p.id) && (p.age || 20) < 33 && stoveAddPasses(phase.id, p.id))
  .map((p) => p.id);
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
// 加わった受験者には「新」の印。加わるのは、33歳未満でくじに通った選手だけ
const added = league.phase.candidates.slice(before);
assert.ok(added.length >= 2, '前提: 解雇した選手が受験者に加わっていない');
assert.deepEqual(
  added.map((c) => c.id).sort(),
  [...expectAdded].sort(),
  '加わった受験者が、33歳未満でくじに通った解雇選手と合わない',
);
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
assert.ok(own && added.some((c) => c.id === own.id), '前提: 自分で解雇した選手が受験者に居ない');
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
// ほかの人（b）の画面には、a が解雇した選手が「新」の札付きで出る
{
  const viewB = projectLeague({ league, sessions: {}, receipts: {} }, b.userId, null, 'admin');
  assert.equal(viewB.phase.kind, 'tryout');
  for (const id of expectAdded) {
    const shown = viewB.phase.candidates.find((c) => c.id === id);
    assert.ok(shown, 'ほかの球団が解雇した選手が受験者に出ない');
    assert.ok(shown.addedAt, '途中で加わった受験者に「新」の札（addedAt）が無い');
  }
  assert.ok(
    viewB.phase.candidates.filter((c) => !expectAdded.includes(c.id)).every((c) => !c.addedAt),
    '開いた時から居た受験者に「新」の札が付いた',
  );
}

// 締め切り（いま締め切る）でトライアウトを行う。自分で解雇した選手は取らない
const rosterBefore = TEAMS_DATA[a.teamName].players.length;
quiet(() => resolvePhaseNow(league, now));
assert.equal(league.phase, null, '締め切りでストーブリーグが閉じない');
assert.equal(league.season._stoveDone, true, '済んだ印が無い（11/10 にトライアウトが開いてしまう）');
// a は標準案より多く解雇して空きがあり、リスト（1人）のあとは自動で埋まる
assert.ok(TEAMS_DATA[a.teamName].players.length > rosterBefore, 'トライアウトで入っていない');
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
  // ⚠ 標準案なら誰かが解雇されること（そうでないと、下書きが捨てられても通る）
  assert.ok(defaultPhasePlan(second, c.teamName).releaseIds.length, '前提: 標準案で解雇する選手が居ない');
  quiet(() => submitPhase(second, c.userId, { phaseId: stoveContractId(second.phase), plan: keep, ready: false }, now));
  const original = TEAMS_DATA[c.teamName].players.map((p) => p.id);
  quiet(() => resolvePhaseNow(second, now));
  assert.equal(second.phase, null);
  const remaining = new Set(TEAMS_DATA[c.teamName].players.map((p) => p.id));
  assert.ok(
    original.every((id) => remaining.has(id)),
    '下書き（誰も解雇しない）で決まらず、標準案で解雇された',
  );
}

// --- 監査26: 後から解雇された選手のくじは、番号の近い選手でそろわない -------------------------------
// ⚠ 以前は `hashSeed` の値をそのまま割合にしていて、同じ球団の選手（番号が近い）が全員同じ側に落ちた
{
  const first = 20261035000;
  const draws = Array.from({ length: 6000 }, (_, i) => stoveAddPasses('2026:tryout', first + i));
  const share = draws.filter(Boolean).length / draws.length;
  assert.ok(Math.abs(share - STOVE_ADD_SHARE) < 0.03, `くじの割合が ${STOVE_ADD_SHARE} から離れている: ${share.toFixed(3)}`);
  // 続き番号6人がそろって同じ結果になる割合（独立なら 0.65^6 + 0.35^6 ≒ 8%）
  let same = 0;
  const groups = draws.length / 6;
  for (let g = 0; g < groups; g++) {
    const group = draws.slice(g * 6, g * 6 + 6);
    if (group.every((d) => d === group[0])) same++;
  }
  assert.ok(same / groups < 0.15, `続き番号の選手のくじがそろいすぎ: ${(same / groups).toFixed(3)}`);
  // 同じ選手は何度引いても同じ・手続き（年）が違えば別のくじ
  assert.equal(stoveAddPasses('2026:tryout', first), stoveAddPasses('2026:tryout', first));
  const other = Array.from({ length: 200 }, (_, i) => stoveAddPasses('2027:tryout', first + i));
  assert.ok(other.some((d, i) => d !== draws[i]), '年が違っても同じくじになった');
}

// --- 監査26: 契約更改を確定していない球団が、締め切りの自動決定のほかの道で取り残されない ---------------
/** 開幕前の手続きを済ませて、ストーブリーグを開いたリーグ */
function stoveLeague(userIds) {
  const l = quiet(() => createLeague({ members: userIds.map((userId) => ({ userId })), now }));
  for (let guard = 0; l.phase && guard < 10; guard++) quiet(() => submitDefaults(l, now));
  quiet(() => {
    loadLeagueWorld(l);
    openPhase(l, 'tryout', now, { stove: true });
    l.game = captureWorld();
  });
  return l;
}
const idsOf = (name) => TEAMS_DATA[name].players.map((p) => p.id);

// (a) 管理者が、契約更改を確定していない人の球団を CPU に戻す → その球団の契約更改はその場で標準案で済む
{
  const l = stoveLeague(['a', 'b']);
  const [, mb] = l.members;
  const team = mb.teamName;
  const standard = defaultPhasePlan(l, team).releaseIds;
  assert.ok(standard.length, '前提: 標準案で解雇する選手が居ない');
  // 下書き（誰も解雇しない）は、CPU に戻したら使わない
  quiet(() => submitPhase(l, mb.userId, { phaseId: stoveContractId(l.phase), plan: { releaseIds: [] }, ready: false }, now));
  assert.ok(l.phase.contractDrafts.b, '前提: 下書きが控えられていない');
  quiet(() => releaseMember(l, 'a', 'b', now));
  assert.ok(l.phase.contracts[team], 'CPU に戻した球団の契約更改が済んでいない（その年の契約更改が抜ける）');
  assert.equal(l.phase.contractDrafts.b, undefined, 'CPU に戻した人の下書きが残った');
  assert.ok(
    idsOf(team).every((id) => !standard.includes(id)),
    'CPU に戻した球団が標準案の解雇をしていない',
  );
  assert.deepEqual(
    l.game.teams[team].players.map((p) => p.id),
    idsOf(team),
    'CPU に戻した後の名簿が保存に載っていない',
  );
  // 締め切りで二重に解雇しない
  const size = idsOf(team).length;
  quiet(() => resolvePhaseNow(l, now));
  assert.equal(l.phase, null);
  assert.ok(idsOf(team).length >= size, 'CPU に戻した球団が締め切りでもう一度契約更改をした');
}

// (b) 開いた後に「解雇」を指導者に任せる → 契約更改はその場で指導者の案で済み、すぐトライアウトのリストを出せる
{
  const l = stoveLeague(['a', 'b']);
  const [ma, mb] = l.members;
  // 指導者の案（任せたときの標準案。監督の時間軸が入るので「自分で」の標準案とは違うことがある）
  const modesBefore = mb.staffModes;
  mb.staffModes = { ...(modesBefore || {}), release: 'delegate' };
  const standard = defaultPhasePlan(l, mb.teamName).releaseIds;
  mb.staffModes = modesBefore;
  assert.ok(standard.length, '前提: 指導者の案で解雇する選手が居ない');
  quiet(() => submitPhase(l, mb.userId, { phaseId: stoveContractId(l.phase), plan: { releaseIds: [] }, ready: false }, now));
  const settled = quiet(() => updateStaffModes(l, mb.userId, { release: 'delegate' }, now));
  assert.equal(settled, true, '任せて契約更改が済んだのに、手続きが動いたと返さない（索引が作り直されない）');
  assert.equal(stoveStepKind(l.phase, mb.teamName), 'tryout', '解雇を任せたのに契約更改が済まない（締め切りまでリストを出せない）');
  assert.equal(l.phase.contractDrafts.b, undefined, '任せた人の下書きが残った');
  assert.ok(
    idsOf(mb.teamName).every((id) => !standard.includes(id)),
    '任せた契約更改が指導者の案（標準案）でない',
  );
  assert.deepEqual(l.game.teams[mb.teamName].players.map((p) => p.id), idsOf(mb.teamName), '任せた後の名簿が保存に載っていない');
  // すぐリストを出せる
  quiet(() => submitPhase(l, mb.userId, { phaseId: l.phase.id, plan: defaultPhasePlan(l, mb.teamName), ready: true }, now));
  assert.equal(l.phase.submissions.b.ready, true);
  // まだ確定していない人（a）が居るので閉じない。任せ方を変えただけ（手続きが動かない）なら false
  assert.ok(l.phase?.stove);
  assert.equal(quiet(() => updateStaffModes(l, ma.userId, { tactics: 'delegate' }, now)), false, '手続きが動いていないのに動いたと返した');
  assert.equal(stoveStepKind(l.phase, ma.teamName), 'contract');
}

// (c) 締め切りを過ぎて定期処理が届く前に、ほかの道（誰かの提出）で閉じる → 確定していない球団の契約更改を先に済ませる
{
  const l = stoveLeague(['a', 'b']);
  const [ma, mb] = l.members;
  quiet(() => submitPhase(l, ma.userId, { phaseId: stoveContractId(l.phase), plan: defaultPhasePlan(l, ma.teamName), ready: true }, now));
  // b は契約更改を確定しないまま、おるすばん（全部の分野を任せた扱い。待たれなくなる）
  mb.away = true;
  const standard = defaultPhasePlan(l, mb.teamName).releaseIds;
  assert.ok(standard.length, '前提: 標準案で解雇する選手が居ない');
  const late = new Date(Date.parse(l.phase.deadline) + 60000).toISOString();
  // ⚠ 以前はここで `plan.rankedIds.map` の TypeError（500）。b の案が契約更改の段の標準案のままトライアウトへ渡っていた
  quiet(() => submitPhase(l, ma.userId, { phaseId: l.phase.id, plan: defaultPhasePlan(l, ma.teamName), ready: true }, late));
  assert.equal(l.phase, null, '締め切りを過ぎた提出でストーブリーグが閉じない');
  assert.equal(l.season._stoveDone, true);
  assert.ok(
    idsOf(mb.teamName).every((id) => !standard.includes(id)),
    '締め切りを過ぎた提出で閉じたとき、確定していない球団の契約更改が行われなかった',
  );
}

console.log(
  'online-stove-flow-check PASS（CPU の契約更改は開いた時 / 契約更改の段で見せる / 確定は1回きり・その場で済む / 解雇した選手がくじで加わる・新の印 / 自分で解雇した選手は取れない / リストは何度でも・締め切りまで閉じない / トレード不可 / 締め切りで下書きの契約更改 / 土曜24時 / CPU に戻した球団・後から任せた人の契約更改はその場 / くじは番号の近い選手でそろわない / 締め切り後の提出で閉じても契約更改が先）',
);
