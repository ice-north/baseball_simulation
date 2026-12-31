// 当日の実試合・順位・成績の記録。UIとサーバーで同じ経路を使う。
import { TEAMS_DATA } from '../teams-data.js';
import { SEASON_PHASES, updatePlayoffProgress, standingWinRate, compareStandings } from '../season/seasonManager.js';
import { getScheduleByDate } from '../season/scheduleGenerator.js';
import { autoSimulateGame } from './autoSimulation.js';
import { scheduledGameSeed } from './rng.js';
import { decisionsFromResult } from './pitcherDecisions.js';
import { drain } from '../utils/steps.js';
import { slimResult } from './storedResults.js';

export const simulateScheduledGamesOnDate = (...args) => drain(scheduledGameSteps(...args));
/** 1試合ごとに区切れる形（`utils/steps.js`） */
export function* scheduledGameSteps(sData, recording = null, { settleDraws = true } = {}) {
  const gamesOnDate = getScheduleByDate(sData.schedule, sData.currentDate);
  if (gamesOnDate.length === 0) return { data: sData, results: [] };
  let updatedSchedule = [...sData.schedule];
  const scheduleIndexById = new Map(sData.schedule.map((game, index) => [game.id, index]));
  let updatedStandings = sData.standings.map(entry => ({ ...entry }));
  let updatedResults = [...sData.results];
  const gameResults = [];
  for (const game of gamesOnDate) {
    if (game.result) continue;
    const homeTeam = TEAMS_DATA[game.home];
    const awayTeam = TEAMS_DATA[game.away];
    if (!homeTeam || !awayTeam) continue;
    const seed = scheduledGameSeed(game);
    const observer = recording?.begin(game);
    // 一人用（記録を取らない）だけ、完投・完封と打順・守備位置を数える（`gameSlots.js`。オンラインは記録から数える）
    const result = autoSimulateGame(game.home, game.away, false, seed, observer, { soloStats: !recording });
    recording?.finish(game, result, observer);
    const decisions = result.decisions || decisionsFromResult(result);
    // 記録は autoSimulateGame が済ませている（二重に積まない）
    const scheduleIndex = scheduleIndexById.get(game.id) ?? -1;
    const decisionsForDisplay = {
      winningPitcher: decisions.winningPitcher ? { id: decisions.winningPitcher.id, name: decisions.winningPitcher.name } : null,
      losingPitcher: decisions.losingPitcher ? { id: decisions.losingPitcher.id, name: decisions.losingPitcher.name } : null,
      savePitcher: decisions.savePitcher ? { id: decisions.savePitcher.id, name: decisions.savePitcher.name } : null,
      holdPitchers: decisions.holdPitchers.map(p => ({ id: p.id, name: p.name }))
    };
    const whole = { ...result, pitcherChanges: result.pitcherChanges || [], decisions: decisionsForDisplay };
    // オンラインは、記録を作り終えてから保存の前に外す（`server/engine/days.mjs` の `slimStoredResults`）
    const resultWithChanges = recording ? whole : slimResult(whole);
    if (scheduleIndex !== -1) updatedSchedule[scheduleIndex] = { ...game, rngSeed: seed, result: resultWithChanges };
    gameResults.push({ gameId: game.id, home: game.home, away: game.away, homeScore: result.homeScore, awayScore: result.awayScore, winner: result.winner, decisions, pitcherChanges: result.pitcherChanges || [] });
    updatedResults.push({ gameId: game.id, date: { ...sData.currentDate }, home: game.home, away: game.away, result: resultWithChanges });
    const standingHome = updatedStandings.find(s => s.team === game.home);
    const standingAway = updatedStandings.find(s => s.team === game.away);
    if (game.phase !== SEASON_PHASES.PLAYOFFS && standingHome && standingAway) {
      standingHome.gamesPlayed++; standingAway.gamesPlayed++;
      if (result.homeScore > result.awayScore) { standingHome.wins++; standingAway.losses++; }
      else if (result.awayScore > result.homeScore) { standingAway.wins++; standingHome.losses++; }
      else { standingHome.draws = (standingHome.draws || 0) + 1; standingAway.draws = (standingAway.draws || 0) + 1; }
      standingHome.winRate = standingWinRate(standingHome);
      standingAway.winRate = standingWinRate(standingAway);
    }
    yield;
  }
  updatedStandings.sort(compareStandings);
  let updatedData = { ...sData, schedule: updatedSchedule, standings: updatedStandings, results: updatedResults };
  // プレーオフ進行を更新（シリーズ決着・TBD確定）
  if (sData.phase === SEASON_PHASES.PLAYOFFS) {
    // 対人版は引き分けで未決着なら再試合を足すので、ここでは決めない（settleDraws: false）
    updatedData = updatePlayoffProgress(updatedData, { settleDraws });
  }
  return { data: updatedData, results: gameResults };
}
