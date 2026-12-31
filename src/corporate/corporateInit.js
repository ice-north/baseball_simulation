// ============================================================
// 社会人野球 初期化システム
// チーム選択後の選手生成・スタッフ生成・ゲーム開始処理
// ============================================================
//
// ドラフト指名バランス設計:
//   NPBドラフト全体 ~120名/年、うち社会人出身 ~15%(18名)
//   全300チーム(S:10 A:23 B:32 C:53 D:182)から18-20名前後
//   総選手数 ~6,700名、うちプロ注目 ~457名(6.8%)
//
//   2段階構造:
//   ① プロ注目（スカウトが視察）= スター枠 or 確率覚醒
//   ② ドラフト指名級（実際にNPBが獲る）= スターの中で更にエリート
//
//   期待値:
//     S 10×4.5星 ×20%エリート = ~9名  (注目率12.7%)
//     A 23×2.5星 ×12%         = ~7名  (注目率7.7%)
//     B 32×0.5星 ×6%          = ~1名  (注目率1.9%)
//     C 53チーム  確率覚醒10%   = ~1-2名 (注目率10.0%)
//     D 182チーム 確率覚醒6%   = ~0-1名 (注目率6.0%)
//     合計 ≒ 18-20名
// ============================================================

import { generateTryoutCandidates, selectPlayerForAI } from '../season/tryoutSystem.js';
import { generateScoutComment } from '../game/scoutComment.js';
import { generateRandomPlayerName } from '../data/playerNames.js';
import { taperLow, RANK_DESC } from '../utils/constants.js';
import { generateStaff, STAFF_GRADE_CAP } from './staffData.js';
import { getAllTeamsEffective } from './corporateTeamsData.js';
import { initializeWorld, WORLD_DATA } from './worldData.js';
import { TEAMS_DATA, clearReleasedPlayersPool, initializeAllPitchingRotations } from '../teams-data.js';
import { reservePlayerIds } from '../state/playerIds.js';
import { INDEPENDENT_LEAGUES, ALL_INDEPENDENT_LEAGUE_IDS } from './independentLeagueData.js';
import { generateFullSeasonSchedule } from '../season/scheduleGenerator.js';
import { initializeStandings } from '../season/seasonManager.js';
import { initializeUniversityLeagues } from '../university/universityLeagueManager.js';
import { UNIVERSITY_TEAMS } from '../university/universityTeamsData.js';
import { drain } from '../utils/steps.js';
import { pipelineSteps } from '../season/universityPool.js';
import { universityPool, clearUniversityPool, clearHighSchoolPool } from '../state/schoolPools.js';
import { assignInitialUniversityBackgrounds } from '../university/universityPipeSystem.js';
import { UNIVERSITY_REGIONS } from '../university/universityTeamsData.js';
import { shuffleInPlace } from '../game/rng.js';
import { BUDGET_BY_RANK, RANK_INITIAL_REPUTATION, INITIAL_RANKING_SCORE } from './corporateYearEnd.js';

// 年度末の処理（予算・注目度・スポンサー・ランク）と初期値の表は corporateYearEnd.js に分けた。
// 使い手の import 行を変えなくて済むよう、ここから全部を再 export する
export * from './corporateYearEnd.js';

// ============================================================
// ランク別チーム構成
// 独立リーグ ≒ A～Cの範囲
// ============================================================

const RANK_CONFIG = {
  S: {
    teamOffset: 12,        // 社会人強豪は独立リーグより大幅に上
    starCount: [4, 5],     // プロ注目選手（スカウトが視察するレベル）
    starBoost: [12, 18],   // 注目選手の能力追加（確実に頭一つ抜ける）
    starGrowth: 0.10,
    eliteChance: 0.22,     // 注目選手のうち22%が真のドラフト候補
    eliteBoost: [10, 15],  // エリートへの追加ブースト
    eliteGrowth: 0.15,
  },
  A: {
    teamOffset: 7,
    starCount: [2, 3],
    starBoost: [10, 16],
    starGrowth: 0.08,
    eliteChance: 0.12,
    eliteBoost: [10, 15],
    eliteGrowth: 0.13,
  },
  B: {
    teamOffset: 4,         // 独立リーグ平均より上
    starCount: [0, 1],
    starBoost: [8, 14],
    starGrowth: 0.06,
    eliteChance: 0.06,
    eliteBoost: [10, 15],
    eliteGrowth: 0.10,
    standoutCount: [1, 2],   // Sランク級の突出選手
    standoutTargetRank: 'S',
  },
  C: {
    teamOffset: 1,
    starCount: [0, 0],
    proChance: 0.10,       // 25人×10% ≈ 2.5人/チーム がプロ注目レベルに
    proBoost: [10, 16],
    proGrowth: 0.08,
    standoutCount: [1, 2],   // Aランク級の突出選手
    standoutTargetRank: 'A',
  },
  D: {
    teamOffset: -3,
    starCount: [0, 0],
    proChance: 0.06,       // 20人×6% ≈ 1.2人/チーム（クラブチームからプロ輩出もある）
    proBoost: [8, 14],
    proGrowth: 0.06,
    standoutCount: [1, 2],   // Bランク級の突出選手
    standoutTargetRank: 'B',
  },
};

// 独立リーグ専用設定（社会人より二段下の能力帯）
// 現実: 独立→NPBは年5-10名、最高でドラフト2位（10年に1人）、大半は育成〜5位
// 初期能力を大幅に抑え、シーズン中のfame蓄積＋成長でドラフト下位候補に浮上する設計
const INDEPENDENT_RANK_CONFIG = {
  B: {
    teamOffset: -1,
    starCount: [0, 1],
    starBoost: [5, 10],
    starGrowth: 0.04,
    eliteChance: 0.05,
    eliteBoost: [5, 8],
    eliteGrowth: 0.05,
  },
  C: {
    teamOffset: -4,
    starCount: [0, 0],
    starBoost: [4, 8],
    starGrowth: 0.03,
    eliteChance: 0.02,
    eliteBoost: [4, 7],
    eliteGrowth: 0.04,
    proChance: 0.05,
    proBoost: [5, 10],
    proGrowth: 0.04,
  },
  D: {
    teamOffset: -7,
    starCount: [0, 0],
    proChance: 0.03,
    proBoost: [4, 8],
    proGrowth: 0.03,
  },
};

const RANK_STAFF_CONFIG = {
  S: { coach: 4, manager: 2, trainer: 2 },
  A: { coach: 3, manager: 2, trainer: 1 },
  B: { coach: 3, manager: 1, trainer: 1 },
  C: { coach: 2, manager: 1, trainer: 1 },
  D: { coach: 2, manager: 1, trainer: 0 },
};

// ランク×種別ごとのロースターサイズ [min, max]
const ROSTER_SIZE = {
  S: { corporate: [33, 38], club: [28, 33] },
  A: { corporate: [30, 35], club: [25, 30] },
  B: { corporate: [25, 30], club: [22, 27] },
  C: { corporate: [22, 27], club: [19, 23] },
  D: { corporate: [16, 20], club: [13, 17] },
};

