// ============================================================
// 年間進行システム - yearProgressionSystem.js
// シーズン終了処理、年度更新、引退、解雇
// ============================================================

// 成長・衰退の計算は growthSystem.js に抽出。

// CPU並行世界のロスター管理（大学卒業/新入生・社会人/独立の戦力外/補充）は rosterProgression.js に抽出

import { departProPicks } from './proPicks.js';
import {
  compareStandings,
  qualifiedPA,
  titleGamesOf,
  qualifiedOuts,
  plateAppearances,
  createSeasonData,
  initializeStandings,
} from './seasonManager.js';
import { processNpbCareers } from '../game/npbCareer.js';
import {
  generateHighSchoolClass,
  HIGH_SCHOOL_CLASS_SIZE,
  absorbUniversityPoolIntoRosters,
  processUniversityYear,
  distributeHighSchoolGraduates,
  enrollInUniversity,
  enrollReservedFreshmen,
} from './universityPool.js';
import { highSchoolPool } from '../state/schoolPools.js';
import { initializeUniversityLeagues } from '../university/universityLeagueManager.js';
import { getUniversityLeagueSchedule, getUniversityLeagueStandings } from '../university/universityInit.js';
import { WORLD_DATA } from '../corporate/worldData.js';
import { releasedPlayersPool } from '../teams-data.js';
import { addToReleasedPool } from '../state/pools.js';
import {
  updateGrowthModifiers,
  applyAgeCurveChanges,
  applyCorporatePlayerGrowth,
  applyPositionShifts,
  applyFreeAgentGrowth,
} from './growthSystem.js';
import {
  processUniversityTeamGraduation,
  markFreshRoute,
  processLowerTierTurnover,
  releaseCPUCorporatePlayers,
  replenishCorporateRosters,
  replenishIndependentLeagueRosters,
} from './rosterProgression.js';
import {
  applyUniversityReputationDecay,
  applyReputationDecay,
  updateAllRanks,
  updateAllTournamentBudgetBonuses,
  advanceSponsors,
  resetIndependentLeagueSchedules,
} from '../corporate/corporateInit.js';
import { advanceStaffYear } from '../corporate/staffData.js';
import { eraOf, formatRate } from '../utils/pitchingRates.js';
import {
  routeUniversityGraduates,
  supplyClubTeams,
  trimReleasedPool,
  copyGraduateDestinations,
  carryOverSeasonRecords,
  renewWorldLeagues,
} from './yearEnd/offseasonRoutes.js';
import { simulateParallelWorldStats } from './yearEnd/parallelWorldStats.js';
import { clearSeasonStats, collectAllPlayers, recordAwardsToPlayers, resetSeasonStats } from './yearEnd/playerSeason.js';
import { processRetirements } from './yearEnd/retirement.js';
export { cleanupPlayerReferences, releasePlayer, finalizePlayerSeason } from './yearEnd/playerSeason.js';
export {
  draftAbilityScore,
  checkNPBDraftEligibility,
  computeSeasonAwardBonuses,
} from './yearEnd/draftEligibility.js';
export { checkHallOfFame, checkRetirement, processRetirements } from './yearEnd/retirement.js';

export { TRAINING_MENUS, SUB_TRAINING_MENUS, executeTeamCampTraining, executeSubTraining, executeCampTraining, ALL_PITCH_TYPES, getPitchTypeName, FORM_PITCH_AFFINITY, calcSecondAffinity, updateAllPlayersExperience, applyMotivationEffect, applyBatteryMentalEffect } from './campTraining.js';

export { DISPATCH_DESTINATIONS, DISPATCH_LIMITS, calcPlayerOverall, checkDispatchEligibility, executeDispatchTraining, resolveDispatchTraining, getUniversityDispatchOptions, getAvailableDispatchKeys } from './dispatchSystem.js';

/**
 * 4月: 高校3年生を生成して高校生プールに格納
 * シーズン開始時に呼び出される
 * @param {number} year - ゲーム内年度
 * @returns {number} 生成人数
 */
export function generateAprilHighSchoolClass(year) {
  if (highSchoolPool.year === year && highSchoolPool.players.length > 0) {
    return highSchoolPool.players.length;
  }
  const players = generateHighSchoolClass(year, HIGH_SCHOOL_CLASS_SIZE);
  highSchoolPool.players = players;
  highSchoolPool.year = year;
  return players.length;
}

