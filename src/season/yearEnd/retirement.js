// 引退（殿堂・引退の判定と点・年度末の引退処理）。入口は `src/season/yearProgressionSystem.js`。
import { assignSecondCareer } from '../secondCareer.js';
import { checkNPBDraftEligibility } from './draftEligibility.js';
import { cleanupPlayerReferences } from './playerSeason.js';

/**
 * 殿堂入り条件を判定
 * 投手: 通算100勝、または通算30セーブ、または通算600奪三振
 * 野手: 通算打率.300以上、または通算150本塁打、または通算1000安打
 * @param {Object} player - 選手データ
 * @returns {Object} - { isHallOfFame: boolean, reason: string }
 */
export function checkHallOfFame(player) {
  const isPitcher = player.position === 'pitcher';

  // 通算成績
  const careerStats = player.careerStats || { batting: {}, pitching: {} };
  const careerWins = careerStats.pitching?.wins || 0;
  const careerStrikeouts = careerStats.pitching?.strikeouts || 0;
  const careerSaves = careerStats.pitching?.saves || 0;
  const careerHits = careerStats.batting?.hits || 0;
  const careerAtBats = careerStats.batting?.atBats || 0;
  const careerHomeruns = careerStats.batting?.homeruns || 0;
  const careerAvg = careerAtBats > 0 ? careerHits / careerAtBats : 0;

  if (isPitcher) {
    if (careerWins >= 100) return { isHallOfFame: true, reason: `通算${careerWins}勝の名投手` };
    if (careerSaves >= 30) return { isHallOfFame: true, reason: `通算${careerSaves}セーブの守護神` };
    if (careerStrikeouts >= 600) return { isHallOfFame: true, reason: `通算${careerStrikeouts}奪三振のストライカー` };
  } else {
    if (careerAvg >= 0.300 && careerAtBats >= 500) return { isHallOfFame: true, reason: `通算打率${careerAvg.toFixed(3)}の安打製造機` };
    if (careerHomeruns >= 150) return { isHallOfFame: true, reason: `通算${careerHomeruns}本塁打のスラッガー` };
    if (careerHits >= 1000) return { isHallOfFame: true, reason: `通算${careerHits}安打の名選手` };
  }

  return { isHallOfFame: false, reason: '' };
}

/**
 * 引退・殿堂入り判定
 * @param {Object} player - 選手データ
 * @returns {Object} - { shouldRetire: boolean, hallOfFame: boolean, reason: string, draftEligible: boolean, draftReasons: string[] }
 */
export function checkRetirement(player) {
  const age = player.age || 20;

  // 殿堂入り判定（新しい条件を使用）
  const { isHallOfFame: hallOfFame, reason: hofReason } = checkHallOfFame(player);

  // NPBドラフト候補判定
  const { isDraftEligible: draftEligible, reasons: draftReasons } = checkNPBDraftEligibility(player);

  // 引退判定
  let shouldRetire = false;
  let reason = hofReason;

  // 48歳以上は強制引退（プロ意識100＋大事に使われた稀な選手が45歳前後まで現役）
  // 29〜47歳の引退は processRetirements() で能力順位ベースに一括判定
  if (age >= 48) {
    shouldRetire = true;
    if (!reason) reason = '年齢による引退';
  }

  return { shouldRetire, hallOfFame, reason, draftEligible, draftReasons };
}

// 引退スコア計算（能力による引退優先度。低いほど先に引退）
function calcRetirementScore(player) {
  if (player.position === 'pitcher') {
    return (player.pitching?.velocity || 120) * 0.5
         + (player.pitching?.control  || 30)  * 0.3
         + (player.pitching?.stamina  || 50)  * 0.2;
  }
  return (player.batting?.meet      || 30) * 0.35
       + (player.batting?.power     || 20) * 0.25
       + (player.batting?.eye       || 20) * 0.15
       + (player.physical?.speed    || 30) * 0.15
       + (player.fielding?.defense  || 30) * 0.10;
}

/**
 * 全チームの引退処理
 * 40歳以上: 強制引退
 * 29〜39歳: 各年齢×ポジション別にグローバルで能力下位 (age-28)×5% を引退
 *   29歳→下位5%, 30歳→下位10%, ..., 39歳→下位55%
 * @param {Object} allTeams - 全チームデータ
 * @returns {Object} - { updatedTeams, retirements }
 */
export function processRetirements(allTeams, retirementYear = null) {
  const retireIds = new Set();

  // Step 1: 年齢×ポジション別にグローバル収集
  const groups = {};  // `${age}_pitcher` or `${age}_fielder` → player[]
  for (const team of Object.values(allTeams)) {
    for (const player of team.players || []) {
      const age = player.age || 20;
      if (age >= 48) {
        retireIds.add(player.id);
        continue;
      }
      if (age < 29) continue;
      const posKey = player.position === 'pitcher' ? 'pitcher' : 'fielder';
      const key = `${age}_${posKey}`;
      if (!groups[key]) groups[key] = [];
      groups[key].push(player);
    }
  }

  // Step 2: 各グループで能力下位 X% を引退マーク
  for (const [key, players] of Object.entries(groups)) {
    const age = parseInt(key.split('_')[0]);
    const retireCount = Math.floor(players.length * (age - 28) * 0.05);
    if (retireCount <= 0) continue;
    players
      .slice()
      .sort((a, b) => calcRetirementScore(a) - calcRetirementScore(b))
      .slice(0, retireCount)
      .forEach(p => retireIds.add(p.id));
  }

  // Step 3: チームから除去して引退記録を生成
  const updatedTeams = {};
  const retirements = [];

  for (const [teamName, team] of Object.entries(allTeams)) {
    const retired   = (team.players || []).filter(p => retireIds.has(p.id));
    const remaining = (team.players || []).filter(p => !retireIds.has(p.id));

    retired.forEach(player => {
      const { isHallOfFame: hallOfFame, reason: hofReason } = checkHallOfFame(player);
      // セカンドキャリア（引退後の監督/コーチ/スカウト就任）を判定し、
      // 選手のストーリーに刻む。該当しなければ null（完全引退）。
      const secondCareer = assignSecondCareer(player, retirementYear, teamName);
      if (secondCareer) {
        if (!Array.isArray(player.careerHistory)) player.careerHistory = [];
        player.careerHistory.push({
          type: 'second_career',
          year: secondCareer.year,
          team: teamName,
          role: secondCareer.role,
          label: `${teamName} ${secondCareer.title}就任`,
        });
        player.secondCareer = secondCareer;
      }
      retirements.push({
        name:       player.name,
        team:       teamName,
        age:        player.age,
        position:   player.position,
        throws:     player.physical?.throws || 'right',
        bats:       player.batting?.bats   || 'right',
        hallOfFame,
        reason:     hofReason || (player.age >= 40 ? '年齢による引退' : '引退'),
        careerStats: player.careerStats,
        careerHistory: player.careerHistory || null,
        secondCareer: secondCareer || null,
        draftInfo:  player.draftInfo || null,
        yearsPlayed: player.yearsPlayed,
      });
      cleanupPlayerReferences(team, player.id);
    });

    updatedTeams[teamName] = { ...team, players: remaining };
  }

  return { updatedTeams, retirements };
}
