import './rosterBoard.css';
import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import TutorialHint from './TutorialHint.jsx';
import ConfirmBar from './ConfirmBar.jsx';
import { useEscapeToClose } from './useEscapeToClose.js';
import { TEAMS_DATA } from '../teams-data.js';
import { playerWish, resolveTraining, moodMultiplier, policyForMenu } from '../season/trainingPolicy.js';
import {
  calcSecondAffinity,
  resolveDispatchTraining,
  DISPATCH_DESTINATIONS,
  executeDispatchTraining,
  ALL_PITCH_TYPES,
  executeTeamCampTraining,
  executeSubTraining,
  applyMotivationEffect,
  applyBatteryMentalEffect,
  getAvailableDispatchKeys,
  getUniversityDispatchOptions,
  checkDispatchEligibility,
  SUB_TRAINING_MENUS,
  getPitchTypeName,
  calcPlayerOverall,
} from '../season/yearProgressionSystem.js';
import { POSITION_ORDER, getAbilityColor, POSITION_NAMES } from '../utils/constants.js';
import { AbilityValue } from './AbilityValue.jsx';
import { campSubKey } from '../season/campTraining.js';
import { getTeamStaffBonus } from '../corporate/staffData.js';
import { naturalGrowthOf } from '../utils/naturalGrowth.js';
import DispatchUniversityPicker from './camp/DispatchUniversityPicker.jsx';
import CampSelectView from './camp/CampSelectView.jsx';
import CampResultsView from './camp/CampResultsView.jsx';
import DispatchResultsView from './camp/DispatchResultsView.jsx';
import CampSummaryView from './camp/CampSummaryView.jsx';

