// NPBドラフトの対象になるか（能力の点・指名の条件・その年の表彰の上乗せ）。入口は `src/season/yearProgressionSystem.js`。
import { plateAppearances, qualifiedPA, qualifiedOuts } from '../seasonManager.js';
import { getUtilityScore } from '../../utils/constants.js';
import { pitchOwnValue } from '../../game/pitchCalling.js';
import { deviationValue, deviationOf, DRAFT_DEMAND, valueGroup } from '../../game/playerValue.js';
import { eraOf } from '../../utils/pitchingRates.js';

/**
 * NPBドラフト候補条件を判定
 * 能力ベース + 年齢補正 + 成長力 + 知名度（通算蓄積）+ シーズン成績ボーナス
 * @param {Object} player - 選手データ
 * @param {number} awardBonus - シーズン個人成績ボーナス（デフォルト0）
 * @returns {Object} - { isDraftEligible: boolean, reasons: string[], totalScore: number }
 */
/**
 * ドラフト評価の「能力点」だけを返す（年齢・知名度・成長力は含まない）。
 * **ドラフトとトレードで同じ物差しを使う**ために切り出してある。
 * ここに独自の評価式をもう1つ書かないこと。
 */
/**
 * ドラフト評価の「能力点」を**メイン／サブに分けて**返す。
 * 年齢・知名度・成長力は含まない。
 *
 * 【メイン】スカウトが最初に見る中核の能力
 *   投手 … 球速・制球・変化球
 *   野手 … 打撃（ミート/パワー/選球眼）・守備・走塁（捕手はリードも守備の一部）
 * 【サブ】メインを支えるフィジカルと付随要素
 *   投手 … スタミナ・体力・素材としての肩・フォーム
 *   野手 … 肩・体力・守備の幅
 *
 * **ドラフトとトレードで同じ物差しを使う**ために切り出してある。
 * ここに独自の評価式をもう1つ書かないこと。
 */