// ランク別球速キャップ・最低保証・追加減速（corporateモード用）
// floorは「チームで一番遅い投手」の下限、capは「スター以外の上限」
// D: クラブチーム → 105-133km（技巧派〜本格派まで幅広い）
// C: 育成型 → 112-138km
// B: 中堅 → 120-145km
// A: 強豪 → 125-150km（自然に150km出せる選手も）
// S: 超強豪 → 128-152km（プロ予備軍レベル）
const RANK_VELOCITY_CAP = { S: 152, A: 150, B: 145, C: 138, D: 133 };
const RANK_VELOCITY_FLOOR = { S: 128, A: 125, B: 120, C: 112, D: 105 };
const RANK_VELOCITY_REDUCTION = { S: 0, A: -3, B: -5, C: -8, D: -15 };

// ランク別の投手制球追加補正（teamOffsetだけでは不十分なので投手専用補正）
const RANK_CONTROL_OFFSET = { S: 4, A: 2, B: 0, C: -5, D: -15 };

// ランク別の制球キャップ（社会人野球はプロ未満）
// 通常選手の上限。スター/プロ注目は+8まで許容
// ⚠ S/A を下げてある（旧 78/72）。社会人Sの制球の中央値が 67 と NPB基準（60）を超えていたため
const RANK_CONTROL_CAP = { S: 70, A: 66, B: 62, C: 55, D: 45 };

// ランク別の変化球レベル倍率（Dランクはアマチュアレベル）
const RANK_ARSENAL_MULT = { S: 1.1, A: 1.0, B: 0.85, C: 0.65, D: 0.45 };

// ランク別の打撃能力キャップ（初期生成時）
// 成長してピークでS級ならOKだが、初期生成で85超は非現実的
// ⚠ **打撃はアマの水準に抑える**（`growthSystem` の `AMA_BAT` と同じ理由）。
//    旧値 S72/A66 と倍率そのままでは、社会人Sのスタメン野手の中央値が
//    ミート60/パワー59 から始まり、NPBレギュラー基準（58/55）を超えていた。
//    ソフトキャップなので上振れの逸材（超過分の2〜5割が残る）は出る。
const RANK_BATTING_CAP = { S: 64, A: 60, B: 55, C: 49, D: 43 };
const BAT_LEVEL = 0.88;   // ミート・パワー・選球眼だけに掛ける水準

let corporatePlayerIdBase = 20000;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const randInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

// チーム全体のベース補正
// プロ注目/エリートのブースト（投手・野手で異なる）
const applyBoost = (player, boostRange, growthBonus) => {
  const isPitcher = player.position === 'pitcher';
  const boost = randInt(boostRange[0], boostRange[1]);

  if (isPitcher) {
    player.pitching.velocity = clamp(player.pitching.velocity + randInt(3, 7), 100, 155);
    player.pitching.control = clamp(player.pitching.control + boost, 1, 99);
    player.pitching.stamina = clamp(player.pitching.stamina + Math.floor(boost * 0.6), 30, 150);
    player.physical.arm = clamp(player.physical.arm + Math.floor(boost * 0.6), 1, 99);
    if (player.pitching.arsenal) {
      for (const pitch of player.pitching.arsenal) {
        if (pitch.name !== 'ストレート') {
          pitch.level = clamp((pitch.level || 30) + randInt(8, 20), 1, 99);
        }
      }
    }
  } else {
    player.batting.meet = clamp(player.batting.meet + boost, 1, 99);
    player.batting.power = clamp(player.batting.power + Math.floor(boost * 0.85), 1, 99);
    player.batting.eye = clamp(player.batting.eye + Math.floor(boost * 0.8), 1, 99);
    // 走力はブーストしない（生まれ持った身体能力）
    player.fielding.defense = clamp(player.fielding.defense + Math.floor(boost * 0.6), 1, 99);
    player.physical.arm = clamp(player.physical.arm + Math.floor(boost * 0.5), 1, 99);
  }
  // 成長力はブーストしない（生まれ持った素質）
};

const adjustCorporateAge = (player, isIndependent = false) => {
  const roll = Math.random();
  let targetAge;
  if (isIndependent) {
    // 独立リーグ: 若手中心（19-29）
    if (roll < 0.25) targetAge = 19 + Math.floor(Math.random() * 2);      // 19-20 (25%) HS直行組
    else if (roll < 0.50) targetAge = 21 + Math.floor(Math.random() * 2); // 21-22 (25%) 短大・早期転向
    else if (roll < 0.70) targetAge = 23 + Math.floor(Math.random() * 2); // 23-24 (20%) 大学卒・社会人落ち
    else if (roll < 0.85) targetAge = 25 + Math.floor(Math.random() * 2); // 25-26 (15%)
    else if (roll < 0.95) targetAge = 27 + Math.floor(Math.random() * 2); // 27-28 (10%)
    else targetAge = 29 + Math.floor(Math.random() * 2);                  // 29-30 (5%)
  } else {
    // 社会人: 幅広い年齢層（22-34）
    if (roll < 0.10) targetAge = 22 + Math.floor(Math.random() * 2);      // 22-23 (10%)
    else if (roll < 0.30) targetAge = 24 + Math.floor(Math.random() * 2); // 24-25 (20%)
    else if (roll < 0.55) targetAge = 26 + Math.floor(Math.random() * 2); // 26-27 (25%)
    else if (roll < 0.75) targetAge = 28 + Math.floor(Math.random() * 2); // 28-29 (20%)
    else if (roll < 0.88) targetAge = 30 + Math.floor(Math.random() * 2); // 30-31 (13%)
    else if (roll < 0.96) targetAge = 32 + Math.floor(Math.random() * 2); // 32-33 (8%)
    else targetAge = 34;                                                    // 34    (4%)
  }
  player.age = Math.max(player.age, targetAge);
};

