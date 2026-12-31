import { nextSeasonPlayers } from '../season/proPicks.js';
import { ask, tell } from './shell/ask.js';
import DataStage from './motion/DataStage.jsx';
import './motion/year.css';
import { Roll } from './motion/Roll.jsx';
import React, { useState, useEffect, useRef } from 'react';
import { FlashBand } from './motion/FlashBand.jsx';
import TutorialHint from './TutorialHint.jsx';
import ConfirmBar, { keepAboveConfirmBar } from './ConfirmBar.jsx';
import { TEAMS_DATA } from '../teams-data.js';
import { generateTryoutCandidates, generateSnakeDraftOrder, selectPlayerForAI, applyReputationBonus, updateReleasedPoolAfterTryout, removeDraftedFromClubTeams } from '../season/tryoutSystem.js';
import { generateScoutComment } from '../game/scoutComment.js';
import { removeDraftedFromGraduatePools } from '../season/universityPool.js';
import { getPitchTypeName } from '../season/yearProgressionSystem.js';
import { POSITION_NAMES, getAbilityRank, getRankColor } from '../utils/constants.js';
import { INDEPENDENT_LEAGUES } from '../corporate/independentLeagueData.js';
import { getLeagueRankFromTeams } from '../corporate/corporateInit.js';
import { RosterBoard, ROSTER_GROUPS } from './RosterBoard.jsx';
import { ScreenHeader, ScreenTabs } from './GameUIComponents.jsx';
import { affiliationOf, groupOf, overallOf, sortCandidates } from '../season/tryoutEval.js';
import { abilityKeysOf } from './tryout/abilities.jsx';
import CandidateTable, { ScoutTags } from './tryout/CandidateTable.jsx';
import CandidateCard from './tryout/CandidateCard.jsx';
import { DraftSheet, SquadView, TeamsView } from './tryout/TryoutTabs.jsx';
import './tryout/tryout.css';
import { packTryoutDraft, unpackTryoutDraft } from '../season/tryoutDraftState.js';