export function draftAbilityScore(player) {
  const age = player.age || 20;
  const isYoung = age <= 19;
  const isMature = age >= 22;

  if (player.position === 'pitcher') {
    const velocity = player.pitching?.velocity || 0;
    const control = player.pitching?.control || 0;
    const stamina = player.pitching?.stamina || 0;
    const breakingBalls = (player.pitching?.arsenal || []).filter(a => a.type !== 'straight');

    // 年齢別ウェイト: 高校生は球速重視、社会人は制球・変化球重視
    //
    // ⚠ **140km未満の傾きが足りていなかった**（社会人 0.9 / 高校生 1.5）。
    // 実測では 1km = 0.0512 防御率、投手ブランチ平均は 1pt = 0.0206 なので、
    // 価値に見合う重みは **2.5 pt/km**。140km以上は閾値ボーナスで
    // 3.4〜5.5 と足りていたが、独立リーグの投手は大半が120〜135kmなので
    // **実際に効くのは下限帯**で、そこが2.8倍の過小評価だった。
    const velBase = isYoung ? 3.4 : isMature ? 2.5 : 2.8;
    const vel140 = isYoung ? 4.0 : isMature ? 2.5 : 3.0;
    const vel150 = isYoung ? 5.0 : isMature ? 3.0 : 3.5;
    const ctrlW = isYoung ? 0.7 : isMature ? 1.4 : 1.1;
    const staW = isYoung ? 0.15 : isMature ? 0.35 : 0.25;
    const breakW = isYoung ? 0.5 : isMature ? 1.0 : 0.8;

    // 【左投手はプロ候補の「線」が低い】実際のスカウトは
    // 「右なら145km、左なら140km」を目安にする。
    // ⚠ 幅の決め方を3通り試した（高校生投手の上位100人に占める左の割合。
    //    プール比率は約30%）:
    //      +5km を全球速帯に … **52%**（効きすぎ）
    //      +5km を閾値だけに … **18%**（足りない。左は生成時点で-3kmされている）
    //      **+3km を全体に**  … **27%** ≒ プール比率
    // +3 は生成時の左投手ペナルティ(-3km)をちょうど打ち消す値でもある。
    // 実測で上位に入る左投手は右より **2.3km 遅い**（134.1 対 136.4）ので、
    // 「左は少し遅くても候補に挙がる」という関係は出ている。
    const LEFTY_VELOCITY_EDGE = 3;
    const sv = velocity + (player.physical?.throws === 'left' ? LEFTY_VELOCITY_EDGE : 0);

    let velocityScore = Math.max(0, (sv - 110) * velBase);
    if (sv >= 140) velocityScore += (sv - 140) * vel140;
    if (sv >= 150) velocityScore += (sv - 150) * vel150;

    // 【変化球は種類込みで評価する】以前は「最高レベル1つ×重み＋本数ボーナス」で
    // 球種の違いを見ていなかった。実測では同じLv100でもカーブ1.16対ツーシーム0.72。
    // `pitchOwnValue` は捕手の球種スコアと**同じ回帰係数**なので物差しが増えない。
    // 2球種目以降は逓減。スケール29.4 はプール平均が従来と一致する値。
    const OWN_DIMINISH = [1.0, 0.55, 0.30, 0.18, 0.10];
    const breakingScore = breakingBalls
      .map(a => pitchOwnValue(a.type, a.level || 0))
      .sort((x, y) => y - x)
      .reduce((sum, v, i) => sum + v * (OWN_DIMINISH[i] ?? 0.06), 0) * 29.4 * (breakW / 0.5);

    const main = velocityScore + control * ctrlW + breakingScore;

    let sub = stamina * staW + (player.physical?.bodyStamina || 50) * 0.10;
    if (isYoung) {
      sub += (player.physical?.arm || 0) * 0.3;
      const form = player.pitching?.form;
      if (form === 'submarine') sub -= 20;
      else if (form === 'sidearm') sub -= 10;
    }
    if (isMature) {
      const form = player.pitching?.form;
      if (form === 'submarine') sub += 8;
      else if (form === 'sidearm') sub += 5;
    }
    return { main, sub };
  }

  const meet = player.batting?.meet || 0;
  const power = player.batting?.power || 0;
  const eye = player.batting?.eye || 0;
  const speed = player.physical?.speed || 0;
  const defense = player.fielding?.defense || 0;
  const arm = player.physical?.arm || 0;

  // 年齢別ウェイト: 高校生はパワー/足/肩、社会人はミート/選球眼/守備
  const meetW = isYoung ? 0.6 : isMature ? 1.3 : 1.0;
  const powerW = isYoung ? 1.4 : isMature ? 0.8 : 1.0;
  const eyeW = isYoung ? 0.2 : isMature ? 0.8 : 0.5;
  const speedW = isYoung ? 0.8 : isMature ? 0.3 : 0.4;
  const defW = isYoung ? 0.2 : isMature ? 0.7 : 0.4;
  const armW = isYoung ? 0.6 : isMature ? 0.2 : 0.3;

  // 【捕手のリードは守備の一部】以前は捕手も打撃・守備・肩でしか見ておらず
  // リードが完全に盲点だった（評価との相関 -0.074）。実測の1点あたりの価値は
  // リード -0.0044 / 捕手守備 -0.0041 とほぼ同じなので守備と同じ重みで足す。
  // ⚠ 平均50からの差で足すこと。絶対値だと全捕手に一律加点され捕手が膨らむ。
  const leadScore = player.position === 'catcher'
    ? ((player.catching?.lead ?? 50) - 50) * defW : 0;

  const main = meet * meetW + power * powerW + eye * eyeW
    + speed * speedW + defense * defW + leadScore;
  const sub = arm * armW + (player.physical?.bodyStamina || 50) * 0.10
    + getUtilityScore(player) * 0.08;
  return { main, sub };
}

