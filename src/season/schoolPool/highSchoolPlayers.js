// 高校生を作る（学年ぶんの生成・1人の生成・進路の見込み・素質の評価）。入口は `src/season/universityPool.js`。
import { getRandomGivenName, generateRandomPlayerName } from '../../data/playerNames.js';
import { getRegionalSurname, REGIONAL_SHARE } from '../../data/prefectureNames.js';
import { taperLow, generateCatcherLead, createEmptyStats } from '../../utils/constants.js';
import {
  generateRandomArsenal,
  generateTwoWayPositionFitness,
  generatePositionFitness,
} from '../playerFactory.js';
import { assignHighSchool } from '../../data/highSchoolData.js';
import { getVelocityCap } from '../../utils/physics.js';
import { markHeavyBall } from '../../game/heavyBall.js';
import { assignBatterType } from '../../game/batterType.js';
import { generateHandedness } from '../../utils/handedness.js';
import { reservePlayerIds } from '../../state/playerIds.js';

export const HIGH_SCHOOL_CLASS_SIZE = 5000;

// 高校生の打撃（ミート・パワー・選球眼）の上の裾を畳む。境より上を係数で圧縮するだけなので
// 中央値と順位は変わらない。`taperLow`（下の裾）と対になる考え方。
const BAT_TAPER_AT = 45;

const BAT_TAPER_K = 0.7;

export const batTaperHigh = (v) => (v > BAT_TAPER_AT ? Math.round(BAT_TAPER_AT + (v - BAT_TAPER_AT) * BAT_TAPER_K) : v);

// 大学・高校のプールの実体は src/state/schoolPools.js（頭の注）。

/**
 * 高卒世代を一括生成（毎年1回、ドラフト前に実行）
 * NPBに指名されるレベルの選手は少数。残りが大学・社会人・独立に流れる。
 * @param {number} year - ゲーム内年度
 * @param {number} count - 生成人数（デフォルト1000）
 * @returns {Array} 生成された高卒選手の配列
 */
export function generateHighSchoolClass(year, count = HIGH_SCHOOL_CLASS_SIZE) {
  const players = [];
  const nextId = reservePlayerIds(year * 100000 + 50000);

  for (let i = 0; i < count; i++) {
    players.push(generateHighSchoolPlayer(nextId()));
  }

  return players;
}

/**
 * 高卒選手を1人生成
 * 才能ランク（S～E）で基礎能力が決まり、一芸特化で個性を付与。
 * 成長力はランクと緩く相関するが、低ランクでも大器晩成型が出現する。
 */
function weightedPick(weights) {
  const entries = Object.entries(weights);
  const total = entries.reduce((s, [, w]) => s + Math.max(1, w), 0);
  let roll = Math.random() * total;
  for (const [key, w] of entries) {
    roll -= Math.max(1, w);
    if (roll <= 0) return key;
  }
  return entries[entries.length - 1][0];
}