// MAX_CAMP_ROUNDS is now a prop (maxRounds)
const CampScreen = ({ onComplete, allTeams, seasonData, gameMode, maxRounds = 4, campTitle = '春季キャンプ', completeLabel = 'シーズン開始' }) => {
  const MAX_CAMP_ROUNDS = maxRounds;
  const teamNames = Object.keys(TEAMS_DATA || {});
  const userTeamName = teamNames[0] || 'チームA';
  const userTeam = TEAMS_DATA[userTeamName];
  const currentYear = seasonData?.year || 1;

  const [currentRound, setCurrentRound] = useState(1);
  const [policyDir, setPolicyDir] = useState('balanced');
  const [policyPhase, setPolicyPhase] = useState('skill');
  const [assignments, setAssignments] = useState(() => {
    const init = {};
    userTeam?.players?.forEach(p => {
      init[p.id] = p.position === 'pitcher' ? 'control' : 'batting';
    });
    return init;
  });
  const [subAssignments, setSubAssignments] = useState(() => {
    const init = {};
    userTeam?.players?.forEach(p => { init[p.id] = 'physique'; });
    return init;
  });
  const [newPitchSelections, setNewPitchSelections] = useState({});
  const [subPositionSelections, setSubPositionSelections] = useState({});
  // 変化球練習で1球種を指定して集中練習する（未指定なら従来どおり全球種に分配）
  const [subPitchSelections, setSubPitchSelections] = useState({});
  const [formSelections, setFormSelections] = useState({});
  // ⚠ 打撃フォーム（オープン/スクエア/クローズ）の行き先。野手の「フォーム改造」で選ぶ
  //    （いしだ 2026-11-24「キャンプの練習に、打撃フォーム変更を追加してください」）。
  //    選ばなければ（「未選択」）基礎体力で回す。投手のフォーム改造・打席変更も同じ
  //    （`campSubKey`。オンラインと同じ規則）。選んだ形に変わったあとも基礎体力になり、
  //    次のクールでまた別の形に変わらない（選択はクールをまたいで残るため）
  const [stanceSelections, setStanceSelections] = useState({});
  const [batsSelections, setBatsSelections] = useState({});
  const [roundResults, setRoundResults] = useState(null);
  const [viewMode, setViewMode] = useState('select');
  const [dispatchConfirm, setDispatchConfirm] = useState(null); // { playerId, destKey }
  const [dispatchResults, setDispatchResults] = useState([]); // キャンプ終了時の派遣結果表示
  const [, setUpdateKey] = useState(0); // 再レンダリング用
  const [sortKey, setSortKey] = useState('position');
  const [sortAsc, setSortAsc] = useState(true);
  const [showCampReview, setShowCampReview] = useState(false);
  const [campTab, setCampTab] = useState('pitcher');
  // 「投手だが打撃練習をさせたい」等のために、選手を反対側のタブへ移せるようにする。
  // 表示する列が投手系／野手系で違うので、練習を変えたら見たい数字も変わるため。
  // ⚠ キャンプ中だけの表示上の割り当て。選手データ(position)は変えない
  const [trainingSide, setTrainingSide] = useState({});   // { [playerId]: 'pitcher' | 'fielder' }

  // 旧セーブデータ対応: 第2適性が未設定の投手にキャンプ開始時に初期値を付与
  useEffect(() => {
    const team = TEAMS_DATA[userTeamName];
    if (!team?.players) return;
    team.players.forEach(p => {
      if (p.position === 'pitcher' && p.pitching && p.pitching.secondAffinity === undefined) {
        p.pitching.secondAffinity = calcSecondAffinity(p.pitching.arsenal || []);
      }
    });
  }, [userTeamName]);

  // キャンプ開始時のステータスを保存（成長合計計算用）
  const [preCampStats] = useState(() => {
    const stats = {};
    userTeam?.players?.forEach(p => {
      stats[p.id] = {
        name: p.name,
        position: p.position,
        batting: { ...(p.batting || {}) },
        pitching: { ...(p.pitching || {}), arsenal: (p.pitching?.arsenal || []).map(a => ({ ...a })) },
        physical: { ...(p.physical || {}) },
        fielding: { ...(p.fielding || {}) },
        catching: { ...(p.catching || {}) },
        positionFitness: { ...(p.positionFitness || {}) },
      };
    });
    return stats;
  });

  // 社会人の大学派遣は、先に派遣先の大学を窓で選ぶ（選んだら下の帯で派遣を決める）
  const pickingUniversity = !!dispatchConfirm && gameMode === 'corporate'
    && dispatchConfirm.destKey === 'university' && !dispatchConfirm.universityId;
  useEscapeToClose(() => setDispatchConfirm(null), pickingUniversity);

  // 練習を組む列（メイン・サブ・練習側・派遣）は表の右に固定し、読むだけの列がその下を横に流れる。
  // ⚠ 以前は 1280幅で表が枠より約200px広く、右端の「サブ」「練習側」「派遣」が枠の外にあった
  //    （横に送らないと練習を組めず、案内の「野手へ…」「投手へ」も見えなかった）。
  //    固定する位置（right）は自分より右の列の幅の和。列の幅は中身（球種の選択が増えるなど）で
  //    変わるので、描くたびと表の大きさが変わるたびに測り直す
  const campTableRef = useRef(null);
  useLayoutEffect(() => {
    const table = campTableRef.current;
    if (!table) return undefined;
    const place = () => {
      const heads = [...table.querySelectorAll('thead th[data-op]')];
      let right = 0;
      for (let i = heads.length - 1; i >= 0; i--) {
        table.style.setProperty(`--op-right-${heads[i].dataset.op}`, `${right}px`);
        right += heads[i].getBoundingClientRect().width;
      }
    };
    place();
    if (typeof window === 'undefined' || !window.ResizeObserver) return undefined;
    const observer = new window.ResizeObserver(place);
    observer.observe(table);
    return () => observer.disconnect();
  });
  // 右に固定する列の見た目（地は不透明に。下を流れる列が透けない）。左の区切りは border だと
  // 表の border-collapse で固定した列と一緒に動かないので、内側の影で引く
  // ⚠ 固定は md（768px）以上だけ。390幅では固定した4列だけで枠が埋まり、氏名の列が下に隠れて
  //    誰の練習を組んでいるのか読めなかった。狭い画面は氏名から順に横へ送って読む
  const opCell = (key, extra = '') => ({
    className: `md:sticky z-[1] bg-surface-1 ${key === 'main' ? 'shadow-[inset_1px_0_0_theme(colors.gray.600)] ' : ''}${extra}`,
    style: { right: `var(--op-right-${key}, 0px)` },
  });

  // キャンプを終える（派遣の結果もここで決まる）。取り消せないので帯で決める
  const finalizeCamp = () => {
    setShowCampReview(false);
    const results = [];
    Object.values(TEAMS_DATA).forEach(team => {
      team.players?.forEach(p => {
        if (p.dispatchedThisCamp) {
          const { growthReport, outcome, universityName } = resolveDispatchTraining(p);
          if (team === userTeam) {
            const dest = DISPATCH_DESTINATIONS[p.dispatchedThisCamp];
            const uniName = universityName || dest?.name || '不明';
            results.push({ player: p, destination: uniName, growthReport, outcome });
          }
          delete p.dispatchOutcome;
          delete p.dispatchedThisCamp;
        }
      });
    });
    if (results.length > 0) {
      setDispatchResults(results);
      setViewMode('dispatchResults');
    } else {
      setViewMode('summary');
    }
  };

  const handleDispatch = (playerId, destKey, universityId) => {
    const player = userTeam?.players?.find(p => p.id === playerId);
    if (!player) return;
    executeDispatchTraining(player, destKey, universityId ? { universityId } : {});
    setDispatchConfirm(null);
    setUpdateKey(prev => prev + 1);
  };

  const toggleSort = (key) => {
    if (sortKey === key) { setSortAsc(!sortAsc); }
    else { setSortKey(key); setSortAsc(key === 'position'); }
  };
  // 自然成長は成長の式を回すので、比べるたびではなく1人1回だけ求める
  const growthOf = new Map(sortKey === 'growth'
    ? (userTeam?.players || []).map(p => [p, naturalGrowthOf(p, userTeam) ?? -99])
    : []);
  const sortedPlayers = [...(userTeam?.players || [])].sort((a, b) => {
    const dir = sortAsc ? 1 : -1;
    const getVal = (p) => {
      switch (sortKey) {
        case 'position': return POSITION_ORDER.indexOf(p.position);
        case 'age': return p.age || 20;
        case 'build': return p.physical?.build === 'large' ? 2 : p.physical?.build === 'small' ? 0 : 1;
        case 'growth': return growthOf.get(p);
        case 'discipline': return p.personality?.discipline || 0;
        case 'mental': return p.personality?.mental || 0;
        case 'meet': return p.batting?.meet || 0;
        case 'power': return p.batting?.power || 0;
        case 'speed': return p.physical?.speed || 0;
        case 'arm': return p.physical?.arm || 0;
        case 'dexterity': return p.physical?.dexterity || 0;
        case 'defense': return p.fielding?.defense || 0;
        case 'clead': return p.catching?.lead || 0;
        case 'eye': return p.batting?.eye || 0;
        case 'bunt': return p.batting?.bunt || 0;
        case 'velocity': return p.pitching?.velocity || 0;
        case 'control': return p.pitching?.control || 0;
        case 'stamina': return p.pitching?.stamina || 0;
        case 'bodyStamina': return p.physical?.bodyStamina || 0;
        case 'recovery': return p.physical?.recovery || 0;
        case 'muscle': return p.physical?.muscle ?? 50;
        default: return 0;
      }
    };
    const diff = (getVal(a) - getVal(b)) * dir;
    if (diff !== 0) return diff;
    const posA = POSITION_ORDER.indexOf(a.position);
    const posB = POSITION_ORDER.indexOf(b.position);
    return posA - posB;
  });

  const isPitcher = (player) => player.position === 'pitcher';

  // 能力表示は共通の AbilityValue に集約（配色の単一の真実の源）
  const StatValue = ({ value, label, isVelocity = false, isStamina = false }) => (
    <span title={`${label}: ${value}`}><AbilityValue value={value} isVel={isVelocity} isSta={isStamina} /></span>
  );

  const FitnessValue = ({ value }) => {
    if (value === undefined || value === null) return <span className="text-gray-400">-</span>;
    const color = value >= 80 ? 'text-green-400' : value >= 60 ? 'text-yellow-400' : value >= 40 ? 'text-orange-400' : 'text-red-400';
    return <span className={`${color} text-xs`}>{value}</span>;
  };

  const getAvailableNewPitches = (player) => {
    const existing = (player.pitching?.arsenal || []).map(p => p.type);
    return ALL_PITCH_TYPES.filter(t => !existing.includes(t));
  };

  // 育成方針（方向性 × フェーズ）。既定値を作るだけで、個別の上書きは残る。
  // 方針は「方向 × フェーズ」の2軸だが、`'wish'` だけは擬似的な方向で
  // **選手ごとに本人の希望をそのまま採る**（＝やる気が必ず最大の 意欲的 ×1.15 になる。
  // 希望は能力で変わるので、クールごとに `refreshPolicyMenus` で引き直す）。
  // ⚠ **希望どおりが正解ではない**。やる気は効率にだけ効き、何を伸ばすべきかは
  //    選手の水準と目的（勝敗かドラフトか）が決める。指導者が方向を変えるのが仕事。
  const WISH_KEY = 'wish';
  const policyFor = (pl, dir = policyDir, phase = policyPhase) =>
    (dir === WISH_KEY ? playerWish(pl) : { direction: dir, phase });

  // 方針で決めた練習（個別に替えていない選手を見分ける）。null は方針をまだ当てていない
  const [policyMenus, setPolicyMenus] = useState(null);
  const applyPolicy = (dir, phase) => {
    setPolicyDir(dir); setPolicyPhase(phase);
    const newAssign = {}; const newSubAssign = {};
    userTeam?.players?.forEach(p => {
      const eff = policyFor(p, dir, phase);
      const r = resolveTraining(p, eff.direction, eff.phase);
      newAssign[p.id] = r.main; newSubAssign[p.id] = r.sub;
    });
    setAssignments(newAssign); setSubAssignments(newSubAssign);
    setPolicyMenus({ main: newAssign, sub: newSubAssign });
  };
  // ⚠ 方針に任せた選手は、クールの頭で**いまの能力で**練習を引き直す（監査27）。
  //    方針の練習は長所・短所で決まるので、伸びて順位が入れ替わると別の練習になる。
  //    前のクールの練習のまま残すと、やる気（`policyForMenu`）が「希望と違う練習」と見て
  //    何もしていないのに意欲が下がっていた。個別に替えた選手の練習はそのまま残す
  const refreshPolicyMenus = () => {
    if (!policyMenus) return;
    const nextAssign = { ...assignments }; const nextSub = { ...subAssignments };
    const nextMain = { ...policyMenus.main }; const nextPolicySub = { ...policyMenus.sub };
    userTeam?.players?.forEach(p => {
      const followMain = assignments[p.id] === policyMenus.main[p.id];
      const followSub = subAssignments[p.id] === policyMenus.sub[p.id];
      if (!followMain && !followSub) return;
      const eff = policyFor(p);
      const r = resolveTraining(p, eff.direction, eff.phase);
      if (followMain) { nextAssign[p.id] = r.main; nextMain[p.id] = r.main; }
      if (followSub) { nextSub[p.id] = r.sub; nextPolicySub[p.id] = r.sub; }
    });
    setAssignments(nextAssign); setSubAssignments(nextSub);
    setPolicyMenus({ main: nextMain, sub: nextPolicySub });
  };

  const handleExecuteTraining = () => {
    setDispatchConfirm(null); // 派遣の帯は練習の画面だけのもの（結果の画面へ持ち越さない）
    if (!userTeam || !userTeam.players) return;

    const finalAssignments = {};
    userTeam.players.forEach(p => {
      if (p.dispatchedThisCamp) return; // 派遣済みの選手はスキップ
      finalAssignments[p.id] = assignments[p.id] || (isPitcher(p) ? 'control' : 'batting');
    });

    const userStaffBonus = userTeam.corporateData?.staff ? getTeamStaffBonus(userTeam.corporateData.staff) : null;
    const awakeningMult = gameMode === 'university' ? 0.5 : gameMode === 'independent' ? 1.5 : 1.0;
    // 選手の希望と指示の噛み合い＝やる気。
    // ⚠ **希望どおりが正解ではない**。指示が正しいかは選手の水準と目的が決めるもので、
    //    ここは効率（身が入るか）にだけ効く。指導者が当たりということもある。
    const moodMults = {};
    userTeam.players.forEach(p => { const e = policyFor(p);
      // ⚠ やる気は方針ではなく**実際に選んだ練習**で見る（#34: 希望どおりにしてから個別に替える抜け）
      const f = policyForMenu(p, finalAssignments[p.id], e.direction, e.phase);
      moodMults[p.id] = moodMultiplier(p, f.direction, f.phase);
    });
    // ⚠ 経験値の消費は**最後のクールで1回だけ**（覚醒率をクールごとに均すため。
    //    クールごとに減らすと、覚醒は1クール目だけのものになる）
    const { updatedTeam, allReports } = executeTeamCampTraining(
      userTeam, finalAssignments, newPitchSelections, userStaffBonus, awakeningMult, moodMults,
      { spendExperience: currentRound >= MAX_CAMP_ROUNDS }
    );
    TEAMS_DATA[userTeamName] = updatedTeam;

    updatedTeam.players.forEach(p => {
      if (p.dispatchedThisCamp) return; // 派遣中は副練習もしない
      // ⚠ 選んだサブ練習と対象は**クールをまたいで残る**。フォーム改造・打席変更は、対象が
      //    無いか、もうその形（前のクールで変わった）なら基礎体力で回す（`campSubKey`。
      //    オンラインと同じ規則）。止めないと中で別の形が抽選され、変わったフォームが次の
      //    クールでまた変わり、ミート・制球の減点も重なっていた
      const chosenSub = subAssignments[p.id] || 'physique';
      const subTarget = chosenSub === 'switch_hit' ? batsSelections[p.id]
        : isPitcher(p) ? formSelections[p.id] : stanceSelections[p.id];
      const subType = campSubKey(chosenSub, p, subTarget);
      const subOptions = {
        targetPosition: subPositionSelections[p.id],
        targetPitch: subPitchSelections[p.id],
        targetForm: formSelections[p.id],
        targetStance: stanceSelections[p.id],
        targetBats: batsSelections[p.id],
        // ⚠ 自分の球団の守備位置は編成の画面が正本。サブポジ練習の後に適性へ合わせて
        //    黙って動かさない（オンラインの人の球団と同じ。`executeSubTraining`）
        keepPosition: true,
      };
      const { growthReport: subGrowth } = executeSubTraining(p, subType, subOptions, userStaffBonus);
      const mainReport = allReports.find(r => r.player.id === p.id);
      if (mainReport && subGrowth.length > 0) {
        mainReport.subGrowthReport = subGrowth;
        mainReport.subTrainingType = subType;
      }
    });

    // モチベーション管理 → プロ意識向上、バッテリー指導 → 精神力向上
    if (userStaffBonus) {
      applyMotivationEffect(updatedTeam.players, userStaffBonus);
      applyBatteryMentalEffect(updatedTeam.players, userStaffBonus);
    }

    teamNames.forEach(tn => {
      if (tn === userTeamName) return;
      const aiTeam = TEAMS_DATA[tn];
      if (!aiTeam?.players) return;

      // AIチーム: 第1クールで適格な若手を30%の確率で派遣
      if (currentRound === 1 && currentYear > 1) {
        const aiDispatchKeys = getAvailableDispatchKeys(gameMode, seasonData?.settings?.clubMode);
        aiTeam.players.forEach(p => {
          if (p.dispatchedThisCamp) return;
          if (Math.random() > 0.3) return;

          if (aiDispatchKeys.includes('university')) {
            if (gameMode === 'corporate') {
              // 社会人: パイプのある大学からランダム選択
              const uniOpts = getUniversityDispatchOptions(aiTeam);
              const availableUnis = uniOpts.filter(u => u.remaining > 0);
              if (availableUnis.length > 0) {
                const { eligible } = checkDispatchEligibility(p, 'university', { teamData: aiTeam, gameMode });
                if (eligible) {
                  const pick = availableUnis[Math.floor(Math.random() * availableUnis.length)];
                  executeDispatchTraining(p, 'university', { universityId: pick.universityId });
                  return;
                }
              }
            } else {
              // 独立リーグ: 固定1枠
              const { eligible } = checkDispatchEligibility(p, 'university', { teamPlayers: aiTeam.players, gameMode });
              if (eligible) {
                executeDispatchTraining(p, 'university');
                return;
              }
            }
          }

          if (aiDispatchKeys.includes('proCamp')) {
            const { eligible } = checkDispatchEligibility(p, 'proCamp', { teamPlayers: aiTeam.players, allTeams: TEAMS_DATA, gameMode });
            if (eligible) {
              executeDispatchTraining(p, 'proCamp');
            }
          }
        });
      }

      const aiAssign = {};
      const pitcherMenus = ['control', 'velocity', 'newpitch'];
      const batterMenus = ['batting', 'baserunning', 'fielding'];
      aiTeam.players.forEach(p => {
        if (p.dispatchedThisCamp) return; // 派遣済みはスキップ
        if (p.position === 'pitcher') {
          aiAssign[p.id] = pitcherMenus[Math.floor(Math.random() * pitcherMenus.length)];
        } else {
          aiAssign[p.id] = batterMenus[Math.floor(Math.random() * batterMenus.length)];
        }
      });
      const aiStaffBonus = aiTeam.corporateData?.staff ? getTeamStaffBonus(aiTeam.corporateData.staff) : null;
      // ⚠ 経験値の消費は**最後のクールで1回だけ**（覚醒率をクールごとに均すため）
      const aiResult = executeTeamCampTraining(aiTeam, aiAssign, {}, aiStaffBonus, awakeningMult, {}, { spendExperience: currentRound >= MAX_CAMP_ROUNDS });
      TEAMS_DATA[tn] = aiResult.updatedTeam;
      if (aiStaffBonus) {
        applyMotivationEffect(aiResult.updatedTeam.players, aiStaffBonus);
        applyBatteryMentalEffect(aiResult.updatedTeam.players, aiStaffBonus);
      }
      const subMenuKeys = Object.keys(SUB_TRAINING_MENUS);
      aiResult.updatedTeam.players.forEach(p => {
        if (p.dispatchedThisCamp) return; // 派遣中は副練習もしない
        const aiSubType = subMenuKeys[Math.floor(Math.random() * subMenuKeys.length)];
        executeSubTraining(p, aiSubType, {}, aiStaffBonus);
      });
    });

    setRoundResults(allReports);
    setViewMode('results');
  };

  const handleNextRound = () => {
    if (currentRound >= MAX_CAMP_ROUNDS) return;
    setCurrentRound(currentRound + 1);
    setRoundResults(null);
    setViewMode('select');
    // 新球種選択のステイル状態をクリア（前クールで習得した球種が残り続けるのを防ぐ）
    setNewPitchSelections({});
    refreshPolicyMenus();
  };

  const getArsenalDisplay = (player) => {
    const arsenal = (player.pitching?.arsenal || []).filter(a => a.type !== 'straight');
    if (arsenal.length === 0) return <span className="text-gray-400">-</span>;
    // 変化球はレベルで色付け（0-100スケールなのでgetAbilityColorをそのまま使用）
    // ⚠ 球種どうしの間の空白は span の外に置くこと（折り返せる位置にする）。中にあると
    //   5球種の投手で列が1行に伸び、1440 幅でも右端の「サブ」の選択が切れていた
    return arsenal.map((a, i) => (
      <React.Fragment key={i}>
        {i > 0 ? ' ' : ''}
        <span className={`${getAbilityColor(a.level || 0)} whitespace-nowrap`}>{getPitchTypeName(a.type)}{a.level}</span>
      </React.Fragment>
    ));
  };

  const subPosHeaders = ['catcher', 'first', 'second', 'third', 'short', 'left', 'center', 'right'];
  const subPosShort = { catcher: '捕', first: '一', second: '二', third: '三', short: '遊', left: '左', center: '中', right: '右' };

  // 派遣中でない選手のみ表示
  const allActivePlayers = sortedPlayers.filter(p => !p.dispatchedThisCamp);

  // どのタブに出すか。`trainingSide` は**行き先のタブそのもの**を持つ
  // （'pitcher' / 'catcher' / 'infield' / 'outfield'）。
  //
  // ⚠ **投手の行き先を `positionFitness` から推測してはいけない**。投手は
  //    投手100 / 他は**一律30**で、どの守備位置も完全に同点になる。
  //    以前は `reduce(..., 'left')` で最大値を探しており、`0 > 0` が偽なので
  //    初期値の 'left' を一度も上回らず、**移した投手が全員外野手タブへ落ちていた**。
  //    能力で決める案も試したが、投手は肩が高く打力がほぼ0なので
  //    今度は**97%が捕手**になった（偏りの向きが変わるだけ）。
  //    ゲームが投手の守備位置を持っていない以上、推測せず**選ばせる**のが正しい。
  const INFIELD = ['first', 'second', 'third', 'short'];
  const naturalTabOf = (pl) => {
    if (isPitcher(pl)) return 'pitcher';
    const pos = pl.position;
    return pos === 'catcher' ? 'catcher' : INFIELD.includes(pos) ? 'infield' : 'outfield';
  };
  const tabOf = (pl) => trainingSide[pl.id] || naturalTabOf(pl);
  const sideOf = (pl) => (tabOf(pl) === 'pitcher' ? 'pitcher' : 'fielder');
  const CAMP_TABS = [
    { key: 'pitcher',  label: '投手' },
    { key: 'catcher',  label: '捕手' },
    { key: 'infield',  label: '内野手' },
    { key: 'outfield', label: '外野手' },
  ];
  const activePlayers = allActivePlayers.filter(pl => tabOf(pl) === campTab);
  // 列の出し分け。37列すべてを常に出すと1536pxで幅が尽きる（実測1512/1512）
  const isPitchTab = campTab === 'pitcher';
  const showCLead = campTab === 'catcher';
  const dispatchedPlayers = sortedPlayers.filter(p => p.dispatchedThisCamp);

  return (
    <div className="p-4">
      <div className="fx-screen max-w-full mx-auto">
        {/* 社会人の大学派遣: 派遣先の大学を選ぶ窓（派遣そのものは下の帯で決める） */}
        {pickingUniversity && <DispatchUniversityPicker dispatchConfirm={dispatchConfirm} setDispatchConfirm={setDispatchConfirm} userTeam={userTeam} />}

        {/* ヘッダー */}
        {viewMode !== 'summary' && (
        <div className="screen-head flex items-center justify-between mb-2">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-ink">{campTitle} - {userTeamName}</h1>
            {dispatchedPlayers.length > 0 && (
              <span className="text-ink-accent text-xs font-bold">派遣中: {dispatchedPlayers.length}人</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {Array.from({ length: MAX_CAMP_ROUNDS }, (_, i) => i + 1).map(r => (
              <div key={r} className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs ${
                r < currentRound ? 'bg-green-600 text-white'
                  : r === currentRound ? 'seg-on ring-2' : 'seg'
              }`}>{r}</div>
            ))}
            <span className="text-ink-sub text-xs ml-1">{currentRound}/{MAX_CAMP_ROUNDS}</span>
          </div>
        </div>
        )}

        <TutorialHint id="camp-intro" title="キャンプで選手を育てる">
          各クールごとに選手へ<b className="text-cyan-200">メイン練習＋サブ練習</b>を割り当てて能力を伸ばします。<b className="text-cyan-200">若い選手ほど伸びやすく</b>（19歳の伸びは25歳の2倍以上）、<b className="text-cyan-200">精神</b>グレードが高いほど練習が身につきます。
          <br />選手が伸びるのは練習だけではありません。<b className="text-cyan-200">シーズン中に試合へ出た量も同じくらい効きます</b>——1年フル出場した若手は、出番の無かった選手の2倍以上成長します。体力を鍛えると疲労に強く選手寿命が延びます。Year2以降は有望株を<b className="text-cyan-200">派遣</b>に出して大きく伸ばすこともできます。
        </TutorialHint>

        {/* ランク変動通知。⚠ ここから下のお知らせの枠は地色の上に置くので不透明（bg-surface-2）にし、
            良し悪しの色は枠が持つ（半透明の bg-green-900/30 だと紙が透けて、中の文字が消えていた） */}
        {currentRound === 1 && seasonData?.rankChanges?.length > 0 && (() => {
          const userChange = seasonData.rankChanges.find(c => c.team === userTeamName);
          if (!userChange) return null;
          const isUp = 'DCBAS'.indexOf(userChange.to) > 'DCBAS'.indexOf(userChange.from);
          // ⚠ 注目度はチームの値を読む。ランク変動の記録（rankChanges）には注目度が無く（score は
          //    ランク付けの点数で別物）、以前は userChange.reputation を読んで「注目度: NaN」と出ていた
          const reputation = userTeam?.corporateData?.reputation ?? userTeam?.universityData?.reputation;
          return (
            <div className={`mb-2 p-3 rounded-xl border text-center bg-surface-2 ${isUp ? 'border-green-500/60' : 'border-red-500/60'}`}>
              <span className={`font-black text-lg ${isUp ? 'text-green-400' : 'text-red-400'}`}>
                {isUp ? '↑' : '↓'} ランク{isUp ? '昇格' : '降格'}: {userChange.from} → {userChange.to}
              </span>
              {Number.isFinite(reputation) && <span className="text-gray-300 text-xs ml-2">(注目度: {Math.round(reputation)})</span>}
            </div>
          );
        })()}

        {/* 大学リーグ入替通知 */}
        {currentRound === 1 && seasonData?.universityPromotions?.length > 0 && (() => {
          const userPromo = seasonData.universityPromotions.find(c =>
            c.promoted.team === userTeamName || c.relegated.team === userTeamName
          );
          if (!userPromo) return null;
          const isPromoted = userPromo.promoted.team === userTeamName;
          return (
            <div className={`mb-2 p-3 rounded-xl border text-center bg-surface-2 ${isPromoted ? 'border-green-500/60' : 'border-red-500/60'}`}>
              <span className={`font-black text-lg ${isPromoted ? 'text-green-400' : 'text-red-400'}`}>
                {isPromoted ? '↑' : '↓'} {isPromoted ? '昇格' : '降格'}: {isPromoted ? userPromo.promoted.from : userPromo.relegated.from} → {isPromoted ? userPromo.promoted.to : userPromo.relegated.to}
              </span>
              <span className="text-gray-300 text-xs ml-2">({userPromo.league})</span>
            </div>
          );
        })()}

        {/* スタッフ退職通知 */}
        {currentRound === 1 && seasonData?.staffRetirements?.length > 0 && (
          <div className="mb-2 p-3 rounded-xl border bg-surface-2 border-gray-600/40">
            <div className="text-sm font-bold text-gray-300 mb-1">スタッフ退職のお知らせ</div>
            <div className="space-y-0.5">
              {seasonData.staffRetirements.map((s, idx) => {
                const roleNames = { coach: 'コーチ', manager: 'マネージャー', trainer: 'トレーナー' };
                return (
                  <div key={idx} className="text-xs text-gray-300">
                    <span className="text-white font-bold">{s.name}</span>
                    <span className="ml-1">({roleNames[s.role] || s.role} / {s.age}歳 / {s.grade}級)</span>
                    <span className="ml-1 text-orange-400">{s.reason === '定年退職' ? '定年退職' : '退職'}しました</span>
                  </div>
                );
              })}
            </div>
            <div className="text-xs text-gray-400 mt-1">チーム運営画面からスタッフを補充できます</div>
          </div>
        )}

        {/* 赤字ペナルティ通知 */}
        {currentRound === 1 && seasonData?.deficitPenalties?.length > 0 && (
          <div className="mb-2 p-3 rounded-xl border bg-surface-2 border-red-500/60">
            <div className="text-sm font-bold text-red-400 mb-1">予算超過ペナルティ</div>
            <div className="space-y-0.5">
              {seasonData.deficitPenalties.map((p, idx) => (
                <div key={idx} className="text-xs text-gray-300">
                  {p.type === 'reputation' && `注目度が ${Math.abs(p.value)} 低下しました`}
                  {p.type === 'sponsor_loss' && `スポンサー「${p.names.join('」「')}」が撤退しました`}
                  {p.type === 'scout' && `スカウト活動が制限されました（候補数 ${Math.abs(p.value)} 人減少）`}
                </div>
              ))}
            </div>
            <div className="text-xs text-gray-400 mt-1">来季は予算内での運営を心がけましょう</div>
          </div>
        )}

        {viewMode === 'select' && <CampSelectView CAMP_TABS={CAMP_TABS} FitnessValue={FitnessValue} StatValue={StatValue} WISH_KEY={WISH_KEY} activePlayers={activePlayers} allActivePlayers={allActivePlayers} applyPolicy={applyPolicy} assignments={assignments} batsSelections={batsSelections} campTab={campTab} campTableRef={campTableRef} currentRound={currentRound} currentYear={currentYear} dispatchedPlayers={dispatchedPlayers} formSelections={formSelections} gameMode={gameMode} getArsenalDisplay={getArsenalDisplay} getAvailableNewPitches={getAvailableNewPitches} handleExecuteTraining={handleExecuteTraining} isPitchTab={isPitchTab} isPitcher={isPitcher} newPitchSelections={newPitchSelections} opCell={opCell} policyDir={policyDir} policyFor={policyFor} policyPhase={policyPhase} seasonData={seasonData} setAssignments={setAssignments} setBatsSelections={setBatsSelections} setCampTab={setCampTab} setDispatchConfirm={setDispatchConfirm} setFormSelections={setFormSelections} setNewPitchSelections={setNewPitchSelections} setStanceSelections={setStanceSelections} setSubAssignments={setSubAssignments} setSubPitchSelections={setSubPitchSelections} setSubPositionSelections={setSubPositionSelections} setTrainingSide={setTrainingSide} showCLead={showCLead} sideOf={sideOf} sortAsc={sortAsc} sortKey={sortKey} stanceSelections={stanceSelections} subAssignments={subAssignments} subPitchSelections={subPitchSelections} subPosHeaders={subPosHeaders} subPosShort={subPosShort} subPositionSelections={subPositionSelections} tabOf={tabOf} toggleSort={toggleSort} userTeam={userTeam} />}

        {viewMode === 'results' && <CampResultsView MAX_CAMP_ROUNDS={MAX_CAMP_ROUNDS} currentRound={currentRound} handleNextRound={handleNextRound} isPitcher={isPitcher} roundResults={roundResults} setShowCampReview={setShowCampReview} />}

        {viewMode === 'dispatchResults' && <DispatchResultsView dispatchResults={dispatchResults} setViewMode={setViewMode} />}

        {viewMode === 'summary' && <CampSummaryView campTitle={campTitle} completeLabel={completeLabel} isPitcher={isPitcher} onComplete={onComplete} preCampStats={preCampStats} seasonData={seasonData} userTeam={userTeam} userTeamName={userTeamName} />}

        {/* 派遣を決める帯。⚠ 以前は中央の窓（見出し「〇〇に派遣」・「キャンセル」）で、帯の言葉の決まりと違った */}
        {viewMode === 'select' && dispatchConfirm && !pickingUniversity && (() => {
          const player = userTeam?.players?.find(p => p.id === dispatchConfirm.playerId);
          const dest = DISPATCH_DESTINATIONS[dispatchConfirm.destKey];
          if (!player || !dest) return null;
          const where = dispatchConfirm.universityName || dest.name;
          return (
            <ConfirmBar
              title={`${player.name}を${where}へ派遣しますか？`}
              detail={`${POSITION_NAMES[player.position]}・${player.age}歳・総合力${calcPlayerOverall(player)}`}
              note="このキャンプは通常練習の代わりに集中特訓を受けます（結果はキャンプを終えたときに決まり、シーズンには通常どおり出場できます）。派遣は取り消せません。"
              confirmLabel="派遣する"
              confirmClass="btn-warn"
              onConfirm={() => handleDispatch(dispatchConfirm.playerId, dispatchConfirm.destKey, dispatchConfirm.universityId)}
              onCancel={() => setDispatchConfirm(null)}
            />
          );
        })()}

        {/* キャンプを終える帯。⚠ 以前は中央の窓（見出し「キャンプ終了確認」・「戻る」）で、帯の言葉の決まりと違った */}
        {viewMode === 'results' && showCampReview && (() => {
          const players = userTeam?.players || [];
          const dispatched = players.filter(p => p.dispatchedThisCamp).length;
          const pitchers = players.filter(p => p.position === 'pitcher').length;
          return (
            <ConfirmBar
              title="キャンプを終えますか？"
              detail={`第${currentRound}/${MAX_CAMP_ROUNDS}クール・投手${pitchers}人／野手${players.length - pitchers}人${dispatched > 0 ? `・派遣中${dispatched}人の結果もここで決まります` : ''}`}
              note="終えると成長の結果を確かめる画面へ進みます。取り消せません。"
              confirmLabel="キャンプを終える"
              confirmClass="btn-warn"
              onConfirm={finalizeCamp}
              onCancel={() => setShowCampReview(false)}
            />
          );
        })()}
      </div>
    </div>
  );
};

export default CampScreen;