export function checkNPBDraftEligibility(player, awardBonus = 0) {
  const isPitcher = player.position === 'pitcher';
  const reasons = [];
  const age = player.age || 20;

  if (age >= 30) {
    return { isDraftEligible: false, reasons: [], totalScore: 0 };
  }

  // 大学所属選手: 4年生(22歳)のみ指名対象
  if (player.universityTeamId || player.universityYear) {
    if (age < 22) return { isDraftEligible: false, reasons: ['大学4年生のみ指名可'], totalScore: 0 };
  }

  // 年齢ボーナス（若い選手の将来性を評価）
  // 実際のNPBドラフトでは高校生が1巡目の3-5人を占める
  // ⚠ **カテゴリ加点を全廃したので、構成比を決めるのはこの年齢カーブと成長だけ**。
  //    高卒の +33 は「素材への投機」として大きすぎ、高校生が指名の45%を占めていた
  //    （プールの81%が高校生なので、少しの下駄でも大量に通ってしまう）。
  const ageBonusMap = { 18: 38, 19: 35, 20: 20, 21: 10, 22: 10, 23: -2, 24: -18, 25: -28, 26: -38, 27: -46, 28: -55, 29: -65 };
  const ageBonus = ageBonusMap[age] !== undefined ? ageBonusMap[age] : (age < 18 ? 33 : -65);

  // 将来性投影倍率（若い選手の能力を伸びしろ込みで評価）
  const potentialMult = age <= 18 ? 1.03 : age <= 19 ? 1.02 : age <= 20 ? 1.01 : 1.0;

  // 成長力ボーナス（若い選手ほど成長力が大きく評価される）
  const gp = player.growthPotential || 1.0;
  const gpBonus = age <= 19 ? Math.max(0, (gp - 0.60) * 45)
               : age <= 22 ? Math.max(0, (gp - 0.8) * 25)
               : Math.max(0, (gp - 1.0) * 15);

  // 知名度ボーナス
  const fame = player.fame || 0;
  const fameBonus = Math.round(fame * 0.3);

  const isYoung = age <= 19;
  const isMature = age >= 22;

  // 能力点は `draftAbilityScore`（メイン／サブ）に一本化してある。
  // ここでは **投打で比較できる偏差値**に直してから年齢・知名度を足す。
  const { main, sub } = draftAbilityScore(player);
  const isPitcherBranch = isPitcher;
  const abilityScore = deviationValue(player, main, sub) * potentialMult;

  // 成長力ボーナスは「素材があってこそ」なので現在能力に比例させる。
  // ⚠ ここも**偏差値で見る**こと。素点で割ると投手(平均81)と野手(平均113)で
  // 倍率が変わり、せっかく揃えた投打のスケールがまたずれる（実測 投手32%止まり）。
  const dev = deviationOf(player, main, sub);
  const abilityFactor = Math.max(0, Math.min(1.0, (dev - 25) / 50));
  const gpBonusScaled = age <= 19 ? Math.max(0, (gp - 0.60) * 25) * abilityFactor
                      : age <= 22 ? Math.max(0, (gp - 0.8) * 25) * abilityFactor
                      : Math.max(0, (gp - 1.0) * 15);

  // ロスター需要（価値ではない。playerValue.js の DRAFT_DEMAND 参照）
  const demandBonus = DRAFT_DEMAND[valueGroup(player)] || 0;
  const baseScore = abilityScore + ageBonus + gpBonusScaled + fameBonus + demandBonus;
  const totalScore = baseScore + awardBonus;

  reasons.push(`${isPitcher ? '投手力' : '野手力'}${Math.round(abilityScore)}pt`);
  if (fameBonus > 0) reasons.push(`知名度+${fameBonus}pt`);
  if (awardBonus > 0) reasons.push(`成績ボーナス+${awardBonus}pt`);
  reasons.push(`総合${Math.round(totalScore)}pt`);
  if (isPitcher) {
    const velocity = player.pitching?.velocity || 0;
    const control = player.pitching?.control || 0;
    const bestBreaking = (player.pitching?.arsenal || [])
      .filter(a => a.type !== 'straight').reduce((m, a) => Math.max(m, a.level || 0), 0);
    if (isYoung && velocity >= 140) reasons.push(`球速${velocity}km`);
    if (!isYoung && velocity >= 148) reasons.push(`球速${velocity}km`);
    if (isMature && control >= 65) reasons.push(`制球力${control}`);
    if (isMature && bestBreaking >= 60) reasons.push(`変化球${bestBreaking}`);
  } else {
    const power = player.batting?.power || 0;
    const speed = player.physical?.speed || 0;
    const arm = player.physical?.arm || 0;
    const meet = player.batting?.meet || 0;
    const defense = player.fielding?.defense || 0;
    const eye = player.batting?.eye || 0;
    if (isYoung && power >= 55) reasons.push(`パワー${power}`);
    if (isYoung && speed >= 65) reasons.push(`俊足${speed}`);
    if (isYoung && arm >= 65) reasons.push(`強肩${arm}`);
    if (isMature && meet >= 60) reasons.push(`ミート${meet}`);
    if (isMature && defense >= 65) reasons.push(`守備${defense}`);
    if (isMature && eye >= 55) reasons.push(`選球眼${eye}`);
    if (player.position === 'catcher' && (player.catching?.lead ?? 0) >= 60) reasons.push(`リード${player.catching.lead}`);
  }
  if (age <= 22) reasons.push(`${age}歳の将来性`);

  return {
    isDraftEligible: true,
    reasons,
    totalScore: baseScore + awardBonus
  };
}