export function generateHighSchoolPlayer(id) {
  // ⚠ **名前はここで作らない**。出身校（＝県）が決まってからでないと
  //    県別の姓を引けない。以前はここで `generateRandomPlayerName()` を呼び、
  //    高校の割り当ては 300行ほど下で行っていた。順序を入れ替えてある。

  // 左右比率は src/utils/handedness.js に一元化（右打56% / 左打41% / 両打3%）
  const { throws, bats } = generateHandedness();

  // === 体格 ===
  const buildRoll = Math.random();
  let build;
  if (buildRoll < 0.25) build = 'large';
  else if (buildRoll < 0.75) build = 'medium';
  else build = 'small';

  const buildMod = {
    large:  { power: 6, arm: 5, speed: -5, defense: -3, steal: -3, bodyStamina: 3 },
    medium: { power: 0, arm: 0, speed: 0, defense: 0, steal: 0, bodyStamina: 0 },
    small:  { power: -5, arm: -3, speed: 5, defense: 3, steal: 4, bodyStamina: -2 }
  }[build];

  const formRand = Math.random() * 100;
  let pitchingForm;
  if (formRand < 48) pitchingForm = 'overhand';
  else if (formRand < 86) pitchingForm = 'threeQuarter';
  else if (formRand < 96) pitchingForm = 'sidearm';
  else pitchingForm = 'submarine';

  const isSideOrUnder = pitchingForm === 'sidearm' || pitchingForm === 'submarine';
  const controlAdjust = isSideOrUnder ? 8 : 0;

  const r = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
  const cl = (val, lo, hi) => Math.max(lo, Math.min(hi, val));
  const nrm = (mu, sigma) => {
    const a = Math.random() || 0.001, b = Math.random();
    return mu + sigma * Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b);
  };

  // === 共通の運動能力因子（五ツール型を生まれさせる）===
  // ⚠ 旧実装は能力を**独立に**引いていたため、能力どうしの相関がほぼ0だった
  //    （実測: 走力-肩 -0.03 / 走力-守備 0.10 / ミート-パワー 0.17）。
  //    実データのツール間相関は 0.2〜0.4 で、特に運動能力系（走力・肩・守備）は
  //    互いに高い。相関が無いと**「走攻守そろった逸材」も「全部だめな選手」も
  //    出ない**——全員が凸凹の寄せ集めになり、ドラフト1位の見た目が地味になる。
  // ⚠ **周辺分布を変えないこと**。共通因子を足すだけだと各能力の分散が増えて
  //    リーグの較正が動く。σ を √(1-af²) に絞って合計の分散を保つ。
  const ath = nrm(0, 1);
  const ATH = {   // 各能力が運動能力因子から受け取る割合（相関 = af_i × af_j）
    speed: 0.60, arm: 0.60, defense: 0.50, steal: 0.50, power: 0.45, bodyStamina: 0.40,
    meet: 0.30, eye: 0.25, velocity: 0.35, control: 0.15, stamina: 0.30, recovery: 0.25,
  };
  const athAdd = (stat, sigma) => ath * sigma * (ATH[stat] ?? 0);
  const athSigma = (stat, sigma) => sigma * Math.sqrt(1 - (ATH[stat] ?? 0) ** 2);

  // === 才能ランク（連続分布）===
  const talentRoll = Math.random() * 100;
  let tier, off;
  // ⚠ オフセットの幅＝才能ランクの差。旧値（S+22〜E-4 の26点）では
  //    `calculatePlayerRank` の素点で S39.9 対 E23.1 の **16.8点 = 1.7ランク**しかなく、
  //    「才能ランクの差が小さい」と感じる水準だった。35点に広げて約2.4ランクにする。
  if (talentRoll < 1)        { tier = 'S'; off = 28; }
  else if (talentRoll < 4)   { tier = 'A'; off = 19; }
  else if (talentRoll < 12)  { tier = 'B'; off = 9; }
  else if (talentRoll < 28)  { tier = 'C'; off = 2; }
  else if (talentRoll < 68)  { tier = 'D'; off = 0; }
  else                       { tier = 'E'; off = -7; }

  // === Phase 2: 基礎身体能力を先に生成（投手/野手決定の材料）===
  // ⚠ 走る・投げるは**全員が必ずやる身体動作**なので、実在しない水準（20未満）は畳む。
  //    以前は高校生プールが素通りで、ドラフト1〜2位に**走力8**の選手が出ていた。
  let baseArm = taperLow(Math.max(1, Math.round(nrm(38, athSigma('arm', 14)) + athAdd('arm', 14) + off * 0.5 + buildMod.arm)));
  let baseSpeed = taperLow(Math.max(1, Math.round(nrm(35, athSigma('speed', 14)) + athAdd('speed', 14) + buildMod.speed)));

  // === Phase 3: 投手/野手を肩力ベースで決定 ===
  // 肩が強いほど投手になる確率が上がる。
  // ⚠ **指名の投打比率はここで決まる**。`deviationValue` が群（投手/捕手/野手）
  //    ごとに偏差値化しているので、カテゴリ加点が無ければ
  //    **指名比率はプール比率にほぼ一致する**（実測 プール投手41% → 指名も41%）。
  //    実NPBの支配下登録は約半分が投手なので、母集団も50%に合わせる。
  //    ⚠ 加点(`DRAFT_DEMAND`)で寄せないこと——価値の物差しが歪む。
  let pitcherChance = cl(0.185 + baseArm * 0.0076, 0.13, 0.79);
  if (throws === 'left') pitcherChance = cl(pitcherChance + 0.10, 0.10, 0.80);
  const isPitcher = Math.random() < pitcherChance;

  const isTwoWay = Math.random() < 0.01;
  let twoWaySubPosition = null;
  let isPositionCandidate = false; // 投手登録だが野手適性が高い選手（約10%）
  let candidateFieldPos = null;
  if (isTwoWay && isPitcher) {
    const fieldPositions = throws === 'left'
      ? ['first', 'left', 'center', 'right']
      : ['first', 'second', 'third', 'short', 'left', 'center', 'right'];
    twoWaySubPosition = fieldPositions[Math.floor(Math.random() * fieldPositions.length)];
  }

  // === Phase 4: ポジションを能力・体格から決定 ===
  let position;
  if (isPitcher) {
    position = 'pitcher';
  } else if (throws === 'left') {
    const w = {
      first:  20 + (build === 'large' ? 15 : 0) + Math.max(0, 40 - baseSpeed) * 0.3,
      left:   20 + (build === 'large' ? 8 : 0),
      center: 15 + Math.max(0, baseSpeed - 35) * 0.5 + (build === 'small' ? 10 : 0),
      right:  15 + Math.max(0, baseArm - 35) * 0.4
    };
    position = weightedPick(w);
  } else {
    const w = {
      // 捕手も同じ理由で母集団の比率が指名比率になる。実NPBの捕手は約8%
      catcher: 21 + Math.max(0, baseArm - 35) * 0.5 + (build === 'large' ? 6 : build === 'small' ? -5 : 0),
      first:   10 + (build === 'large' ? 10 : build === 'small' ? -3 : 0) + Math.max(0, 40 - baseSpeed) * 0.3,
      second:  12 + Math.max(0, baseSpeed - 30) * 0.3 + (build === 'small' ? 8 : build === 'large' ? -5 : 0),
      third:   12 + Math.max(0, baseArm - 30) * 0.3 + (build === 'large' ? 3 : 0),
      short:   10 + Math.max(0, baseSpeed - 35) * 0.4 + Math.max(0, baseArm - 35) * 0.3 + (build === 'small' ? 5 : build === 'large' ? -8 : 0),
      left:    10 + (build === 'large' ? 5 : 0) + Math.max(0, 35 - baseArm) * 0.2,
      center:  10 + Math.max(0, baseSpeed - 35) * 0.5 + (build === 'small' ? 5 : build === 'large' ? -3 : 0),
      right:   10 + Math.max(0, baseArm - 35) * 0.4 + Math.max(0, baseSpeed - 30) * 0.2
    };
    position = weightedPick(w);
  }

  // === 一芸特化（25%）===
  let specialty = null;
  if (Math.random() < 0.25) {
    specialty = isPitcher
      ? ['power_arm', 'technician', 'iron_arm'][r(0, 2)]
      : ['speedster', 'slugger', 'contact', 'glove', 'cannon'][r(0, 4)];
  }

  // === Phase 5: 能力生成 ===
  /** stat 名を渡すと運動能力因子が乗る。渡さなければ従来どおり独立 */
  const g = (mu, sigma, tf = 0, floor = 1, stat = null) =>
    Math.max(floor, Math.round(
      nrm(mu, stat ? athSigma(stat, sigma) : sigma)
      + (stat ? athAdd(stat, sigma) : 0) + off * tf));

  let abilities;
  if (isTwoWay) {
    const velTierBonus = { S: 12, A: 6, B: 2, C: 0, D: -2, E: -4 };
    if (isPitcher) {
      // 投手登録二刀流: 投手能力メイン、打撃は野手水準（転向候補を上回る本物の両刀）
      const twoWayArm = Math.max(10, baseArm + r(8, 16));
      const twoWayVelCap = getVelocityCap(twoWayArm);
      let velocity = Math.round(nrm(126, 7) + velTierBonus[tier]);
      if (isSideOrUnder) velocity -= 3;
      if (throws === 'left') velocity -= 3;
      abilities = {
        meet:  g(46, 8, 0.8, 15, 'meet'),
        power: g(39, 10, 0.7, 8, 'power'),
        eye:   g(45, 8, 0.7, 10, 'eye'),
        steal: Math.max(1, Math.round(nrm(24, 8) + buildMod.steal * 0.7)),
        speed: baseSpeed,
        arm: twoWayArm,
        defense: taperLow(g(42, 10, 0.5, 5, 'defense')),
        bodyStamina: g(47 + buildMod.bodyStamina, 10, 0, 15),
        recovery: g(62, 9, 0, 42),
        velocity: Math.max(110, Math.min(twoWayVelCap, velocity)),
        control: Math.max(5, Math.round(nrm(26, 8) + off + controlAdjust)),
        stamina: Math.max(60, Math.round(nrm(70, 12) + off * 1.5))
      };
    } else {
      // 野手登録二刀流: 野手能力メイン、肩が強く投手もそこそこ
      const twoWayArm = Math.max(10, baseArm + r(10, 20));
      const velCap = getVelocityCap(twoWayArm); // 野手二刀流は肩力依存の自然な球速上限を維持
      abilities = {
        meet: Math.max(5, Math.round(nrm(35, 9) + off)),
        power: Math.max(8, Math.round(nrm(32, 10) + off + buildMod.power)),
        eye: Math.max(5, Math.round(nrm(32, 8) + off * 0.8)),
        steal: Math.max(1, Math.round(nrm(22, 8) + off * 0.4 + buildMod.steal)),
        speed: baseSpeed,
        arm: twoWayArm,
        defense: Math.max(1, Math.round(nrm(42, 10) + off * 0.6 + buildMod.defense)),
        bodyStamina: g(47 + buildMod.bodyStamina, 10, 0, 15),
        recovery: g(62, 9, 0, 42),
        velocity: Math.max(100, Math.min(velCap, Math.round(nrm(110 + twoWayArm * 0.3, 5)))),
        control: Math.max(5, Math.round(nrm(26, 8) + off + controlAdjust)),
        stamina: Math.max(50, Math.round(nrm(62, 10) + off))
      };
    }
  } else if (isPitcher) {
    // ランクボーナスを大きめに設定（S才能投手で150km超えが年数人現れる程度）
    // velCapは生成・成長すべてに適用（肩力が球速の物理的上限を決める）
    const velTierBonus = { S: 12, A: 6, B: 2, C: 0, D: -2, E: -4 };
    let velocity = Math.round(nrm(126, 9) + velTierBonus[tier]);
    if (isSideOrUnder) velocity -= 3;
    if (throws === 'left') velocity -= 3;
    let control = Math.round(nrm(24, 9) + off + controlAdjust);
    let stamina = Math.round(nrm(70, 14) + off * 1.5);

    if (specialty === 'power_arm') velocity += r(5, 10);
    else if (specialty === 'technician') control += r(10, 20);
    else if (specialty === 'iron_arm') stamina += r(15, 25);

    // 投手はチームで最も身体能力が高い選手が指名される傾向があるため、
    // 打撃・野手能力のベースを引き上げる（野手には及ばないが一定の素質を持つ）
    // さらに10%は「投手に烙印を押されなければ野手だった」型として野手能力が準野手レベル
    isPositionCandidate = Math.random() < 0.10;
    if (isPositionCandidate) {
      candidateFieldPos = throws === 'left'
        ? weightedPick({
            first:  10 + (build === 'large' ? 12 : 0),
            left:   10,
            center: 10 + Math.max(0, baseSpeed - 35) * 0.4,
            right:  10 + Math.max(0, baseArm - 35) * 0.3,
          })
        : weightedPick({
            first:  8 + (build === 'large' ? 12 : 0),
            second: 8 + Math.max(0, baseSpeed - 35) * 0.3,
            third:  10 + Math.max(0, baseArm - 30) * 0.3,
            short:  8 + Math.max(0, baseSpeed - 35) * 0.3 + Math.max(0, baseArm - 35) * 0.2,
            left:   8 + (build === 'large' ? 4 : 0),
            center: 8 + Math.max(0, baseSpeed - 35) * 0.4,
            right:  8 + Math.max(0, baseArm - 35) * 0.3,
          });
    }

    const armValue = Math.max(10, baseArm + r(2, 8));
    const velCap = getVelocityCap(armValue);
    abilities = isPositionCandidate ? {
      // 野手向き投手: 打撃能力は準野手レベル、転向候補
      meet:  g(40, 9, 0.7, 12, 'meet'),
      power: g(39, 11, 0.6, 8, 'power'),
      eye:   g(39, 8, 0.6, 8, 'eye'),
      steal: Math.max(1, Math.round(nrm(24, 9) + buildMod.steal * 0.8)),
      speed: baseSpeed,
      arm: armValue,
      defense: taperLow(g(40, 10, 0.5, 5, 'defense')),
      bodyStamina: g(46 + buildMod.bodyStamina, 10, 0, 15),
      recovery: g(62, 9, 0, 42),
      velocity: Math.max(110, Math.min(velCap, velocity)),
      control: Math.max(5, control),
      stamina: Math.max(60, stamina)
    } : {
      // 通常投手: 打撃は野手より低いが、チームの中心選手らしく一定の素質あり
      meet:  g(30, 8, 0.4, 5, 'meet'),
      power: g(30, 10, 0.4, 6, 'power'),
      eye:   g(32, 7, 0.4, 5, 'eye'),
      steal: Math.max(1, Math.round(nrm(18, 8) + buildMod.steal * 0.6)),
      speed: baseSpeed,
      arm: armValue,
      defense: taperLow(g(36, 10, 0.4, 1, 'defense')),
      bodyStamina: g(45 + buildMod.bodyStamina, 10, 0, 15),
      recovery: g(62, 9, 0, 42),
      velocity: Math.max(110, Math.min(velCap, velocity)),
      control: Math.max(5, control),
      stamina: Math.max(60, stamina)
    };
  } else {
    // ポジション別補正
    const pm = {
      catcher: { meet: -2, power: 0, eye: 0, defense: 4, steal: -5 },
      first:   { meet: 1, power: 5, eye: 1, defense: -4, steal: -4 },
      second:  { meet: 2, power: -3, eye: 2, defense: 3, steal: 2 },
      short:   { meet: 0, power: -3, eye: 1, defense: 5, steal: 1 },
      third:   { meet: 0, power: 3, eye: 0, defense: 2, steal: -2 },
      left:    { meet: 2, power: 4, eye: 1, defense: -3, steal: -1 },
      center:  { meet: 1, power: -3, eye: 1, defense: 4, steal: 3 },
      right:   { meet: 0, power: 2, eye: 0, defense: 1, steal: 0 }
    }[position] || { meet: 0, power: 0, eye: 0, defense: 0, steal: 0 };

    // ポジション適性に基づいた走力・肩力の方向付け
    // 指導者は小中学校から各選手の特性に合ったポジションで育てるため、
    // ポジションと身体能力に強い相関が生まれる
    // あくまで傾向としての補正（強制ではなく偏りを作るだけ）
    // σ=14の正規分布に対して±5程度なので、3σ超えの素材は傾向を覆せる
    const physMod = {
      catcher: { speedAdj:  -5, armAdj:  6 }, // やや鈍足・強肩傾向
      first:   { speedAdj:  -5, armAdj: -3 }, // やや鈍足傾向
      second:  { speedAdj:   4, armAdj:  0 }, // やや俊足傾向
      short:   { speedAdj:   4, armAdj:  4 }, // 俊足・強肩傾向
      third:   { speedAdj:  -1, armAdj:  4 }, // やや強肩傾向
      left:    { speedAdj:  -2, armAdj: -3 }, // やや弱肩傾向
      center:  { speedAdj:   6, armAdj:  0 }, // 俊足傾向（最も強め）
      right:   { speedAdj:   1, armAdj:  3 }, // やや強肩傾向
    }[position] || { speedAdj: 0, armAdj: 0 };
    baseSpeed = Math.max(1, baseSpeed + physMod.speedAdj);
    baseArm   = Math.max(1, baseArm   + physMod.armAdj);

    // ⚠ **打撃だけ「小学生水準」で生成されていた**。能力値の物差し
    //    （20=小学生 / 30=中学生 / 40=高校生 / 50=大学生 / 60=プロ及第点）に対し、
    //    走力36.7・肩38.9・守備39.5 と身体系は高校生水準なのに、
    //    ミート20.1・パワー20.9・選球眼19.0 と打撃だけ小学生水準だった。
    //    その結果、リーグが高校生出身で埋まると**打撃だけが取り残されて打低になる**
    //    （定常リーグ 打率.222 対 初期ロスター.248）。高校生水準へ引き上げる。
    let meet = Math.round(nrm(29, athSigma('meet', 9)) + athAdd('meet', 9) + off + pm.meet);
    let power = Math.round(nrm(27, athSigma('power', 12)) + athAdd('power', 12) + off + buildMod.power + pm.power);
    let eye = Math.round(nrm(28, athSigma('eye', 8)) + athAdd('eye', 8) + off * 0.8 + pm.eye);
    let defense = Math.round(nrm(38, athSigma('defense', 13)) + athAdd('defense', 13) + off * 0.6 + buildMod.defense + pm.defense);
    let steal = Math.round(nrm(22, athSigma('steal', 9)) + athAdd('steal', 9) + off * 0.4 + buildMod.steal + pm.steal);

    if (specialty === 'speedster') { baseSpeed += r(14, 26); steal += r(10, 18); }
    else if (specialty === 'slugger') power += r(14, 26);
    else if (specialty === 'contact') { meet += r(14, 24); eye += r(8, 15); }
    else if (specialty === 'glove') defense += r(14, 24);
    else if (specialty === 'cannon') baseArm += r(18, 30);

    // ⚠ **打撃の上の裾だけ畳む**（`batTaperHigh`）。才能オフセット（S+28）と
    //    専門型の加点（+14〜24）が重なり、高校生の上位3%がミート55・上位1%が61と、
    //    **高卒の時点でNPBレギュラー基準（ミート58）に届く打者**が毎年出ていた。
    //    その層がそのまま大学S・社会人Sのスタメンになるので、アマの上位の打撃が
    //    プロより強くなる根になっていた。中央値は動かさず、45より上だけを圧縮する
    //    （順位は保つ＝「たまに凄い高校生」は残る）。
    meet = batTaperHigh(meet); power = batTaperHigh(power); eye = batTaperHigh(eye);

    abilities = {
      meet: Math.max(5, meet), power: Math.max(8, power),
      eye: Math.max(5, eye), steal: Math.max(1, steal),
      speed: taperLow(Math.max(1, baseSpeed)), arm: taperLow(Math.max(1, baseArm)),
      defense: taperLow(Math.max(1, defense)),
      bodyStamina: g(46 + buildMod.bodyStamina, 10, 0, 15),
      recovery: g(62, 9, 0, 42),
      velocity: Math.max(90, Math.round(nrm(85 + baseArm * 0.6, 5))),
      control: g(20, 7, 0.3, 5),
      stamina: g(42, 8, 0.3, 20)
    };
  }

  // 能力値の上限（100）。⚠ 下限しか切っておらず、専門型の加点（強肩 +18〜30 等）が
  //    乗ると 肩107・パワー113 のような尺度外の高校生が10万人に24人出ていた。
  //    球速（km/h）とスタミナ（尺度が200まで）は対象外
  for (const k of ['meet', 'power', 'eye', 'steal', 'speed', 'arm', 'defense', 'bodyStamina', 'recovery', 'control']) {
    if (typeof abilities[k] === 'number' && abilities[k] > 100) abilities[k] = 100;
  }

  // 成長力: ランクにほぼ依存しない（生まれ持った素質）
  const gpCenter = { S: 1.02, A: 0.98, B: 0.95, C: 0.92, D: 0.90, E: 0.88 };
  const u1 = Math.random() || 0.001;
  const u2 = Math.random();
  const normal = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const growthPotential = cl(gpCenter[tier] + normal * 0.28, 0.35, 1.50);

  const highSchool = assignHighSchool(tier);

  // 出身校の県に固有の姓の表があればそちらから引く（現状は沖縄のみ）。
  // 名（下の名前）は本土と共通なので全国のまま。
  const regional = highSchool?.pref ? getRegionalSurname(highSchool.pref) : null;
  const name = (regional && Math.random() < REGIONAL_SHARE)
    ? regional + ' ' + getRandomGivenName()
    : generateRandomPlayerName();

  // 高校知名度の計算: 出身校ランク + 能力（投手=球速、野手=パワー） + 揺らぎ
  // 高校野球分析サイトの評価軸（強豪校在籍・MAX球速・通算本塁打）を模倣
  const schoolRankFame = { S: 12, A: 8, B: 5, C: 3, D: 2, E: 1, F: 0 }[highSchool?.rank ?? 'F'];
  const abilityFame = (isPitcher || isTwoWay)
    ? (abilities.velocity >= 150 ? 15 : abilities.velocity >= 145 ? 10 : abilities.velocity >= 140 ? 6 : abilities.velocity >= 135 ? 3 : 0)
    : (abilities.power >= 60 ? 12 : abilities.power >= 50 ? 8 : abilities.power >= 40 ? 5 : abilities.power >= 30 ? 3 : 0);
  // 総合能力による揺らぎ: 同ランク・同球速でも選手ごとに差をつける
  const overallBonus = Math.round(
    isPitcher ? abilities.control * 0.05 + abilities.stamina * 0.03 : abilities.meet * 0.04 + abilities.speed * 0.03 + abilities.defense * 0.03
  );
  const famNoise = Math.round((Math.random() - 0.5) * 8);
  const fame = Math.max(0, Math.min(50, schoolRankFame + abilityFame + overallBonus + famNoise));

  const player = {
    id,
    name,
    age: 18,
    position,
    batting: {
      meet: abilities.meet, power: abilities.power, eye: abilities.eye,
      bats, steal: abilities.steal, bunt: r(10, 40)
    },
    physical: {
      speed: abilities.speed, arm: abilities.arm, throws, build,
      bodyStamina: abilities.bodyStamina, recovery: abilities.recovery,
      muscle: Math.max(5, Math.round(nrm(build === 'large' ? 55 : build === 'small' ? 30 : 42, 10))),
      dexterity: Math.max(5, Math.round(nrm(build === 'large' ? 35 : build === 'small' ? 55 : 42, 10)))
    },
    fielding: { defense: abilities.defense },
    catching: {
      lead: position === 'catcher' ? generateCatcherLead(18) : r(10, 30)
    },
    pitching: {
      velocity: abilities.velocity, control: abilities.control,
      // ⚠ 回転 20〜50 → **20〜70**（平均35→45。いしだ 2026-12-07「新規選手の平均スピンが45程度になるよう」）。
      //    回転は練習（スピン解析）でしか伸びず、CPU 球団と指導者任せの球団は選ばないので、毎年入る高校・大学の
      //    投手の回転がそのままリーグの平均になる。20〜50 のままだと10年で平均が 55→39 まで下がり、
      //    回転の谷（40〜50 がいちばん打ちやすい。`simulation-logic.js`）の低い側＝打ちにくい投手ばかりになって
      //    打撃が年々下がった（10年目 打率 .226→.214・得点 3.3→2.8）。乱数を引く回数は同じ（並びは変えない）
      // ⚠ 幅は 20〜70（いしだ 2026-12-07「平均は45のままに、高回転と低回転のばらつきを大きく」）。30〜60 では
      //    谷（40〜50）に入る投手が約36%で、年がたつほど打たれやすい投手が増えた（10年で得点 2.46→2.99）。
      //    20〜70 なら谷は約22%、20以下（重い球）は回転ちょうど20の約2%
      stamina: abilities.stamina, spinRate: r(20, 70),
      form: pitchingForm,
      arsenal: (isPitcher || isTwoWay) ? (() => { const rv = Math.random(); const ex = rv < 0.4 ? 0 : rv < 0.7 ? 1 : rv < 0.9 ? 2 : 3; return generateRandomArsenal(ex, true); })() : generateFielderArsenalBasic()
    },
    isTwoWay,
    twoWaySubPosition,
    growthPotential,
    // 生成時の才能ランク（S〜E）。育成の効きを測る基準として保持する。
    // ⚠ これは「生まれ持ったもの」であって現在の実力ではない。
    //    実力の表示は `calculatePlayerRank`（能力から毎回計算）を使うこと。
    talentTier: tier,
    growthModifier: 0,
    personality: {
      discipline: Math.max(1, Math.min(100, Math.round(50 + (Math.sqrt(-2 * Math.log(Math.random() || 0.001)) * Math.cos(2 * Math.PI * Math.random())) * 18))),
      mental: Math.max(1, Math.min(100, Math.round(50 + (Math.sqrt(-2 * Math.log(Math.random() || 0.001)) * Math.cos(2 * Math.PI * Math.random())) * 18))),
    },
    positionFitness: isTwoWay
      ? generateTwoWayPositionFitness(position, twoWaySubPosition, throws)
      : (isPositionCandidate && candidateFieldPos)
        ? generateTwoWayPositionFitness('pitcher', candidateFieldPos, throws)
        : generatePositionFitness(position),
    fame,
    highSchool: highSchool ? { name: highSchool.name, rank: highSchool.rank, pref: highSchool.pref } : null,
    fatigue: 0,
    experience: 0,
    careerHistory: [{ type: 'highschool', year: null, label: highSchool ? `${highSchool.name}` : '高校卒' }],
    seasonStats: createEmptyStats(),
    careerStats: createEmptyStats()
  };
  // 重い球（生まれたときの回転が低い投手。`heavyBall.js`）
  markHeavyBall(player);
  // 打者の型（生まれつきの個性。`batterType.js`）
  assignBatterType(player);
  return player;
}