// 社会人/独立リーグチームの選手を生成（ランク×種別でロースターサイズが変動）
export const generateCorporateRoster = (teamDef, year = 1, sizeOverride = null) => {
  const rank = teamDef.rank || 'C';
  const type = teamDef.type || 'corporate';
  const isIndependent = String(teamDef.id || '').startsWith('il_');
  const cfg = (isIndependent ? INDEPENDENT_RANK_CONFIG[rank] : null) || RANK_CONFIG[rank] || RANK_CONFIG.C;
  const sizeRange = ROSTER_SIZE[rank]?.[type] || ROSTER_SIZE.C.corporate;
  const rosterSize = sizeOverride ?? randInt(sizeRange[0], sizeRange[1]);

  // 候補者数をロースターの1.5倍以上確保
  const candidateTeams = Math.max(2, Math.ceil(rosterSize / 25));
  const candidates = generateTryoutCandidates(year, candidateTeams, true);

  const nextId = reservePlayerIds(corporatePlayerIdBase + 1000);
  candidates.forEach(p => { p.id = nextId(); });
  corporatePlayerIdBase = candidates.at(-1)?.id || corporatePlayerIdBase;

  // 独立リーグは球速・制球・変化球すべて社会人より低い
  const IL_VEL_CAP = { B: 145, C: 138, D: 131 };
  const IL_VEL_FLOOR = { B: 120, C: 114, D: 108 };
  const IL_VEL_REDUCTION = { B: -5, C: -9, D: -16 };
  const IL_CONTROL_OFFSET = { B: -3, C: -7, D: -16 };
  const IL_CONTROL_CAP = { B: 63, C: 53, D: 43 };
  const IL_ARSENAL_MULT = { B: 0.78, C: 0.62, D: 0.42 };

  const velReduction = (isIndependent ? IL_VEL_REDUCTION[rank] : null) ?? (RANK_VELOCITY_REDUCTION[rank] || 0);
  const velCap = (isIndependent ? IL_VEL_CAP[rank] : null) ?? (RANK_VELOCITY_CAP[rank] || 155);
  const velFloor = (isIndependent ? IL_VEL_FLOOR[rank] : null) ?? (RANK_VELOCITY_FLOOR[rank] || 120);
  const controlOffset = (isIndependent ? IL_CONTROL_OFFSET[rank] : null) ?? (RANK_CONTROL_OFFSET[rank] || 0);
  const controlCap = (isIndependent ? IL_CONTROL_CAP[rank] : null) ?? (RANK_CONTROL_CAP[rank] || 65);
  const arsenalMult = (isIndependent ? IL_ARSENAL_MULT[rank] : null) ?? (RANK_ARSENAL_MULT[rank] || 1.0);

  // ランク別能力スケーリング（乗算式）
  // キャップ付近に集中しないよう、スケール係数はキャップの60-70%あたりを中央に設定
  // S: 中央45前後(cap72), A: 中央42(cap66), B: 中央37(cap60), C: 中央32(cap52), D: 中央27(cap45)
  const RANK_SCALE = { S: 0.95, A: 0.88, B: 0.80, C: 0.70, D: 0.58 };
  const INDEPENDENT_RANK_SCALE = { B: 0.71, C: 0.61, D: 0.51 };
  const scale = (isIndependent ? INDEPENDENT_RANK_SCALE[rank] : null) || RANK_SCALE[rank] || 0.70;

  // 三角分布ジッター（2つのrandIntの合算で中央寄り正規分布に近似）
  const scaleAndJitter = (val, jitter = 5) => {
    const j = randInt(-jitter, jitter) + randInt(-jitter, jitter);
    return clamp(Math.round(val * scale) + j, 1, 99);
  };

  // ============================================================
  // 「実在しない水準」だけを畳む（`taperLow`）
  //
  // ⚠ **倍率スケール（RANK_SCALE 0.58〜0.95）は左の裾を0へ引きずる**。
  //    守備30の候補が D ランクでは 17、守備10なら 6 になり、実測で
  //    社会人・独立の野手の約1割が**守備20未満＝小学生以下**だった
  //    （能力値の水準: 20=小学生 / 30=中学生 / 40=高校生 / 50=大学生 / 60=プロ）。
  //    走力8・肩7・制球1 のように「走れない・投げられない・ストライクが入らない」
  //    選手がチームに載っていた。
  //
  // ⚠ **`clamp` で下限を切ってはいけない**。平均が押し上がってリーグの較正が動く
  //    （守備で試算すると clamp(28) は平均 +2.3）。境より下だけを境に向かって
  //    圧縮すれば、**中央値と99%点は完全に不変**のまま最小値だけが上がる（平均 +0.9）。
  //
  // ⚠ 対象は **全員が必ずやる身体動作**（守る・走る・投げる）に限る。
  //    ミート・パワー・選球眼・走塁・バント・**制球**には入れない——
  //    「守備の名手で打てない」「ノーコンだが速い」という一芸型を潰してしまうため。
  // ⚠ 実際に制球へ入れたら **防御率 -0.27 / BB/9 -0.51** と実害が出た。
  //    制球は捨ててよい能力（ノーコン速球派は成立する）なので対象外にしてある。
  // `taperLow` は utils/constants.js に一本化してある（高校生プールと共有）

  candidates.forEach(p => {
    p.batting.meet = scaleAndJitter(p.batting.meet * BAT_LEVEL, 6);
    p.batting.power = scaleAndJitter(p.batting.power * BAT_LEVEL, 6);
    p.batting.eye = scaleAndJitter(p.batting.eye * BAT_LEVEL, 5);
    p.batting.steal = scaleAndJitter(p.batting.steal, 5);
    // 走力・体力・回復はランクに依存しない（生まれ持った身体能力）
    p.physical.speed = taperLow(clamp(p.physical.speed + randInt(-8, 8) + randInt(-5, 5), 1, 99));
    p.physical.arm = taperLow(scaleAndJitter(p.physical.arm, 5));
    p.fielding.defense = taperLow(scaleAndJitter(p.fielding.defense, 5));
    p.physical.bodyStamina = clamp((p.physical.bodyStamina || 50) + randInt(-8, 8) + randInt(-5, 5), 15, 99);
    p.physical.recovery = clamp((p.physical.recovery || 50) + randInt(-8, 8) + randInt(-5, 5), 15, 99);

    adjustCorporateAge(p, isIndependent);

    if (p.position === 'pitcher') {
      // 球速: ランク補正 + 個人差（三角分布 -12〜+12）
      const velJitter = randInt(-6, 6) + randInt(-6, 6);
      const rawVel = p.pitching.velocity + velReduction + velJitter;
      // ソフトキャップ: キャップ超過分を50-80%カットして自然な分布に
      if (rawVel > velCap) {
        const velExcess = rawVel - velCap;
        p.pitching.velocity = clamp(velCap + Math.round(velExcess * (0.2 + Math.random() * 0.3)), velFloor, velCap + 3);
      } else {
        p.pitching.velocity = clamp(rawVel, velFloor, velCap);
      }
      // 制球: ランク補正 + 個人差（三角分布 -10〜+10）
      const ctrlJitter = randInt(-5, 5) + randInt(-5, 5);
      const rawCtrl = p.pitching.control + controlOffset + ctrlJitter;
      if (rawCtrl > controlCap) {
        const ctrlExcess = rawCtrl - controlCap;
        p.pitching.control = clamp(controlCap + Math.round(ctrlExcess * (0.2 + Math.random() * 0.3)), 1, controlCap + 3);
      } else {
        p.pitching.control = clamp(rawCtrl, 1, controlCap);
      }
      // 変化球: ランク倍率 + 個人差
      if (p.pitching.arsenal) {
        for (const pitch of p.pitching.arsenal) {
          if (pitch.name !== 'ストレート' && pitch.type !== 'straight') {
            const arsenalJitter = randInt(-10, 10);
            pitch.level = clamp(Math.round(pitch.level * arsenalMult) + arsenalJitter, 5, 99);
          }
        }
      }
    } else {
      p.pitching.velocity = clamp(p.pitching.velocity + velReduction, 100, velCap);
    }

    // 10%: 一芸特化選手（ひとつの分野だけ突出）
    if (Math.random() < 0.10) {
      if (p.position === 'pitcher') {
        const roll = Math.random();
        if (roll < 0.35) {
          p.pitching.velocity = clamp(p.pitching.velocity + randInt(5, 10), velFloor, velCap + 5);
        } else if (roll < 0.70) {
          p.pitching.control = clamp(p.pitching.control + randInt(8, 15), 1, controlCap + 5);
        } else {
          if (p.pitching.arsenal) {
            for (const pitch of p.pitching.arsenal) {
              if (pitch.name !== 'ストレート' && pitch.type !== 'straight') {
                pitch.level = clamp(pitch.level + randInt(10, 20), 5, 99);
              }
            }
          }
        }
      } else {
        const roll = Math.random();
        const boost = randInt(5, 12);
        if (roll < 0.25) {
          p.batting.meet = clamp(p.batting.meet + boost, 1, 99);
        } else if (roll < 0.50) {
          p.batting.power = clamp(p.batting.power + boost, 1, 99);
        } else if (roll < 0.75) {
          p.physical.speed = clamp(p.physical.speed + boost, 1, 99);
        } else {
          p.fielding.defense = clamp(p.fielding.defense + boost, 1, 99);
        }
      }
    }
  });

  // 野手にも投球フォームを保証
  const FORMS = ['overhand', 'threeQuarter', 'sidearm', 'submarine'];
  const FORM_WEIGHTS = [45, 40, 10, 5];
  const pickForm = () => {
    const r = Math.random() * 100;
    let cum = 0;
    for (let i = 0; i < FORMS.length; i++) { cum += FORM_WEIGHTS[i]; if (r < cum) return FORMS[i]; }
    return 'overhand';
  };
  candidates.forEach(p => {
    if (!p.pitching.form) p.pitching.form = pickForm();
  });

  const roster = [];
  const remaining = [...candidates];
  const maxPitchers = Math.max(6, Math.min(15, Math.round(rosterSize * 0.4)));

  // 必須ポジションを先に確保: 捕手2、内野手4(二遊間各1)、外野手3
  const requiredPositions = [
    'catcher', 'catcher', 'second', 'short', 'first', 'third', 'left', 'center', 'right'
  ];
  for (const reqPos of requiredPositions) {
    if (roster.length >= rosterSize) break;
    const posPool = remaining.filter(p => p.position === reqPos);
    if (posPool.length > 0) {
      posPool.sort((a, b) => (b.batting.meet + b.batting.power + b.fielding.defense) - (a.batting.meet + a.batting.power + a.fielding.defense));
      const pick = posPool[0];
      const idx = remaining.findIndex(c => c.id === pick.id);
      if (idx >= 0) remaining.splice(idx, 1);
      roster.push(pick);
    } else {
      // 候補にいない場合、最も近いポジションの選手を転向
      const fielders = remaining.filter(p => p.position !== 'pitcher');
      if (fielders.length > 0) {
        const pick = fielders[Math.floor(Math.random() * fielders.length)];
        pick.position = reqPos;
        // 転向後のメインポジションは100に設定（元のpositionFitnessを引き継ぎつつ上書き）
        if (pick.positionFitness) pick.positionFitness[reqPos] = 100;
        const idx = remaining.findIndex(c => c.id === pick.id);
        if (idx >= 0) remaining.splice(idx, 1);
        roster.push(pick);
      }
    }
  }

  // 投手の最低人数を先に確保する。
  // ⚠ 残りの枠を能力だけで選ぶと野手ばかりになることがあり、D ランクのクラブ（13〜17人）は
  //    約3%が投手1人で始まっていた。その1人がドラフトや移籍で抜けると投手0人になり、
  //    大学モードの2年目に試合が「投手が取得できません」で壊れた（打席数の上限まで回り続ける）
  const minPitchers = Math.min(maxPitchers, rosterSize - roster.length, Math.max(4, Math.round(rosterSize * 0.3)));
  while (roster.filter(p => p.position === 'pitcher').length < minPitchers) {
    const pick = selectPlayerForAI(remaining.filter(p => p.position === 'pitcher'), roster);
    if (!pick) break;
    remaining.splice(remaining.findIndex(c => c.id === pick.id), 1);
    roster.push(pick);
  }

  for (let i = roster.length; i < rosterSize && remaining.length > 0; i++) {
    const pitcherCount = roster.filter(p => p.position === 'pitcher').length;
    let pool = remaining;
    if (pitcherCount >= maxPitchers) {
      pool = remaining.filter(p => p.position !== 'pitcher');
      if (pool.length === 0) pool = remaining;
    }
    const pick = selectPlayerForAI(pool, roster);
    if (!pick) break;
    const idx = remaining.findIndex(c => c.id === pick.id);
    if (idx >= 0) remaining.splice(idx, 1);
    roster.push(pick);
  }

  // S/A/Bランク: スター選手を選出してブースト
  const starCount = randInt(cfg.starCount[0], cfg.starCount[1]);
  if (starCount > 0) {
    const pitchers = roster.filter(p => p.position === 'pitcher');
    const fielders = roster.filter(p => p.position !== 'pitcher');
    const starPitcherCount = Math.min(pitchers.length, Math.max(1, Math.floor(starCount * 0.4)));
    const starFielderCount = starCount - starPitcherCount;

    pitchers.sort((a, b) => (b.pitching.velocity + b.pitching.control) - (a.pitching.velocity + a.pitching.control));
    fielders.sort((a, b) => (b.batting.meet + b.batting.power) - (a.batting.meet + a.batting.power));

    const stars = [];
    for (let i = 0; i < starPitcherCount && i < pitchers.length; i++) {
      applyBoost(pitchers[i], cfg.starBoost, cfg.starGrowth);
      stars.push(pitchers[i]);
    }
    for (let i = 0; i < starFielderCount && i < fielders.length; i++) {
      applyBoost(fielders[i], cfg.starBoost, cfg.starGrowth);
      stars.push(fielders[i]);
    }

    // スターの中からエリート（真のドラフト候補）を抽選
    if (cfg.eliteChance) {
      for (const star of stars) {
        if (Math.random() < cfg.eliteChance) {
          applyBoost(star, cfg.eliteBoost, cfg.eliteGrowth);
        }
      }
    }
  }

  // C/Dランク: 低確率でプロ注目レベルが出現（クラブチームは成長で到達する設計のため除外）
  if (cfg.proChance && cfg.proBoost && type !== 'club') {
    for (const p of roster) {
      if (Math.random() < cfg.proChance) {
        applyBoost(p, cfg.proBoost, cfg.proGrowth || 0.06);
      }
    }
  }

  // B/C/Dランク: 1-2名の突出選手（2ランク上の実力で生成）
  // クラブチームは除外: 初期能力ではなくプロ意識×成長率で数年かけてドラフト候補に成長する設計
  if (cfg.standoutCount && cfg.standoutTargetRank && type !== 'club') {
    const targetRank = cfg.standoutTargetRank;
    const targetScale = RANK_SCALE[targetRank] || 0.80;
    const rescale = targetScale / scale;
    const tgtVelCap = RANK_VELOCITY_CAP[targetRank] || 145;
    const tgtCtrlCap = RANK_CONTROL_CAP[targetRank] || 65;
    const tgtArsenalMult = RANK_ARSENAL_MULT[targetRank] || 1.0;
    const count = randInt(cfg.standoutCount[0], cfg.standoutCount[1]);
    const shuffled = shuffleInPlace([...roster]);
    const standouts = shuffled.slice(0, count);

    for (const p of standouts) {
      p._standoutRank = targetRank;
      p.batting.meet = clamp(Math.round(p.batting.meet * rescale) + randInt(0, 3), 1, 99);
      p.batting.power = clamp(Math.round(p.batting.power * rescale) + randInt(0, 3), 1, 99);
      p.batting.eye = clamp(Math.round(p.batting.eye * rescale) + randInt(0, 2), 1, 99);
      p.physical.speed = clamp(Math.round(p.physical.speed * rescale) + randInt(0, 2), 1, 99);
      p.fielding.defense = clamp(Math.round(p.fielding.defense * rescale) + randInt(0, 2), 1, 99);
      p.physical.arm = clamp(Math.round(p.physical.arm * rescale) + randInt(0, 2), 1, 99);
      if (p.position === 'pitcher') {
        const velBoost = tgtVelCap - velCap;
        p.pitching.velocity = clamp(p.pitching.velocity + velBoost + randInt(-2, 3), velFloor, tgtVelCap + 3);
        p.pitching.control = clamp(Math.round(p.pitching.control * rescale) + randInt(0, 3), 1, tgtCtrlCap + 5);
        if (p.pitching.arsenal) {
          const multBoost = tgtArsenalMult / arsenalMult;
          for (const pitch of p.pitching.arsenal) {
            if (pitch.name !== 'ストレート' && pitch.type !== 'straight') {
              pitch.level = clamp(Math.round(pitch.level * multBoost) + randInt(2, 8), 5, 99);
            }
          }
        }
      }
      p.growthPotential = clamp((p.growthPotential || 1.0) + 0.10, 0.5, 1.5);
      p.fame = clamp((p.fame || 0) + randInt(5, 15), 0, 100);
    }
  }

  // ソフトキャップ: キャップを超過した分を確率的に削減（上限に張り付かない自然な分布）
  const ctrlMax = controlCap + 8;
  const IL_BATTING_CAP = { B: 55, C: 49, D: 41 };
  const batCap = (isIndependent ? IL_BATTING_CAP[rank] : null) ?? (RANK_BATTING_CAP[rank] || 52);
  const softCap = (val, cap) => {
    if (val <= cap) return val;
    const excess = val - cap;
    const cut = Math.round(excess * (0.5 + Math.random() * 0.3));
    return cap + Math.max(0, excess - cut);
  };
  // ⚠ **経歴を組み立てる前に大学歴を決めること**。以前はこの呼び出しが下の
  //    `careerHistory` ループの**後**にあり、L639 の
  //    `const uniName = p.universityTeamName || p.universityName` が常に undefined で、
  //    **生成された社会人・独立・クラブの選手は1人も `type:'university'` を持たなかった**
  //    （実測 6563人中 0人。`universityTeamId` の方は 56% に付いていたので、
  //     大学パイプだけが動き、経歴とドラフトの大卒判定だけが死んでいた）。
  //    `npbDraft` の「大卒は2年（age<24 は対象外）」がこれで一度も発火していない。
  //    「名前より先に高校を決めること」（`generateHighSchoolPlayer`）と同じ型の順序バグ。
  assignInitialUniversityBackgrounds(roster, { teamRank: rank });

  roster.forEach(p => {
    const pCtrlMax = p._standoutRank ? (RANK_CONTROL_CAP[p._standoutRank] + 8) : ctrlMax;
    const pBatCap = p._standoutRank ? (RANK_BATTING_CAP[p._standoutRank] || batCap) : batCap;
    if (p.position === 'pitcher') {
      p.pitching.control = Math.min(p.pitching.control, pCtrlMax);
    }
    p.batting.meet = softCap(p.batting.meet, pBatCap);
    p.batting.power = softCap(p.batting.power, pBatCap);
    p.batting.eye = softCap(p.batting.eye, pBatCap);
    const batFloor = p.position === 'pitcher' ? 10 : 15;
    p.batting.meet = Math.max(p.batting.meet, batFloor);
    p.batting.power = Math.max(p.batting.power, batFloor);
    p.batting.eye = Math.max(p.batting.eye, batFloor);

    // 独立リーグ: 成長力を抑制（プロに届かなかった選手が大半）
    if (isIndependent) {
      // 独立リーグは「高成長の原石」が集まる場 → キャップを社会人より高く設定
      const gpCap = rank === 'B' ? 1.42 : rank === 'C' ? 1.32 : 1.22;
      p.growthPotential = Math.min(p.growthPotential || 1.0, gpCap);
    }

    p.scoutComment = generateScoutComment(p);
    if (!p.careerHistory) p.careerHistory = [];
    if (p.careerHistory.length === 0) {
      p.careerHistory.push({ type: 'highschool', label: '高校卒' });
    }
    const uniName = p.universityTeamName || p.universityName;
    if (uniName && !p.careerHistory.some(h => h.type === 'university')) {
      p.careerHistory.push({ type: 'university', label: uniName });
    }
    // ⚠ 経歴の type は**そのチームの種別**にすること。クラブ・独立の選手まで
    //    `corporate` で積むと、経歴を見ても「どこで苦労したか」が分からない。
    //    ラベルが無いと `[corporate]undefined` という壊れたチップが出る。
    const originType = teamDef.type === 'club' ? 'club'
      : teamDef.type === 'independent' ? 'independent' : 'corporate';
    const originLabel = teamDef.name || teamDef.displayName || teamDef.id;
    if (originLabel) p.careerHistory.push({ type: originType, label: originLabel });
  });

  // 二刀流選手の保証（1-2人）
  const twoWayCount = roster.filter(p => p.isTwoWay).length;
  if (twoWayCount < 1) {
    const targetCount = Math.random() < 0.5 ? 1 : 2;
    const young = roster
      .filter(p => p.position !== 'pitcher' && p.age <= 25 && !p.isTwoWay)
      .sort((a, b) => (b.physical.arm + b.physical.speed) - (a.physical.arm + a.physical.speed));
    for (let i = 0; i < targetCount && i < young.length; i++) {
      const p = young[i];
      p.isTwoWay = true;
      p.twoWaySubPosition = p.position;
      p.pitching.velocity = clamp(p.pitching.velocity + randInt(5, 15), 120, velCap);
      p.pitching.control = clamp(p.pitching.control + randInt(5, 15), 20, controlCap);
      p.pitching.stamina = clamp(p.pitching.stamina + randInt(10, 30), 50, 120);
      if (!p.pitching.arsenal || p.pitching.arsenal.length < 2) {
        const BREAKING_BALLS = ['スライダー', 'カーブ', 'チェンジアップ', 'フォーク', 'カットボール'];
        const ball1 = BREAKING_BALLS[Math.floor(Math.random() * BREAKING_BALLS.length)];
        let ball2 = BREAKING_BALLS[Math.floor(Math.random() * BREAKING_BALLS.length)];
        while (ball2 === ball1) ball2 = BREAKING_BALLS[Math.floor(Math.random() * BREAKING_BALLS.length)];
        p.pitching.arsenal = [
          { name: 'ストレート', type: 'straight', level: 50 },
          { name: ball1, type: 'breaking', level: randInt(25, 50) },
          { name: ball2, type: 'breaking', level: randInt(20, 40) },
        ];
      }
      if (p.positionFitness) {
        p.positionFitness.pitcher = randInt(30, 60);
      }
    }
  }

  return roster;
};

