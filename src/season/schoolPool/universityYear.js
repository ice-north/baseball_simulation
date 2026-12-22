// 大学の1年（評判・成長・入学・在学生の数・旧セーブの吸収・最初の学年の種まき）。入口は `src/season/universityPool.js`。
import { blockOfUniversity, HOME_UNIV_PREF, homeBlockOf } from '../../data/regions.js';
import { FORM_PITCH_SYNERGY, ALL_PITCH_TYPES, blankSeasonStats } from '../../utils/constants.js';
import { generatePositionFitness } from '../playerFactory.js';
import { UNIVERSITY_TEAMS, getUniversityGrowthMultiplier } from '../../university/universityTeamsData.js';
import { getVelocityCap, getVelocityCatchupMult, syncPositionToFitness } from '../../utils/physics.js';
import { dexterityMult } from '../growthUtils.js';
import {
  STAT_GROWTH,
  growthThreshold,
  ceilOf,
  growthDecayRate,
  stochasticRound,
  dampBreakingGain,
} from '../growthSystem.js';
import { TEAMS_DATA } from '../../teams-data.js';
import { highSchoolPool, universityPool } from '../../state/schoolPools.js';
import { addToRoster } from '../../state/roster.js';
import { WORLD_DATA } from '../../corporate/worldData.js';
import { reservePlayerIds } from '../../state/playerIds.js';
import { getUniversitySlotsByRank, balanceRankByPosition } from './highSchoolPaths.js';
import { generateHighSchoolPlayer, evaluatePlayerPotential } from './highSchoolPlayers.js';

// ============================================================
// 大学在学中の成長
// ============================================================

function getTeamLeaguePosition(teamName, regionId) {
  const leagues = WORLD_DATA.universityLeagues;
  if (!leagues) return null;

  const league = leagues[regionId];
  if (!league) return null;

  for (const seasonKey of ['fall', 'spring']) {
    const seasonData = league[seasonKey];
    if (!seasonData?.done) continue;

    if (league.divisions && league.divTeams) {
      const numDiv = league.numDivisions || 2;
      for (let d = 1; d <= numDiv; d++) {
        const standings = seasonData[`standings${d}`];
        if (!standings) continue;
        const idx = standings.findIndex(s => s.team === teamName);
        if (idx >= 0) return { position: idx + 1, total: standings.length, division: d, season: seasonKey };
      }
    } else {
      const standings = seasonData.standings;
      if (!standings) continue;
      const idx = standings.findIndex(s => s.team === teamName);
      if (idx >= 0) return { position: idx + 1, total: standings.length, division: 1, season: seasonKey };
    }
  }
  return null;
}

function applyUniversityFame(entry, currentYear) {
  const player = entry.player;
  const yearsInUni = currentYear - entry.enrollYear;
  const rank = entry.universityRank;
  const teamName = entry.universityTeamName;

  if (!teamName) return;

  const team = UNIVERSITY_TEAMS.find(t => t.name === teamName);
  const regionId = team?.region;

  // リーグの注目度: 六大学・東都など上位リーグほどメディア露出が多い
  const rankFameBase = { S: 4, A: 3, B: 2, C: 1, D: 0 };
  let fameGain = rankFameBase[rank] || 0;

  // リーグ順位ボーナス
  if (regionId) {
    const pos = getTeamLeaguePosition(teamName, regionId);
    if (pos) {
      if (pos.division === 1) {
        if (pos.position === 1) fameGain += 5;
        else if (pos.position === 2) fameGain += 3;
        else if (pos.position === 3) fameGain += 1;
      }
      // 2部所属は注目度が低い
      if (pos.division >= 2) fameGain = Math.max(0, fameGain - 2);
    }
  }

  // 3-4年生（ドラフト候補年）は注目度が上がりやすい
  if (yearsInUni >= 3) fameGain = Math.round(fameGain * 1.5);
  else if (yearsInUni >= 2) fameGain = Math.round(fameGain * 1.2);

  // 能力が高い選手ほど名前が知れ渡る（エース・四番は目立つ）
  const isPitcher = player.position === 'pitcher';
  let abilityBonus = 0;
  if (isPitcher) {
    if (player.pitching?.velocity >= 150) abilityBonus += 3;
    else if (player.pitching?.velocity >= 145) abilityBonus += 1;
    if (player.pitching?.control >= 60) abilityBonus += 1;
  } else {
    if (player.batting?.power >= 60) abilityBonus += 2;
    else if (player.batting?.power >= 50) abilityBonus += 1;
    if (player.batting?.meet >= 60) abilityBonus += 1;
    if (player.physical?.speed >= 70) abilityBonus += 1;
  }
  fameGain += abilityBonus;

  if (fameGain > 0) {
    player.fame = Math.min(100, (player.fame || 0) + fameGain);
  }
}