/**
 * シーズン個人成績ランキングからボーナスを計算
 * 各部門1位: +10pt、2位: +5pt
 * 打撃: 首位打者、本塁打王、打点王、盗塁王
 * 投手: 最優秀防御率、最多勝、最多セーブ、最多奪三振
 * @param {Object} allTeams - TEAMS_DATA
 * @param {Object} [options]
 * @param {number} [options.totalGames] - シーズンの試合数。渡すと規定を本物のタイトル
 *   （`processSeasonEnd`）と同じ規定打席・規定投球回（`qualifiedPA`・`qualifiedOuts`）にする。
 *   ⚠ 渡さないときは従来の固定値（100打数・30アウト＝10回）のまま（一人用の `processNPBDraft`）。
 *   固定値だと10回で防御率0.00の中継ぎが「最優秀防御率」になり、本物のタイトルと食い違う
 * @returns {Object} - playerId -> { bonus: number, awards: string[] }
 */
export function computeSeasonAwardBonuses(allTeams, { totalGames } = {}) {
  const bonusMap = {};
  const addBonus = (playerId, points, awardName) => {
    if (!bonusMap[playerId]) bonusMap[playerId] = { bonus: 0, awards: [] };
    bonusMap[playerId].bonus += points;
    bonusMap[playerId].awards.push(awardName);
  };

  const allPlayers = [];
  Object.values(allTeams).forEach(team => {
    if (!team.players) return;
    team.players.forEach(p => { if (p.seasonStats) allPlayers.push(p); });
  });

  const getBattingAvg = p => p.seasonStats.batting.atBats > 0 ? p.seasonStats.batting.hits / p.seasonStats.batting.atBats : 0;
  const getEra = p => eraOf(p.seasonStats.pitching) ?? 99.99;

  const awardRanking = (players, getValue, title, ascending = false) => {
    if (players.length === 0) return;
    const sorted = [...players].sort((a, b) => ascending ? getValue(a) - getValue(b) : getValue(b) - getValue(a));
    addBonus(sorted[0].id, 10, `${title}1位`);
    if (sorted.length >= 2) addBonus(sorted[1].id, 5, `${title}2位`);
  };

  const useSeasonRule = Number.isFinite(totalGames) && totalGames > 0;
  const qualifiedBatters = useSeasonRule
    ? allPlayers.filter(p => plateAppearances(p.seasonStats?.batting) >= qualifiedPA(totalGames))
    : allPlayers.filter(p => p.seasonStats?.batting?.atBats >= 100);
  awardRanking(qualifiedBatters, getBattingAvg, '首位打者');
  awardRanking(qualifiedBatters, p => p.seasonStats.batting.homeruns || 0, '本塁打王');
  awardRanking(qualifiedBatters, p => p.seasonStats.batting.rbis || 0, '打点王');
  awardRanking(qualifiedBatters, p => p.seasonStats.batting.stolenBases || 0, '盗塁王');

  const minOuts = useSeasonRule ? qualifiedOuts(totalGames) : 30;
  const qualifiedPitchers = allPlayers.filter(p => p.seasonStats?.pitching?.inningsPitched >= minOuts);
  awardRanking(qualifiedPitchers, getEra, '最優秀防御率', true);
  awardRanking(qualifiedPitchers, p => p.seasonStats.pitching.wins || 0, '最多勝');
  awardRanking(qualifiedPitchers, p => p.seasonStats.pitching.strikeouts || 0, '最多奪三振');

  const savePitchers = allPlayers.filter(p => (p.seasonStats?.pitching?.saves || 0) > 0);
  awardRanking(savePitchers, p => p.seasonStats.pitching.saves || 0, '最多セーブ');

  return bonusMap;
}