export const generateInitialStaff = (rank) => {
  const config = RANK_STAFF_CONFIG[rank] || RANK_STAFF_CONFIG.C;
  const maxGrade = STAFF_GRADE_CAP[rank] || 'C';
  const staff = [];
  for (const [role, count] of Object.entries(config)) {
    for (let i = 0; i < count; i++) {
      staff.push(generateStaff(role, null, maxGrade));
    }
  }
  assignInitialUniversityBackgrounds(staff, { universityRate: 0.65, teamRank: rank });
  return staff;
};

// 同地区＋近隣地区からリーグ参加チームを選出

const makeAbbreviation = (name) => {
  if (name.length <= 3) return name;
  if (/^[A-Za-z]/.test(name)) return name.slice(0, 3).toUpperCase();
  return name.slice(0, 3);
};

// ============================================================
// 独立リーグチームの初期化（全4リーグ、ユーザーリーグは除外可）
// ============================================================

export const initializeIndependentLeagues = (...args) => drain(independentLeagueSteps(...args));
function* independentLeagueSteps(excludeLeagueId = null, existingTeamNames = []) {
  const existingSet = new Set(existingTeamNames);

  for (const leagueId of ALL_INDEPENDENT_LEAGUE_IDS) {
    if (leagueId === excludeLeagueId) continue;

    const leagueDef = INDEPENDENT_LEAGUES[leagueId];
    const teamNames = [];

    for (const teamDef of leagueDef.teams) {
      if (TEAMS_DATA[teamDef.name] || existingSet.has(teamDef.name)) continue;

      const roster = generateCorporateRoster(teamDef, 1);
      const indRank = teamDef.rank || 'C';
      TEAMS_DATA[teamDef.name] = {
        name: teamDef.name,
        abbreviation: teamDef.abbreviation || makeAbbreviation(teamDef.name),
        players: roster,
        pitchingRotation: null,
        independentLeagueId: leagueId,
        corporateData: {
          rank: indRank,
          type: 'independent',
          reputation: RANK_INITIAL_REPUTATION[indRank] || 20,
          rankingScore: INITIAL_RANKING_SCORE[indRank] || 900,
          proDraftCount: 0,
          tournamentWins: 0,
        },
      };
      teamNames.push(teamDef.name);
      yield;
    }

    const schedule = generateFullSeasonSchedule({
      teams: teamNames,
      gamesPerSeason: leagueDef.gamesPerSeason,
      startDate: { year: 2024, month: 4, day: 1 },
      endDate: { year: 2024, month: 9, day: 30 },
      leagueFormat: leagueDef.leagueFormat || 'single',
      leagueNames: leagueDef.leagueNames,
    });

    WORLD_DATA.independentLeagues[leagueId] = {
      name: leagueDef.name,
      teams: teamNames,
      schedule,
      standings: initializeStandings(teamNames),
      results: [],
    };
  }
};