/**
 * 大学プールの年次更新（毎年オフシーズンに実行）
 * - 在学中の選手の年齢+1、能力成長、知名度蓄積
 * - 4年生（22歳）を卒業として排出
 * @param {number} currentYear - 現在のゲーム年度
 * @returns {{ graduates: Array, enrollmentReport: Object }}
 */
export function processUniversityYear(currentYear) {
  const graduates = [];
  const report = { grown: 0, graduated: 0 };

  Object.keys(universityPool).forEach(enrollYear => {
    const cohort = universityPool[enrollYear];
    if (!cohort) return;

    const remaining = [];
    cohort.forEach(entry => {
      const player = entry.player;
      player.age = (player.age || 18) + 1;

      // 在学年数
      const yearsInUni = currentYear - entry.enrollYear;

      // 卒業判定: 4年経過 or 年齢23歳以上
      if (yearsInUni >= 4 || player.age >= 23) {
        applyUniversityFame(entry, currentYear);
        if (entry.universityTeamId) {
          player.universityTeamId = entry.universityTeamId;
          player.universityName = entry.universityTeamName;
          player.universityTeamName = entry.universityTeamName;
          player.universityRank = entry.universityRank;
        }
        graduates.push(player);
        report.graduated++;
        return;
      }

      // 成長処理（大学の特色に応じた成長）
      applyUniversityGrowth(player, entry.universityRank, entry.universityTeamId);
      applyUniversityFame(entry, currentYear);
      report.grown++;
      remaining.push(entry);
    });

    if (remaining.length === 0) {
      delete universityPool[enrollYear];
    } else {
      universityPool[enrollYear] = remaining;
    }
  });

  return { graduates, report };
}

// フォームごとの適性球種。**試合の表（`FORM_PITCH_SYNERGY`）が正本**——キャンプの
// `FORM_PITCH_AFFINITY` もここから作るので、大学・キャンプ・試合で適性が揃う
const UNI_FORM_PITCH_AFFINITY = FORM_PITCH_SYNERGY;

/**
 * 大学での1年間の成長を適用
 * 大学のspecialtiesに応じて得意分野が伸びやすく、新球種・サブポジも成長
 * @param {Object} player - 選手オブジェクト
 * @param {string|null} universityRank - 大学ランク
 * @param {number|null} universityTeamId - 大学チームID（specialties参照用）
 */
