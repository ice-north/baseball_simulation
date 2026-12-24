// ============================================================
// 采配した大会の試合の結果を、その大会の表に書く
//
// ここが書くのは「自分の試合の結果」と、本戦が決着したときの優勝・準優勝だけ。
// 地区予選の続き（代表の確定・敗者復活を組む・ほかの球団の試合）は、試合を任せたときと同じく
// 日を進める処理（toshitaikou.js の simulateQualifierOnDate）が行う。
// ⚠ 以前はここで敗者復活まで全部自動で消化していて、采配して負けたときだけ敗者復活に出られなかった
//    （総合監査 2026-12-22）。
// ============================================================
import { isBracketComplete, getBracketRankings, recordResult } from '../corporate/toshitaikou.js';

/** 大会の種類（seasonData の項目名）。試合前の窓が渡す試合の情報から決める */
export const tournamentKeyOf = ({ type, bracketType } = {}) => {
  if (type === 'university_championship') return 'universityChampionship';
  if (type === 'meiji_jingu') return 'meijiJingu';
  if (bracketType === 'regional_tournament') return 'regionalTournament';
  if (bracketType?.startsWith('club_senshuken')) return 'clubSenshuken';
  if (bracketType?.startsWith('nihon_senshuken')) return 'nihonSenshuken';
  return 'toshitaikou';
};

const ALL_KEYS = ['universityChampionship', 'meijiJingu', 'regionalTournament', 'nihonSenshuken', 'clubSenshuken', 'toshitaikou'];
const MAIN_TYPES = new Set(['nihon_senshuken', 'club_senshuken', 'main_tournament']);

// どの表の試合か
const bracketOf = (data, key, pending) => {
  if (key === 'universityChampionship' || key === 'meijiJingu') return data.bracket;
  if (key === 'regionalTournament') return data.brackets?.[pending.regionId]?.bracket;
  if (MAIN_TYPES.has(pending.bracketType)) return data.mainTournament?.bracket;
  const qualifier = data.qualifiers?.[pending.regionId];
  return pending.bracketType?.includes('losers') ? qualifier?.losersBracket : qualifier?.mainBracket;
};

/**
 * @param {object} seasonData
 * @param {string|undefined} key 大会（tournamentKeyOf）。⚠ 必ず渡すこと。無いと、途中で落ちて残った
 *   ほかの大会の印（pendingMatch）に書くことがある（前の版から続いた試合だけ、印のある大会を探す）
 * @param {{ winnerName: string, scoreArr: number[], box?: object }} outcome
 * @returns 書いた後の seasonData（大会の試合でなければ null）
 */
export function applyManagedTournamentResult(seasonData, key, { winnerName, scoreArr, box = null }) {
  const found = key || ALL_KEYS.find(k => seasonData[k]?.pendingMatch);
  const pending = seasonData[found]?.pendingMatch;
  if (!pending) return null;
  const data = { ...seasonData[found], pendingMatch: null };
  const bracket = bracketOf(data, found, pending);
  if (bracket) recordResult(bracket, pending.roundIdx, pending.matchIdx, winnerName, scoreArr, box);

  if (bracket && isBracketComplete(bracket)) {
    const [champion = null, runnerUp = null] = getBracketRankings(bracket);
    if (found === 'regionalTournament') {
      Object.assign(data.brackets[pending.regionId], { champion, phase: 'done' });
      const regions = Object.values(data.brackets);
      if (regions.every(r => r.phase === 'done')) {
        data.champions = regions.map(r => r.champion).filter(Boolean);
        data.phase = 'done';
      }
    } else if (bracket === data.bracket) {
      Object.assign(data, { champion, runnerUp, phase: 'done' });
    } else if (MAIN_TYPES.has(pending.bracketType)) {
      Object.assign(data.mainTournament, { champion, runnerUp, phase: 'done' });
      Object.assign(data, { champion, runnerUp }, found === 'toshitaikou' ? { mainDone: true } : { phase: 'done' });
    }
  }
  return { ...seasonData, [found]: data };
}