// 年度移行時に独立リーグのスケジュール・順位表を新年度でリセット
export const resetIndependentLeagueSchedules = (calendarYear) => {
  for (const [leagueId, leagueData] of Object.entries(WORLD_DATA.independentLeagues)) {
    if (!leagueData) continue;
    // プリセット定義が無いリーグ（監督移籍で背景へ回ったカスタムリーグ等）は、
    // 登録時に控えたレギュレーションを使う。ここで弾くと翌年以降シミュが止まる。
    const leagueDef = INDEPENDENT_LEAGUES[leagueId] || leagueData.regulation;
    if (!leagueDef) continue;
    const teams = leagueData.teams;
    if (!teams || teams.length === 0) continue;

    const schedule = generateFullSeasonSchedule({
      teams,
      gamesPerSeason: leagueDef.gamesPerSeason || 60,
      startDate: { year: calendarYear, month: 4, day: 1 },
      endDate: { year: calendarYear, month: 9, day: 30 },
      leagueFormat: leagueDef.leagueFormat || 'single',
      leagueNames: leagueDef.leagueNames,
    });

    leagueData.schedule = schedule;
    leagueData.standings = initializeStandings(teams);
    leagueData.results = [];
  }
};

// ============================================================
// 全234大学チームをTEAMS_DATAに追加（並行世界として全モードで選手追跡・移籍を有効化）
// warmUpPlayerPipeline() 実行後に呼ぶこと。
// universityPool のプレイヤーを各大学チームのロスターに移動し、
// 翌年以降の processUniversityTeamGraduation で正しく卒業処理される。
// ============================================================

