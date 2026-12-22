// ============================================================
// 社会人野球 年度末の処理（予算・注目度・スポンサー・ランク）
// corporateInit.js から切り出した。使い手は corporateInit.js からの再 export でも読める。
// ランク・注目度・予算の初期値の表もここが唯一の定義（初期化側はここから import する）
// ============================================================

import { TEAMS_DATA } from '../teams-data.js';
import { WORLD_DATA } from './worldData.js';
import { compareStandings } from '../season/seasonManager.js';
import { UNIVERSITY_TEAMS } from '../university/universityTeamsData.js';

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

// ランク別の基本予算（万円）
export const BUDGET_BY_RANK = { S: 25000, A: 22000, B: 19000, C: 16000, D: 13000 };

// ランク別の初期注目度（0-100）
// 注目度が高い → スカウト成功率UP、企業資金UP、優秀な選手が集まる
// ⚠ オンラインの階層リーグからも使う（`applyIndependentRank`）。表を二重に持たない
export const RANK_INITIAL_REPUTATION = { S: 85, A: 65, B: 40, C: 20, D: 5 };

// ============================================================
// Eloランキングスコア（FIFAランキング方式）
// rankingScore: 試合結果に基づく加算型スコア（0-100上限の reputation とは独立）
// 式: ΔP = I × (W - We), We = 1 / (10^(-(self - opp)/400) + 1)
// ============================================================
export const INITIAL_RANKING_SCORE = { S: 1200, A: 1050, B: 900, C: 750, D: 600 };
const ELO_DIVISOR = 400;
const ELO_CLAMP_MIN = 100;
const ELO_CLAMP_MAX = 2000;

// 試合重要度係数（I）
// ランクの帯。**ここが唯一の定義**。
// ⚠ `TeamRankingScreen` にも同じ表がコピーされていて、片方だけ直した結果
//    画面には「上位5% / 6-20% / …」と旧い帯が出ていた。表を二重に作らないこと。
export const RANK_BAND_CUM = { S: 0.04, A: 0.12, B: 0.28, C: 0.56 };
export const RANK_BAND_LABEL = { S: '上位4%', A: '5-12%', B: '13-28%', C: '29-56%', D: '下位44%' };
export const buildRankBands = (total) => ([
  { rank: 'S', end: Math.max(1, Math.round(total * RANK_BAND_CUM.S)) },
  { rank: 'A', end: Math.max(2, Math.round(total * RANK_BAND_CUM.A)) },
  { rank: 'B', end: Math.max(3, Math.round(total * RANK_BAND_CUM.B)) },
  { rank: 'C', end: Math.max(4, Math.round(total * RANK_BAND_CUM.C)) },
  { rank: 'D', end: total },
]);
/** スコア降順に並んだ配列へランクを割り当てる（UIの暫定ランキングと共有） */
export const assignRankByPercentile = (entries, setRank = (e, r) => { e.rank = r; }) => {
  const bands = buildRankBands(entries.length);
  let bandIdx = 0;
  entries.forEach((e, i) => {
    while (bandIdx < bands.length - 1 && i >= bands[bandIdx].end) bandIdx++;
    setRank(e, bands[bandIdx].rank);
  });
};

const ELO_I = {
  regular: 50,      // 社会人レギュラーシーズン（シーズン全体を1単位として計算）
  league: 40,       // 大学・独立リーグ（春・秋それぞれ）
  tournament: 40,   // 社会人全国大会・独立GC（1試合あたり基礎値、後半戦ほど上昇）
  uniNational: 35,  // 大学全国大会（1試合あたり基礎値）
  gcChampion: 40,   // 独立グランドCS優勝（全国王座の栄誉）
  gcRunnerUp: 18,   // 独立グランドCS準優勝
  proDrafted: 15,   // プロ輩出1名あたり（育成実績はチームの格を直接押し上げる）
  // ⚠ **地域大会・都市対抗予選・クラブ選手権が一度も計上されていなかった**。
  //    低ランクのチームのシーズンはこの3つで出来ているので、
  //    「何をやってもランクが動かない」状態になっていた（実測: クラブ208チームの
  //    rankingScore は4年間で相異なる値が3〜5個しか無く、動く経路はプロ輩出+15 だけ）。
  //    全国大会より格は下なので重みは小さくする。
  qualifier: 20,    // 地域大会・都市対抗地区予選（1試合あたり基礎値）
  clubNational: 30, // クラブ選手権（クラブチームにとっての全国大会）
};

// リーグ最終順位ボーナス（優勝を明確に評価し、勝ち続ければ数年で昇格できるようにする）。
// 期待勝率ベースのElo変動(±10前後/年)だけでは、弱小リーグで優勝しても昇格が遅すぎるため加算する。
const finishBonus = (pos) => pos === 1 ? 30 : pos === 2 ? 15 : pos === 3 ? 6 : 0;
// 順位ボーナスを標準的な順位表配列(team/winRate/wins)に適用する
const applyFinishBonus = (rows, addDelta, scoreMap) => {
  if (!Array.isArray(rows) || rows.length < 2) return;
  const sorted = [...rows].sort((a, b) => (b.winRate || 0) - (a.winRate || 0) || (b.wins || 0) - (a.wins || 0));
  sorted.forEach((st, i) => {
    if (scoreMap[st.team] === undefined) return;
    const games = (st.wins || 0) + (st.losses || 0) + (st.draws || 0);
    if (games === 0) return;
    const b = finishBonus(i + 1);
    if (b) addDelta(st.team, b);
  });
};