export function applyUniversityGrowth(player, universityRank = null, universityTeamId = null) {
  const gp = player.growthPotential || 1.0;
  const rankMult = getUniversityGrowthMultiplier(universityRank);
  const isPitcher = player.position === 'pitcher';

  const team = universityTeamId ? UNIVERSITY_TEAMS.find(t => t.id === universityTeamId) : null;
  const specialties = team?.specialties || [];
  const has = (s) => specialties.includes(s);
  // specialtyに含まれる分野は1.2倍、含まれない分野は0.85倍
  const specMult = (s) => has(s) ? 1.2 : 0.85;

  const decayMult = (current, threshold, rate, floor = 0.10) => {
    if (current < threshold) return 1.0;
    return Math.max(floor, 1.0 - (current - threshold) * rate);
  };

  // ⚠ **能力の物差し（伸びやすさ・天井・ピーク年齢）は `STAT_GROWTH` が単一の権威**。
  //    以前は大学だけ完全に別実装で、base も閾値もハードコードされていた
  //    （技術系は社会人の2.6倍、走力・肩は4〜7倍）。そのため社会人側で天井を
  //    下げても大学卒業生の上位1%が 79→77 としか動かず、
  //    **同じ「ミート60」が進路によって別の意味を持つ**状態だった。
  //    3作品（高校野球版・本作・プロ野球版）で能力値を共有する構想があるので、
  //    ここが分かれていると作品間でスケールがずれる。
  // 大学の性格（ランク・specialties・マイルドなプロ意識）は乗数側で表す。
  const UNIV_GAIN = 2.6;   // STAT_GROWTH の base を大学の成長量に合わせる係数

  // プロ意識。**大学は他カテゴリよりマイルド**にする。
  // 意図: 怠け者でも練習環境があり、ある程度は強制的に練習させられるので、
  //       意識の差は出るが独立（0.55〜1.90）やクラブ（0.10〜2.60）ほど開かない。
  // ⚠ **下限を切ることで「強制的に練習させられる環境」を表す**。
  //    傾き 0.0048（下限なし）では4年間の幅が 3.1点＝0.31ランクしかなく、
  //    マイルドを通り越して事実上無効だった。
  //   意識20→0.78(下限) / 50→1.00 / 80→1.39 / 100→1.65
  //   参考: 独立 0.55〜1.90 / クラブ 0.10〜2.60 と比べて感度は約半分、
  //         かつ怠けても0.78より下がらない（＝落ちはしない）。
  const discipline = player.personality?.discipline ?? 50;
  const disciplineMult = Math.max(0.78, 1.0 + (discipline - 50) * 0.013);

  /**
   * @param key STAT_GROWTH のキー（伸びやすさ・天井・ピーク年齢の出どころ）
   * @param spec 大学の得意分野（specialties）のキー
   */
  const grow = (current, key, spec, capOverride = null, baseMult = 1) => {
    const g = STAT_GROWTH[key];
    let amount = g.base * baseMult * UNIV_GAIN * gp * rankMult * disciplineMult
      * specMult(spec) * (0.7 + Math.random() * 0.6);
    amount *= decayMult(current, growthThreshold(ceilOf(g).threshold, gp), growthDecayRate(ceilOf(g).rate, gp), ceilOf(g).floor);
    return Math.min(capOverride ?? g.cap, current + stochasticRound(amount));
  };

  if (isPitcher) {
    player.pitching.control = grow(player.pitching.control, 'control', 'technique');
    player.pitching.stamina = grow(player.pitching.stamina, 'stamina', 'stamina');
    player.physical.arm = grow(player.physical.arm, 'armP', 'athletic');
    const uniVelCap = getVelocityCap(player.physical.arm);
    const uniVelCatchup = getVelocityCatchupMult(player.physical.arm, player.pitching.velocity);
    player.pitching.velocity = grow(player.pitching.velocity, 'velocity', 'power', uniVelCap, uniVelCatchup);
    if (player.pitching.arsenal) {
      const techBonus = has('technique') ? 1.3 : 1.0;
      player.pitching.arsenal.forEach(pitch => {
        if (pitch.type !== 'straight') {
          // ⚠ 高レベルの天井はキャンプと**同じ物差し**（`dampBreakingGain`）。
          //    在学は最長4年なのでここ単独では80に届かないが、揃えないと
          //    「大学だけ素通しで磨ける」という抜けが残る（2026-11-24）
          const raw = Math.floor(Math.random() * 4 * gp * rankMult * techBonus);
          pitch.level = Math.min(100, pitch.level + dampBreakingGain(pitch.level, raw));
        }
      });
    }
    player.physical.bodyStamina = grow(player.physical.bodyStamina, 'bodyStamina', 'stamina');

    // 新球種習得チャンス（technique or versatility持ちの大学で確率UP）
    const arsenal = player.pitching?.arsenal || [];
    const existingTypes = arsenal.map(p => p.type);
    const hasNewPitchChance = has('technique') || has('versatility');
    // ⚠ 器用さも掛ける（器用さ50で従来どおり）。社会人・独立の
    //    `tryLearnNewPitch` と揃えること——片方だけだと進路で意味が変わる
    const newPitchRate = (hasNewPitchChance ? 0.15 : 0.05) * dexterityMult(player, 0.5);
    if (Math.random() < newPitchRate) {
      const form = player.pitching?.form || 'overhand';
      const affinityTypes = UNI_FORM_PITCH_AFFINITY[form] || [];
      // フォーム適性球種を優先候補にする
      let candidates = affinityTypes.filter(t => !existingTypes.includes(t));
      if (candidates.length === 0) {
        candidates = ALL_PITCH_TYPES.filter(t => !existingTypes.includes(t));
      }
      if (candidates.length > 0) {
        const newType = candidates[Math.floor(Math.random() * candidates.length)];
        const isAffinity = affinityTypes.includes(newType);
        const baseLevel = Math.floor(Math.random() * 20) + (isAffinity ? 25 : 15);
        const newId = arsenal.length > 0 ? Math.max(...arsenal.map(a => a.id || 0)) + 1 : 1;
        arsenal.push({ id: newId, type: newType, level: baseLevel });
        if (!player.pitching.arsenal) player.pitching.arsenal = arsenal;
      }
    }
  } else {
    player.batting.meet = grow(player.batting.meet, 'meet', 'technique');
    player.batting.power = grow(player.batting.power, 'power', 'power');
    player.batting.eye = grow(player.batting.eye, 'eye', 'mental');
    player.physical.speed = grow(player.physical.speed, 'speed', 'athletic');
    player.fielding.defense = grow(player.fielding.defense, 'defense', 'defense');
    player.physical.arm = grow(player.physical.arm, 'arm', 'athletic');
    player.physical.bodyStamina = grow(player.physical.bodyStamina, 'bodyStamina', 'stamina');

    // サブポジ成長（defense or versatility持ちの大学で確率UP）
    if (player.positionFitness) {
      const hasSubPosChance = has('defense') || has('versatility');
      const subPosRate = hasSubPosChance ? 0.35 : 0.12;
      if (Math.random() < subPosRate) {
        const allPos = ['catcher', 'first', 'second', 'third', 'short', 'left', 'center', 'right'];
        const nonMain = allPos.filter(p => p !== player.position);
        const weak = nonMain.filter(p => (player.positionFitness[p] || 0) < 70);
        const targets = weak.length > 0 ? weak : nonMain;
        const picked = targets[Math.floor(Math.random() * targets.length)];
        const old = player.positionFitness[picked] || 0;
        // ⚠ キャンプの `subposition` と同じ幅(0.4)にすること
        const gain = Math.max(1, Math.round(
          (Math.floor(Math.random() * 8) + (hasSubPosChance ? 7 : 4)) * dexterityMult(player, 0.4)));
        player.positionFitness[picked] = Math.min(100, old + gain);
      }
      syncPositionToFitness(player);
    }
  }

  // フィジカル共通
  player.physical.muscle = grow(player.physical.muscle || 40, 'muscle', 'athletic');
  player.physical.dexterity = grow(player.physical.dexterity || 40, 'dexterity', 'athletic');
  player.physical.recovery = grow(player.physical.recovery || 40, 'recovery', 'stamina');
}