const UNI_VELOCITY_CAP_PW = { S: 150, A: 148, B: 143, C: 136, D: 130 };
const UNI_CONTROL_CAP_PW  = { S: 72,  A: 66,  B: 58,  C: 48,  D: 38  };
const UNI_BATTING_CAP_PW  = { S: 68,  A: 62,  B: 55,  C: 47,  D: 40  };
const UNI_GRADE_SIZE_PW   = { S: 14,  A: 12,  B: 10,  C: 8,   D: 6   };

const generateUniversityRosterPW = (def) => {
  const rank = def.rank || 'C';
  const perGrade = UNI_GRADE_SIZE_PW[rank] || 8;
  const fakeDef = { ...def, type: 'corporate', id: `uni_${def.id}` };
  const roster = generateCorporateRoster(fakeDef, 1, perGrade * 4);
  roster.forEach((p, i) => {
    const grade = (i % 4) + 1;
    p.age = 18 + grade;
    p.universityYear = grade;
    p.universityTeamId = def.id;
    p.universityTeamName = def.name;
    if (p.position === 'pitcher') {
      const velCap = UNI_VELOCITY_CAP_PW[rank] || 140;
      const ctrlCap = UNI_CONTROL_CAP_PW[rank] || 50;
      if (p.pitching.velocity > velCap) p.pitching.velocity = velCap + Math.round((p.pitching.velocity - velCap) * 0.3);
      if (p.pitching.control > ctrlCap) p.pitching.control = ctrlCap + Math.round((p.pitching.control - ctrlCap) * 0.3);
    }
    const batCap = UNI_BATTING_CAP_PW[rank] || 50;
    p.batting.meet  = Math.min(p.batting.meet,  batCap + Math.floor(Math.random() * 6));
    p.batting.power = Math.min(p.batting.power, batCap + Math.floor(Math.random() * 6));
    p.batting.eye   = Math.min(p.batting.eye,   batCap + Math.floor(Math.random() * 4));
    p.careerHistory = [{ type: 'highschool', label: '高校卒' }, { type: 'university', year: 1, label: def.name }];
  });
  return roster;
};

const initializeUniversityTeamsForParallelWorld = () => {
  // universityPool プレイヤーを大学チーム名でグループ化
  const teamPlayers = {};
  for (const [, entries] of Object.entries(universityPool || {})) {
    if (!entries) continue;
    for (const entry of entries) {
      const teamName = entry.universityTeamName;
      if (!teamName) continue;
      if (!teamPlayers[teamName]) teamPlayers[teamName] = [];
      // 在学年数（WORLD_DATA.year=1 時点）: enrollYear -2 → 4年生 など
      const yearsInUni = (WORLD_DATA.year || 1) - entry.enrollYear;
      entry.player.universityYear = Math.max(1, Math.min(4, yearsInUni + 1));
      entry.player.universityTeamId = entry.universityTeamId || null;
      entry.player.universityTeamName = teamName;
      teamPlayers[teamName].push(entry.player);
    }
  }

  // 使用したプレイヤーをプールから除去（TEAMS_DATA で管理するため二重管理を防止）
  for (const enrollYear of Object.keys(universityPool || {})) {
    const entries = universityPool[enrollYear] || [];
    universityPool[enrollYear] = entries.filter(e => !e.universityTeamName || !teamPlayers[e.universityTeamName]);
    if (!universityPool[enrollYear].length) delete universityPool[enrollYear];
  }

  // 全234大学チームを TEAMS_DATA に追加
  for (const def of UNIVERSITY_TEAMS) {
    if (TEAMS_DATA[def.name]) continue;
    const poolRoster = teamPlayers[def.name] || [];
    const roster = poolRoster.length > 0 ? poolRoster : generateUniversityRosterPW(def);
    TEAMS_DATA[def.name] = {
      name: def.name,
      abbreviation: makeAbbreviation(def.name),
      players: roster,
      pitchingRotation: null,
      universityTeamId: def.id,
      universityData: {
        rank: def.rank,
        region: def.region,
        budget: def.budget || 5000,
        leagueName: (UNIVERSITY_REGIONS.find(r => r.id === def.region)?.name || ''),
        reputation: ({ S: 85, A: 65, B: 40, C: 20, D: 5 }[def.rank] || 20),
        proDraftCount: 0,
        tournamentWins: 0,
      },
    };
  }
};