// 期待勝率 We
const getExpectedWinRate = (selfScore, oppScore) =>
  1 / (Math.pow(10, -(selfScore - oppScore) / ELO_DIVISOR) + 1);

// トーナメントブラケットから勝者・敗者ペアを取得
const getBracketMatchResults = (bracket) => {
  const results = [];
  if (!bracket?.rounds) return results;
  const total = bracket.rounds.length;
  for (let r = 0; r < total; r++) {
    for (const match of bracket.rounds[r]) {
      if (match.winner && match.loser && !match.isBye) {
        results.push({ winner: match.winner, loser: match.loser, roundIdx: r, totalRounds: total });
      }
    }
  }
  return results;
};


// ============================================================
// 注目度システム
// 勝つ → 注目度UP → 資金UP → 良いスタッフ → 良い選手 → 勝つ
// ============================================================

// 注目度の変動要因
const REPUTATION_GAINS = {
  win: 0.5,                // 地域リーグ1勝ごと
  seasonChampion: 3,       // 地域リーグ優勝
  tournamentRoundWin: 2,   // 全国大会1勝ごと
  proDrafted: 4,           // プロ選手輩出
};

const REPUTATION_DECAY = 3; // 年間自然減衰（実績なしなら忘れられる）

// 注目度 → 企業の年間追加予算（万円）
export const getReputationBudgetBonus = (reputation) => {
  if (reputation >= 80) return 3000;
  if (reputation >= 60) return 2000;
  if (reputation >= 40) return 1000;
  if (reputation >= 20) return 500;
  return 0;
};

// マネージング能力 → 予算ボーナス（万円）: 0→0万、50→1000万、100→2000万
export const getManagingBudgetBonus = (managingValue) =>
  Math.round((managingValue || 0) * 20);

// 大会成績 → 予算ボーナス（万円）
// 都市対抗/日本選手権（クラブはクラブ選手権）の成績が翌年の企業からの追加支援に反映
// 年度更新（advanceToNextYear）で updateAllTournamentBudgetBonuses が cd.tournamentBudgetBonus を決める
const TOURNAMENT_BUDGET_BONUS = {
  champion: 2000,    // 優勝
  runnerUp: 1000,    // 準優勝
  semiFinal: 500,    // ベスト4
  entry: 300,        // 本戦出場
};

export const getTournamentBudgetBonus = (cd) => cd?.tournamentBudgetBonus || 0;

// 1つの本戦ブラケットでの成績 → ボーナス額（本戦に出ていなければ0）
// ⚠ 本戦は「日付で1回戦ずつ」も「まとめて自動」も recordResult / autoPlayBracket で
//    bracket.champion と各試合の loser を埋める。ここはそれだけを読む
const bracketBudgetBonus = (bracket, teamName) => {
  const rounds = bracket?.rounds;
  if (!rounds?.length) return 0;
  if (bracket.champion && bracket.champion === teamName) return TOURNAMENT_BUDGET_BONUS.champion;
  if (bracket.champion && rounds[rounds.length - 1][0]?.loser === teamName) return TOURNAMENT_BUDGET_BONUS.runnerUp;
  if (rounds.length >= 2 && rounds[rounds.length - 2].some(m => !m.isBye && m.loser === teamName)) return TOURNAMENT_BUDGET_BONUS.semiFinal;
  if (rounds[0].some(m => m.team1 === teamName || m.team2 === teamName)) return TOURNAMENT_BUDGET_BONUS.entry;
  return 0;
};

// その年の全国大会（都市対抗・日本選手権・クラブ選手権の本戦）の成績 → 翌年の予算ボーナス（万円）
// 複数の大会に出たら**いちばん良い成績の額だけ**（足さない。チーム運営画面の「大会成績ボーナス条件」の注記どおり）
// 例: 都市対抗優勝＋日本選手権初戦負け = 2000
export const computeTournamentBudgetBonus = (teamName, { toshitaikou, nihonSenshuken, clubSenshuken } = {}) =>
  Math.max(0, ...[toshitaikou, nihonSenshuken, clubSenshuken]
    .map(t => bracketBudgetBonus(t?.mainTournament?.bracket, teamName)));

// 年度更新で1回呼ぶ: 全社会人チームの cd.tournamentBudgetBonus をその年の大会成績で**置き換える**
// （足し込まないので、同じ年に2回呼んでも二重に入らない。前年の分も残らない）
// ⚠ 置き場所はモードで変わる（updateAllRanks と同じ）。社会人モードは seasonData、ほかは WORLD_DATA
export const updateAllTournamentBudgetBonuses = (seasonData, teams = TEAMS_DATA) => {
  const tournaments = {
    toshitaikou: seasonData?.toshitaikou || WORLD_DATA.corporateToshitaikou,
    nihonSenshuken: seasonData?.nihonSenshuken || WORLD_DATA.corporateNihonSenshuken,
    clubSenshuken: seasonData?.clubSenshuken || WORLD_DATA.corporateClubSenshuken,
  };
  for (const [teamName, teamData] of Object.entries(teams)) {
    const cd = teamData?.corporateData;
    if (!cd || teamData.independentLeagueId) continue;
    cd.tournamentBudgetBonus = computeTournamentBudgetBonus(teamName, tournaments);
  }
};