// タイトルを決めたとき（`processSeasonEnd`）と同じ球団の選手から、規定の元の試合数を出す
const titleGames = (allTeams, settings, schedule) => titleGamesOf(settings, schedule,
  (settings?.teamNames?.length ? settings.teamNames : Object.keys(allTeams)).flatMap((name) => allTeams[name]?.players || []));

/**
 * シーズン終了処理
 */
export function processSeasonEnd(seasonData, allTeams) {
  const awards = {
    champion: null, battingChampion: null, homeRunKing: null,
    rbiKing: null, stolenBaseKing: null, eraChampion: null,
    winsLeader: null, savesLeader: null, strikeoutKing: null
  };

  if (seasonData.standings && seasonData.standings.length > 0) {
    // 順位表・プレーオフと同じ並べ方（勝率→勝利数）。以前はここだけ勝利数が先で、
    // 引き分けの多いチームの扱いが順位表と食い違っていた
    const sortedStandings = [...seasonData.standings].sort(compareStandings);
    awards.champion = sortedStandings[0].team;
  }

  // 大学/社会人モード等では自チームリーグのみを対象にする
  const eligibleTeamNames = seasonData.settings?.teamNames;
  const filteredTeams = eligibleTeamNames?.length
    ? Object.fromEntries(Object.entries(allTeams).filter(([name]) => eligibleTeamNames.includes(name)))
    : allTeams;
  const allPlayers = collectAllPlayers(filteredTeams);
  // 規定はシーズンの長さに連動させる（定義は seasonManager に一本化してある）。
  // 以前は 100打数 / 30 の固定値で、しかも 30 は**アウト数＝10回**だったため
  // 17回で防御率0.00の中継ぎが防御率王になっていた
  const totalGames = titleGamesOf(seasonData.settings, seasonData.schedule, allPlayers);
  const minPA = qualifiedPA(totalGames);
  const minOuts = qualifiedOuts(totalGames);
  const qualifiedBatters = allPlayers.filter(p => plateAppearances(p.seasonStats.batting) >= minPA);
  const qualifiedPitchers = allPlayers.filter(p => (p.seasonStats.pitching.inningsPitched || 0) >= minOuts);

  const findLeader = (players, getValue, ascending = false) => {
    if (players.length === 0) return null;
    return players.reduce((best, p) =>
      ascending ? (getValue(p) < getValue(best) ? p : best) : (getValue(p) > getValue(best) ? p : best)
    );
  };
  const toAward = (player, statObj) => player ? { id: player.id, name: player.name, team: player.teamName, ...statObj } : null;
  const getBattingAvg = (p) => p.seasonStats.batting.atBats > 0 ? p.seasonStats.batting.hits / p.seasonStats.batting.atBats : 0;
  const getEra = (p) => eraOf(p.seasonStats.pitching) ?? 99.99;

  if (qualifiedBatters.length > 0) {
    const ba = findLeader(qualifiedBatters, getBattingAvg);
    awards.battingChampion = toAward(ba, { avg: getBattingAvg(ba).toFixed(3) });
    const hr = findLeader(qualifiedBatters, p => p.seasonStats.batting.homeruns);
    awards.homeRunKing = toAward(hr, { homeruns: hr.seasonStats.batting.homeruns });
    const rbi = findLeader(qualifiedBatters, p => p.seasonStats.batting.rbis);
    awards.rbiKing = toAward(rbi, { rbis: rbi.seasonStats.batting.rbis });
    const sb = findLeader(qualifiedBatters, p => p.seasonStats.batting.stolenBases);
    awards.stolenBaseKing = toAward(sb, { stolenBases: sb.seasonStats.batting.stolenBases });
  }

  if (qualifiedPitchers.length > 0) {
    const eraL = findLeader(qualifiedPitchers, getEra, true);
    awards.eraChampion = toAward(eraL, { era: getEra(eraL).toFixed(2) });
    const winsL = findLeader(qualifiedPitchers, p => p.seasonStats.pitching.wins);
    awards.winsLeader = toAward(winsL, { wins: winsL.seasonStats.pitching.wins });
    const soL = findLeader(qualifiedPitchers, p => p.seasonStats.pitching.strikeouts);
    awards.strikeoutKing = toAward(soL, { strikeouts: soL.seasonStats.pitching.strikeouts });
  }

  const savesL = findLeader(allPlayers, p => p.seasonStats.pitching.saves || 0);
  if (savesL && (savesL.seasonStats.pitching.saves || 0) > 0) {
    awards.savesLeader = toAward(savesL, { saves: savesL.seasonStats.pitching.saves });
  }

  return awards;
}

