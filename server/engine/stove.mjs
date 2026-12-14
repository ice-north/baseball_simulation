// ストーブリーグ（契約更改とトライアウトを1つにした手続き。土 0:00〜24:00）。入口は `server/leagueEngine.mjs`。
//
// ⚠ いしだ 2026-12-12: 契約更改 12時間・トライアウト 9時間が忙しなく、昼から仕事の人がトライアウトを逃した。
//    手続きは kind 'tryout' に `stove: true` を付けて1つだけ開く。
//    - 開いたとき: CPU 球団と、解雇を指導者に任せた人（おるすばん中を含む）の契約更改をその場で済ませ、
//      受験者を作る（今までのトライアウトと同じ作り方。解雇された選手もそこから引く）
//    - 人は契約更改を**確定**するとその場で済み（取り消せない）、すぐトライアウトのリストを出せる。
//      リストは締め切りまで何度でも出し直せる（出すたびに有効）
//    - 後から解雇された選手は、今までの受験者の引き方と同じ割合（くじ）で受験者に加わる（`phase.added`）
//    - 全員が出し終えても**締め切りまで閉じない**（最後に確定した人の解雇選手を、ほかの人が見直せるように）
//    - 締め切りで、確定していない人は標準案で契約更改をしてから、全員のリストでトライアウトを行う
//    画面には、その人の段（`stoveStepKind`）で今までの契約更改・トライアウトの手続きとして見せる
//    （`server/projection.mjs`）。
import '../engine-bootstrap.mjs';
import { TEAMS_DATA, releasedPlayersPool } from '../../src/teams-data.js';
import { cleanupPlayerReferences } from '../../src/season/yearProgressionSystem.js';
import { releasedTryoutCandidate } from '../../src/season/tryoutSystem.js';
import { getAIReleaseCandidates } from '../../src/game/contractRules.js';
import { hashSeed, createSeededRandom } from '../../src/game/rng.js';
import { careerSummaryOf } from '../chronicle.mjs';
import { keyFor } from '../recordedStats.mjs';
import { recordTransaction, moveOf, pruneTrades } from '../social.mjs';
import {
  releaseBiasFor,
  hirePlayerAsCoach,
  validateStaffMoves,
  reserveStaffMoves,
} from '../coachEngine.mjs';
import { refreshTeamPlan, releasePlayers } from './roster.mjs';
import { validatePhasePlan } from './phasePlan.mjs';
import { stoveStepKind } from '../../src/online/shared.js';

/**
 * 今までのトライアウトで、解雇された選手が受験者に入る割合の目安（`generateTryoutCandidates` の FA 枠は
 * 解雇された選手の池から約65%を引く）。後から解雇された選手も同じ割合で加える
 */
export const STOVE_ADD_SHARE = 0.65;

/**
 * 1球団の契約更改を済ませる（解雇・コーチ打診・指導者の異動の予約・取引の記録）。
 * `plan` が無い・解雇の指定が無ければ標準案（監督の時間軸 `releaseBiasFor`）。
 * @returns 解雇して退団者の池に入った選手（33歳未満。`releasePlayers`）
 */
export function applyContract(league, name, plan, now) {
  const team = TEAMS_DATA[name];
  const ids = plan?.releaseIds || getAIReleaseCandidates(team.players, releaseBiasFor(league, name));
  // コーチ打診（人の球団だけ。`hirePlayerAsCoach`）。⚠ 解雇と違い、トライアウトの受験者（`releasePlayers` の
  //    退団者の池）には入れない。名簿から外して、年度更新でコーチの席に就く
  const coached = [];
  for (const [role, id] of Object.entries(plan?.coachOffers || {})) {
    const player = team.players.find((p) => p.id === id);
    if (!player) continue;
    hirePlayerAsCoach(league, name, player, role, careerSummaryOf(league, keyFor(name, player), player.position === 'pitcher'));
    coached.push(player);
    cleanupPlayerReferences(team, player.id);
    team.players = team.players.filter((p) => p.id !== player.id);
  }
  // 指導者の異動（人の球団だけ）。年度更新で動く（`reserveStaffMoves` → `applyStaffMoves`）
  if (league.coaches && plan?.staffMoves) {
    let moves = null;
    try {
      moves = validateStaffMoves(league, name, plan.staffMoves);
    } catch {
      moves = null;
    }
    reserveStaffMoves(league, name, moves);
  }
  // 取引の記録（退団）。⚠ 名簿から消す前に名前を控える
  const leaving = [...coached, ...team.players.filter((p) => ids.includes(p.id))];
  const before = releasedPlayersPool.length;
  releasePlayers(name, ids, league.season.year);
  if (coached.length || ids.length) refreshTeamPlan(league, name);
  recordTransaction(
    league,
    { kind: 'release', teams: [name], moves: leaving.map((p) => moveOf(p, name, null)) },
    now,
  );
  return releasedPlayersPool.slice(before);
}