// 基本予算（万円）。cd.budget が無い古いデータはランクの表から
export const getBaseBudget = (cd) => cd?.budget || BUDGET_BY_RANK[cd?.rank] || 12000;

// 予算の内訳（年度末決算・チーム運営・退団画面の3つが同じ式を使う）
export const budgetBreakdown = (cd, staff = cd?.staff || []) => {
  const baseBudget = getBaseBudget(cd);
  const reputationBonus = cd?.yearlyBudgetBonus ?? getReputationBudgetBonus(cd?.reputation || 0);
  const managingValue = Math.max(...staff.map(s => s.abilities?.managing || 0), 0);
  const managingBonus = getManagingBudgetBonus(managingValue);
  const tournamentBonus = getTournamentBudgetBonus(cd);
  const sponsorIncome = getSponsorIncome(cd);
  return {
    baseBudget, reputationBonus, managingValue, managingBonus, tournamentBonus, sponsorIncome,
    total: baseBudget + reputationBonus + managingBonus + tournamentBonus + sponsorIncome,
  };
};


// スポンサー契約 → 年間収入（万円）
// 注目度と実績に応じてスポンサーが付く
export const SPONSOR_TIERS = {
  platinum: { label: 'プラチナ', income: 3000, minReputation: 80, color: 'text-purple-400' },
  gold:     { label: 'ゴールド', income: 1500, minReputation: 60, color: 'text-yellow-400' },
  silver:   { label: 'シルバー', income: 800,  minReputation: 40, color: 'text-gray-300' },
  bronze:   { label: 'ブロンズ', income: 400,  minReputation: 20, color: 'text-orange-600' },
};

const SPONSOR_NAMES = {
  platinum: [
    '大和重工業', '東洋自動車', '帝都銀行', '日本製鉄グループ', '太平洋電力',
    '三菱化学工業', 'セントラル保険', '富士通信工業', '国際航空',
  ],
  gold: [
    '東海建設', 'サクラ食品', 'マルナカ不動産', '北斗電機', '東京精密',
    'オーシャン運輸', '日光化成', 'トップバリュー', '朝日ソフトウェア',
  ],
  silver: [
    '地元タクシー', '町田製パン', 'さくら薬局', 'みどり信用金庫', '富士見印刷',
    '中央スポーツ用品', 'やまと弁当', '武蔵野測量', '星野接骨院',
  ],
  bronze: [
    '駅前商店会', '田中鮮魚店', '山下理容室', '佐藤工務店', '鈴木自動車整備',
    '町内会有志', '地元ラーメン店', '中田酒店', '渡辺畳店',
  ],
};

export const getSponsorIncome = (cd) => {
  if (!cd?.sponsors || cd.sponsors.length === 0) return 0;
  return cd.sponsors.reduce((sum, s) => sum + (SPONSOR_TIERS[s.tier]?.income || 0), 0);
};

// スポンサー候補を生成（シーズン終了時に呼ばれる）
export const generateSponsorOffers = (cd) => {
  if (!cd) return [];
  const rep = cd.reputation || 0;
  const offers = [];

  // 各ティアについて、注目度に応じた確率でオファーが来る
  for (const [tier, info] of Object.entries(SPONSOR_TIERS)) {
    if (rep < info.minReputation) continue;
    const overRep = rep - info.minReputation;
    const chance = Math.min(0.8, 0.3 + overRep * 0.015);
    if (Math.random() < chance) {
      const names = SPONSOR_NAMES[tier];
      const existing = new Set((cd.sponsors || []).map(s => s.name));
      const available = names.filter(n => !existing.has(n));
      if (available.length > 0) {
        const name = available[Math.floor(Math.random() * available.length)];
        offers.push({ tier, name, income: info.income, duration: 1 + Math.floor(Math.random() * 3) });
      }
    }
  }
  return offers;
};

// スポンサー契約を適用（年始に呼ばれる）
export const advanceSponsors = (cd) => {
  if (!cd?.sponsors) return;
  cd.sponsors = cd.sponsors.filter(s => {
    s.remainingYears = (s.remainingYears || 1) - 1;
    return s.remainingYears > 0;
  });
};

// スポンサー契約を追加
export const acceptSponsor = (cd, offer) => {
  if (!cd) return;
  if (!cd.sponsors) cd.sponsors = [];
  cd.sponsors.push({
    tier: offer.tier,
    name: offer.name,
    income: offer.income,
    remainingYears: offer.duration,
  });
};

// 注目度 → スカウト成功率補正（1.0基準）
export const getReputationScoutBonus = (reputation) => {
  return 0.6 + (reputation / 100) * 0.8; // 0→0.6倍、50→1.0倍、100→1.4倍
};