// ============================================================
// 入学・卒業の統合処理
// ============================================================

/**
 * 高卒世代を大学プールに入学させる（具体的な大学チームに配属）
 * @param {Array|Object} players - 大学進学する選手の配列、またはランク別オブジェクト { S: [...], A: [...], ... }
 * @param {number} enrollYear - 入学年度
 */
export function enrollInUniversity(players, enrollYear, allTeams = TEAMS_DATA) {
  const stage = (entry) => {
    if (!universityPool[enrollYear]) universityPool[enrollYear] = [];
    universityPool[enrollYear].push(entry);
  };
  // 名簿があればそこへ入れる（大学生の実体は名簿ひとつ）。無ければ初期化中の仮置き
  const place = (player, rank, team) => {
    const roster = team?.name ? allTeams[team.name] : null;
    if (roster?.players) {
      prepareUniversityFreshman(player, rank, team);
      addToRoster(roster, player);
    } else {
      stage({
        player, enrollYear, graduateYear: enrollYear + 4,
        universityRank: rank,
        universityTeamId: team?.id || null,
        universityTeamName: team?.name || null,
      });
    }
  };

  const teamCounts = {};
  // ユーザーが操作している大学（大学モード）のみNPC配属から除外する。
  // 独立/社会人モードでは234大学がすべてTEAMS_DATAに載るため、TEAMS_DATA全体で
  // 除外すると配属先が無くなり所属が「大学」表記になってしまう不具合を防ぐ。
  const userUniTeam = WORLD_DATA.universityLeague?.userTeam || null;
  // 捕手は「捕手の少ない大学」へ。⚠ 以前は守備位置を見ずに配っており、
  //   捕手0人の大学が常に13〜23校あった（亜細亜大学: 60人中 捕手0・投手29）
  const catchersOf = (t) => (allTeams[t.name]?.players || []).filter(p => p.position === 'catcher').length
    + (teamCatchers[t.id] || 0);
  const teamCatchers = {};
  const assignTeam = (rank, homeBlock = null, position = null) => {
    const teams = UNIVERSITY_TEAMS.filter(t => t.rank === rank && t.name !== userUniTeam);
    if (teams.length === 0) return null;
    let minCount = Infinity;
    let candidates = [];
    teams.forEach(t => {
      const count = teamCounts[t.id] || 0;
      if (count < minCount) {
        minCount = count;
        candidates = [t];
      } else if (count === minCount) {
        candidates.push(t);
      }
    });
    // 地元優先。⚠ **枠は均等割り（最も空いている大学）のまま**にすること。
    //    地元だからと空きを無視して入れると、人口の多い地区の大学だけ膨らむ。
    //    同じだけ空いている大学が複数あるときに、地元をより高い確率で選ぶ。
    if (position === 'catcher') {
      const least = Math.min(...candidates.map(catchersOf));
      candidates = candidates.filter(t => catchersOf(t) === least);
    }
    const home = homeBlock ? candidates.filter(t => blockOfUniversity(t) === homeBlock) : [];
    const pick = (home.length && Math.random() < HOME_UNIV_PREF) ? home : candidates;
    const team = pick[Math.floor(Math.random() * pick.length)];
    teamCounts[team.id] = (teamCounts[team.id] || 0) + 1;
    // 名簿に入る場合は名簿の人数に数えられるので、仮置き（名簿なし）のときだけ数える
    if (position === 'catcher' && !allTeams[team.name]?.players) teamCatchers[team.id] = (teamCatchers[team.id] || 0) + 1;
    return team;
  };

  const addUniHistory = (player, team) => {
    if (!player.careerHistory) player.careerHistory = [];
    if (team?.name) {
      player.careerHistory.push({ type: 'university', year: enrollYear, label: team.name });
    }
  };

  if (Array.isArray(players)) {
    players.forEach(player => {
      const rank = player._destinationRank || 'C';
      const team = assignTeam(rank, homeBlockOf(player), player.position);
      addUniHistory(player, team);
      player.age = Math.max(player.age || 18, 19);
      place(player, rank, team);
    });
  } else {
    for (const rank of ['S', 'A', 'B', 'C', 'D']) {
      if (!players[rank]) continue;
      players[rank].forEach(player => {
        const team = assignTeam(rank, homeBlockOf(player), player.position);
        addUniHistory(player, team);
        player.age = Math.max(player.age || 18, 19);
        place(player, rank, team);
      });
    }
  }
}