/**
 * 後から解雇された選手が受験者に加わるか（選手ごとのくじ。`STOVE_ADD_SHARE` の割合で加わる）。
 * ⚠ **`hashSeed` の値をそのまま割合にしない**（監査26）。FNV-1a は終わりの数文字では上の桁がほとんど動かず、
 *    番号の近い選手（同じ球団の選手は番号が近い）がそろって同じ側に落ちて、1球団の解雇が「全員加わる／誰も
 *    加わらない」になっていた（実測で 0.972・0.932・0.929）。種にして乱数を1つ引く（よく混ざる）
 */
export const stoveAddPasses = (phaseId, playerId) =>
  createSeededRandom(hashSeed(`stove-add:${phaseId}:${playerId}`))() < STOVE_ADD_SHARE;

/**
 * ストーブリーグの途中で解雇された選手を、今までと同じ割合（くじ）で受験者に加える。
 * ⚠ くじは選手ごとに決まる（`stoveAddPasses`）。いつ・どの順で確定しても、同じ選手は同じ結果になる
 */
export function addStoveCandidates(league, released, now) {
  const phase = league.phase;
  if (!phase?.stove) return 0;
  const have = new Set(phase.candidates.map((c) => c.id));
  let added = 0;
  for (const p of released) {
    if (have.has(p.id)) continue;
    if (!stoveAddPasses(phase.id, p.id)) continue;
    phase.candidates.push(releasedTryoutCandidate(p));
    phase.added = { ...(phase.added || {}), [p.id]: now };
    added++;
  }
  return added;
}

/**
 * ストーブリーグの契約更改を1球団ぶん確定する（その場で済む。取り消せない）。`member` は `teamName` だけ見る
 * （人の確定・解雇を任せたとき・CPU に戻された球団）。`plan` が無ければ標準案。
 * 解雇した選手は受験者に加わり（くじ）、成り立たなくなったトレードの提案は取り下げる
 */
export function confirmStoveContract(league, member, plan, now) {
  const released = applyContract(league, member.teamName, plan, now);
  league.phase.contracts = { ...(league.phase.contracts || {}), [member.teamName]: now };
  addStoveCandidates(league, released, now);
  pruneTrades(league, TEAMS_DATA, now);
}

/**
 * まだ契約更改を確定していない球団を、まとめて済ませる（締め切りのとき・締め切りを過ぎてほかの道で閉じるとき）。
 * 人の球団は保存した下書き（いま通らなければ標準案）、人の居ない球団（開いた後に CPU に戻された球団）は標準案。
 * 世界は読み込んであること。済ませた球団の数を返す。
 * ⚠ **閉じる道はどれもここを通す**（監査26）。以前は締め切りの自動決定（`autoResolvePhase`）の中にだけ書いてあり、
 *    締め切りを過ぎて定期処理が届く前に誰かの提出・任せ方の変更で閉じる（`resolveSettledPhase`）と、確定して
 *    いない人の案が契約更改の段のまま（`rankedIds` が無い）トライアウトへ渡って落ち、CPU に戻された球団は
 *    その年の契約更改が抜けていた
 * ⚠ 人の球団は参加者の順（今までの締め切りの順のまま）。その後に人の居ない球団
 */
export function settleStoveContracts(league, now) {
  const phase = league.phase;
  if (!phase?.stove) return 0;
  let settled = 0;
  for (const member of league.members || []) {
    if (stoveStepKind(phase, member.teamName) !== 'contract') continue;
    const draft = phase.contractDrafts?.[member.userId];
    let plan = null;
    if (draft) {
      try {
        plan = validatePhasePlan(league, member.teamName, draft);
      } catch {
        plan = null;
      }
      delete phase.contractDrafts[member.userId];
    }
    confirmStoveContract(league, member, plan, now);
    settled++;
  }
  for (const teamName of league.season.settings.teamNames) {
    if (phase.contracts?.[teamName] || !TEAMS_DATA[teamName]) continue;
    confirmStoveContract(league, { teamName }, null, now);
    settled++;
  }
  return settled;
}