// 注目度 → 入団希望選手の質補正
export const getReputationRecruitBonus = (reputation) => {
  return Math.floor(reputation / 10) - 2; // 0→-2、50→3、100→8
};

// シーズン中の注目度更新（減衰なし、累積獲得ポイントの差分を反映）
export const updateReputation = (teamData, seasonResults) => {
  const cd = teamData.corporateData;
  if (!cd) return;

  let totalGain = 0;
  // 地域リーグ成績
  totalGain += (seasonResults.wins || 0) * REPUTATION_GAINS.win;
  if (seasonResults.isChampion) totalGain += REPUTATION_GAINS.seasonChampion;
  // 全国大会（勝利数のみ、順位ボーナスなし）
  const tWins = seasonResults.tournamentMainWins || 0;
  totalGain += tWins * REPUTATION_GAINS.tournamentRoundWin;
  // プロ輩出
  if (seasonResults.proDraftedCount) totalGain += seasonResults.proDraftedCount * REPUTATION_GAINS.proDrafted;

  // 前回更新時との差分だけ反映
  const prevGain = cd.currentSeasonGain || 0;
  const delta = Math.max(0, totalGain - prevGain);
  cd.currentSeasonGain = totalGain;
  cd.reputation = clamp((cd.reputation || 0) + delta, 0, 100);
  cd.yearlyBudgetBonus = getReputationBudgetBonus(cd.reputation);
};

// 注目度の履歴に今年の値を積む（直近2年だけ残す）
const pushReputationHistory = (obj, value) => {
  if (!obj.reputationHistory) obj.reputationHistory = [];
  obj.reputationHistory.push(value);
  if (obj.reputationHistory.length > 2) obj.reputationHistory.shift();
};

// 年度末の自然減衰（オフシーズンに1回だけ呼ぶ）
export const applyReputationDecay = (teamData) => {
  const cd = teamData.corporateData;
  if (!cd) return;
  pushReputationHistory(cd, cd.reputation || 0);
  cd.reputation = clamp((cd.reputation || 0) - REPUTATION_DECAY, 0, 100);
  cd.currentSeasonGain = 0;
  cd.yearlyBudgetBonus = getReputationBudgetBonus(cd.reputation);
  cd.proDraftCount = cd.proDraftCount || 0;
  // ※ proDraftCountSeason は updateAllRanks が読むため、ここではリセットしない
  //   （減衰はランク判定より先に走る）。リセットは updateAllRanks の末尾で行う。
};

// ⚠ **ランクの権威は `updateAllRanks`（rankingScore のパーセンタイル）ひとつだけ**。
//    以前はここに注目度(reputation)の閾値でランクを決める
//    `updateRankFromReputation` / `updateUniversityRankFromReputation` があり、
//    CLAUDE.md にも「昇格閾値 S≥75 / A≥55 …」と書かれていたが、
//    **どちらも一度も呼ばれていない死んだコード**だった（export だけされていた）。
//    ランクを決める式が2つあると必ず食い違うので、表を二重に作らずここには置かない。
//    注目度はスカウト・予算・入団交渉の成功率にだけ効く別系統。

// トーナメントブラケットからチームごとの勝利数を集計
const countBracketWins = (bracket) => {
  const wins = {};
  if (!bracket?.rounds) return wins;
  for (const round of bracket.rounds) {
    for (const match of round) {
      if (match.winner && !match.isBye) {
        wins[match.winner] = (wins[match.winner] || 0) + 1;
      }
    }
  }
  return wins;
};