/**
 * 推薦の争いで進学先が決まった高校生を、その大学へ入れる（自分の大学の分は `processUniversityTeamGraduation`）。
 * ⚠ 進路の振り分けは印（`_universityReserved`）のある選手を飛ばす。以前はライバルの大学が取った選手を
 *    入れる所が無く、注目していた有力な高校生ほど、そのまま居なくなっていた（総合監査 2026-12-22）
 */
export function enrollReservedFreshmen(enrollYear, allTeams = TEAMS_DATA) {
  const placed = new Set();
  for (const player of highSchoolPool.players) {
    const name = player._universityReserved;
    const team = name && UNIVERSITY_TEAMS.find(t => t.name === name);
    if (!team) continue;
    const roster = allTeams[name];
    const rank = roster?.universityData?.rank || team.rank;
    delete player._universityReserved;
    player.age = Math.max(player.age || 18, 19);
    player.careerHistory = [...(player.careerHistory || []), { type: 'university', year: enrollYear, label: name }];
    if (roster?.players) {
      prepareUniversityFreshman(player, rank, team);
      addToRoster(roster, player);
    } else {
      // 名簿を持たない大学（大学モードの、自分のリーグの外）は、ほかの新入生と同じ仮置きへ
      (universityPool[enrollYear] = universityPool[enrollYear] || []).push({
        player, enrollYear, graduateYear: enrollYear + 4, universityRank: rank, universityTeamId: team.id, universityTeamName: name,
      });
    }
    placed.add(player);
  }
  highSchoolPool.players = highSchoolPool.players.filter(p => !placed.has(p));
}

