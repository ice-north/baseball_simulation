// ストーブリーグ（`server/engine/stove.mjs`）を、命令の表（`server/leagueCommands.mjs`）とビュー
// （`server/projection.mjs`）を通して見る。`online-stove-flow-check` はエンジンを直に呼ぶので、
// 「画面が持つ提出（`view.phase.submission`）と命令の照合（`baseSubmission`）が合っているか」は見えない。
//
// ⚠ 監査26: 契約更改の段はビューが `submission: null` を返し、命令は `phase.submissions` とだけ比べていた。
//    「下書きを保存」のあと、PC は確定・保存し直しが 409（edit_conflict）、スマホは案が消え、アプリは
//    標準案を確定していた。下書きは読み直しても見えないのに、締め切りでは使われていた。
// 見ること:
//   - 契約更改の下書きを保存すると、ビューの `phase.submission` がその下書きになる（ready: false）
//   - その下書きを土台に、下書きの保存し直し・確定が通る（古い土台は 409）
//   - 確定するとビューはトライアウトの段になり、提出は空から始まる
//   - 標準案の読み直し（`defaultPlan`）の宛先も、その人の段の手続き
//   - 解雇を任せると契約更改がその場で済み、命令は「手続きが動いた」と返す（索引を作り直す）
//   - 管理者が球団を CPU に戻すと、その球団の契約更改がその場で済む
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestStore } from './lib/testStore.mjs';
import { LeagueService } from '../../server/leagueService.mjs';
import { loadLeagueWorld, openPhase } from '../../server/leagueEngine.mjs';
import { captureWorld } from '../../server/worldSnapshot.mjs';
import * as shared from '../../src/online/shared.js';
import { quiet } from './lib/quiet.mjs';

