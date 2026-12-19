// 参加者の小さな命令（練習試合・球団をCPUに戻す・コンバート・球団の顔・指導者）。入口は `server/leagueEngine.mjs`。
import '../engine-bootstrap.mjs';
import { updateTeamFace } from '../teamFace.mjs';
import { TEAMS_DATA } from '../../src/teams-data.js';
import { assignTeamControllers } from '../../src/game/teamControl.js';
import { rosterShortfall } from '../../src/online/trades.js';
import { captureWorld } from '../worldSnapshot.mjs';
import { pruneTrades } from '../social.mjs';
import {
  openChallenge as openChallengeIn,
  respondChallenge as respondChallengeIn,
  playExhibition,
  dropChallengesOf,
} from '../exhibition.mjs';
import { requireOnline, CONVERT_POSITIONS, stoveStepKind } from '../../src/online/shared.js';
import { clearTeamSplitName, clearTeamLogo } from '../../src/online/membership.js';
import { effectiveStaffModes, setStaffModes, staffCommand, phaseDelegated, clearKeepEmpty } from '../coachEngine.mjs';
import { resolveSettledPhase, anyoneWaited, refreshCpuLists } from './phases.mjs';
import { confirmStoveContract } from './stove.mjs';
import { refreshTeamPlan } from './roster.mjs';
import { loadLeagueWorld, seeded, memberTeam } from './shared.mjs';

/** 練習試合を申し込む（`exhibition.mjs`）。世界は読まない */
export function openChallenge(league, userId, payload, now) {
  return openChallengeIn(league, userId, payload, now);
}

/**
 * 練習試合の申し込みに返事をする。受けたらその場で1試合する。
 * ⚠ **世界は読み込むが、保存し直さない**（呼ぶ側は `captureLeagueWorld` しないこと）。
 *    試合は2球団の写しで行うので、成績・疲労・調子は残らない（`playExhibition`）。
 * ⚠ 乱数は申し込みの番号から（やり直しても同じ試合）
 */
export function respondChallenge(league, userId, payload, now) {
  return respondChallengeIn(league, userId, payload, now, (ex) => {
    loadLeagueWorld(league);
    return seeded(league, `exhibition:${ex.id}`, () => playExhibition(league, ex));
  });
}

/**
 * 管理者が、参加者の球団をCPUに戻す（来なくなった人の球団。改善案 A3）。
 * - 参加者から外し、球団名を元の名前に戻す（次に入る人が付け直せる）
 * - その人のトレードの提案・練習試合の申し込み・手続きの提出を消す
 * - 編成をCPUと同じく作り直す
 * - 手続きがこの人だけを待っていたら、その場で進める
 * ⚠ 選手・成績・記録はそのまま（球団の内部名で持っているので、引き継ぐ人にそのまま渡る）
 * ⚠ 管理者は自分を外せない（外すと誰もリーグを動かせなくなる）
 */
export function releaseMember(league, adminId, targetUserId, now) {
  requireOnline(targetUserId && targetUserId !== adminId, '管理者は自分の球団をCPUに戻せません');
  const index = (league.members || []).findIndex((m) => m.userId === targetUserId);
  requireOnline(index >= 0, 'その参加者は見つかりません', 409);
  const member = league.members[index];
  loadLeagueWorld(league);
  league.members.splice(index, 1);
  const team = (league.teams || []).find((t) => t.name === member.teamName);
  if (team) {
    team.displayName = team.name;
    // ⚠ 分けた名前（地域名・チーム名・地方）も消す。表示名だけ戻すと略称・地元が前の人の
    //    ままで、次に入った人に引き継がれていた（2026-11-20 監査）
    clearTeamSplitName(team);
    // 作ったロゴも消す（次に入る人は自動のロゴから始める）
    clearTeamLogo(team);
  }
  // 自分で空けた席の印も消す（次に入る人に前の人の決めごとを残さない。監査27）
  clearKeepEmpty(league, member.teamName);
  if (league.phase) {
    delete league.phase.submissions?.[targetUserId];
    delete league.phase.camp?.[targetUserId];
  }
  for (const key of ['campResults', 'tryoutResults', 'offseasonResults'])
    if (league[key]) delete league[key][targetUserId];
  pruneTrades(league, TEAMS_DATA, now);
  dropChallengesOf(league, targetUserId, now);
  assignTeamControllers(
    TEAMS_DATA,
    league.members.map((m) => m.teamName),
  );
  // ⚠ **ストーブリーグで契約更改を確定する前に CPU に戻された球団は、その場で CPU として契約更改を済ませる**
  //    （標準案。解雇した選手はくじで受験者に加わる）。CPU 球団の契約更改は開いた時にしか行わないので、
  //    ここで済ませないとその球団だけその年の契約更改が抜けた（監査26）。控えてあった下書きは使わない
  if (league.phase?.stove) {
    delete league.phase.contractDrafts?.[targetUserId];
    if (stoveStepKind(league.phase, member.teamName) === 'contract')
      confirmStoveContract(league, { teamName: member.teamName }, null, now);
    // CPU になった球団の狙い（見込み）を足し、加わった受験者で作り直す
    refreshCpuLists(league);
  }
  refreshTeamPlan(league, member.teamName, { force: true });
  resolveSettledPhase(league, now);
  league.game = captureWorld();
  return { teamName: member.teamName };
}