// 名簿に入る新1年生の支度（所属・学年・成績欄）
function prepareUniversityFreshman(player, rank, team, universityYear = 1) {
  player.universityTeamId = team.id ?? player.universityTeamId ?? null;
  player.universityTeamName = team.name;
  player.universityRank = rank;
  player.universityYear = universityYear;
  player.recruitType = player.recruitType || 'recommended';
  player.isStarter = false;
  player.battingOrder = 0;
  delete player._destinationRank;
  if (!player.positionFitness) player.positionFitness = generatePositionFitness(player.position);
  syncPositionToFitness(player);
  if (!player.seasonStats) player.seasonStats = blankSeasonStats();
}

/**
 * 大学在学生1人の1年分（成長＋知名度）。**名簿の選手に掛ける唯一の経路**。
 * ⚠ 以前は成長がプールの選手にしか掛からず、名簿の大学生は年齢カーブの
 *    わずかな変動しか受けていなかった（3年でミート +1.4 対 プール +11.4）。
 * @param {number} universityYear この1年を終えた時点の学年（1〜4）
 */
export function applyUniversityYear(player, { rank, teamId, teamName, universityYear, currentYear, grow = true }) {
  applyUniversityFame({
    player, universityRank: rank, universityTeamName: teamName,
    enrollYear: currentYear - (universityYear - 1),
  }, currentYear);
  if (grow) applyUniversityGrowth(player, rank, teamId);
}

/** 大学生（名簿＋初期化中の仮置き）の総数 */
export function countUniversityStudents(allTeams = TEAMS_DATA) {
  let n = Object.values(universityPool).reduce((sum, c) => sum + (c?.length || 0), 0);
  for (const t of Object.values(allTeams)) if (t?.universityData) n += t.players?.length || 0;
  return n;
}

