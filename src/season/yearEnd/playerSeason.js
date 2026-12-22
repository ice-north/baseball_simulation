// 選手のシーズンの締め（タイトルの記録・成績を通算へ・解雇と参照の掃除・シーズン確定）。入口は `src/season/yearProgressionSystem.js`。
import { plateAppearances, qualifiedPA, qualifiedOuts } from '../seasonManager.js';
import { eraOf } from '../../utils/pitchingRates.js';
import { blankSeasonStats } from '../../utils/constants.js';
import { sumSlots } from '../../game/gameSlots.js';

/**
 * チームから選手IDを除去した際にlineupSettings/pitchingRotationを清掃
 * @param {Object} team - チームデータ
 * @param {string} playerId - 除去された選手ID
 */
export function cleanupPlayerReferences(team, playerId) {
  // lineupSettings.battingOrderから除去
  if (team.lineupSettings?.battingOrder) {
    const idx = team.lineupSettings.battingOrder.findIndex(e => e.playerId === playerId);
    if (idx !== -1) {
      team.lineupSettings.battingOrder.splice(idx, 1);
    }
  }

  // pitchingRotationから除去
  const rotation = team.pitchingRotation;
  if (!rotation) return;

  if (rotation.starters) {
    const idx = rotation.starters.indexOf(playerId);
    if (idx !== -1) {
      rotation.starters.splice(idx, 1);
      if (rotation.starters.length > 0) {
        rotation.currentStarterIndex = (rotation.currentStarterIndex || 0) % rotation.starters.length;
      } else {
        rotation.currentStarterIndex = 0;
      }
    }
  }
  if (rotation.closer === playerId) {
    rotation.closer = null;
  }
  if (rotation.setupMen) {
    const idx = rotation.setupMen.indexOf(playerId);
    if (idx !== -1) rotation.setupMen.splice(idx, 1);
  }
  if (rotation.middleRelievers) {
    const idx = rotation.middleRelievers.indexOf(playerId);
    if (idx !== -1) rotation.middleRelievers.splice(idx, 1);
  }
  // pitcherRolesマップからも除去
  if (rotation.pitcherRoles) {
    delete rotation.pitcherRoles[playerId];
  }
  // reliefFatigueからも除去
  if (rotation.reliefFatigue) {
    delete rotation.reliefFatigue[playerId];
  }
}

export function collectAllPlayers(allTeams) {
  const allPlayers = [];
  const seenIds = new Set();
  Object.entries(allTeams).forEach(([teamName, team]) => {
    team.players.forEach(player => {
      if (player.id != null && seenIds.has(player.id)) return;
      if (player.id != null) seenIds.add(player.id);
      allPlayers.push({ ...player, teamName });
    });
  });
  return allPlayers;
}

/**
 * 選手解雇
 * @param {Object} team - チームデータ
 * @param {number} playerId - 解雇する選手のID
 * @returns {Object} - 更新されたチームデータ
 */
export function releasePlayer(team, playerId) {
  return {
    ...team,
    players: team.players.filter(p => p.id !== playerId)
  };
}

/**
 * シーズン統計をリセット
 * @param {Object} allTeams - 全チームデータ
 * @returns {Object} - 更新されたチームデータ
 */
export function resetSeasonStats(allTeams, year) {
  const updatedTeams = {};

  Object.entries(allTeams).forEach(([teamName, team]) => {
    updatedTeams[teamName] = {
      ...team,
      players: team.players.map(player => finalizePlayerSeason(player, year))
    };
  });

  return updatedTeams;
}

/**
 * 選手1人分のシーズン終了処理（シーズン成績→通算加算、履歴追加、リセット）
 * resetSeasonStats の中身を1選手向けに抽出したもの。
 * 解雇プールに入る選手など、TEAMS_DATA の外でもシーズン終了処理を適用するために使う。
 * @param {Object} player - 選手オブジェクト
 * @param {number} year - シーズン年
 * @returns {Object} - シーズン終了処理済みの選手オブジェクト（新しいインスタンス）
 */