/**
 * ランキングのスナップショットを生成（シーズン確定時に呼び出し）
 * プレーオフ後にseasonDataに保存し、選手が引退/解雇されても成績が残る
 */
export function snapshotRankings(allTeams, eligibleTeamNames) {
  const filteredTeams = eligibleTeamNames?.length
    ? Object.fromEntries(Object.entries(allTeams).filter(([name]) => eligibleTeamNames.includes(name)))
    : allTeams;
  const allPlayers = collectAllPlayers(filteredTeams);

  const buildRanking = (filterFn, getValue, formatValue, ascending = false) => {
    return allPlayers.filter(filterFn)
      .map(p => {
        const sv = getValue(p);
        return { rank: 0, name: p.name, team: p.teamName, value: formatValue ? formatValue(sv) : sv, sortValue: sv };
      })
      .sort((a, b) => ascending ? a.sortValue - b.sortValue : b.sortValue - a.sortValue)
      .slice(0, 10)
      .map((p, i) => ({ ...p, rank: i + 1 }));
  };

  const hasBatAB = p => p.seasonStats?.batting?.atBats > 0;
  const hasIP = p => p.seasonStats?.pitching?.inningsPitched > 0;

  const getOPS = p => {
    const s = p.seasonStats.batting;
    const obp = (s.hits + s.walks + (s.hitByPitch || 0)) / (s.atBats + s.walks + (s.hitByPitch || 0));
    const totalBases = (s.hits - (s.doubles || 0) - (s.triples || 0) - s.homeruns) + (s.doubles || 0) * 2 + (s.triples || 0) * 3 + s.homeruns * 4;
    return obp + totalBases / s.atBats;
  };
  const getWHIP = p => {
    const s = p.seasonStats.pitching;
    return ((s.hits || 0) + (s.walks || 0)) / (s.inningsPitched / 3);
  };

  return {
    battingAverage: buildRanking(hasBatAB, p => p.seasonStats.batting.hits / p.seasonStats.batting.atBats, v => v.toFixed(3)),
    homeRuns: buildRanking(p => p.seasonStats?.batting?.homeruns > 0, p => p.seasonStats.batting.homeruns),
    rbis: buildRanking(p => p.seasonStats?.batting?.rbis > 0, p => p.seasonStats.batting.rbis),
    stolenBases: buildRanking(p => p.seasonStats?.batting?.stolenBases > 0, p => p.seasonStats.batting.stolenBases),
    ops: buildRanking(hasBatAB, getOPS, v => v.toFixed(3)),
    era: buildRanking(hasIP, p => eraOf(p.seasonStats.pitching), v => formatRate(v), true),
    whip: buildRanking(hasIP, getWHIP, v => v.toFixed(2), true),
    wins: buildRanking(p => p.seasonStats?.pitching?.wins > 0, p => p.seasonStats.pitching.wins),
    holds: buildRanking(p => p.seasonStats?.pitching?.holds > 0, p => p.seasonStats.pitching.holds),
    saves: buildRanking(p => p.seasonStats?.pitching?.saves > 0, p => p.seasonStats.pitching.saves),
  };
}

/**
 * 全選手の年齢を1歳増やす
 * @param {Object} allTeams - 全チームデータ
 * @returns {Object} - 更新されたチームデータ
 */
export function updateAllPlayerAges(allTeams) {
  const updatedTeams = {};

  Object.entries(allTeams).forEach(([teamName, team]) => {
    updatedTeams[teamName] = {
      ...team,
      players: team.players.map(player => ({
        ...player,
        age: (player.age || 20) + 1
      }))
    };
  });

  return updatedTeams;
}

/**
 * 次年度への完全移行
 * @param {Object} seasonData - 現在のシーズンデータ
 * @param {Object} allTeams - 全チームデータ
 * @returns {Object} - { newSeasonData, updatedTeams, awards, retirements }
 */
