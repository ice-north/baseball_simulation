// ============================================================
// 大学野球プールシステム (universityPool.js)
// 高卒世代 → NPB不指名 → ランク別進路振り分け
// 大学4年間 → 卒業後に再びドラフト/入団候補
// ============================================================

import { createEmptyStats } from '../utils/constants.js';
import {
  universityPool,
  highSchoolPool,
  clearUniversityPool,
  clearHighSchoolPool,
} from '../state/schoolPools.js';
export {
  HIGH_SCHOOL_CLASS_SIZE,
  batTaperHigh,
  generateHighSchoolClass,
  assignCareerPaths,
} from './schoolPool/highSchoolPlayers.js';
export {
  processHighSchoolNPBDraft,
  balanceRankByPosition,
  distributeHighSchoolGraduates,
} from './schoolPool/highSchoolPaths.js';
export {
  getHighSchoolTryoutCandidates,
  getHighSchoolEliteTryoutCandidates,
  getHighSchoolToolTryoutCandidates,
  getUniversitySeniorTryoutCandidates,
  removeDraftedFromGraduatePools,
} from './schoolPool/schoolTryouts.js';
export {
  processUniversityYear,
  enrollInUniversity,
  applyUniversityYear,
  countUniversityStudents,
  absorbUniversityPoolIntoRosters,
  seedInitialUniversityClasses,
} from './schoolPool/universityYear.js';
export { warmUpPlayerPipeline } from './schoolPool/pipelineWarmUp.js';

/**
 * セーブ/ロード用: 大学プール+高校生プールをシリアライズ
 */
function clonePlayerLite(p) {
  const clone = {};
  for (const key of Object.keys(p)) {
    if (key === 'seasonStats' || key === 'careerStats' || key === 'gameLog' || key === 'lastAtBat' || key === 'lastPitch') continue;
    const v = p[key];
    clone[key] = (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
  }
  return clone;
}

export function serializeUniversityPool() {
  const uni = {};
  for (const [year, cohort] of Object.entries(universityPool)) {
    uni[year] = cohort.map(entry => {
      const e = { ...entry };
      if (e.player) e.player = clonePlayerLite(e.player);
      return e;
    });
  }
  const hs = {
    players: (highSchoolPool.players || []).map(clonePlayerLite),
    year: highSchoolPool.year
  };
  return { university: uni, highSchool: hs };
}

/**
 * セーブ/ロード用: シリアライズされたデータから復元
 */
export function deserializeUniversityPool(data) {
  clearUniversityPool();
  clearHighSchoolPool();
  if (!data) return;

  // ⚠ 保存ではプールの選手の成績欄を落としている（まだ試合に出ていないので空）。
  //    ロードで戻さないと、大学・社会人・ドラフトで名簿に入った選手が成績欄の無いまま
  //    年度替わりを迎え、通算成績が作られなかった（実測で通算成績の無い選手が約2700人）
  const restoreStats = (player) => {
    if (!player || typeof player !== 'object') return;
    if (!player.seasonStats) player.seasonStats = createEmptyStats();
    if (!player.careerStats) player.careerStats = createEmptyStats();
  };
  // 後方互換: 旧形式（大学プールのみ）の場合
  // ⚠ 旧形式でも成績欄を戻すこと（新形式と同じ理由）
  if (!data.university && !data.highSchool) {
    Object.entries(data).forEach(([year, cohort]) => {
      universityPool[year] = cohort;
      if (Array.isArray(cohort)) cohort.forEach(entry => restoreStats(entry?.player));
    });
    return;
  }

  if (data.university) {
    Object.entries(data.university).forEach(([year, cohort]) => {
      universityPool[year] = cohort;
      if (Array.isArray(cohort)) cohort.forEach(entry => restoreStats(entry?.player));
    });
  }
  if (data.highSchool) {
    highSchoolPool.players = data.highSchool.players || [];
    highSchoolPool.year = data.highSchool.year || 0;
    highSchoolPool.players.forEach(restoreStats);
  }
}