export function finalizePlayerSeason(player, year) {
  // 既に同じ年で終了処理済みの選手はそのまま返す
  // （解雇→再トライアウトで別チームに拾われた選手が、オフシーズンの resetSeasonStats で
  //  再度シーズン終了処理されるのを防ぐ）
  if (player.seasonFinalizedYear && player.seasonFinalizedYear === year) {
    return player;
  }
  const cb = player.careerStats?.batting || {};
  const sb = player.seasonStats?.batting || {};
  const updatedCareerBatting = {
    games: (cb.games || 0) + (sb.games || 0),
    atBats: (cb.atBats || 0) + (sb.atBats || 0),
    hits: (cb.hits || 0) + (sb.hits || 0),
    doubles: (cb.doubles || 0) + (sb.doubles || 0),
    triples: (cb.triples || 0) + (sb.triples || 0),
    homeruns: (cb.homeruns || 0) + (sb.homeruns || 0),
    rbis: (cb.rbis || 0) + (sb.rbis || 0),
    walks: (cb.walks || 0) + (sb.walks || 0),
    strikeouts: (cb.strikeouts || 0) + (sb.strikeouts || 0),
    stolenBases: (cb.stolenBases || 0) + (sb.stolenBases || 0),
    errors: (cb.errors || 0) + (sb.errors || 0),
    fieldingChances: (cb.fieldingChances || 0) + (sb.fieldingChances || 0)
  };

  const cp = player.careerStats?.pitching || {};
  const sp = player.seasonStats?.pitching || {};
  const updatedCareerPitching = {
    games: (cp.games || 0) + (sp.games || 0),
    wins: (cp.wins || 0) + (sp.wins || 0),
    losses: (cp.losses || 0) + (sp.losses || 0),
    saves: (cp.saves || 0) + (sp.saves || 0),
    holds: (cp.holds || 0) + (sp.holds || 0),
    inningsPitched: (cp.inningsPitched || 0) + (sp.inningsPitched || 0),
    runsAllowed: (cp.runsAllowed || 0) + (sp.runsAllowed || 0),
    earnedRuns: (cp.earnedRuns || 0) + (sp.earnedRuns || 0),
    hits: (cp.hits || 0) + (sp.hits || 0),
    homeruns: (cp.homeruns || 0) + (sp.homeruns || 0),
    walks: (cp.walks || 0) + (sp.walks || 0),
    strikeouts: (cp.strikeouts || 0) + (sp.strikeouts || 0),
    pitches: (cp.pitches || 0) + (sp.pitches || 0),
    qualityStarts: (cp.qualityStarts || 0) + (sp.qualityStarts || 0),
    highQualityStarts: (cp.highQualityStarts || 0) + (sp.highQualityStarts || 0)
  };
  // 完投・完封と打順・守備位置（一人用。先方 Issue #32。`gameSlots.js`）は、付いた選手にだけ足す
  // （世界の全選手に0の項目を足すと保存が膨らむ。読む側は無ければ 0・空）
  for (const key of ['completeGames', 'shutouts']) {
    const n = (cp[key] || 0) + (sp[key] || 0);
    if (n) updatedCareerPitching[key] = n;
  }
  const careerSlots = sumSlots(cb.slots, sb.slots);
  if (careerSlots) updatedCareerBatting.slots = careerSlots;

  // ⚠ **出ていない側の成績（0ばかり）は書かない**。年度別の記録は世界の全選手（約16,000人）に
  //    毎年たまり、10年で世界の保存の半分になって毎日の進行も倍に重くなった（10年の長期シミュ）。
  //    社会人・独立など対人リーグの外の選手は打撃・投球とも0、野手の投球・投手の打撃もほぼ0。
  //    読む側（選手詳細の年度別成績・オンラインの「参考」の期間）は `h.batting || {}` で読むので、
  //    無い年は今までどおり0として出る。能力（abilities）と年は残す（新人王の判定は件数を見る）
  const playedBatting = sb.games || sb.atBats || sb.walks || sb.hitByPitch;
  const playedPitching = sp.games || sp.inningsPitched;
  const statsHistoryEntry = {
    year: year || '?',
    ...(playedBatting ? { batting: JSON.parse(JSON.stringify(sb)) } : {}),
    ...(playedPitching ? { pitching: JSON.parse(JSON.stringify(sp)) } : {}),
    abilities: {
      meet: player.batting?.meet || 0,
      power: player.batting?.power || 0,
      speed: player.physical?.speed || 0,
      arm: player.physical?.arm || 0,
      defense: player.fielding?.defense || 0,
      eye: player.batting?.eye || 0,
      steal: player.batting?.steal || 0,
      velocity: player.pitching?.velocity || 0,
      control: player.pitching?.control || 0,
      stamina: player.pitching?.stamina || 0,
      catcherLead: player.catching?.lead,
      arsenal: player.pitching?.arsenal ? JSON.parse(JSON.stringify(player.pitching.arsenal)) : [],
      age: player.age || 0
    }
  };
  const { made: _made, ...lastSeason } = player.seasonStats || {};   // 作った量の印は翌年に残さない（`shownStats.js`）
  const existingHistory = player.statsHistory || [];
  return {
    ...player,
    seasonFinalizedYear: year || '?',
    fatigue: 0,
    statsHistory: [...existingHistory, statsHistoryEntry],
    previousSeasonStats: JSON.parse(JSON.stringify(lastSeason)),
    careerStats: {
      batting: updatedCareerBatting,
      pitching: updatedCareerPitching
    },
    seasonStats: {
      batting: { games: 0, atBats: 0, hits: 0, doubles: 0, triples: 0, homeruns: 0, rbis: 0, walks: 0, strikeouts: 0, stolenBases: 0, errors: 0, fieldingChances: 0 },
      pitching: { games: 0, wins: 0, losses: 0, saves: 0, holds: 0, inningsPitched: 0, runsAllowed: 0, earnedRuns: 0, hits: 0, homeruns: 0, walks: 0, strikeouts: 0, pitches: 0, qualityStarts: 0, highQualityStarts: 0 }
    }
  };
}