// 全チームの注目度をシーズン中の成績で更新（減衰なし、差分反映）
// 2ヶ月ごと（6月/8月/10月）＋年度末に呼ばれる
export const updateAllTeamReputations = (seasonData) => {
  const standings = seasonData.standings || [];
  const standingsMap = {};
  standings.forEach(s => { standingsMap[s.team] = s; });

  const champion = standings.length > 0
    ? [...standings].sort(compareStandings)[0]?.team
    : null;

  // 大会結果を集計
  const mainTournamentWinsMap = {};
  const toshitaikouEntries = new Set();
  const senshukenEntries = new Set();
  const td = seasonData.toshitaikou;
  // 都市対抗: 予選突破チームを収集
  if (td?.qualifiers) {
    for (const regionId of Object.keys(td.qualifiers)) {
      const q = td.qualifiers[regionId];
      if (q.qualifiedTeams) q.qualifiedTeams.forEach(t => toshitaikouEntries.add(t));
    }
  }
  // 都市対抗本戦の勝利数
  // ⚠ 勝ち数は組み合わせ（`.bracket`。`rounds` を持つ）から数える。以前は `mainTournament` を
  //    そのまま渡していて、都市対抗の勝ちが注目度にいつも0で入っていた（監査 2026-11-23）
  if (td?.mainTournament?.bracket) {
    const mtWins = countBracketWins(td.mainTournament.bracket);
    for (const [team, w] of Object.entries(mtWins)) {
      mainTournamentWinsMap[team] = (mainTournamentWinsMap[team] || 0) + w;
    }
  }
  // 日本選手権
  const ns = seasonData.nihonSenshuken;
  if (ns?.mainTournament?.bracket) {
    if (ns.mainTournament.bracket.rounds?.[0]) {
      for (const match of ns.mainTournament.bracket.rounds[0]) {
        if (match.team1) senshukenEntries.add(match.team1);
        if (match.team2) senshukenEntries.add(match.team2);
      }
    }
    const nsWins = countBracketWins(ns.mainTournament.bracket);
    for (const [team, w] of Object.entries(nsWins)) {
      mainTournamentWinsMap[team] = (mainTournamentWinsMap[team] || 0) + w;
    }
  } else if (ns?.qualifiers) {
    for (const q of Object.values(ns.qualifiers)) {
      if (q.qualifiedTeams) q.qualifiedTeams.forEach(t => senshukenEntries.add(t));
    }
  }

  for (const teamName of Object.keys(TEAMS_DATA)) {
    const teamData = TEAMS_DATA[teamName];
    if (!teamData?.corporateData) continue;

    // 独立リーグは順位ベース（大学と同じ）
    if (teamData.independentLeagueId) {
      const sorted = [...standings].sort(compareStandings);
      const leaguePosition = sorted.findIndex(st => st.team === teamName) + 1;
      const seasonResults = {
        leaguePosition: leaguePosition || 0,
        // プロ輩出を注目度に反映（ドラフトで記録した今季分）
        proDraftedCount: teamData.corporateData.proDraftCountSeason || 0,
      };
      updateUniversityReputation(teamData, seasonResults);
      continue;
    }

    // 社会人: 勝利数ベース
    const s = standingsMap[teamName];
    const seasonResults = {
      wins: s?.wins || 0,
      isChampion: teamName === champion,
      tournamentMainWins: mainTournamentWinsMap[teamName] || 0,
      // プロ輩出を注目度に反映（ドラフトで記録した今季分）
      proDraftedCount: teamData.corporateData.proDraftCountSeason || 0,
    };

    updateReputation(teamData, seasonResults);
  }

  return [];
};

// ============================================================
// 大学・独立リーグ向けランク変動システム
// ============================================================

// 大学・独立リーグ: 勝利数ではなく順位ベース
const UNI_REPUTATION_GAINS = {
  position1st: 5,          // リーグ1位
  position2nd: 3,          // リーグ2位
  position3rd: 1,          // リーグ3位
  proDrafted: 4,           // プロ選手輩出
  tournamentWin: 2,        // 全国大会1勝ごと
  tournamentChampion: 5,   // 全国大会優勝
  tournamentRunnerUp: 3,   // 全国大会準優勝
};
const UNI_REPUTATION_DECAY = 3;
// リーグ順位 → 注目度（1位+5, 2位+3, 3位+1, 4位以下+0）
const uniPositionGain = (pos) =>
  pos === 1 ? UNI_REPUTATION_GAINS.position1st
    : pos === 2 ? UNI_REPUTATION_GAINS.position2nd
      : pos === 3 ? UNI_REPUTATION_GAINS.position3rd
        : 0;

export const updateUniversityReputation = (teamData, seasonResults) => {
  const ud = teamData.universityData || teamData.corporateData;
  if (!ud) return;
  let totalGain = 0;
  // 順位ベース（1位+5, 2位+3, 3位+1, 4位以下+0）
  totalGain += uniPositionGain(seasonResults.leaguePosition || 0);
  // プロ輩出
  if (seasonResults.proDraftedCount) totalGain += seasonResults.proDraftedCount * UNI_REPUTATION_GAINS.proDrafted;

  const prevGain = ud.currentSeasonGain || 0;
  const delta = Math.max(0, totalGain - prevGain);
  ud.currentSeasonGain = totalGain;
  ud.reputation = clamp((ud.reputation || 0) + delta, 0, 100);
};

// 大学・独立リーグの年度末減衰
export const applyUniversityReputationDecay = (teamData) => {
  const ud = teamData.universityData || teamData.corporateData;
  if (!ud) return;
  pushReputationHistory(ud, ud.reputation || 0);
  ud.reputation = clamp((ud.reputation || 0) - UNI_REPUTATION_DECAY, 0, 100);
  ud.currentSeasonGain = 0;
  // ※ proDraftCountSeason は updateAllRanks が読むため、ここではリセットしない
};