/**
 * 仮置きのプールに残った在学生を名簿へ移す（旧セーブの移行もここ）。
 * ⚠ 旧セーブはプールと名簿の**両方に別人の在学生**を持つので、移すと一時的に
 *    名簿が大きくなる（4年で卒業して元の規模に戻る）。どちらも実在の選手なので捨てない。
 */
export function absorbUniversityPoolIntoRosters(allTeams = TEAMS_DATA, currentYear = 1) {
  let moved = 0;
  for (const enrollYear of Object.keys(universityPool)) {
    const cohort = universityPool[enrollYear] || [];
    const rest = [];
    for (const e of cohort) {
      const roster = e.universityTeamName ? allTeams[e.universityTeamName] : null;
      if (!roster?.players || !e.player) { rest.push(e); continue; }
      const grade = Math.max(1, Math.min(4, currentYear - Number(enrollYear) + 1));
      prepareUniversityFreshman(e.player, e.universityRank || roster.universityData?.rank || 'C',
        { id: e.universityTeamId, name: e.universityTeamName }, grade);
      addToRoster(roster, e.player);
      moved++;
    }
    if (rest.length) universityPool[enrollYear] = rest; else delete universityPool[enrollYear];
  }
  return moved;
}

/**
 * ゲーム開始時・セーブロード時に大学プールを初期シードする
 * 過去数年分の高校卒業生を遡って生成し、大学に在籍させる
 * これにより、Year1のドラフトから大学生が指名可能になる
 * @param {number} gameYear - 現在のゲーム年度
 */
export function seedInitialUniversityClasses(gameYear) {
  // ⚠ 名簿も数えること。プールは仮置きなので普段は空で、プールだけ見ると
  //    毎回8920人を作り直して名簿へ足してしまう（この関数は日送りのたびに呼ばれる）
  if (countUniversityStudents() > 0) return;

  const classesNeeded = 4;
  const uniSlots = getUniversitySlotsByRank();
  const totalUniSlots = Object.values(uniSlots).reduce((s, v) => s + v, 0);

  for (let i = 0; i < classesNeeded; i++) {
    const enrollYear = gameYear - classesNeeded + i + 1;
    const yearsInUni = gameYear - enrollYear;
    const count = Math.floor(totalUniSlots * 2.5);
    const nextId = reservePlayerIds((enrollYear + 10000) * 100000 + 70000);
    const players = [];
    for (let j = 0; j < count; j++) {
      const p = generateHighSchoolPlayer(nextId());
      p.age = 19 + yearsInUni;
      players.push(p);
    }

    // ⚠ **枠の2.5倍を生成して上位だけ採る**ので、順位表の偏りがそのまま構成比になる。
    //    群ごとに順位を付け直してから切ること（`balanceRankByPosition`）。
    const scored = balanceRankByPosition(
      players.map(p => ({ player: p, score: evaluatePlayerPotential(p) }))
        .sort((a, b) => b.score - a.score)
    );
    const uniPlayers = { S: [], A: [], B: [], C: [], D: [] };
    let cursor = 0;
    for (const rank of ['S', 'A', 'B', 'C', 'D']) {
      const slotCount = uniSlots[rank] || 0;
      const slice = scored.slice(cursor, cursor + slotCount);
      cursor += slotCount;
      slice.forEach(entry => {
        entry.player._destinationRank = rank;
        uniPlayers[rank].push(entry.player);
      });
    }

    // 一旦プールに仮置きしてから成長させ、最後に名簿へ移す
    enrollInUniversity(uniPlayers, enrollYear, {});

    const cohort = universityPool[enrollYear];
    if (cohort) {
      for (let y = 0; y < yearsInUni; y++) {
        cohort.forEach(entry => {
          applyUniversityGrowth(entry.player, entry.universityRank, entry.universityTeamId);
        });
      }
    }
  }
  absorbUniversityPoolIntoRosters(TEAMS_DATA, gameYear);
}