function generateFielderArsenalBasic() {
  const types = ['slider', 'curve', 'fork', 'changeup', 'sinker', 'cutter'];
  const type = types[Math.floor(Math.random() * types.length)];
  return [
    { id: 1, type: 'straight', level: 100 },
    { id: 2, type, level: Math.floor(Math.random() * 15) + 15 }
  ];
}

// ============================================================
// 進路振り分け
// ============================================================

/**
 * 高卒世代の進路を振り分け
 * 能力順にソートし、上位層から大学→社会人→独立の順で配分
 * @param {Array} highSchoolClass - 高卒選手の配列
 * @param {number} year - 入学年度
 * @returns {{ university: Array, corporate: Array, independent: Array, undrafted: Array }}
 */
export function assignCareerPaths(highSchoolClass, year) {
  // 総合力でソート
  const scored = highSchoolClass.map(p => ({
    player: p,
    score: evaluatePlayerPotential(p)
  }));
  scored.sort((a, b) => b.score - a.score);

  const total = scored.length;
  // 上位30%: 大学進学
  const uniCut = Math.floor(total * 0.30);
  // 次の10%: 社会人入り候補
  const corpCut = uniCut + Math.floor(total * 0.10);
  // 次の10%: 独立リーグ候補
  const indCut = corpCut + Math.floor(total * 0.10);
  // 残り50%: 野球を辞める（破棄）

  const university = scored.slice(0, uniCut).map(s => s.player);
  const corporate = scored.slice(uniCut, corpCut).map(s => s.player);
  const independent = scored.slice(corpCut, indCut).map(s => s.player);
  const undrafted = scored.slice(indCut).map(s => s.player);

  return { university, corporate, independent, undrafted };
}