// 全チーム（社会人＋独立＋大学）のランク変動を一括処理（FIFAスタイルElo方式）
export const updateAllRanks = (seasonData) => {
  const standings = seasonData.standings || [];

  // === Step 1: reputation更新（game mechanics用: スカウト・予算・リクルート成功率など）===
  updateAllTeamReputations(seasonData);

  // TEAMS_DATA大学チームのreputation更新
  const sortedStandings = [...standings].sort(compareStandings);
  const ucChampion = seasonData.universityChampionship?.champion || null;
  const mjChampion = seasonData.meijiJingu?.champion || null;
  for (const teamName of Object.keys(TEAMS_DATA)) {
    const teamData = TEAMS_DATA[teamName];
    if (!teamData?.universityData) continue;
    const leaguePosition = sortedStandings.findIndex(st => st.team === teamName) + 1;
    updateUniversityReputation(teamData, {
      leaguePosition,
      tournamentChampion: teamName === ucChampion || teamName === mjChampion,
      // プロ輩出を注目度に反映（ドラフトで記録した今季分）
      proDraftedCount: teamData.universityData.proDraftCountSeason || 0,
    });
  }

  // WORLD_DATA大学チームのreputation更新（注目度・歴史記録）
  const ucSource = seasonData.universityChampionship || WORLD_DATA._uniTournaments?.uc;
  const mjSource = seasonData.meijiJingu || WORLD_DATA._uniTournaments?.mj;
  const worldUcWins = ucSource?.bracket ? countBracketWins(ucSource.bracket) : {};
  const worldMjWins = mjSource?.bracket ? countBracketWins(mjSource.bracket) : {};
  const worldUcChampion = ucSource?.champion || null;
  const worldUcRunnerUp = ucSource?.runnerUp || null;
  const worldMjChampion = mjSource?.champion || null;
  const worldMjRunnerUp = mjSource?.runnerUp || null;

  const worldTeamGains = {};
  const uniLeagues = WORLD_DATA.universityLeagues;
  if (uniLeagues) {
    for (const league of Object.values(uniLeagues)) {
      for (const seasonKey of ['spring', 'fall']) {
        const sd = league[seasonKey];
        if (!sd?.done) continue;
        const allSt = league.divisions
          ? [...(sd.standings1 || []), ...(sd.standings2 || [])]
          : (sd.standings || []);
        if (allSt.length === 0) continue;
        const sorted = [...allSt].sort(compareStandings);
        for (const st of allSt) {
          if (!worldTeamGains[st.team]) worldTeamGains[st.team] = 0;
          worldTeamGains[st.team] += uniPositionGain(sorted.findIndex(s => s.team === st.team) + 1);
        }
      }
    }
  }
  for (const teamName of Object.keys(worldTeamGains)) {
    const tWins = (worldUcWins[teamName] || 0) + (worldMjWins[teamName] || 0);
    if (tWins > 0) worldTeamGains[teamName] += tWins * UNI_REPUTATION_GAINS.tournamentWin;
    if (teamName === worldUcChampion || teamName === worldMjChampion) worldTeamGains[teamName] += UNI_REPUTATION_GAINS.tournamentChampion;
    else if (teamName === worldUcRunnerUp || teamName === worldMjRunnerUp) worldTeamGains[teamName] += UNI_REPUTATION_GAINS.tournamentRunnerUp;
  }
  const managedTeamNames = new Set(Object.keys(TEAMS_DATA));
  for (const teamDef of UNIVERSITY_TEAMS) {
    if (managedTeamNames.has(teamDef.name)) continue;
    if (teamDef.reputation === undefined) teamDef.reputation = RANK_INITIAL_REPUTATION[teamDef.rank] || 20;
    pushReputationHistory(teamDef, teamDef.reputation);
    teamDef.reputation = clamp(teamDef.reputation - UNI_REPUTATION_DECAY + (worldTeamGains[teamDef.name] || 0), 0, 100);
  }

  // === Step 2: 全エントリー収集・rankingScore初期化 ===
  const allEntries = [];
  for (const [teamName, teamData] of Object.entries(TEAMS_DATA)) {
    if (teamData?.corporateData) {
      const cd = teamData.corporateData;
      if (cd.rankingScore === undefined) cd.rankingScore = INITIAL_RANKING_SCORE[cd.rank] || 900;
      allEntries.push({ name: teamName, dataObj: cd, type: teamData.independentLeagueId ? 'independent' : 'corporate' });
    }
    if (teamData?.universityData) {
      const ud = teamData.universityData;
      if (ud.rankingScore === undefined) ud.rankingScore = INITIAL_RANKING_SCORE[ud.rank] || 900;
      allEntries.push({ name: teamName, dataObj: ud, type: 'university' });
    }
  }
  for (const teamDef of UNIVERSITY_TEAMS) {
    if (managedTeamNames.has(teamDef.name)) continue;
    if (teamDef.rankingScore === undefined) teamDef.rankingScore = INITIAL_RANKING_SCORE[teamDef.rank] || 900;
    allEntries.push({ name: teamDef.name, dataObj: teamDef, type: 'worldUniversity', teamDef });
  }

  // === Step 3: Eloデルタ計算（試合前スコアのスナップショットを使用）===
  const scoreMap = {};
  allEntries.forEach(e => { scoreMap[e.name] = e.dataObj.rankingScore; });

  const deltas = {};
  const addDelta = (name, d) => { deltas[name] = (deltas[name] || 0) + d; };

  // リーグ戦1つ分のElo: シーズン全体の勝率 W を、リーグ平均との期待勝率 We と比べ、順位ボーナスを足す
  // （社会人・独立・大学の管理チーム・大学の各部で同じ式。2チーム未満のリーグは数えない）
  const applyLeagueElo = (rows, I) => {
    if (rows.length < 2) return;
    const avgScore = rows.reduce((acc, s) => acc + (scoreMap[s.team] || 900), 0) / rows.length;
    for (const st of rows) {
      const selfScore = scoreMap[st.team];
      if (selfScore === undefined) continue;
      const games = (st.wins || 0) + (st.losses || 0) + (st.draws || 0);
      if (games === 0) continue;
      const W = ((st.wins || 0) + (st.draws || 0) * 0.5) / games;
      addDelta(st.team, I * (W - getExpectedWinRate(selfScore, avgScore)));
    }
    applyFinishBonus(rows, addDelta, scoreMap);
  };

  // 3a. 社会人レギュラーシーズン（シーズン全体のW vs We）
  const corpSt = standings.filter(s => {
    const td = TEAMS_DATA[s.team];
    return td?.corporateData && !td.independentLeagueId;
  });
  applyLeagueElo(corpSt, ELO_I.regular);

  // 3b. 独立リーグ（全独立チームをひとまとめに）
  const indSt = standings.filter(s => TEAMS_DATA[s.team]?.independentLeagueId);
  applyLeagueElo(indSt, ELO_I.league);

  // 3c. TEAMS_DATA大学チームのリーグElo
  const uniMgSt = standings.filter(s => TEAMS_DATA[s.team]?.universityData);
  applyLeagueElo(uniMgSt, ELO_I.league);

  // 3d. WORLD_DATA大学リーグ（春・秋、部別に適用）
  if (uniLeagues) {
    for (const league of Object.values(uniLeagues)) {
      for (const seasonKey of ['spring', 'fall']) {
        const sd = league[seasonKey];
        if (!sd?.done) continue;
        const divGroups = league.divisions
          ? [sd.standings1 || [], sd.standings2 || []]
          : [sd.standings || []];
        for (const divSt of divGroups) applyLeagueElo(divSt, ELO_I.league);
      }
    }
  }

  // 3e. トーナメントElo（ブラケットの勝者・敗者ペアから直接計算）
  const applyBracketElo = (bracket, baseI) => {
    if (!bracket) return;
    for (const { winner, loser, roundIdx, totalRounds } of getBracketMatchResults(bracket)) {
      const ws = scoreMap[winner], ls = scoreMap[loser];
      if (ws === undefined || ls === undefined) continue;
      // 後半戦ほど重要度を1.0〜1.5倍にスケール
      const I = baseI * (1 + (roundIdx / Math.max(totalRounds - 1, 1)) * 0.5);
      const We = getExpectedWinRate(ws, ls);
      addDelta(winner, I * (1 - We));
      addDelta(loser,  I * (0 - (1 - We)));
    }
  };
  // 社会人全国大会
  // ⚠ **置き場所はモードで変わる**。社会人モードでは seasonData、独立・大学モードでは
  //    WORLD_DATA 側に入る。片方だけ見ていると、そのモードでは丸ごと計上されない。
  const td = seasonData.toshitaikou || WORLD_DATA.corporateToshitaikou;
  const ns = seasonData.nihonSenshuken || WORLD_DATA.corporateNihonSenshuken;
  const cs = seasonData.clubSenshuken || WORLD_DATA.corporateClubSenshuken;
  const rt = seasonData.regionalTournament || WORLD_DATA.corporateRegionalTournament;
  applyBracketElo(td?.mainTournament?.bracket, ELO_I.tournament);
  applyBracketElo(ns?.mainTournament?.bracket, ELO_I.tournament);
  // クラブの全国大会。208チームのクラブにとってはここが最上位の舞台
  applyBracketElo(cs?.mainTournament?.bracket, ELO_I.clubNational);
  // 地域大会・都市対抗地区予選。下位チームのシーズンはここで出来ている
  for (const reg of Object.values(rt?.brackets || {})) applyBracketElo(reg?.bracket, ELO_I.qualifier);
  for (const q of Object.values(td?.qualifiers || {})) {
    applyBracketElo(q?.mainBracket, ELO_I.qualifier);
    applyBracketElo(q?.losersBracket, ELO_I.qualifier);
  }
  for (const q of Object.values(ns?.qualifiers || {})) applyBracketElo(q?.mainBracket, ELO_I.qualifier);
  for (const q of Object.values(cs?.qualifiers || {})) applyBracketElo(q?.mainBracket, ELO_I.qualifier);
  // 大学全国大会
  applyBracketElo(ucSource?.bracket, ELO_I.uniNational);
  applyBracketElo(mjSource?.bracket, ELO_I.uniNational);
  // 独立リーグ グランドチャンピオンシップ（各リーグ王者による全国王座決定戦）
  const gcSource = seasonData.grandChampionship || WORLD_DATA.grandChampionship;
  applyBracketElo(gcSource?.bracket, ELO_I.tournament);
  // 王者・準優勝には追加の栄誉ボーナス
  if (gcSource?.bracket?.champion) addDelta(gcSource.bracket.champion, ELO_I.gcChampion);
  if (gcSource?.bracket?.runnerUp) addDelta(gcSource.bracket.runnerUp, ELO_I.gcRunnerUp);

  // 3f. プロ輩出Elo（NPBに選手を送り出した実績はチームの格を直接押し上げる）
  for (const e of allEntries) {
    const produced = e.dataObj?.proDraftCountSeason || 0;
    if (produced > 0) addDelta(e.name, produced * ELO_I.proDrafted);
  }

  // === Step 4: デルタをrankingScoreに一括適用 ===
  for (const e of allEntries) {
    const d = deltas[e.name] || 0;
    e.dataObj.rankingScore = clamp((e.dataObj.rankingScore || 900) + d, ELO_CLAMP_MIN, ELO_CLAMP_MAX);
  }

  // === Step 5: rankingScoreでソートしてパーセンテージ別ランク割り当て ===
  allEntries.sort((a, b) => b.dataObj.rankingScore - a.dataObj.rankingScore);

  // ⚠ **帯は初期分布と一致していなければならない**。
  //    初期のランクは RANK_CONFIG が team ごとに手で割り当てており、実測の内訳は
  //    S20 / A45 / B88 / C160 / D243（＝3.6 / 8.1 / 15.8 / 28.8 / 43.7%）。
  //    ところが帯は S5 / A20 / B45 / C75% で、**D の枠が139しか無いのに D が243チーム**
  //    あった。そのため初年度の年度末に **104チームが成績と無関係に D→C へ機械的に
  //    昇格**していた（実測: Dスタートの43%が1年目に昇格し、以後6年間まったく動かない）。
  //    「1年ですぐ上がって、その後は何をしても動かない」の正体はこれ。
  //    クラブ208チームを含む母集団なので、下位が厚いのが正しい姿。
  const total = allEntries.length;
  const PCT_BANDS = buildRankBands(total);

  const rankChanges = [];
  let bandIdx = 0;
  for (let i = 0; i < total; i++) {
    while (bandIdx < PCT_BANDS.length - 1 && i >= PCT_BANDS[bandIdx].end) bandIdx++;
    const newRank = PCT_BANDS[bandIdx].rank;
    const e = allEntries[i];
    e.position = i + 1;
    e.newRank = newRank;

    if (e.type === 'corporate' || e.type === 'university' || e.type === 'independent') {
      const oldRank = e.dataObj.rank;
      e.dataObj.rankPosition = i + 1;
      if (newRank !== oldRank) {
        e.dataObj.rank = newRank;
        rankChanges.push({ team: e.name, from: oldRank, to: newRank, score: e.dataObj.rankingScore, type: e.type });
      }
    } else {
      const oldRank = e.teamDef.rank;
      e.teamDef.rankPosition = i + 1;
      if (newRank !== oldRank) {
        e.teamDef.rank = newRank;
        rankChanges.push({ team: e.name, from: oldRank, to: newRank, score: e.dataObj.rankingScore, type: 'university' });
      }
    }
  }

  // 今季のプロ輩出数をリセット（注目度・Eloへの反映が済んだのでここで消費する。
  // 通算 proDraftCount は保持）
  for (const e of allEntries) {
    if (e.dataObj) e.dataObj.proDraftCountSeason = 0;
  }

  // === Step 6: ランキングスナップショット保存（TeamRankingScreenで参照）===
  WORLD_DATA._teamRanking = allEntries.map(e => ({
    position: e.position,
    name: e.name,
    rank: e.newRank,
    score: Math.round(e.dataObj.rankingScore),
    reputation: Math.round(e.dataObj?.reputation ?? 0),
    type: e.type,
  }));

  return rankChanges;
};