/**
 * 入替戦で上がってきた大学など、これから本物の試合をする球団の「作り物の今季成績」を消す
 * （`simulateParallelWorldStats` が年度更新で入れたもの）。消さないと、自分のリーグの個人成績に
 * 開幕前から数百打数が乗る（総合監査 2026-12-22）
 */
export function clearSeasonStats(team) {
  team?.players?.forEach(p => { p.seasonStats = blankSeasonStats(); });
}

/**
 * タイトル獲得記録を選手に追加
 * @param {Object} allTeams - 全チームデータ
 * @param {Object} awards - 表彰結果
 * @returns {Object} - 更新されたチームデータ
 */
export function recordAwardsToPlayers(allTeams, awards, totalGames = 0, eligibleTeamNames = null) {
  const updatedTeams = {};

  // タイトル別の知名度上昇量
  const FAME_TITLE_1ST = 15;
  const FAME_TITLE_2ND = 8;

  // 2位の選手IDを収集
  // ⚠ **1位（`processSeasonEnd`）と同じ母集団・同じ規定で数えること**。以前は全球団から
  //    100打数／30アウト（＝10回）の固定値で拾っており、リーグの外の球団の選手や
  //    規定に届かない投手が「2位」として知名度を得ていた
  const runnerUpIds = new Set();
  const allPlayers = [];
  Object.entries(allTeams).forEach(([teamName, team]) => {
    if (eligibleTeamNames?.length && !eligibleTeamNames.includes(teamName)) return;
    if (team.players) team.players.forEach(p => allPlayers.push(p));
  });
  const collectRunnerUp = (getStat, filterFn, ascending = false) => {
    const qualified = allPlayers.filter(filterFn);
    if (qualified.length < 2) return;
    const sorted = [...qualified].sort((a, b) => ascending ? getStat(a) - getStat(b) : getStat(b) - getStat(a));
    runnerUpIds.add(sorted[1].id);
  };
  const getBattingAvg = p => p.seasonStats?.batting?.atBats > 0 ? p.seasonStats.batting.hits / p.seasonStats.batting.atBats : 0;
  const getEra = p => eraOf(p.seasonStats?.pitching) ?? 99.99;
  const batFilter = p => plateAppearances(p.seasonStats?.batting) >= qualifiedPA(totalGames);
  const pitFilter = p => (p.seasonStats?.pitching?.inningsPitched || 0) >= qualifiedOuts(totalGames);
  collectRunnerUp(getBattingAvg, batFilter);
  collectRunnerUp(p => p.seasonStats?.batting?.homeruns || 0, batFilter);
  collectRunnerUp(p => p.seasonStats?.batting?.rbis || 0, batFilter);
  collectRunnerUp(p => p.seasonStats?.batting?.stolenBases || 0, batFilter);
  collectRunnerUp(getEra, pitFilter, true);
  collectRunnerUp(p => p.seasonStats?.pitching?.wins || 0, pitFilter);
  collectRunnerUp(p => p.seasonStats?.pitching?.strikeouts || 0, pitFilter);
  collectRunnerUp(p => p.seasonStats?.pitching?.saves || 0, p => (p.seasonStats?.pitching?.saves || 0) > 0);

  Object.entries(allTeams).forEach(([teamName, team]) => {
    updatedTeams[teamName] = {
      ...team,
      players: team.players.map(player => {
        const achievements = [...(player.professionalCareer?.achievements || [])];
        let fameGain = 0;

        const matchAward = (award) => award && (award.id ? award.id === player.id : award.name === player.name);

        if (matchAward(awards.battingChampion)) {
          achievements.push({ year: 0, title: '首位打者' });
          fameGain += FAME_TITLE_1ST;
        }
        if (matchAward(awards.homeRunKing)) {
          achievements.push({ year: 0, title: '本塁打王' });
          fameGain += FAME_TITLE_1ST;
        }
        if (matchAward(awards.rbiKing)) {
          achievements.push({ year: 0, title: '打点王' });
          fameGain += FAME_TITLE_1ST;
        }
        if (matchAward(awards.stolenBaseKing)) {
          achievements.push({ year: 0, title: '盗塁王' });
          fameGain += FAME_TITLE_1ST;
        }
        if (matchAward(awards.eraChampion)) {
          achievements.push({ year: 0, title: '最優秀防御率' });
          fameGain += FAME_TITLE_1ST;
        }
        if (matchAward(awards.winsLeader)) {
          achievements.push({ year: 0, title: '最多勝' });
          fameGain += FAME_TITLE_1ST;
        }
        if (matchAward(awards.savesLeader)) {
          achievements.push({ year: 0, title: '最多セーブ' });
          fameGain += FAME_TITLE_1ST;
        }
        if (matchAward(awards.strikeoutKing)) {
          achievements.push({ year: 0, title: '最多奪三振' });
          fameGain += FAME_TITLE_1ST;
        }

        // 2位にも知名度加算
        if (runnerUpIds.has(player.id)) {
          fameGain += FAME_TITLE_2ND;
        }

        // 規定到達で出場実績による微量加算（毎シーズン+2）。
        // ⚠ 100打数 / 30（＝10回）の固定値だった頃は投手78人中74人に配られており、
        //    「規定に届いた」という意味を持っていなかった
        const minPA = qualifiedPA(totalGames);
        const minOuts = qualifiedOuts(totalGames);
        const pa = plateAppearances(player.seasonStats?.batting);
        const pitOuts = player.seasonStats?.pitching?.inningsPitched || 0;
        if (pa >= minPA || pitOuts >= minOuts) {
          fameGain += 2;
        }

        const currentFame = player.fame || 0;

        return {
          ...player,
          fame: Math.min(100, currentFame + fameGain),
          professionalCareer: {
            ...(player.professionalCareer || {}),
            achievements
          }
        };
      })
    };
  });

  return updatedTeams;
}