/**
 * 選手の**登録守備位置**を変える（コンバート）。
 *
 * ⚠ **能力は足さない**。選手は元から `pitching` も `batting` も
 *    `positionFitness` も持っている（セットの生成がそう作る）ので、登録を
 *    変えるだけで成り立つ。新しい位置の適性は低いまま＝下手なのが正しい。
 * ⚠ **名簿が成り立たなくなる変更は受け付けない**（トレードと同じ
 *    `rosterShortfall`）。最後の捕手を外野手にすると試合が組めない。
 * ⚠ **打順と投手起用を組み直す**。残したままだと、野手になった選手が登板順に
 *    残り、投手になった選手が守備に就いたままになる。組み直すので、
 *    画面には「打順と投手起用は組み直されます」と断ってから押させる。
 */
export function convertPosition(league, userId, { playerId, position }) {
  const { member, team } = memberTeam(league, userId);
  requireOnline(
    CONVERT_POSITIONS.includes(position),
    '守備位置の指定が不正です',
  );
  const player = team.players.find((p) => p.id === Number(playerId));
  requireOnline(player, 'その選手は名簿にいません', 409);
  requireOnline(
    player.isActive !== false,
    '登録を外れている選手の守備位置は変えられません',
    409,
  );
  requireOnline(player.position !== position, 'すでにその守備位置です');
  const after = team.players.map((p) =>
    p.id === player.id ? { ...p, position } : p,
  );
  const problems = rosterShortfall(after);
  requireOnline(
    !problems.length,
    `この変更では名簿が成り立ちません: ${problems.join('・')}`,
  );
  player.position = position;
  // ⚠ **印を付けること**。投手かどうかの判定は「スタミナ100以上なら投手」という
  //    当て推量を含むので、投手から野手へ移しても投げ続ける（`registeredAsFielder`）
  player.primaryRole = position === 'pitcher' ? 'pitcher' : 'fielder';
  refreshTeamPlan(league, member.teamName, { force: true });
  return { position };
}

/** 主将・永久欠番（球団の顔。`teamFace.mjs`）。世界を読んだあとに呼ぶ */
export function setTeamFace(league, userId, payload) {
  const { member, team } = memberTeam(league, userId);
  return updateTeamFace(league, team, member.teamName, payload);
}

/**
 * 人の球団の任せ方を変える（`staffModes` 命令）。手続きが動いたら（閉じた・契約更改が済んだ）true を返す。
 * ⚠ スタメン・投手起用を**いま任せた**ときは、その場で指導者の編成に作り直す
 *    （次の手続きや年度更新まで人の編成のまま、にならないように）。世界を読むのはそのときだけ
 * ⚠ **手続きを待っていた最後の1人が任せたら、その場で手続きを進める**（`waitsFor`）。
 *    締め切りまで待たせない。もともと誰も待っていない手続き（全員が任せている）は、
 *    任せ方を変えただけでは進めない（`submitPhase` の説明を参照）
 */
export function updateStaffModes(league, userId, modes, now) {
  const member = league.members.find((m) => m.userId === userId);
  requireOnline(member, '参加者ではありません', 403);
  const waited = anyoneWaited(league);
  const before = effectiveStaffModes(league, member);
  setStaffModes(league, userId, modes);
  const after = effectiveStaffModes(league, member);
  const rebuild = ['lineup', 'pitching'].some(
    (area) => after[area] === 'delegate' && before[area] !== 'delegate',
  );
  // ⚠ **ストーブリーグの契約更改の段で「解雇」を任せたら、その場で指導者の案で契約更改を済ませる**（監査26）。
  //    開く前に任せていた人は開いた時に済んでいる（`openPhase`）。開いた後に任せた人だけ締め切りまで済まず、
  //    トライアウトのリストも出せなかった（「先に契約更改を確定してください」）。控えてあった下書きは使わない
  //    （任せた手続きは指導者の案で決める）。おるすばんで任せた扱いになっただけの人はここでは済ませない
  const contractNow =
    league.status === 'waiting' &&
    !!league.phase?.stove &&
    stoveStepKind(league.phase, member.teamName) === 'contract' &&
    phaseDelegated(league, { ...member, away: false });
  if (contractNow) {
    loadLeagueWorld(league);
    delete league.phase.contractDrafts?.[userId];
    confirmStoveContract(league, member, null, now);
    refreshCpuLists(league);
  }
  // ⚠ 契約更改を済ませた後の段（トライアウト）で数える
  const settle = waited && !anyoneWaited(league);
  if (!rebuild && !settle && !contractNow) return false;
  // ⚠ 世界を読むのは1回だけ（読み直すと、上で済ませた契約更改が保存の前の名簿に巻き戻る）
  if (!contractNow) loadLeagueWorld(league);
  if (rebuild) refreshTeamPlan(league, member.teamName);
  // ⚠ **実際に手続きが動いたかを返す**（`staffModes` 命令が記録の索引を作り直すかを決める）。ストーブリーグは
  //    待つ人が居なくなっても締め切りまで閉じない（`resolveSettledPhase` が false）ので、決め打ちで true にしない
  const resolved = settle ? resolveSettledPhase(league, now) : false;
  league.game = captureWorld();
  return resolved || contractNow;
}

/**
 * 人の球団の人事（`staff` 命令。キャンプの間だけ）。
 * ⚠ **人事ではキャンプを進めない**。指導者が3人とも居ない球団は「自分で」になって待たれ、
 *    1人呼ぶと任せた形に戻って待たれなくなる。ここで進めると、続けてほかの席に呼ぶ前に
 *    キャンプ（人事ができる期間）が終わってしまう。ほかの人の決定・任せ方の変更・締め切りで進む
 */
export function updateStaff(league, userId, payload) {
  return staffCommand(league, userId, payload);
}