// 赤字ペナルティを適用（年度移行時に呼ばれる）
export const applyBudgetDeficitPenalty = (teamData) => {
  const cd = teamData?.corporateData;
  if (!cd || !cd.budgetDeficit || cd.budgetDeficit <= 0) return null;

  const deficit = cd.budgetDeficit;
  const totalBudget = getBaseBudget(cd);
  const deficitRate = Math.min(1, deficit / totalBudget);
  const penalties = [];

  // 1. 注目度低下（赤字額/1000 * 3、最大-15）
  const repPenalty = Math.min(15, Math.round((deficit / 1000) * 3));
  if (repPenalty > 0) {
    cd.reputation = Math.max(0, (cd.reputation || 0) - repPenalty);
    penalties.push({ type: 'reputation', value: -repPenalty });
  }

  // 2. スポンサー離脱リスク（赤字率 × 60%の確率で各スポンサーが離脱）
  if (cd.sponsors && cd.sponsors.length > 0) {
    const lostSponsors = [];
    cd.sponsors = cd.sponsors.filter(s => {
      const leaveChance = deficitRate * 0.6;
      if (Math.random() < leaveChance) {
        lostSponsors.push(s.name);
        return false;
      }
      return true;
    });
    if (lostSponsors.length > 0) {
      penalties.push({ type: 'sponsor_loss', names: lostSponsors });
    }
  }

  // 3. スカウト制限（決算の画面で決めた人数をレポートに含める）
  const scoutReduction = cd.scoutPenalty || 0;
  if (scoutReduction > 0) {
    penalties.push({ type: 'scout', value: -scoutReduction });
  }

  cd.budgetDeficit = 0;
  // scoutPenalty は消さない（翌年の巡回の候補数に効く。次の年度末決算が書き直す）
  cd.lastDeficitPenalties = penalties;
  return penalties;
};