// ============================================================
// 社会人モードの完全初期化（全チーム＋独立リーグのロスターを生成）
// ============================================================

// ============================================================
// 社会人（企業＋クラブ）全チームの生成 — 3つの初期化経路で共有する
//
// ⚠ **同じ 28行が 社会人 / 独立 / 大学 の3経路にコピペされており、
//    片方にしか無い処理が2種類あった**（実測）:
//
//   | | 社会人 | 独立 | 大学 |
//   |---|---|---|---|
//   | クラブがスタッフを持つ（本来0） | 0 | **208** | **208** |
//   | クラブの予算>0（本来0） | 0 | **208** | **208** |
//   | 同名の改名 | 無し(同名17件) | 無し(10件) | **有り(1件)** |
//
//   クラブは「キャンプも無く指導者も居ない」前提で成長モデルが組まれているのに
//   （CLAUDE.md「クラブチームのプロ意識駆動成長」）、独立・大学モードでは
//   208クラブ全部がスタッフと予算12000を持っていた。
//   **コピペを関数にすれば、この種の食い違いは構造的に起きなくなる。**
// ============================================================

/** 社会人チーム1つぶんの TEAMS_DATA エントリを作る */
const createCorporateTeamEntry = (def) => {
  const name = def.displayName || def.name;
  const roster = generateCorporateRoster(def, 1);
  // ⚠ クラブはスタッフも予算も持たない。3経路のうち社会人モードにしか無かった分岐
  const isClub = def.type === 'club';
  const staff = isClub ? [] : generateInitialStaff(def.rank);
  TEAMS_DATA[name] = {
    name,
    abbreviation: makeAbbreviation(name),
    players: roster,
    pitchingRotation: null,
    corporateTeamId: def.id,
    corporateData: {
      rank: def.rank, region: def.region, city: def.city, type: def.type,
      budget: isClub ? 0 : (BUDGET_BY_RANK[def.rank] || 12000),
      staff,
      reputation: RANK_INITIAL_REPUTATION[def.rank] || 5,
      proDraftCount: 0, tournamentWins: 0, yearlyBudgetBonus: 0,
      tournamentBudgetBonus: 0, sponsors: [],
    },
  };
  return { name, roster, staff };
};

/**
 * 同名の選手を改名する（リリースプール経由で同じ名前が複数チームに入るため）。
 * ⚠ 母集団が約1.6万人・実効の組み合わせが169万通りなので**同名そのものは自然に出る**。
 *    ここで消しているのは「初期化で同時に生まれた同名」だけ。
 */
const dedupeCorporatePlayerNames = (teamNames) => {
  const seenPlayerNames = new Set();
  for (const teamName of teamNames) {
    for (const player of TEAMS_DATA[teamName]?.players || []) {
      if (!player.name) continue;
      if (seenPlayerNames.has(player.name)) {
        let newName = generateRandomPlayerName();
        while (seenPlayerNames.has(newName)) newName = generateRandomPlayerName();
        player.name = newName;
      }
      seenPlayerNames.add(player.name);
    }
  }
};

/**
 * 社会人全チームを TEAMS_DATA に作り、`WORLD_DATA.corporateLeague.teams` へ登録する。
 * @param {string|null} userTeamName 指定するとそのチームを**最初に**作る
 *   （⚠ App.jsx が `Object.keys(TEAMS_DATA)[0]` を自チームとして読むため順序が意味を持つ）
 */
function* corporateTeamSteps(userTeamName = null) {
  const allTeamDefs = getAllTeamsEffective();
  const allTeamNames = [];
  let userRoster = null;
  let userStaff = null;

  const add = (def) => {
    const { name, roster, staff } = createCorporateTeamEntry(def);
    allTeamNames.push(name);
    return { roster, staff };
  };

  if (userTeamName) {
    const userDef = allTeamDefs.find(d => (d.displayName || d.name) === userTeamName);
    if (userDef) {
      const { roster, staff } = add(userDef);
      userRoster = roster;
      userStaff = staff;
    }
  }
  for (const def of allTeamDefs) {
    const name = def.displayName || def.name;
    if (TEAMS_DATA[name]) continue;
    add(def);
    yield;
  }

  WORLD_DATA.corporateLeague.teams = {};
  for (const name of allTeamNames) {
    WORLD_DATA.corporateLeague.teams[name] = TEAMS_DATA[name];
  }
  dedupeCorporatePlayerNames(allTeamNames);

  return { allTeamNames, userRoster, userStaff };
}

// `…Steps` は区切って進められる形（`utils/steps.js`。画面は就任の1枚の間にこれで作る）
export const initializeCorporateGame = (teamDef) => drain(corporateGameSteps(teamDef));
export function* corporateGameSteps(teamDef) {
  corporatePlayerIdBase = 20000;

  initializeWorld('corporate', 'corporate');
  Object.keys(TEAMS_DATA).forEach(key => delete TEAMS_DATA[key]);
  clearReleasedPlayersPool();
  // ⚠ 高校生・大学のプールも空にする（前のゲームの高校生が残ると、ウォームアップが
  //    それを引き継いだまま動く。大学モードの初期化だけが空にしていた）
  clearUniversityPool();
  clearHighSchoolPool();

  // 社会人179チーム生成
  const userTeamName = teamDef.displayName || teamDef.name;
  const { allTeamNames, userRoster, userStaff } = yield* corporateTeamSteps(userTeamName);

  WORLD_DATA.corporateLeague.userTeam = userTeamName;

  // 独立リーグ4つも生成
  yield* independentLeagueSteps(null, allTeamNames);

  // 全チームの投手ローテーション初期化
  initializeAllPitchingRotations();

  // 大学リーグ初期化
  initializeUniversityLeagues(2024);
  // パイプラインウォームアップ: 4年分の高校→ドラフト→進路→大学成長→卒業→社会人補充を事前シミュレート
  // これによりYear2以降のドラフトでも全ソースからバランスよく候補が出る
  yield* pipelineSteps(1);
  // 全234大学チームをTEAMS_DATAに追加（並行世界として選手追跡・移籍を有効化）
  initializeUniversityTeamsForParallelWorld();

  return {
    userTeamName, allTeamNames, roster: userRoster, staff: userStaff,
  };
}

// ============================================================
// 独立リーグモードの平行世界初期化
// ユーザーが独立リーグで遊ぶ時に、社会人+他の独立リーグを生成
// ============================================================