export function advanceToNextYear(seasonData, allTeams, { playedTeamNames = [], onlineTeamNames = null } = {}) {
  // オンラインの対人リーグの球団（自然成長の式を分ける。`growthSystem` の `CATEGORY_GROWTH.online`）
  const online = onlineTeamNames ? new Set(onlineTeamNames) : null;
  // 終わった年に指揮していた側の設定（年度末に監督を移籍すると settings は移籍先のものになる）
  const played = seasonData._playedSettings || seasonData.settings;

  // 10月のドラフトで指名された選手が、年の終わりにチームを離れる（年度更新のどの手順よりも前）
  departProPicks(allTeams);

  // 0. プロへ送り出した教え子のキャリアを1年進める（NPBは観るだけの階層）
  const npbYear = seasonData.settings?.year || seasonData.year || 1;
  processNpbCareers(allTeams, npbYear);

  // 0.4. 今オフの入団の印を消す（スカウト候補から外すためだけの一時フラグ）
  for (const t of Object.values(allTeams)) for (const p of (t?.players || [])) delete p._justRecruited;

  // 0.5. 仮置きのプールに残った在学生を名簿へ（旧セーブの移行。大学生の実体は名簿ひとつ）
  //      ⚠ 加齢（4）より前に置くこと——名簿の選手として一緒に歳を取らせる
  absorbUniversityPoolIntoRosters(allTeams, seasonData.year);

  // 1. シーズン終了処理（表彰）
  // ドラフト前にfrozenAwardsが確定済みならそれを使用（指名選手がランキングから消えるのを防ぐ）
  const awards = seasonData.frozenAwards || processSeasonEnd(seasonData, allTeams);

  // 2. タイトルを選手に記録
  let updatedTeams = recordAwardsToPlayers(allTeams, awards, titleGames(allTeams, played, seasonData.schedule), played?.teamNames);

  // 2.5. 成長率変動を更新（疲労酷使ペナルティ・優勝ボーナス）
  updateGrowthModifiers(updatedTeams, awards);

  // 2.6. 年度末の注目度減衰を適用してからランク判定
  for (const teamData of Object.values(updatedTeams)) {
    if (teamData?.corporateData) {
      if (teamData.independentLeagueId) {
        applyUniversityReputationDecay(teamData);
      } else {
        applyReputationDecay(teamData);
      }
    }
    if (teamData?.universityData) {
      applyUniversityReputationDecay(teamData);
    }
  }
  let rankChanges = [];
  let staffRetirements = [];
  rankChanges = updateAllRanks(seasonData);
  // 2.7. その年の全国大会の成績 → 翌年の予算の「大会成績ボーナス」（毎年置き換え。足し込まない）
  updateAllTournamentBudgetBonuses(seasonData, updatedTeams);
  if (seasonData.settings?.corporateMode) {
    const userTeamName = Object.keys(updatedTeams)[0];
    for (const [teamName, teamData] of Object.entries(updatedTeams)) {
      if (teamData?.corporateData) {
        advanceSponsors(teamData.corporateData);
        const isUser = teamName === userTeamName;
        const retired = advanceStaffYear(teamData.corporateData.staff, !isUser, teamData.corporateData.rank);
        if (isUser && retired.length > 0) {
          staffRetirements = retired;
        }
        // 赤字ペナルティは11/30のBudgetSettlementScreenで適用済み
        teamData.corporateData.scoutMissions = [];
        teamData.corporateData.scoutTasks = {};
        teamData.corporateData.favoritePlayerIds = {};
        teamData.corporateData.autoInvestFilter = null;
      }
    }
  }

  // 2.8. ランキングをスナップショット（ドラフト前に確定済みならそのまま使用）
  if (!seasonData.finalRankings) {
    seasonData.finalRankings = snapshotRankings(updatedTeams);
  }

  // 3. シーズン統計を通算に加算してリセット
  updatedTeams = resetSeasonStats(updatedTeams, seasonData.year);

  // 3.5. CPU並行世界チームにシーズン成績を注入
  // resetSeasonStats後に入れることで通算成績に正しく積み上がり、
  // 以降の引退判定(step5)・成長計算(step4.6)でも使われる
  // ⚠ **本当に試合をしたチームには入れないこと**。独立リーグで遊ぶときの同じリーグの
  //    球団（`settings.teamNames`）と、日程を持って毎日試合を消化する並行世界の
  //    独立リーグは、本物の成績を持っている。ここで作り物を入れると、その成績が
  //    翌シーズンの開幕から乗ったまま本物の試合が足されていた（実測：開幕前で
  //    1球団の打数が2,700前後）。成績の一覧・タイトル争いが最初から壊れる
  const playedTeams = [
    ...playedTeamNames,
    ...(played?.teamNames || []),
    // 大学の春の入替で上がり、秋を自分のリーグで戦った球団（teamNames は春の部のまま）
    ...(seasonData.standings || []).map(s => s.team),
    ...Object.values(WORLD_DATA.independentLeagues || {})
      .filter(league => league?.schedule?.length)
      .flatMap(league => league.teams || []),
  ];
  simulateParallelWorldStats(updatedTeams, playedTeams, { mark: !online });

  // 4. 選手の年齢を更新
  updatedTeams = updateAllPlayerAges(updatedTeams);
  // 自由契約選手も加齢（チームなしだが時間は経過する）
  releasedPlayersPool.forEach(p => { p.age = (p.age || 20) + 1; });

  // 4.5. 年齢カーブによる成長・衰退を適用
  const { updatedTeams: teamsAfterAgeCurve, ageReports } = applyAgeCurveChanges(updatedTeams, { online });
  updatedTeams = teamsAfterAgeCurve;

  // 4.6. 社会人/独立チームの若手選手に実戦経験による成長を適用
  applyCorporatePlayerGrowth(updatedTeams, { online });

  // 4.65. 加齢で守備範囲が落ちた選手を易しい守備位置へ移す（捕手→一塁、遊撃→三塁…）
  applyPositionShifts(updatedTeams);

  // 4.7. 自由契約選手の自主トレ成長（クラブ所属と同等: discipline主導・環境なし）
  applyFreeAgentGrowth(releasedPlayersPool);

  // 5. 引退処理
  const { updatedTeams: teamsAfterRetirement, retirements } = processRetirements(updatedTeams, seasonData.year);

  // 5.5. 大学プール処理: 在学生の成長 + 卒業生を排出
  const currentYear = seasonData.year;
  const { graduates: uniGraduates, report: uniReport } = processUniversityYear(currentYear);
  // 卒業生の進路を能力別に振り分け
  // NPBドラフト漏れの大学卒業生 → 社会人候補 / 独立候補 / 引退
  // ⚠ 大学モードでは TEAMS_DATA に居ない222校の在学生がここ（プール）を通る。
  //    名簿側（`processUniversityTeamGraduation`）と同じく群ごとの z で比べること
  //    （旧式は投手 `(球速-120)×1.5+…` 対 野手 `ミート+パワー+…` の別スケール）
  const gradScored = routeUniversityGraduates(uniGraduates, currentYear);

  // 5.55. 大学チームの4年生卒業＋ロスター入れ替え
  // universityMode だけでなく社会人/独立モードでもTEAMS_DATA大学チームがある場合に実行
  // ※distributeHighSchoolGraduates より先に実行してプールから一般入部を選出する
  let universityGraduationReport = null;
  const hasPopulatedUniversityTeams = Object.values(teamsAfterRetirement).some(
    t => t?.universityData && (t.players?.length || 0) > 0
  );
  if (hasPopulatedUniversityTeams) {
    universityGraduationReport = processUniversityTeamGraduation(teamsAfterRetirement, seasonData, currentYear);
  }

  // 5.6. 高校生プールの残り（ドラフト漏れ）をランク別に進路振り分け
  // 高校生プールは4月に生成、10月ドラフトで上位が除去済み
  let hsDistribution = { university: {}, corporate: [], independent: [], retired: [] };
  if (highSchoolPool.players.length > 0) {
    hsDistribution = distributeHighSchoolGraduates(currentYear + 1);
    // ランク別に大学入学
    // ⚠ 名簿は `teamsAfterRetirement` 側に入れる（呼び出し側がこれで TEAMS_DATA を書き戻す）
    enrollInUniversity(hsDistribution.university, currentYear + 1, teamsAfterRetirement);
    enrollReservedFreshmen(currentYear + 1, teamsAfterRetirement);
    // 社会人候補はリリースプールへ
    hsDistribution.corporate.forEach(p => {
      p.isStarter = false;
      p.battingOrder = 0;
      markFreshRoute(p, 'highschool', currentYear);   // 企業の入団ルート（高卒）
      addToReleasedPool(p);
    });
    // 独立候補もリリースプールへ
    hsDistribution.independent.forEach(p => {
      p.isStarter = false;
      p.battingOrder = 0;
      markFreshRoute(p, 'highschool', currentYear);
      addToReleasedPool(p);
    });
  }

  // 5.7. 独立・クラブの新陳代謝（独立は25歳から去り、実力があれば社会人・クラブへ。
  //      クラブは年齢で引退）。⚠ 補充（5.8〜）より前に置くこと——空いた枠を
  //      同じオフの新卒で埋めるため。自リーグは ContractScreen が担当するので除外
  {
    const turnover = processLowerTierTurnover(teamsAfterRetirement, currentYear, played?.teamNames || []);
    retirements.push(...turnover.retirements);
  }

  // 5.75. CPU社会人・独立チームの自動戦力外通告（非社会人モードのみ）
  // 社会人モードは CorporateDepartureScreen の AI 放出処理が担当するため除外
  if (!played?.corporateMode) {
    // 自リーグは ContractScreen（11/9）が担当済みなので除外する
    releaseCPUCorporatePlayers(teamsAfterRetirement, currentYear, played?.teamNames || []);
  }

  // ━━━ 入団優先度: S社会人 → A社会人 → 独立リーグ → B社会人 → C/D社会人 → クラブ ━━━

  // 5.8a. S/Aランク社会人AIチームのロスター補充（最優先: 高品質選手を先に確保）
  replenishCorporateRosters(teamsAfterRetirement, currentYear, ['S', 'A']);

  // 5.8b. 独立リーグAIチームの補充（S/Aに続いてプールから選択）
  replenishIndependentLeagueRosters(teamsAfterRetirement, currentYear);

  // 5.9. B/C/DランクAIチームのロスター補充（独立リーグ後の残り選手。C/Dはプロ意識・成長率も考慮）
  replenishCorporateRosters(teamsAfterRetirement, currentYear, ['B', 'C', 'D']);

  // 5.92. クラブチームへの選手供給（最後の受け皿: 社会人・独立に入れなかった選手）
  // ※旧 step 5.65 から移動 — クラブが最下位優先度になるよう社会人/独立の後に処理
  supplyClubTeams(teamsAfterRetirement, { currentYear, universityGraduationReport, gradScored, hsDistribution });

  // 5.95. リリースプール整理: 33歳以上を先に除去してからサイズ上限を適用
  trimReleasedPool(seasonData);

  // 5.98. 卒業レポートに nextYearTeam を転記（5.9/5.92 の配属完了後）
  // 実際の配属先チームのタイプに合わせて path ラベルも更新する
  copyGraduateDestinations(universityGraduationReport, teamsAfterRetirement);

  // 6. 新シーズンデータ作成
  const newYear = seasonData.year + 1;
  const newSeasonData = createSeasonData(newYear);
  newSeasonData.settings = { ...seasonData.settings };

  carryOverSeasonRecords(seasonData, newSeasonData, { awards, universityGraduationReport, teams: teamsAfterRetirement });

  // 年齢カーブの結果を新シーズンデータに保存（キャンプ画面で表示用）
  newSeasonData.ageReports = ageReports;
  // 大学プールの状態を記録
  const uniEnrollCount = Object.values(hsDistribution.university).reduce((sum, arr) => sum + arr.length, 0);
  const gradCorpCount = gradScored.filter(e => e.player.postGradPath === 'corporate').length;
  const gradIndCount = gradScored.filter(e => e.player.postGradPath === 'independent').length;
  const gradRetiredCount = gradScored.filter(e => e.player.postGradPath === 'retired').length;
  newSeasonData.universityReport = {
    graduated: uniReport.graduated,
    newEnrollment: uniEnrollCount,
    corporateCount: hsDistribution.corporate.length,
    independentCount: hsDistribution.independent.length,
    retiredCount: hsDistribution.retired.length,
    growing: uniReport.grown,
    gradPaths: { corporate: gradCorpCount, independent: gradIndCount, retired: gradRetiredCount },
  };

  // 大学リーグの入替戦 → 新シーズン初期化 + 社会人トーナメント結果リセット
  const universityPromotions = renewWorldLeagues(seasonData, newSeasonData);

  // 大学モード: リーグ再初期化後にスケジュール・順位表を設定
  if (seasonData.settings?.universityMode) {
    const regionId = seasonData.settings.universityRegion;
    newSeasonData.schedule = getUniversityLeagueSchedule(regionId);
    // 入替でユーザーの部が変わった場合、settings.teamNamesも更新
    const leagueTeams = WORLD_DATA.universityLeague?.leagueTeams || seasonData.settings.teamNames;
    leagueTeams.filter(name => !playedTeams.includes(name)).forEach(name => clearSeasonStats(teamsAfterRetirement[name]));
    newSeasonData.standings = getUniversityLeagueStandings(regionId, leagueTeams);
    newSeasonData.settings.teamNames = [...leagueTeams];
    newSeasonData.settings.teamsCount = leagueTeams.length;
    newSeasonData.settings.teamAbbreviations = leagueTeams.map(n => n.slice(0, 3));
  }

  // ランク変動レポートを新シーズンデータに保存
  if (rankChanges.length > 0) {
    newSeasonData.rankChanges = rankChanges;
  }

  // スタッフ退職レポートを新シーズンデータに保存
  if (staffRetirements.length > 0) {
    newSeasonData.staffRetirements = staffRetirements;
  }

  // 赤字ペナルティレポート（BudgetSettlementScreenで設定済みの場合のみ引き継ぐ）
  if (seasonData.deficitPenalties?.length > 0 && seasonData.settings?.corporateMode) {
    newSeasonData.deficitPenalties = seasonData.deficitPenalties;
  }

  if (universityPromotions.length > 0) {
    newSeasonData.universityPromotions = universityPromotions;
  }

  return {
    newSeasonData,
    updatedTeams: teamsAfterRetirement,
    awards,
    retirements,
    ageReports,
    rankChanges,
    universityGraduationReport,
    universityPromotions,
  };
}