/**
 * 選手の潜在能力を評価（進路振り分け用）
 * 現在の能力 + 成長力を加味
 */
/**
 * いまの力だけの点（伸びしろ・知名度・ゆらぎを混ぜない）。
 * ⚠ 進路の振り分けは `evaluatePlayerPotential`（伸びしろ・知名度こみ）で決める。
 *    こちらは「**画面に出る強さ**で並べたい」ところだけで使う（逸材枠）。
 */
export function currentAbilityScore(player) {
  if (player.position === 'pitcher') {
    const v = player.pitching?.velocity || 130;
    const c = player.pitching?.control || 40;
    const s = player.pitching?.stamina || 60;
    return (v - 120) * 1.5 + c + s * 0.4;
  }
  const m = player.batting?.meet || 0;
  const p = player.batting?.power || 0;
  const spd = player.physical?.speed || 0;
  const def = player.fielding?.defense || 0;
  const arm = player.physical?.arm || 0;
  return m + p + spd * 0.5 + def * 0.3 + arm * 0.3;
}

export function evaluatePlayerPotential(player) {
  const gp = player.growthPotential || 1.0;
  const abilityScore = currentAbilityScore(player);

  // 成長力で補正（高成長の選手は上位に配置されやすい）
  const growthBonus = (gp - 0.9) * 50;
  // ランダムなゆらぎ（完全な実力順にならないように）
  const noise = (Math.random() - 0.5) * 20;

  // 知名度補正: 無名の逸材は評価が低くなり、下位に流れやすい
  const fame = player.fame || 0;
  const famePenalty = fame < 5 ? -(20 + Math.random() * 10)
                    : fame < 15 ? -(5 + Math.random() * 10)
                    : 0;

  return abilityScore + growthBonus + noise + famePenalty;
}