export const initializeParallelWorldForIndependent = (...args) => drain(independentWorldSteps(...args));
export function* independentWorldSteps(userLeagueId, userTeamNames) {
  initializeWorld('independent', userLeagueId);
  corporatePlayerIdBase = 20000;
  clearUniversityPool();
  clearHighSchoolPool();

  // 社会人チーム全179チーム生成（3経路で共有。クラブのスタッフ・予算と同名の改名もここ）
  const { allTeamNames: corpTeamNames } = yield* corporateTeamSteps();

  // ユーザーのリーグ以外の独立リーグを生成
  yield* independentLeagueSteps(userLeagueId, [...userTeamNames, ...corpTeamNames]);

  // 大学リーグ初期化
  initializeUniversityLeagues(2024);
  yield* pipelineSteps(1);
  // 全234大学チームをTEAMS_DATAに追加
  initializeUniversityTeamsForParallelWorld();
};

// 独立リーグモードの「自リーグ」チームに独立リーグ用のマーカーを付与する。
// 自リーグは initializeNewGame(=通常のチーム生成) で作られ corporateData を持たないため、
// チームランキング(Elo)・注目度・トレードなど独立リーグ系システムから漏れていた。
// リーグの「格」＝所属チームの現ランクの最頻値（同数なら上位ランクを採用）。
// トライアウト受験者の質もこの値でスケールされるため、表示と挙動を一致させる目的で共有する。
/**
 * 独立リーグの球団に**格付けを直に当てる**。
 *
 * ⚠ `ensureUserIndependentLeagueTagged` は既存のプリセット定義と**名前で**
 *    照合するので、定義に無い球団は全部 'D'（最弱）になる。オンラインの
 *    階層リーグは球団名をその場で作るため、全12球団が 'D' で登録されていた。
 *    初期トライアウトの候補の質はこの格付けで決まるので、リーグ全体の選手が
 *    弱くなる（実測でミート43.9→36.8、制球44.5→36.6）。
 */
export const applyIndependentRank = (teamName, rank, leagueId) => {
  const team = TEAMS_DATA[teamName];
  if (!team) return;
  team.independentLeagueId = leagueId || team.independentLeagueId || '__custom__';
  team.corporateData = {
    ...(team.corporateData || {}),
    rank,
    type: 'independent',
    reputation: RANK_INITIAL_REPUTATION[rank] ?? 20,
    rankingScore: INITIAL_RANKING_SCORE[rank] ?? 900,
    proDraftCount: team.corporateData?.proDraftCount || 0,
    tournamentWins: team.corporateData?.tournamentWins || 0,
  };
};

export const getLeagueRankFromTeams = (teamNames) => {
  if (!Array.isArray(teamNames) || teamNames.length === 0) return null;
  const counts = {};
  teamNames.forEach(n => {
    const r = TEAMS_DATA[n]?.corporateData?.rank || TEAMS_DATA[n]?.universityData?.rank;
    if (r) counts[r] = (counts[r] || 0) + 1;
  });
  const ranks = Object.keys(counts);
  if (ranks.length === 0) return null;
  ranks.sort((a, b) => (counts[b] - counts[a]) || (RANK_DESC.indexOf(a) - RANK_DESC.indexOf(b)));
  return ranks[0];
};

// 名前一致でリーグ定義のランクを引く。定義が無い新規カスタム独立リーグは 'D' スタート
// （弱小から勝ち上がって昇格を目指す設計）。既存プリセットは定義のランクを使う。新規/ロード両対応。
export const ensureUserIndependentLeagueTagged = (teamNames, preset) => {
  if (!Array.isArray(teamNames)) return;
  const leagueDef = preset ? INDEPENDENT_LEAGUES[preset] : null;
  for (const name of teamNames) {
    const team = TEAMS_DATA[name];
    if (!team || team.corporateData || team.universityData) continue;
    const def = leagueDef?.teams?.find(t => t.name === name);
    const rank = def?.rank || 'D';
    team.independentLeagueId = preset || '__custom__';
    team.corporateData = {
      rank,
      type: 'independent',
      reputation: RANK_INITIAL_REPUTATION[rank] ?? 20,
      rankingScore: INITIAL_RANKING_SCORE[rank] ?? 900,
      proDraftCount: 0,
      tournamentWins: 0,
    };
  }
};

// 欠落した並行世界チーム（他の独立リーグ・社会人・大学）を静的定義から復旧する。
// 旧バージョンの年度移行バグで並行世界が削除されたセーブを、WORLD_DATAを壊さずに
// 修復するための関数。既存チームはスキップし、欠けているチームだけ再生成する。
// ロスターは新規生成（元の選手は復元不可）だが、背景世界として機能を回復させる。
export const recoverMissingParallelTeams = (userLeagueId) => {
  corporatePlayerIdBase = reservePlayerIds(20001)() - 1;
  const year = WORLD_DATA.year || 1;
  let recovered = 0;

  // 社会人（企業/クラブ）
  for (const def of getAllTeamsEffective()) {
    const name = def.displayName || def.name;
    if (TEAMS_DATA[name]) continue;
    const rank = def.rank;
    TEAMS_DATA[name] = {
      name, abbreviation: makeAbbreviation(name),
      players: generateCorporateRoster(def, year),
      pitchingRotation: null, corporateTeamId: def.id,
      corporateData: {
        rank, region: def.region, city: def.city, type: def.type,
        budget: BUDGET_BY_RANK[rank] || 12000, staff: generateInitialStaff(rank),
        reputation: RANK_INITIAL_REPUTATION[rank] || 5, rankingScore: INITIAL_RANKING_SCORE[rank] || 900,
        proDraftCount: 0, tournamentWins: 0, yearlyBudgetBonus: 0, tournamentBudgetBonus: 0, sponsors: [],
      },
    };
    recovered++;
  }

  // 他の独立リーグ（自リーグは除く）
  for (const lid of ALL_INDEPENDENT_LEAGUE_IDS) {
    if (lid === userLeagueId) continue;
    const leagueDef = INDEPENDENT_LEAGUES[lid];
    for (const teamDef of (leagueDef?.teams || [])) {
      if (TEAMS_DATA[teamDef.name]) continue;
      const rank = teamDef.rank || 'C';
      TEAMS_DATA[teamDef.name] = {
        name: teamDef.name, abbreviation: teamDef.abbreviation || makeAbbreviation(teamDef.name),
        players: generateCorporateRoster(teamDef, year), pitchingRotation: null,
        independentLeagueId: lid,
        corporateData: {
          rank, type: 'independent',
          reputation: RANK_INITIAL_REPUTATION[rank] || 20, rankingScore: INITIAL_RANKING_SCORE[rank] || 900,
          proDraftCount: 0, tournamentWins: 0,
        },
      };
      recovered++;
    }
  }

  // 大学（欠落分のみ再生成）
  if (UNIVERSITY_TEAMS.some(d => !TEAMS_DATA[d.name])) {
    initializeUniversityTeamsForParallelWorld();
    recovered++;
  }

  return recovered;
};

// ============================================================
// 社会人＋独立リーグの並行世界生成（大学モード等から呼ばれる）
// ============================================================

export function* corporateParallelWorldSteps(existingTeamNames = []) {
  corporatePlayerIdBase = 20000;
  // 3経路で共有（クラブのスタッフ・予算と同名の改名もここが持つ）
  const { allTeamNames: corpTeamNames } = yield* corporateTeamSteps();
  yield* independentLeagueSteps(null, [...existingTeamNames, ...corpTeamNames]);
}