/**
 * 箱庭モード用の次年度移行
 * 成長・加齢・引退をスキップし、表彰とスタッツリセットのみ行う
 * @param {Object} seasonData - 現在のシーズンデータ
 * @param {Object} allTeams - 全チームデータ
 * @returns {Object} - { newSeasonData, updatedTeams, awards, retirements: [] }
 */
export function advanceToNextYearSandbox(seasonData, allTeams) {
  // 1. シーズン終了処理（表彰）- 確定済みのfrozenAwardsがあればそれを使用
  const awards = seasonData.frozenAwards || processSeasonEnd(seasonData, allTeams);

  // 2. タイトルを選手に記録
  let updatedTeams = recordAwardsToPlayers(allTeams, awards, titleGames(allTeams, seasonData.settings, seasonData.schedule), seasonData.settings?.teamNames);

  // 3. シーズン統計を通算に加算してリセット
  updatedTeams = resetSeasonStats(updatedTeams, seasonData.year);

  // 箱庭モード: 加齢・成長・引退はスキップ

  // 4. 新シーズンデータ作成
  const newYear = seasonData.year + 1;
  const newSeasonData = createSeasonData(newYear);
  newSeasonData.settings = { ...seasonData.settings };

  const teams = Object.keys(updatedTeams);
  newSeasonData.schedule = [];
  newSeasonData.standings = initializeStandings(teams);

  if (WORLD_DATA.initialized) {
    const nextCalYear = newSeasonData.currentDate?.year || 2025;
    initializeUniversityLeagues(nextCalYear);
    resetIndependentLeagueSchedules(nextCalYear);
  }

  return {
    newSeasonData,
    updatedTeams,
    awards,
    retirements: [],
    ageReports: {}
  };
}

/**
 * シーズン開始時に全選手の能力値をスナップショットとして記録
 * キャンプ完了（開幕直前）に呼び出す
 */
export function snapshotAbilityHistory(allTeams, year) {
  Object.values(allTeams).forEach(team => {
    if (!team.players) return;
    team.players.forEach(player => {
      if (!player.growthHistory) player.growthHistory = [];
      // 同じ年の記録が既にあれば上書き
      const existing = player.growthHistory.findIndex(h => h.year === year);
      const snapshot = {
        year,
        meet:     player.batting?.meet     || 0,
        power:    player.batting?.power    || 0,
        speed:    player.physical?.speed   || 0,
        arm:      player.physical?.arm     || 0,
        defense:  player.fielding?.defense || 0,
        velocity: player.pitching?.velocity || 0,
        control:  player.pitching?.control  || 0,
        stamina:  player.pitching?.stamina  || 0,
      };
      if (existing !== -1) {
        player.growthHistory[existing] = snapshot;
      } else {
        player.growthHistory.push(snapshot);
      }
    });
  });
}