const SHARED_SORTS = ['overall', 'name', 'position', 'age', 'mental', 'rank']; // どの守備位置でも効く並べ替え
const TryoutScreen = ({ seasonData, setSeasonData, allTeams, isInitialTryout = false, onComplete, initializeAllPitchingRotations, onSave, saveSlots }) => {
  const tryoutYear = isInitialTryout ? 1 : (seasonData?.year || 1);
  // 途中で保存したトライアウトの続き（無ければ null で、候補を作るところから始める）。
  // ⚠ 最初の描画で1回だけ読む。続きを持っていても別の年・別の種類のものは使わない
  const [resumed] = useState(() => unpackTryoutDraft(seasonData?.tryoutDraft, { year: tryoutYear, initial: isInitialTryout }));
  const [tryoutCandidates, setTryoutCandidates] = useState(() => resumed?.candidates || []);
  const [draftOrder, setDraftOrder] = useState(() => resumed?.draftOrder || []);
  const [flash, setFlash] = useState(null); // 自分の指名を知らせる帯
  const [currentPick, setCurrentPick] = useState(() => resumed?.currentPick || 0);
  const [userRoster, setUserRoster] = useState(() => resumed?.userRoster || []);
  const [teamRosters, setTeamRosters] = useState(() => resumed?.teamRosters || {});
  const [positionTab, setPositionTab] = useState('all');
  const [draftComplete, setDraftComplete] = useState(() => !!resumed?.complete);
  const [viewTab, setViewTab] = useState('draft');
  const [look, setLook] = useState(null); // 右の板に出している候補（選手の id）
  const [detailCandidate, setDetailCandidate] = useState(null);
  const [sortKey, setSortKey] = useState('overall');
  const [sortDir, setSortDir] = useState('desc');
  const [draftHistory, setDraftHistory] = useState(() => resumed?.draftHistory || []);
  // 名簿へ書き終えたか。続きが「書き終えた」なら、もう一度書かない（同じ選手が2人になる）
  const draftFinalizedRef = useRef(!!resumed?.complete);
  // 自チームの指名を打ち切ったか。⚠ 打ち切っても**他球団の指名は最後まで続ける**
  //    （以前は「指名終了」でドラフト全体を締めていたため、全球団が9〜10人・
  //    捕手0人のまま開幕し、自チームは打順が組めず1日も進められなかった）。
  const [userDone, setUserDone] = useState(() => !!resumed?.userDone);
  // 行を押したら「選んだ」だけにして、「指名する」で決める（2段）。
  // ⚠ 以前は行を押した瞬間に指名が確定し、取り消せなかった。表は行ごと押せる作りなので
  //    詳細を見ようとした・スクロールしようとしただけで指名が決まっていた
  const [pendingPick, setPendingPick] = useState(null);
  // 直前の自分の指名を取り消すための写し（1人ぶんだけ）。指名の結果は finalizeDraft まで
  // TEAMS_DATA に書かないので、state を指名の直前に戻せばそのまま取り消せる。
  // 取り消すと、その後のほかの球団の指名もやり直しになる
  const [undoSnap, setUndoSnap] = useState(null);
  // 「指名終了」を押したあとの確認の帯を出しているか（指名の帯と同じ形で決める）
  const [confirmEnd, setConfirmEnd] = useState(false);
  const pickedFromRef = useRef(null); // 指名した選手の、押した行の場所（編成の枠まで飛ばす）
  const candidatesGeneratedRef = useRef(!!resumed);
  // 途中で保存している最中か。⚠ 保存のあいだはほかの球団の指名を止める
  //    （保存は圧縮を待つ間に中身を読むので、そのあいだに指名が進むと書き終える前の状態と混ざる）
  const [saving, setSaving] = useState(false);
  const [saveNote, setSaveNote] = useState(null);

  // 途中の状態を seasonData に写す（保存・オートセーブ・緊急保存がそのまま持っていく）。
  // ⚠ 取り消しで state を巻き戻したときも、ここで巻き戻した状態が写る（保存と食い違わない）。
  //    終えたら呼ぶ側（ManagementScreen・GameFlowScreens）が `withoutTryoutDraft` で外す
  useEffect(() => {
    if (!setSeasonData || draftOrder.length === 0) return;
    const draft = packTryoutDraft({
      year: tryoutYear, initial: isInitialTryout,
      candidates: tryoutCandidates, draftOrder, currentPick, draftHistory,
      teamRosters, userRoster, userDone, complete: draftComplete,
    });
    setSeasonData(prev => (prev ? { ...prev, tryoutDraft: draft } : prev));
  }, [setSeasonData, tryoutYear, isInitialTryout, tryoutCandidates, draftOrder, currentPick, draftHistory, teamRosters, userRoster, userDone, draftComplete]);


  useEffect(() => {
    if (candidatesGeneratedRef.current || tryoutCandidates.length > 0) return;
    candidatesGeneratedRef.current = true;

    const year = tryoutYear;
    const teamCount = seasonData?.settings?.teamsCount || Object.keys(allTeams).length || 4;
    const preset = seasonData?.settings?.preset;
    const leagueDef = preset ? INDEPENDENT_LEAGUES[preset] : null;
    // 現在の自リーグ格＝所属チームの現ランクの最頻値（優勝で昇格すると受験者の質も上がる）。
    // 日程画面の「独立リーグ状況」に出るランク表示と同じ算出を共有する。
    const leagueTeamNamesForRank = Array.isArray(allTeams) ? allTeams : Object.keys(allTeams);
    const ilRank = getLeagueRankFromTeams(leagueTeamNamesForRank)
      || (leagueDef ? (leagueDef.teams?.[0]?.rank || 'B') : null);
    // リーグ注目度: 所属チームのdevelopmentReputation平均（プロ輩出で上昇）
    const leagueTeamNames = Array.isArray(allTeams) ? allTeams : Object.keys(allTeams);
    const repVals = leagueTeamNames.map(n => TEAMS_DATA[n]?.developmentReputation).filter(v => typeof v === 'number');
    const leagueReputation = repVals.length ? repVals.reduce((a, b) => a + b, 0) / repVals.length : 0;
    let candidates = generateTryoutCandidates(year, teamCount, isInitialTryout, ilRank, leagueReputation);
    if (!isInitialTryout) {
      candidates = applyReputationBonus(candidates, allTeams);
    }
    setTryoutCandidates(candidates);

    const teamsArray = Array.isArray(allTeams) ? allTeams : Object.keys(allTeams);
    let teamNames = ['ユーザー', ...teamsArray.slice(1)];

    if (!isInitialTryout && seasonData?.standings?.length > 0) {
      const standingsSorted = [...seasonData.standings].sort((a, b) => a.winRate - b.winRate);
      teamNames = standingsSorted.map(s => {
        return s.team === teamsArray[0] ? 'ユーザー' : s.team;
      });
    }

    const rounds = isInitialTryout ? 24 : Math.min(24, Math.floor(candidates.length / teamNames.length));
    const order = generateSnakeDraftOrder(teamNames, rounds);
    setDraftOrder(order);
  }, [seasonData, allTeams, tryoutCandidates.length, isInitialTryout, tryoutYear]);

  const handleSelectPlayer = (player) => {
    if (currentPick >= draftOrder.length) {
      tell('指名は終わっています');
      return;
    }
    const currentTeam = draftOrder[currentPick].team;
    if (currentTeam === 'ユーザー') {
      const teamsArray = Array.isArray(allTeams) ? allTeams : Object.keys(allTeams);
      const actualTeamName = teamsArray[0];
      setUndoSnap({ player, currentPick, tryoutCandidates, userRoster, teamRosters, draftHistory });
      setPendingPick(null);
      const row = document.querySelector(`tr[data-flip="${player.id}"]`) || document.querySelector('[data-testid="tryout-recommend"][aria-pressed="true"]');
      pickedFromRef.current = row && { id: player.id, rect: row.getBoundingClientRect() };
      setFlash({ key: `${currentPick}-${player.id}`, text: player.name, sub: `${draftOrder[currentPick].round}位で指名！` });
      setDraftHistory(prev => [...prev, {
        pick: currentPick + 1,
        round: draftOrder[currentPick].round,
        team: actualTeamName,
        player: player
      }]);
      setUserRoster([...userRoster, player]);
      setTeamRosters({
        ...teamRosters,
        [currentTeam]: [...(teamRosters[currentTeam] || []), player]
      });
      setTryoutCandidates(tryoutCandidates.filter(c => c.id !== player.id));
      setCurrentPick(currentPick + 1);
    }
  };

  // 直前の自分の指名を取り消す（その後のほかの球団の指名も巻き戻る）
  const undoLastPick = () => {
    if (!undoSnap || saving || draftComplete || draftFinalizedRef.current) return;
    setTryoutCandidates(undoSnap.tryoutCandidates);
    setUserRoster(undoSnap.userRoster);
    setTeamRosters(undoSnap.teamRosters);
    setDraftHistory(undoSnap.draftHistory);
    setCurrentPick(undoSnap.currentPick);
    setPendingPick(undoSnap.player);
    setFlash(null);
    setUndoSnap(null);
    // ⚠ 「指名を終えますか？」の帯も落とす。残すと、取り消しで出る指名の帯を「やめる」で閉じたときに
    //    押していない終える帯が戻り、取り消しで足りなくなった編成のまま指名を終えられた
    setConfirmEnd(false);
  };

  useEffect(() => {
    if (saving) return;
    if (currentPick >= draftOrder.length || tryoutCandidates.length === 0) return;
    const currentTeam = draftOrder[currentPick].team;
    if (currentTeam === 'ユーザー' && userDone) {
      const t = setTimeout(() => {
        setDraftHistory(prev => [...prev, {
          pick: currentPick + 1,
          round: draftOrder[currentPick].round,
          team: (Array.isArray(allTeams) ? allTeams : Object.keys(allTeams))[0],
          player: null,
          skipped: true,
          reason: '指名終了'
        }]);
        setCurrentPick(currentPick + 1);
      }, 50);
      return () => clearTimeout(t);
    }
    if (currentTeam !== 'ユーザー') {
      // ⚠ タイマーは必ず片付けること。取り消しで state を巻き戻したときに、
      //    古い番号のまま走る指名が残ると同じ順番が2度進む
      const t = setTimeout(() => {
        const existingCount = nextSeasonPlayers(TEAMS_DATA[currentTeam]).length;
        const draftedCount = (teamRosters[currentTeam] || []).length;
        if (existingCount + draftedCount >= 24) {
          setDraftHistory(prev => [...prev, {
            pick: currentPick + 1,
            round: draftOrder[currentPick].round,
            team: currentTeam,
            player: null,
            skipped: true,
            reason: 'ロスター満員'
          }]);
          setCurrentPick(currentPick + 1);
          return;
        }
        const currentTeamRoster = teamRosters[currentTeam] || [];
        // チーム状況（前年勝率）: 再建/優勝狙いで指名方針が変わる
        const standing = seasonData?.standings?.find(s => s.team === currentTeam);
        const teamContext = { winRate: standing ? (standing.winRate ?? 0.5) : 0.5 };
        const selected = selectPlayerForAI(tryoutCandidates, currentTeamRoster, teamContext);
        if (selected) {
          setDraftHistory(prev => [...prev, {
            pick: currentPick + 1,
            round: draftOrder[currentPick].round,
            team: currentTeam,
            player: selected
          }]);
          setTeamRosters(prev => ({
            ...prev,
            [currentTeam]: [...(prev[currentTeam] || []), selected]
          }));
          setTryoutCandidates(tryoutCandidates.filter(c => c.id !== selected.id));
          setCurrentPick(currentPick + 1);
        } else {
          setCurrentPick(currentPick + 1);
        }
      }, 500);
      return () => clearTimeout(t);
    }
  }, [currentPick, draftOrder, tryoutCandidates, teamRosters, userDone, saving]);

  // 自チームの編成（現有＋今回の指名）。「現在の編成」「おすすめ候補」「指名終了」の判定はどれもこれで数える。
  // ⚠ 指名が終わると指名した選手は名簿（TEAMS_DATA）にも入る。現有からは除いて数える
  //    （除かないと「現有23＋指名1」のように二重に数えていた）。
  // ⚠ おすすめ候補は以前、今回の指名（userRoster）だけを数えていて、名簿が足りている年末の
  //    トライアウトでも全区分が「0/10・0/2・0/6・0/6」の赤で出ていた
  const userComposition = () => {
    const teamsArray = Array.isArray(allTeams) ? allTeams : Object.keys(allTeams);
    const picked = new Set(userRoster.map(p => p.id));
    const existing = nextSeasonPlayers(TEAMS_DATA[teamsArray[0]]).filter(p => !picked.has(p.id));
    const players = [...existing, ...userRoster];
    const counts = { pitcher: 0, catcher: 0, infielder: 0, outfielder: 0 };
    players.forEach(p => {
      const category = groupOf(p.position);
      if (category in counts) counts[category]++;
    });
    return { players, existing: existing.length, picked: userRoster.length, counts };
  };

  // 試合に出られる最低限の構成か（投手1・捕手1・野手8、DH制なら野手9）。足りないものを
  // 「編成不足」の帯と同じ言い方（「〜があとN人必要」）で返す。
  // ⚠ 人数だけで見ないこと。9人でも捕手がいない・野手が足りないと、
  //    日程画面の「スタメンを自動補完できませんでした」で1日も進めなくなる。
  const getUserShortage = () => {
    const { players } = userComposition();
    const pitchers = players.filter(p => p.position === 'pitcher').length;
    const catchers = players.filter(p => p.position === 'catcher').length;
    const fielders = players.length - pitchers;
    const needFielders = seasonData?.settings?.useDH ? 9 : 8;
    const missing = [];
    if (pitchers < 1) missing.push('投手があと1人必要');
    if (catchers < 1) missing.push('捕手があと1人必要');
    if (fielders < needFielders) missing.push(`野手があと${needFielders - fielders}人必要`);
    return missing;
  };
  // 指名を終えられないか（足りないものがあり、まだ候補がいる）。候補がいなければ足りなくても終えられる
  const isEndBlocked = () => getUserShortage().length > 0 && tryoutCandidates.length > 0;

  // 途中で保存する（ロードするとこの続きから指名できる。途中の状態は seasonData.tryoutDraft）。
  // ⚠ 名簿へ書き終えたあとは保存しない（書き終えた名簿と「途中」の写しが食い違う）
  const saveMidway = async (slotIndex) => {
    if (!onSave || saving || draftFinalizedRef.current) return;
    if (saveSlots?.[slotIndex] && !await ask({ title: `スロット${slotIndex + 1}を上書きしますか？`, detail: '上書き前のデータは「1つ前のセーブに戻す」で戻せます。', yes: '上書きする' })) return;
    setSaving(true);
    setSaveNote(null);
    try {
      const result = await onSave(slotIndex);
      setSaveNote(result?.success
        ? { ok: true, text: `スロット${slotIndex + 1}に保存しました。ロードするとこの続きから指名できます` }
        : { ok: false, text: result?.error || '保存できませんでした' });
    } catch (e) {
      setSaveNote({ ok: false, text: `保存できませんでした: ${e.message}` });
    } finally {
      setSaving(false);
    }
  };

  // ⚠ 足りないあいだは「指名終了」を押せなくして、理由をボタンの横に出す（以前は押すと alert で断り、
  //    言い方も「編成不足」の帯と違っていた）。ここと帯の「指名を終える」でも見直す
  const endUserPicks = () => {
    if (isEndBlocked()) return;
    setPendingPick(null);
    setConfirmEnd(true);
  };
  const confirmEndUserPicks = () => {
    setConfirmEnd(false);
    if (isEndBlocked()) return;
    setUserDone(true);
  };

  const finalizeDraft = (skipCheck = false) => {
    if (draftFinalizedRef.current || draftComplete) return;
    const teamsArrayForSave = Array.isArray(allTeams) ? allTeams : Object.keys(allTeams);

    if (!skipCheck) {
      const userTeamName = teamsArrayForSave[0];
      const userDrafted = teamRosters['ユーザー'] || [];
      const existingPlayers = nextSeasonPlayers(TEAMS_DATA[userTeamName]);
      const totalPlayers = existingPlayers.length + userDrafted.length;
      if (totalPlayers < 9) {
        if (tryoutCandidates.length === 0) {
          ask({ title: `選手が${totalPlayers}人のまま進みますか？`, detail: '試合には9人が必要ですが、候補の選手がもういません。', yes: 'このまま進む' })
            .then((yes) => { if (yes) finalizeDraft(true); });
          return;
        } else {
          tell(`選手がまだ${totalPlayers}人です`, '試合に必要な9人になるまで、指名を続けてください。');
          return;
        }
      }
    }

    draftFinalizedRef.current = true;

    const allDraftedIds = [];
    const allDraftedPlayers = [];
    const draftYear = isInitialTryout ? 1 : (seasonData?.year || 1);
    Object.keys(teamRosters).forEach(teamName => {
      const draftedPlayers = teamRosters[teamName] || [];
      const actualTeamName = teamName === 'ユーザー' ? teamsArrayForSave[0] : teamName;
      if (TEAMS_DATA[actualTeamName]) {
        const existingIds = new Set((TEAMS_DATA[actualTeamName].players || []).map(p => p.id));
        const newPlayers = draftedPlayers.filter(p => !existingIds.has(p.id));
        newPlayers.forEach(p => {
          const historyEntry = draftHistory.find(h => h.player?.id === p.id);
          p.draftInfo = {
            year: draftYear,
            round: historyEntry?.round || 0
          };
          if (!p.careerHistory) p.careerHistory = [];
          p.careerHistory.push({ type: 'independent', year: draftYear, label: actualTeamName });
        });
        TEAMS_DATA[actualTeamName].players = [
          ...(TEAMS_DATA[actualTeamName].players || []),
          ...newPlayers
        ];
      }
      draftedPlayers.forEach(p => { allDraftedIds.push(p.id); allDraftedPlayers.push(p); });
    });
    // 解雇プールを更新（再獲得された選手は削除、不指名は年齢+1・能力減衰）
    if (!isInitialTryout) {
      updateReleasedPoolAfterTryout(allDraftedIds);
      // 高校生プール・大学プールから指名者を除去（オフシーズン振り分けとの二重計上を防止）
      removeDraftedFromGraduatePools(allDraftedIds, allDraftedPlayers);
      // クラブチームから指名者を除去（同一選手の二重所属を防止）
      removeDraftedFromClubTeams(allDraftedIds);
    }
    // 2年目からは、自分で組んだローテを残す（抜けた枠と新人は開幕の `ensureAllTeamsReady` が埋める）
    if (initializeAllPitchingRotations) initializeAllPitchingRotations(isInitialTryout ? null : teamsArrayForSave[0]);
    setDraftComplete(true);
    if (isInitialTryout && onComplete) {
      setTimeout(() => onComplete(), 1000);
    }
  };

  useEffect(() => {
    if ((currentPick >= draftOrder.length || tryoutCandidates.length === 0) && draftOrder.length > 0 && !draftComplete) {
      finalizeDraft(false);
    }
  }, [currentPick, draftOrder.length, draftComplete, tryoutCandidates.length, teamRosters]);

  const handleSort = (key) => {
    if (sortKey === key) {
      setSortDir(sortDir === 'desc' ? 'asc' : 'desc');
    } else {
      setSortKey(key);
      setSortDir(key === 'rank' ? 'asc' : 'desc'); // 「うちで何番手か」は1番手から
    }
  };



  const currentTeam = currentPick < draftOrder.length ? draftOrder[currentPick].team : null;
  const isUserTurn = currentTeam === 'ユーザー' && !userDone;
  // 内部キー 'ユーザー' を画面に出さない（自分のチーム名で表示する）
  const teamLabel = (t) => {
    if (t !== 'ユーザー') return t;
    const names = Array.isArray(allTeams) ? allTeams : Object.keys(allTeams || {});
    return names[0] || 'あなたのチーム';
  };

  const showPickBar = isUserTurn && !!pendingPick && tryoutCandidates.some(c => c.id === pendingPick.id);
  const endShortage = isUserTurn ? getUserShortage() : [];
  const endBlocked = endShortage.length > 0 && tryoutCandidates.length > 0;
  const composition = userComposition();
  const filteredCandidates = sortCandidates(tryoutCandidates.filter(p => positionTab === 'all' || groupOf(p.position) === positionTab), sortKey, sortDir, composition.players);
  // 右の板に出す候補。まだ押していなければ、並びの先頭
  const lookPlayer = tryoutCandidates.find(p => p.id === look) || filteredCandidates[0];
  const pickedIds = new Set(userRoster.map(p => p.id));
  const teamNamesShown = [...new Set(draftOrder.map(o => teamLabel(o.team)))];
  const ownName = teamLabel('ユーザー');
  // 守備位置の組ごとの、いちばん良い候補（おすすめ）
  const bestOf = Object.fromEntries(ROSTER_GROUPS.map(({ key }) => [key,
    tryoutCandidates.filter(p => groupOf(p.position) === key).reduce((a, p) => (!a || overallOf(p) > overallOf(a) ? p : a), null)]));

  return (
    <div className="p-4">
      <FlashBand flash={flash} />
      <div className="fx-screen max-w-7xl mx-auto">
        <ScreenHeader title="トライアウト" sub="順番に1人ずつ指名して、選手をそろえます"
          tabs={<ScreenTabs label="トライアウトの切り替え" value={viewTab} onChange={setViewTab} items={[
            { id: 'draft', label: '指名' }, { id: 'roster', label: 'うちの戦力' }, { id: 'history', label: '指名の表' }, { id: 'details', label: '各球団' },
          ]} />} />

        {viewTab === 'draft' && <TutorialHint id="tryout-intro" title="選手を指名してチームを作る">
          自分の番になったら候補から1人ずつ指名します。<b className="text-cyan-200">投手・捕手・内野・外野をバランス良く</b>集めましょう（不足があれば警告が出ます）。若くて<b className="text-cyan-200">将来性（伸びしろ）</b>の高い選手を獲ると、育成で化ける可能性があります。候補を押すと、うちの選手と比べて何番手かが出ます。
        </TutorialHint>}

        <DataStage>
        {/* ⚠ 1280×720 で候補の表が画面の外から始まらないよう、上の枠は縦を詰める
            （以前は1人指名すると表の見出しが y=705 まで下がっていた）。途中で保存はピックの数字の右、
            取り消し・指名終了は「あなたの指名順です」の行に並べ、守備位置ごとの枠とおすすめは1つの板にまとめる */}
        <div className="tryout-now">
          <dl><dt>現在のピック</dt><dd><Roll value={currentPick + 1} /> / {draftOrder.length}</dd></dl>
          <dl><dt>獲得選手数</dt><dd><Roll value={userRoster.length} /> 人</dd></dl>
          {draftComplete ? (
            <div className="tryout-turn is-mine">
              <strong>ドラフト完了 - 各チームの選手がロスターに追加されました</strong>
            </div>
          ) : (
            <div key={isUserTurn ? 'mine' : 'other'} className={`tryout-turn${isUserTurn ? ' is-mine' : ''}`}>
              {isUserTurn ? <><strong>あなたの指名順です</strong><span>候補を押して選び、「指名する」で決めます</span></>
                : userDone ? <><strong>自チームの指名は終えました</strong><span>他球団の指名が終わるまでお待ちください</span></>
                  : currentTeam && <strong className="truncate" title={teamLabel(currentTeam)}>{teamLabel(currentTeam)} が選択中...</strong>}
            </div>
          )}
          {/* 初回は書き終えると自動で次へ進む。書き終えたところで保存したもの（緊急保存）を
              ロードしたときだけ、自動では進まないのでボタンを出す */}
          {draftComplete && (!isInitialTryout || resumed?.complete) && onComplete && (
            <button onClick={() => onComplete()} className="btn-primary px-5 py-2 font-semibold text-sm">トライアウト終了 →</button>
          )}
          {!draftComplete && !userDone && undoSnap && (
            <button onClick={undoLastPick} className="btn-secondary px-4 py-1.5 text-sm" title="ほかの球団がその後に指名した分も、やり直しになります">
              直前の指名（{undoSnap.player.name}）を取り消す
            </button>
          )}
          {!draftComplete && isUserTurn && (userRoster.length > 0 || !isInitialTryout) && (
            <>
              <button onClick={endUserPicks} disabled={endBlocked} className="btn-secondary px-5 py-1.5 font-semibold transition text-sm">指名終了</button>
              {/* 足りないあいだは押せない。理由は「編成不足」の帯と同じ言い方で横に出す */}
              {endBlocked && (
                <span className="text-xs text-yellow-300" data-testid="tryout-end-blocked">
                  {endShortage.join(' / ')}（そろうまで終えられません）
                </span>
              )}
            </>
          )}
          {/* 途中で保存。⚠ この画面ではサイドバー（セーブ＆ロード）を出さないので、ここが唯一の入口 */}
          {onSave && !draftComplete && (
            <div className="tryout-save" data-testid="tryout-save" title="ロードすると、この続きから指名できます">
              <span>途中で保存</span>
              {[0, 1, 2].map(i => {
                const info = saveSlots?.[i];
                return (
                  <button key={i} onClick={() => saveMidway(i)} disabled={saving} className={`btn-secondary${info ? ' is-used' : ''}`}
                    aria-label={`スロット${i + 1}に保存${info ? '' : '（空き）'}`}
                    title={info ? `スロット${i + 1}（${info.year}年目 ${info.date?.month}/${info.date?.day} の保存）を上書きします` : `スロット${i + 1}に保存します（空き）`}>
                    {i + 1}
                  </button>
                );
              })}
              {saving && <span>保存中…（そのあいだ指名は止まります）</span>}
              {!saving && saveNote && <span className={`font-bold ${saveNote.ok ? 'text-green-400' : 'text-red-400'}`}>{saveNote.text}</span>}
            </div>
          )}
        </div>

        {/* 現在の編成（現有＋指名）。⚠ 指名する前から出す（名簿が足りているか、まず分かるように） */}
        {viewTab === 'draft' && (
          <RosterBoard existing={composition.players.slice(0, composition.existing)} picked={userRoster} groupOf={groupOf}
            best={bestOf} pendingId={pendingPick?.id} canPick={isUserTurn} from={pickedFromRef}
            onPick={(player, el) => { setConfirmEnd(false); setLook(player.id); setPendingPick(player); keepAboveConfirmBar(el); }} />
        )}

        {viewTab === 'roster' && <SquadView players={composition.players} picked={pickedIds} />}
        {viewTab === 'history' && <DraftSheet history={draftHistory.map(h => ({ ...h, team: teamLabel(h.team) }))} teams={teamNamesShown} own={ownName} />}
        {viewTab === 'details' && <TeamsView rosters={Object.keys(teamRosters).map(t => ({ name: teamLabel(t), players: teamRosters[t] || [] }))} own={ownName} />}

        {viewTab === 'draft' && (
          <>
            <div className="cand-tabs" role="group" aria-label="候補の守備位置">
              {[{ key: 'all', label: '全選手' }, ...ROSTER_GROUPS].map(tab => (
                <button key={tab.key} type="button" aria-label={tab.label} aria-pressed={positionTab === tab.key} onClick={() => { setPositionTab(tab.key); setLook(null); if (tab.key !== 'all' && !SHARED_SORTS.includes(sortKey) && !abilityKeysOf(tab.key).includes(sortKey)) { setSortKey('overall'); setSortDir('desc'); } }}>
                  {tab.label}<b>{tab.key === 'all' ? tryoutCandidates.length : tryoutCandidates.filter(p => groupOf(p.position) === tab.key).length}</b>
                </button>
              ))}
            </div>
            <div className="cand-floor">
              <CandidateTable candidates={filteredCandidates} group={positionTab} squad={composition.players} pendingId={pendingPick?.id} lookId={lookPlayer?.id} canPick={isUserTurn}
                sortKey={sortKey} sortDir={sortDir} onSort={handleSort} onDetail={setDetailCandidate}
                onRow={(player, el) => { setLook(player.id); if (!isUserTurn) return; setConfirmEnd(false); setPendingPick(pendingPick?.id === player.id ? null : player); keepAboveConfirmBar(el); }} />
              {lookPlayer && <CandidateCard player={lookPlayer} squad={composition.players} picked={pickedIds} onDetail={setDetailCandidate} />}
            </div>
          </>
        )}

        {userRoster.length > 24 && draftComplete && (
          <div className="mt-6 bg-surface-2 border border-red-700 rounded-xl p-5">
            <div className="flex items-center gap-3">
              <div>
                <div className="text-red-300 font-bold mb-1">ロスター人数が24人を超えています</div>
                <div className="text-red-400 text-sm">編成の画面で{userRoster.length - 24}人を解雇してください</div>
              </div>
            </div>
          </div>
        )}
        </DataStage>
      </div>

      {/* 選んだ候補を決める帯（ConfirmBar）。画面の下に固定して、表をどこまでスクロールしていても押せる */}
      {showPickBar && (
        <ConfirmBar
          title={`${pendingPick.name} を指名しますか？`}
          detail={`${POSITION_NAMES[pendingPick.position] || pendingPick.position}・${pendingPick.age}歳・${affiliationOf(pendingPick)}`}
          confirmLabel="指名する"
          disabled={saving}
          onConfirm={() => handleSelectPlayer(pendingPick)}
          onCancel={() => setPendingPick(null)}
        >
          {/* 狭い幅は右の板が無いので、スカウトの言葉と詳細への入口をここに出す */}
          <div className="cand-peek">
            <p><ScoutTags comment={pendingPick.scoutComment} />{pendingPick.scoutComment?.text}</p>
            <button type="button" onClick={() => setDetailCandidate(pendingPick)}>くわしい能力</button>
          </div>
        </ConfirmBar>
      )}
      {isUserTurn && !draftComplete && confirmEnd && !showPickBar && !endBlocked && (
        <ConfirmBar
          title="自チームの指名をここで終えますか？"
          detail={`獲得${userRoster.length}人で終えます。ほかの球団の指名は最後まで続きます`}
          note="終えると取り消せません。このトライアウトでは、もう指名できません。"
          confirmLabel="指名を終える"
          confirmClass="btn-warn"
          disabled={saving}
          onConfirm={confirmEndUserPicks}
          onCancel={() => setConfirmEnd(false)}
        />
      )}

      {detailCandidate && (() => {
        const p = detailCandidate;
        const throwLabel = p.physical?.throws === 'left' ? '左投' : '右投';
        const batLabel = p.batting?.bats === 'left' ? '左打' : p.batting?.bats === 'switch' ? '両打' : '右打';
        const srcBadge = p._tryoutSource === 'club' ? { t: 'クラブ', c: 'bg-purple-700 text-purple-100' }
          : p._tryoutSource === 'university' ? { t: '大卒', c: 'bg-emerald-700 text-emerald-100' }
          : p._tryoutSource === 'highschool' ? { t: '高卒', c: 'bg-sky-700 text-sky-100' }
          : p.isReleasedCandidate ? { t: 'FA', c: 'bg-amber-700 text-amber-100' }
          : { t: '新人', c: 'bg-gray-600 text-gray-100' };
        const row = (label, value, opts = {}) => {
          const rank = getAbilityRank(value || 0, !!opts.vel, !!opts.sta);
          return (
            <div className="flex items-center justify-between px-2 py-0.5">
              <span className="text-gray-300 text-xs">{label}</span>
              <span className="flex items-center gap-1.5">
                <span className="text-gray-100 text-sm tabular-nums w-8 text-right">{value ?? '-'}</span>
                <span className={`text-xs font-bold w-4 text-center ${getRankColor(rank)}`}>{rank}</span>
              </span>
            </div>
          );
        };
        const arsenal = (p.pitching?.arsenal || []).filter(a => a.type !== 'straight');
        const fitness = Object.entries(p.positionFitness || {})
          .filter(([pos]) => pos !== 'pitcher')
          .sort((a, b) => b[1] - a[1]).slice(0, 6);
        const gp = p.growthPotential || 1.0;
        const gpColor = gp >= 1.3 ? 'text-pink-400' : gp >= 1.2 ? 'text-red-400' : gp >= 1.1 ? 'text-orange-400' : gp >= 1.0 ? 'text-yellow-400' : gp >= 0.9 ? 'text-green-400' : 'text-blue-400';
        const career = p.careerHistory || [];
        return (
          <div className="fx-modal fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setDetailCandidate(null)}>
            <div className="paper paper-soft solo-window bg-surface-2 rounded-xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-4" onClick={e => e.stopPropagation()}>
              <div className="flex items-center gap-2 flex-wrap mb-3">
                <span className="text-white font-bold text-lg">{p.name}</span>
                <span className={`text-xs font-bold rounded px-1.5 py-0.5 ${srcBadge.c}`}>{srcBadge.t}</span>
                <span className="text-sm text-gray-300">{POSITION_NAMES[p.position] || p.position} / {p.age}歳 / {throwLabel}{batLabel}</span>
                <button onClick={() => setDetailCandidate(null)} className="ml-auto text-gray-300 hover:text-white text-lg">✕</button>
              </div>

              <div className="text-xs text-gray-300 mb-3">
                <div>
                  <span className="text-gray-300">所属: </span><span className="text-white font-bold">{affiliationOf(p)}</span>
                  {career.filter(c => c.type !== 'achievement').length > 0 && (
                    <>
                      <span className="ml-3 text-gray-300">経歴: </span>
                      {career.filter(c => c.type !== 'achievement').map((c, i) => (
                        <span key={i} className="text-gray-200">{i > 0 ? ' → ' : ''}{c.label}</span>
                      ))}
                    </>
                  )}
                </div>
                {career.some(c => c.type === 'achievement') && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {career.filter(c => c.type === 'achievement').map((c, i) => (
                      <span key={i} className={`rounded px-1.5 py-0.5 ${c.result === '優勝' ? 'bg-yellow-900/50 text-yellow-200 border border-yellow-700/50' : 'bg-surface-2 text-gray-300 border border-gray-600/50'}`}>
                        {c.grade ? `${c.grade}年時 ` : ''}{c.team ? `${c.team} ` : ''}{c.tournament}{c.result}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                <div className="bg-gray-900/50 rounded p-2">
                  <div className="text-xs text-blue-300 font-bold mb-1 border-b border-gray-700 pb-1">打撃・走塁・守備</div>
                  {row('ミート', p.batting?.meet)}
                  {row('パワー', p.batting?.power)}
                  {row('選球眼', p.batting?.eye)}
                  {row('走力', p.physical?.speed)}
                  {row('肩力', p.physical?.arm)}
                  {row('守備', p.fielding?.defense)}
                  {row('盗塁', p.batting?.steal)}
                  {p.position === 'catcher' && row('リード', p.catching?.lead)}
                </div>
                <div className="bg-gray-900/50 rounded p-2">
                  <div className="text-xs text-red-300 font-bold mb-1 border-b border-gray-700 pb-1">投球</div>
                  {row('球速', p.pitching?.velocity, { vel: true })}
                  {row('制球', p.pitching?.control)}
                  {row('スタミナ', p.pitching?.stamina, { sta: true })}
                  {row('回転', p.pitching?.spinRate)}
                  <div className="mt-1 pt-1 border-t border-gray-700/60">
                    <div className="text-xs text-gray-300 mb-0.5">変化球</div>
                    <div className="flex flex-wrap gap-1">
                      {arsenal.length === 0 ? <span className="text-gray-400 text-xs">なし</span>
                        : arsenal.map((a, i) => {
                          const rank = getAbilityRank(a.level || 0);
                          return <span key={i} className={`text-xs ${getRankColor(rank)}`}>{getPitchTypeName(a.type)}{rank}</span>;
                        })}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-4 text-xs mb-3 px-1">
                <span className="text-gray-300">成長力: <span className={`font-bold ${gpColor}`}>{gp.toFixed(2)}</span></span>
                <span className="text-gray-300">知名度: <span className="text-gray-100 font-bold">{p.fame || 0}</span></span>
                {p.isTwoWay && <span className="text-teal-300 font-bold">二刀流</span>}
              </div>

              {fitness.length > 0 && (
                <div className="mb-3">
                  <div className="text-xs text-gray-300 mb-1">守備適性</div>
                  <div className="flex flex-wrap gap-1.5">
                    {fitness.map(([pos, val]) => (
                      <span key={pos} className={`text-xs px-1.5 py-0.5 rounded bg-gray-900/60 ${getRankColor(getAbilityRank(val))}`}>
                        {POSITION_NAMES[pos] || pos} {val}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {(() => {
                const comment = p.scoutComment || generateScoutComment(p);
                const sc = typeof comment === 'string' ? { text: comment } : comment;
                return (
                  <div className="bg-gray-900/50 rounded p-2 text-xs">
                    <div className="text-gray-300 mb-0.5">スカウト所見</div>
                    <span className="text-gray-200">{sc.text}</span>
                    {sc.talentHint && <span className="ml-1 text-emerald-400">{sc.talentHint}</span>}
                    {sc.potentialHint && <span className="ml-1 text-orange-400 font-bold">{sc.potentialHint}</span>}
                  </div>
                );
              })()}
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export default TryoutScreen;
