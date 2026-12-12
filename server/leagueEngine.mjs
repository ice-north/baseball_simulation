// 対人オンラインのリーグエンジンの入口。中身は受け持ちごとに `server/engine/` に分けてある
// （ほかのファイル・検査はここから読む。読み込む順: 球団の顔 → Node の下ごしらえ → 中身）。
import './teamFace.mjs';
import './engine-bootstrap.mjs';
import { campSubKey } from '../src/season/campTraining.js';
import { tradeValueOf } from './tradeValue.mjs';
import {
  ONLINE_ENGINE_VERSION,
  CAMP_MENUS,
  CAMP_SUB_MENUS,
  CAMP_DIRECTIONS,
  CAMP_PHASES,
  CAMP_ROUNDS,
} from '../src/online/shared.js';
import { waitsFor } from './coachEngine.mjs';
export {
  autoRosterTarget,
  packIdsFor,
  worldSeedFromTime,
  captureLeagueWorld,
  loadLeagueWorld,
} from './engine/shared.mjs';
export {
  normalizeCampPolicy,
  campFallbackPlan,
  runCampRound,
  recordCampRound,
  validateCampRound,
  takeBackCamp,
} from './engine/camp.mjs';
export { cpuDecisionFor, counterAddPool, openTrade, respondTrade } from './engine/trades.mjs';
export {
  openChallenge,
  respondChallenge,
  releaseMember,
  convertPosition,
  setTeamFace,
  updateStaffModes,
  updateStaff,
} from './engine/memberCommands.mjs';
export { openPhase, submitPhase, resolvePhaseNow, autoResolvePhase } from './engine/phases.mjs';
export { createLeague } from './engine/setup.mjs';
export { defaultPhasePlan } from './engine/phasePlan.mjs';
export { refillOwnRotations, fillMissingCatchers } from './engine/roster.mjs';
export { slimStoredResults, IDLE_DAYS_PER_TICK, advanceLeagueDay } from './engine/days.mjs';

export const ENGINE_VERSION = ONLINE_ENGINE_VERSION;

export { CAMP_MENUS, CAMP_SUB_MENUS, CAMP_DIRECTIONS, CAMP_PHASES, CAMP_ROUNDS };

// 実際に回すサブ練習（フォーム改造・打席変更は、対象が無いか、もうその形なら基礎体力）。
// ⚠ 一人用のキャンプ画面と同じ規則なので `campTraining.js` に置いた。検査が読むのでここからも出す
export { campSubKey };

// 素質だけの値段（検査用）。CPU球団の判断と画面の値段は `tradeJudge.mjs` の `valueOf`
export { tradeValueOf };

// 自由契約の選手の申し込み（`leagueService` の `freeAgentClaim`）
export { claimFreeAgent } from './freeAgents.mjs';

// 手続きがこの人の決定をまだ待っているか（`coachEngine.mjs`。画面の `members[].ready` と同じものを使う）
export { waitsFor };

export { saveLineup } from './lineupCommand.mjs';