const dir = await mkdtemp(join(tmpdir(), 'pennant-stove-'));
try {
  const store = createTestStore(join(dir, 'state.gz'));
  const clock = '2026-11-07T00:00:00.000Z'; // 土曜 9:00（JST）
  const service = new LeagueService(store, {
    members: [
      { userId: 'admin', label: '管理者' },
      { userId: 'b', label: 'B' },
      { userId: 'c', label: 'C' },
    ],
    adminId: 'admin',
    clock: () => clock,
  });
  const sessions = {};
  for (const user of ['admin', 'b', 'c']) sessions[user] = (await service.login(user)).sessionId;
  let sequence = 0;
  const send = async (user, type, payload) =>
    quiet(async () =>
      service.command(user, sessions[user], {
        requestId: `stove-case:${++sequence}`,
        revision: (await store.read()).league?.revision ?? 0,
        type,
        payload,
      }),
    );
  const viewOf = (user) => service.view(user, sessions[user]);
  await send('admin', 'create');
  // 開幕前のセット選び（名簿はここで決まる。ストーブリーグを開くときに名簿へ入る `applyPendingPacks`）
  {
    const created = (await store.read()).league;
    assert.equal(created.phase.kind, 'pack_select', '前提: 開幕前はセット選択');
    for (const [i, user] of ['admin', 'b', 'c'].entries())
      await send(user, 'submit', {
        phaseId: created.phase.id,
        plan: { packId: created.packs[i].id },
        ready: true,
        baseSubmission: null,
      });
  }
  // ストーブリーグを直に開く（1シーズン回すと長い。`online-tryout-plan-check` と同じ作り方）
  await store.transaction((bundle) => {
    const l = bundle.league;
    quiet(() => {
      loadLeagueWorld(l);
      openPhase(l, 'tryout', clock, { stove: true });
      l.game = captureWorld();
    });
    return { value: null };
  });
  const opened = (await store.read()).league;
  assert.ok(opened.phase?.stove, '前提: ストーブリーグが開いていない');
  const { stoveContractId, stepSubmissionOf, stepPhaseIdOf } = shared;
  const contractId = stoveContractId(opened.phase);
  const teamOf = (l, user) => l.members.find((m) => m.userId === user).teamName;
  const rosterOf = (l, user) => l.game.teams[teamOf(l, user)].players.map((p) => p.id);

  // --- 下書きを保存 → ビューに下書きが載る ---------------------------------
  const first = await viewOf('admin');
  assert.equal(first.phase.kind, 'contract');
  assert.equal(first.phase.id, contractId);
  assert.equal(first.phase.submission, null, '前提: 開いた時は提出が無い');
  const roster = rosterOf(opened, 'admin');
  assert.ok(roster.length > 20, '前提: 名簿が無い');
  const draft1 = { releaseIds: [roster[0]] };
  await send('admin', 'submit', { phaseId: contractId, plan: draft1, ready: false, baseSubmission: null });
  const afterDraft = await viewOf('admin');
  assert.equal(afterDraft.phase.kind, 'contract', '下書きで契約更改が済んだ');
  assert.ok(afterDraft.phase.submission, '保存した下書きがビューに無い（読み直すと標準案に戻る）');
  assert.equal(afterDraft.phase.submission.ready, false, '下書きが確定として見えた');
  assert.deepEqual(afterDraft.phase.submission.plan.releaseIds, draft1.releaseIds, 'ビューの下書きが保存した案と違う');
  // ほかの人には見えない
  assert.equal((await viewOf('b')).phase.submission, null, 'ほかの人の下書きが見えた');

  // --- その下書きを土台に、保存し直せる（古い土台は 409） ------------------
  const draft2 = { releaseIds: [roster[1]] };
  await assert.rejects(
    send('admin', 'submit', { phaseId: contractId, plan: draft2, ready: false, baseSubmission: null }),
    (e) => e.code === 'edit_conflict',
    '古い土台（下書きを保存する前）の保存し直しが通った',
  );
  await send('admin', 'submit', {
    phaseId: contractId,
    plan: draft2,
    ready: false,
    baseSubmission: afterDraft.phase.submission,
  });
  const afterDraft2 = await viewOf('admin');
  assert.deepEqual(afterDraft2.phase.submission.plan.releaseIds, draft2.releaseIds, '保存し直した下書きがビューに無い');

  // --- 標準案の読み直しの宛先は、その人の段 --------------------------------
  const fallback = await service.defaults('admin', sessions.admin);
  assert.equal(fallback.phaseId, contractId, '標準案の宛先が契約更改の段でない');

  // --- その下書きを土台に、確定できる → トライアウトの段 --------------------
  await send('admin', 'submit', {
    phaseId: contractId,
    plan: draft2,
    ready: true,
    baseSubmission: afterDraft2.phase.submission,
  });
  const confirmed = await viewOf('admin');
  assert.equal(confirmed.phase.kind, 'tryout', '確定したのにトライアウトの段にならない');
  assert.equal(confirmed.phase.id, opened.phase.id);
  assert.equal(confirmed.phase.submission, null, 'トライアウトの段に契約更改の下書きが残った');
  assert.ok(Array.isArray(confirmed.phase.candidates), 'トライアウトの段で受験者が見えない');
  const live = (await store.read()).league;
  assert.ok(!rosterOf(live, 'admin').includes(roster[1]), '確定した解雇が名簿に反映されていない');
  assert.ok(rosterOf(live, 'admin').includes(roster[0]), '前の下書きの解雇が使われた');
  assert.equal(live.phase.contractDrafts?.admin, undefined, '確定した後も下書きが残った');
  // 手伝いの関数（ビューと命令が同じものを使う）
  assert.equal(stepSubmissionOf(live.phase, 'admin', teamOf(live, 'admin')), null);
  assert.equal(stepPhaseIdOf(live.phase, teamOf(live, 'admin')), live.phase.id);
  assert.equal(stepPhaseIdOf(live.phase, teamOf(live, 'b')), contractId);
  // トライアウトのリストも今までどおり出せる
  await send('admin', 'submit', {
    phaseId: live.phase.id,
    plan: { rankedIds: [], count: 0 },
    ready: true,
    baseSubmission: null,
  });
  assert.equal((await viewOf('admin')).phase.submission?.ready, true);

  // --- 開いた後に解雇を任せる → 契約更改がその場で済み、ビューはトライアウトの段 -------------
  {
    const teamB = teamOf(live, 'b');
    const rosterB = rosterOf(live, 'b');
    await send('b', 'submit', { phaseId: contractId, plan: { releaseIds: [] }, ready: false, baseSubmission: null });
    assert.equal((await viewOf('b')).phase.kind, 'contract');
    await send('b', 'staffModes', { modes: { release: 'delegate' } });
    const viewB = await viewOf('b');
    assert.equal(viewB.phase.kind, 'tryout', '解雇を任せたのに契約更改の段のまま（締め切りまでリストを出せない）');
    assert.equal(viewB.phase.submission, null);
    const after = (await store.read()).league;
    assert.ok(after.phase.contracts[teamB], '任せた球団の契約更改が済んでいない');
    assert.equal(after.phase.contractDrafts?.b, undefined, '任せた人の下書きが残った');
    assert.ok(rosterOf(after, 'b').length < rosterB.length, '任せた契約更改の解雇が保存に載っていない');
    // すぐリストを出せる
    await send('b', 'submit', { phaseId: after.phase.id, plan: { rankedIds: [], count: 0 }, ready: true, baseSubmission: null });
  }

  // --- 管理者が球団を CPU に戻す → その球団の契約更改がその場で済む ------------------------
  {
    const before = (await store.read()).league;
    const teamC = teamOf(before, 'c');
    const sizeC = rosterOf(before, 'c').length;
    assert.equal(before.phase.contracts[teamC], undefined, '前提: c は契約更改を確定していない');
    await send('admin', 'releaseMember', { userId: 'c' });
    const after = (await store.read()).league;
    assert.ok(!after.members.some((m) => m.userId === 'c'));
    assert.ok(after.phase?.stove, '全員が出し終えたら締め切りの前に閉じた');
    assert.ok(after.phase.contracts[teamC], 'CPU に戻した球団の契約更改が済んでいない');
    assert.ok(after.game.teams[teamC].players.length < sizeC, 'CPU に戻した球団の解雇が保存に載っていない');
    assert.ok(after.phase.cpuLists?.[teamC], 'CPU に戻した球団の狙い（見込み）が無い');
  }

  console.log(
    'online-stove-service-check PASS（下書きがビューに載る / 下書きを土台に保存し直し・確定 / 古い土台は 409 / 確定でトライアウトの段 / 標準案の宛先 / 解雇を任せるとその場で済む / CPU に戻すとその場で済む）',
  );
} finally {
  await rm(dir, { recursive: true, force: true });
}
