import ClubFlag from './names/ClubFlag.jsx';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { FlashBand } from './motion/FlashBand.jsx';
import './motion/motion.css';
import DataStage from './motion/DataStage.jsx';
import DraftTelop from './motion/DraftTelop.jsx';
import { draftWords } from '../season/draftCall.js';
import ShareButton from './ShareButton.jsx';
import { draftShareText } from '../season/shareText.js';
import { NextBar, Tally } from './motion/YearBoard.jsx';
import { ScreenHeader, ScreenShell } from './GameUIComponents.jsx';
import { useEscapeToClose } from './useEscapeToClose.js';
import { npbRow } from '../season/npbTeams.js';
import { POSITION_NAMES, getAbilityColor, getPitchTypeName, FORM_SHORT } from '../utils/constants.js';

const NPB_TEAMS_INFO = [
  npbRow({ color: '#FF6600', textColor: '#000', league: 'ce', flag: 'giants' }),
  npbRow({ color: '#FFD700', textColor: '#000', league: 'ce', flag: 'tigers' }),
  npbRow({ color: '#003DA5', textColor: '#fff', league: 'ce', flag: 'baystars' }),
  npbRow({ color: '#CC0000', textColor: '#fff', league: 'ce', flag: 'carp' }),
  npbRow({ color: '#003DA5', textColor: '#fff', league: 'ce', flag: 'dragons' }),
  npbRow({ color: '#006633', textColor: '#fff', league: 'ce', flag: 'swallows' }),
  npbRow({ color: '#002D62', textColor: '#fff', league: 'pa', flag: 'buffaloes' }),
  npbRow({ color: '#DAA520', textColor: '#000', league: 'pa', flag: 'hawks' }),
  npbRow({ color: '#003366', textColor: '#fff', league: 'pa', flag: 'lions' }),
  npbRow({ color: '#8B0000', textColor: '#fff', league: 'pa', flag: 'eagles' }),
  npbRow({ color: '#808080', textColor: '#fff', league: 'pa', flag: 'marines' }),
  npbRow({ color: '#004080', textColor: '#fff', league: 'pa', flag: 'fighters' }),
];

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const buildGridOrder = (npbStandings) => {
  if (npbStandings && npbStandings.length === 12) {
    // npbStandings = [セ1位, パ1位, セ2位, パ2位, ..., セ6位, パ6位] (or パ先)
    // グリッド配置（そのまま4列×3行）:
    // セ1位  パ1位  セ2位  パ2位
    // セ3位  パ3位  セ4位  パ4位
    // セ5位  パ5位  セ6位  パ6位
    return npbStandings.map(name =>
      NPB_TEAMS_INFO.find(t => t.name === name) || NPB_TEAMS_INFO[0]
    );
  }
  const ce = shuffle(NPB_TEAMS_INFO.filter(t => t.league === 'ce'));
  const pa = shuffle(NPB_TEAMS_INFO.filter(t => t.league === 'pa'));
  const [left, right] = Math.random() < 0.5 ? [ce, pa] : [pa, ce];
  const grid = [];
  for (let row = 0; row < 3; row++) {
    grid.push(left[row], right[row], left[row + 3], right[row + 3]);
  }
  return grid;
};

const KNOWN_ROUND_ORDER = ['ドラフト1位', 'ドラフト2位', 'ドラフト3位', 'ドラフト4位', 'ドラフト5位', 'ドラフト6位', 'ドラフト7位', 'ドラフト8位', 'ドラフト9位', 'ドラフト10位'];
const sortRoundLabel = (label) => {
  const idx = KNOWN_ROUND_ORDER.indexOf(label);
  if (idx >= 0) return idx;
  const regularMatch = label.match(/ドラフト(\d+)位/);
  if (regularMatch) return parseInt(regularMatch[1]) - 1;
  if (label.startsWith('育成')) return 100 + parseInt(label.match(/\d+/)?.[0] || '0');
  return 999;
};

const DRAFT_POSITION_NAMES = {
  pitcher: '投手', catcher: '捕手',
  first: '内野手', second: '内野手', third: '内野手', short: '内野手',
  left: '外野手', center: '外野手', right: '外野手', dh: 'DH',
};

// 競合した選手ごとの札の地の色（中継と同じ桃・水色…。濃紺の字が読める明るさ。琥珀は自分の選手の色なので使わない）
const COLLISION_COLORS = ['#ff9ebd', '#86d6f5', '#a9e08a', '#cdb4f6', '#f3ec86'];
const hitColor = (idx) => (idx === undefined ? null : COLLISION_COLORS[idx % COLLISION_COLORS.length]);

const getTeamInfo = (name) => NPB_TEAMS_INFO.find(t => t.name === name) || { short: name, color: '#666', textColor: '#fff' };
// 球団の色（見た目は year.css の --c / --ct）。白い字が読めない明るさの灰色だけ濃くする
const toneOf = (name) => { const t = getTeamInfo(name); return { '--c': t.color === '#808080' ? '#5f6368' : t.color, '--ct': t.textColor }; };

const TeamFlag = ({ teamName, size = 20 }) => {
  const info = NPB_TEAMS_INFO.find(t => t.name === teamName);
  if (!info?.flag) return null;
  return (
    <ClubFlag
      team={info}
      className="inline-block shrink-0"
      style={{ height: size, width: size * 1.5, objectFit: 'contain' }}
    />
  );
};

const getLotteryMissHistory = (firstRoundData) => {
  if (!firstRoundData?.phases) return {};
  const history = {};
  firstRoundData.phases.forEach((phase, pIdx) => {
    phase.lotteryResults.forEach(lr => {
      lr.competitors.forEach(team => {
        if (team !== lr.winner) {
          if (!history[team]) history[team] = [];
          history[team].push({ playerName: lr.playerName, phaseIdx: pIdx });
        }
      });
    });
  });
  return history;
};

/** 会議の球団の札。`cover`: 発表まで旗で隠す、`open`: 旗が退いて中身が見える */
const DraftCard = ({ team, rank, cover, open, className = '', style, children }) => (
  <div className={`draft-card ${open ? 'is-open' : ''} ${className}`} style={{ ...toneOf(team.name), ...style }}>
    <header><ClubFlag team={team} /><span>{team.short}</span>{rank && <small>{rank}</small>}</header>
    <div>{children}</div>
    {cover && <><div className="draft-wipe" /><div className="draft-cover"><ClubFlag team={team} alt={open ? '' : `${team.short}（未発表）`} /></div></>}
  </div>
);
const PickedPlayer = ({ name, position, teamName }) => (
  <>
    <b className="draft-name">{name}</b>
    <p>{DRAFT_POSITION_NAMES[position] || position}・{teamName}</p>
  </>
);

const DraftConferenceScreen = ({ draftedPlayers, firstRoundData, npbStandings, userTeamName, onComplete }) => {
  const [currentRoundIdx, setCurrentRoundIdx] = useState(0);
  const [gridOrder] = useState(() => buildGridOrder(npbStandings));
  const timerRef = useRef(null);

  const [waiverRevealed, setWaiverRevealed] = useState(new Set());
  const [roundComplete, setRoundComplete] = useState(false);
  const [isRevealing, setIsRevealing] = useState(false);
  const waiverRevRef = useRef(waiverRevealed);
  waiverRevRef.current = waiverRevealed;

  // テロップで読み上げている球団の名前（'all' は一斉発表、null はまだ）
  const [calling, setCalling] = useState(null);

  const [phaseIdx, setPhaseIdx] = useState(0);
  const [phaseState, setPhaseState] = useState('revealing');
  const [settled, setSettled] = useState({});
  const [phaseRevealed, setPhaseRevealed] = useState(new Set());
  const phaseRevRef = useRef(phaseRevealed);
  phaseRevRef.current = phaseRevealed;

  const { roundData, activeRounds } = useMemo(() => {
    const data = {};
    const rounds = [];
    const seen = new Set();
    draftedPlayers.forEach(p => {
      if (!seen.has(p.draftRound)) {
        seen.add(p.draftRound);
        rounds.push(p.draftRound);
      }
      if (!data[p.draftRound]) {
        const teamMap = {};
        NPB_TEAMS_INFO.forEach(t => { teamMap[t.name] = []; });
        data[p.draftRound] = teamMap;
      }
      if (data[p.draftRound][p.npbTeam]) {
        data[p.draftRound][p.npbTeam].push(p);
      }
    });
    const orderMap = {};
    KNOWN_ROUND_ORDER.forEach((r, i) => { orderMap[r] = i; });
    rounds.sort((a, b) => sortRoundLabel(a) - sortRoundLabel(b));
    return { roundData: data, activeRounds: rounds };
  }, [draftedPlayers]);

  const currentRound = activeRounds[currentRoundIdx];
  const currentTeamMap = currentRound ? roundData[currentRound] : null;
  const isFirstRound = currentRound === 'ドラフト1位' && firstRoundData?.phases?.length > 0;
  const isIkuRound = currentRound?.startsWith('育成');

  const rankLabels = useMemo(() => {
    if (!npbStandings || npbStandings.length !== 12) return {};
    const labels = {};
    for (let i = 0; i < 12; i++) {
      const rank = Math.floor(i / 2) + 1;
      const info = NPB_TEAMS_INFO.find(t => t.name === npbStandings[i]);
      const league = info?.league === 'ce' ? 'セ' : 'パ';
      labels[npbStandings[i]] = `${league}${rank}位`;
    }
    return labels;
  }, [npbStandings]);

  const currentPhase = isFirstRound ? (firstRoundData.phases[phaseIdx] || null) : null;
  const hasLottery = currentPhase?.lotteryResults?.length > 0;

  const phaseRevealOrder = useMemo(() => {
    if (!currentPhase) return [];
    const pos = {};
    gridOrder.forEach((t, i) => { pos[t.name] = i; });
    return currentPhase.picks.map(p => p.npbTeam).sort((a, b) => (pos[a] ?? 99) - (pos[b] ?? 99));
  }, [currentPhase, gridOrder]);

  // 各チームが最初に選択終了になるラウンドindex（本指名ラウンドのみ）
  const firstSelectionComplete = useMemo(() => {
    const result = {};
    NPB_TEAMS_INFO.forEach(t => {
      for (let i = 0; i < activeRounds.length; i++) {
        const rd = activeRounds[i];
        if (rd.startsWith('育成')) continue;
        const picks = roundData[rd]?.[t.name] || [];
        if (picks.length === 0) { result[t.name] = i; break; }
      }
    });
    return result;
  }, [roundData, activeRounds]);

  // 各チームが育成ラウンドで最初に選択終了になるラウンドindex
  const firstIkuSelectionComplete = useMemo(() => {
    const result = {};
    NPB_TEAMS_INFO.forEach(t => {
      for (let i = 0; i < activeRounds.length; i++) {
        const rd = activeRounds[i];
        if (!rd.startsWith('育成')) continue;
        const picks = roundData[rd]?.[t.name] || [];
        if (picks.length === 0) { result[t.name] = i; break; }
      }
    });
    return result;
  }, [roundData, activeRounds]);

  // ウェーバー（下位から）の巡か。本指名は2位から1巡ごとに逆になり、育成は1巡目がウェーバー（育成の中で数え直す）
  const isWaiverRound = useMemo(() => {
    const n = parseInt(currentRound?.match(/\d+/)?.[0] || '1');
    return isIkuRound ? n % 2 === 1 : n >= 2 && n % 2 === 0;
  }, [currentRound, isIkuRound]);

  const waiverRevealOrder = useMemo(() => {
    if (!currentTeamMap || isFirstRound) return [];
    const isIku = currentRound?.startsWith('育成');
    const roundPicks = new Set(draftedPlayers.filter(p => p.draftRound === currentRound).map(p => p.npbTeam));
    const filtered = gridOrder.filter(t => {
      if (roundPicks.has(t.name)) return true;
      // 初回選択終了のみフラッグ開示に含める（2回目以降は即表示）
      // 育成ラウンドは育成内での初回を別途追跡
      const sc = isIku ? firstIkuSelectionComplete[t.name] : firstSelectionComplete[t.name];
      return sc === currentRoundIdx;
    });
    // ウェーバー（下位から）か逆ウェーバー（上位から）かで発表順を変える
    const ordered = isWaiverRound ? [...filtered].reverse() : filtered;
    return ordered.map(t => t.name);
  }, [currentTeamMap, isFirstRound, draftedPlayers, currentRound, gridOrder, firstSelectionComplete, firstIkuSelectionComplete, currentRoundIdx, isWaiverRound]);

  const collisionColors = useMemo(() => {
    if (!currentPhase) return {};
    const colors = {};
    let idx = 0;
    const seen = {};
    const pos = {};
    gridOrder.forEach((t, i) => { pos[t.name] = i; });
    const sorted = [...currentPhase.picks].sort((a, b) => (pos[a.npbTeam] ?? 99) - (pos[b.npbTeam] ?? 99));
    for (const pick of sorted) {
      if (!phaseRevealed.has(pick.npbTeam)) continue;
      if (seen[pick.playerId]) {
        if (colors[pick.playerId] === undefined) colors[pick.playerId] = idx++;
      } else {
        seen[pick.playerId] = true;
      }
    }
    return colors;
  }, [currentPhase, phaseRevealed, gridOrder]);

  useEffect(() => {
    if (!isFirstRound || phaseState !== 'revealing') return;
    if (phaseRevealOrder.length === 0) return;
    if (!phaseRevealOrder.every(n => phaseRevealed.has(n))) return;
    // 最後の1球団を読み上げ終わってから、競合の板に替える（一斉発表はすぐ）
    if (!hasLottery || calling === 'all') { setPhaseState(hasLottery ? 'allRevealed' : 'noLotteryDone'); return; }
    const timer = setTimeout(() => setPhaseState('allRevealed'), 1700);
    return () => clearTimeout(timer);
  }, [isFirstRound, phaseState, phaseRevealed, phaseRevealOrder, hasLottery, calling]);

  useEffect(() => {
    if (isFirstRound || roundComplete) return;
    if (waiverRevealOrder.length === 0 || waiverRevealOrder.every(n => waiverRevealed.has(n))) {
      setRoundComplete(true);
    }
  }, [isFirstRound, waiverRevealOrder, waiverRevealed, roundComplete]);

  const revealNext = useCallback(() => {
    if (isFirstRound) {
      const unrevealed = phaseRevealOrder.filter(n => !phaseRevRef.current.has(n));
      if (unrevealed.length === 0) return;
      setIsRevealing(true);
      setCalling(unrevealed[0]);
      timerRef.current = setTimeout(() => {
        setPhaseRevealed(prev => new Set([...prev, unrevealed[0]]));
        setIsRevealing(false);
      }, 500);
    } else {
      const unrevealed = waiverRevealOrder.filter(n => !waiverRevRef.current.has(n));
      if (unrevealed.length === 0) return;
      setIsRevealing(true);
      setCalling(unrevealed[0]);
      timerRef.current = setTimeout(() => {
        setWaiverRevealed(prev => new Set([...prev, unrevealed[0]]));
        setIsRevealing(false);
      }, 500);
    }
  }, [isFirstRound, phaseRevealOrder, waiverRevealOrder]);

  const revealAll = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setCalling('all');
    if (isFirstRound) {
      setPhaseRevealed(new Set(phaseRevealOrder));
    } else {
      setWaiverRevealed(new Set(waiverRevealOrder));
      setRoundComplete(true);
    }
    setIsRevealing(false);
  }, [isFirstRound, phaseRevealOrder, waiverRevealOrder]);

  const settleAndAdvance = useCallback((winnersOnly) => {
    const newSettled = { ...settled };
    if (winnersOnly && hasLottery) {
      const losers = new Set();
      currentPhase.lotteryResults.forEach(lr => {
        lr.competitors.filter(t => t !== lr.winner).forEach(t => losers.add(t));
      });
      currentPhase.picks.forEach(p => {
        if (!losers.has(p.npbTeam)) newSettled[p.npbTeam] = p;
      });
    } else {
      currentPhase.picks.forEach(p => { newSettled[p.npbTeam] = p; });
    }
    setSettled(newSettled);
    if (phaseIdx < firstRoundData.phases.length - 1) {
      setPhaseIdx(prev => prev + 1);
      setCalling(null);
      setPhaseState('revealing');
      setPhaseRevealed(new Set());
    } else {
      setPhaseState('roundDone');
    }
  }, [settled, currentPhase, hasLottery, phaseIdx, firstRoundData]);

  const nextRound = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (currentRoundIdx < activeRounds.length - 1) {
      setCurrentRoundIdx(prev => prev + 1);
      setCalling(null);
      setWaiverRevealed(new Set());
      setRoundComplete(false);
      setIsRevealing(false);
      setPhaseIdx(0);
      setPhaseState('revealing');
      setSettled({});
      setPhaseRevealed(new Set());
    } else {
      onComplete();
    }
  }, [currentRoundIdx, activeRounds.length, onComplete]);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  // 自分の選手の指名が開いたら、帯で知らせる（一斉発表で何人も開いたら1本にまとめる）
  const [flash, setFlash] = useState(null);
  const shownRef = useRef(new Set());
  useEffect(() => {
    const open = isFirstRound
      ? (currentPhase?.picks || []).filter(p => phaseRevealed.has(p.npbTeam))
      : [...waiverRevealed].flatMap(t => currentTeamMap?.[t] || []);
    const fresh = open.filter(p => p.teamName === userTeamName
      && !shownRef.current.has(`${currentRound}:${phaseIdx}:${p.npbTeam}:${p.name}`));
    if (fresh.length === 0) return;
    fresh.forEach(p => shownRef.current.add(`${currentRound}:${phaseIdx}:${p.npbTeam}:${p.name}`));
    setFlash(prev => ({
      key: (prev?.key ?? 0) + 1, big: true, hold: 2200,
      text: [...new Set(fresh.map(p => p.name))].join('・'),
      sub: `${[...new Set(fresh.map(p => getTeamInfo(p.npbTeam).short))].join('・')}が${currentRound.replace('ドラフト', '')}指名！`,
    }));
  }, [phaseRevealed, waiverRevealed, currentPhase, currentTeamMap, currentRound, phaseIdx, isFirstRound, userTeamName]);

  if (!currentRound || !currentTeamMap) { onComplete(); return null; }

  const renderFirstRoundCard = (team) => {
    const rank = rankLabels[team.name];
    const settledPick = settled[team.name];
    const pick = settledPick || currentPhase?.picks?.find(p => p.npbTeam === team.name);
    if (!pick) return <DraftCard key={team.name} team={team} rank={rank}><p className="draft-none">—</p></DraftCard>;
    if (settledPick) {
      return <DraftCard key={team.name} team={team} rank={rank} className={pick.teamName === userTeamName ? 'is-own' : ''}><PickedPlayer {...pick} /></DraftCard>;
    }
    const open = phaseRevealed.has(team.name);
    const hit = hitColor(collisionColors[pick.playerId]);
    const drawn = phaseState === 'lotteryShown';
    const isLoser = hasLottery && currentPhase.lotteryResults.some(r => r.competitors.includes(team.name) && r.winner !== team.name);
    const isWinner = hasLottery && currentPhase.lotteryResults.some(r => r.winner === team.name);
    const lost = drawn && isLoser;
    return (
      <DraftCard key={`${team.name}-${phaseIdx}`} team={team} rank={rank} cover open={open} style={hit ? { '--hit': hit } : undefined}
        className={`${lost ? 'is-lost' : open && pick.teamName === userTeamName ? 'is-own' : ''} ${open && hit && (!drawn || isWinner) ? 'is-hit' : ''}`}>
        <div className={drawn && (isLoser || isWinner) ? 'lot-suspense' : undefined}>
          {lost ? <p className="draft-none">抽選外れ</p> : (
            <>
              <PickedPlayer {...pick} />
              {!drawn && hit && <em>競合</em>}
              {drawn && isWinner && <em>抽選当選</em>}
            </>
          )}
        </div>
      </DraftCard>
    );
  };

  const renderWaiverCard = (team) => {
    const picks = currentTeamMap[team.name] || [];
    const hasPick = picks.length > 0;
    // 初回選択終了はフラッグ開示、2回目以降は即表示（育成ラウンドは育成内での初回を追跡）
    const sc = isIkuRound ? firstIkuSelectionComplete[team.name] : firstSelectionComplete[team.name];
    const cover = hasPick || sc === currentRoundIdx;
    const open = waiverRevealed.has(team.name);
    return (
      <DraftCard key={`${team.name}-${currentRoundIdx}`} team={team} rank={rankLabels[team.name]} cover={cover} open={open}
        className={open && picks.some(p => p.teamName === userTeamName) ? 'is-own' : ''}>
        {hasPick ? picks.map((entry, pi) => <PickedPlayer key={pi} {...entry} />) : <p className="draft-none">選択終了</p>}
      </DraftCard>
    );
  };

  const skipButton = <button onClick={onComplete} className="is-skip">スキップ</button>;
  const nextRoundButton = (
    <button onClick={nextRound} className="is-main">
      {currentRoundIdx < activeRounds.length - 1 ? `次のラウンドへ → ${activeRounds[currentRoundIdx + 1]}` : '結果一覧へ →'}
    </button>
  );
  const revealButtons = (order, shown) => (
    <>
      <button onClick={revealNext} disabled={isRevealing || order.every(n => shown.has(n))} className="is-main">次の指名を発表</button>
      <button onClick={revealAll}>一斉発表</button>
    </>
  );
  const renderButtons = () => {
    if (!isFirstRound) return roundComplete ? nextRoundButton : revealButtons(waiverRevealOrder, waiverRevealed);
    if (phaseState === 'revealing') return revealButtons(phaseRevealOrder, phaseRevealed);
    if (phaseState === 'allRevealed') return <button onClick={() => setPhaseState('lotteryShown')} className="is-main">抽選を行う</button>;
    if (phaseState === 'lotteryShown') {
      const loserCount = currentPhase.lotteryResults.reduce((sum, lr) => sum + lr.competitors.length - 1, 0);
      const hasMore = phaseIdx < firstRoundData.phases.length - 1;
      return <button onClick={() => settleAndAdvance(true)} className="is-main">{hasMore ? `外れ${loserCount}チーム 再指名へ` : '1巡目確定'}</button>;
    }
    if (phaseState === 'noLotteryDone') return <button onClick={() => settleAndAdvance(false)} className="is-main">確定</button>;
    return nextRoundButton;
  };

  const renderLotteryPanel = () => {
    if (!isFirstRound || !hasLottery || !['allRevealed', 'lotteryShown'].includes(phaseState)) return null;
    const drawn = phaseState === 'lotteryShown';
    return (
      <div className="lot-panel">
        <h2>{drawn ? '抽選結果' : '競合指名'}</h2>
        <ul>
          {currentPhase.lotteryResults.map((lr, idx) => (
            <li key={`${drawn}-${idx}`} style={{ '--row': idx, '--n': lr.competitors.length, '--hit': hitColor(collisionColors[lr.playerId]) }} className={drawn ? undefined : 'lot-entry'}>
              <b>{lr.playerName}</b>
              {/* 競合した球団の札が順に光り、当たった球団だけが残る（motion.css の .lot-*） */}
              {lr.competitors.map((t, i) => (
                <span key={t} aria-hidden={drawn || undefined} style={{ '--i': i, ...toneOf(t) }}
                  className={`lot-tag${drawn ? ` lot-chip${t === lr.winner ? ' is-hit' : ''}` : ''}`}>{getTeamInfo(t).short}</span>
              ))}
              {drawn
                ? <><span aria-hidden="true">→</span><span className="lot-winner lot-tag" style={toneOf(lr.winner)}>{getTeamInfo(lr.winner).short} 当選</span></>
                : <small>{lr.competitors.length}球団競合</small>}
            </li>
          ))}
        </ul>
      </div>
    );
  };

  // テロップ: 上段の司会の言葉はいつも出す。下段は、競合の板（renderLotteryPanel）が出ている間はそちらに譲る
  const renderTelop = () => {
    const lottery = isFirstRound && hasLottery && ['allRevealed', 'lotteryShown'].includes(phaseState);
    const again = isFirstRound && phaseIdx > 0;
    const ended = isFirstRound && phaseState === 'roundDone';
    const club = calling && calling !== 'all' && !lottery && !ended ? getTeamInfo(calling) : null;
    const pick = club && (isFirstRound ? currentPhase?.picks.find(p => p.npbTeam === calling) : currentTeamMap[calling]?.[0]);
    const order = isFirstRound ? phaseRevealOrder : waiverRevealOrder;
    const done = isFirstRound ? 0 : order.filter(t => !currentTeamMap[t]?.length).length; // この巡で選択終了した球団
    const count = order.length - done;
    const toIku = isIkuRound && currentRoundIdx > 0 && !activeRounds[currentRoundIdx - 1].startsWith('育成');
    const shownPick = pick ? { name: pick.name, position: DRAFT_POSITION_NAMES[pick.position] || pick.position, teamName: pick.teamName } : null;
    const open = (isFirstRound ? phaseRevealed : waiverRevealed).has(calling);
    const drawn = lottery && phaseState === 'lotteryShown';
    const scene = ended ? 'end' : drawn ? 'drawn' : lottery ? 'clash' : club ? 'call' : calling === 'all' ? 'all' : 'start';
    const words = draftWords(scene, currentRound, {
      again, losers: count, count, done, toIku, club: club?.short, open, pick: shownPick,
      lots: lottery ? currentPhase.lotteryResults.map(lr => ({ name: lr.playerName, teams: lr.competitors.length, club: getTeamInfo(lr.winner).short })) : [],
    });
    return (
      <DraftTelop words={words} wordsKey={`${currentRound}-${phaseIdx}-${scene}-${club?.name || ''}`} wait={drawn ? 1.3 : 0} line={!lottery && !ended}
        again={again && !ended} club={club} tone={club ? toneOf(calling) : undefined} pick={shownPick} open={open} title={toIku ? '育成選手の選択' : undefined}
        all={scene === 'all' ? [count > 0 && `${count}球団が指名`, done > 0 && `${done}球団が選択終了`].filter(Boolean).join('・') : undefined} />
    );
  };

  const statusText = () => {
    if (isFirstRound) {
      const phaseLabel = phaseIdx === 0 ? '' : `外れ${'外れ'.repeat(phaseIdx - 1)}1位 — `;
      if (phaseState === 'revealing') {
        const count = phaseRevealOrder.filter(n => phaseRevealed.has(n)).length;
        return `${phaseLabel}${count} / ${phaseRevealOrder.length} 球団発表済み`;
      }
      if (phaseState === 'allRevealed') return `${phaseLabel}競合あり — 抽選待ち`;
      if (phaseState === 'lotteryShown') return `${phaseLabel}抽選結果`;
      if (phaseState === 'noLotteryDone') return `${phaseLabel}全チーム確定`;
      return '1巡目確定';
    }
    return `${waiverRevealed.size} / ${waiverRevealOrder.length} 球団発表済み`;
  };

  return (
    <div className="draft-hall p-4">
      <FlashBand flash={flash} />
      <ScreenHeader title="プロ野球ドラフト会議" />
      <div className="draft-bar">
        <span key={`${currentRoundIdx}-${phaseIdx}`} className={`draft-round${isIkuRound ? ' is-iku' : ''}`}>
          {currentRound}{isFirstRound && phaseIdx > 0 && `（外れ${'外れ'.repeat(phaseIdx - 1)}1位）`}
        </span>
        <div className="draft-note">
          <b>{statusText()}</b>
          {currentRoundIdx + 1} / {activeRounds.length} ラウンド{isFirstRound ? '（入札制）' : isWaiverRound ? '（ウェーバー制・下位の球団から）' : '（逆ウェーバー制・上位の球団から）'}
          <div className="draft-steps" aria-hidden="true">
            {activeRounds.map((r, i) => <i key={r} className={i < currentRoundIdx ? 'is-done' : i === currentRoundIdx ? 'is-now' : undefined} />)}
          </div>
        </div>
        <div className="draft-go">{renderButtons()}{skipButton}</div>
      </div>
      {renderTelop()}
      {renderLotteryPanel()}
      <div className="draft-grid">
        {gridOrder.map(team => isFirstRound ? renderFirstRoundCard(team) : renderWaiverCard(team))}
      </div>
    </div>
  );
};

const FORM_NAMES = FORM_SHORT;
const FULL_POS_NAMES = { pitcher: '投手', catcher: '捕手', first: '一塁手', second: '二塁手', third: '三塁手', short: '遊撃手', left: '左翼手', center: '中堅手', right: '右翼手' };

const TRAIT_NAMES = {
  speedster: '俊足', slugger: '強打者', defender: '守備職人', contactHitter: '巧打者',
  eyeMaster: '選球眼', baserunner: '走塁巧者', armStrong: '強肩', speedContact: '俊足巧打',
  powerArm: '強肩強打', fireballer: '速球派', controlPitcher: '制球派', ironman: '鉄腕',
  breakingBall: '変化球', sinkerballer: 'シンカーボーラー', strikeoutArtist: '奪三振',
};

const StatBar = ({ label, value, suffix, maxVal }) => {
  const max = maxVal || 100;
  const pct = Math.min(100, (value / max) * 100);
  return (
    <div className="flex items-center gap-2">
      <span className="text-gray-500 text-xs w-16 shrink-0 text-right">{label}</span>
      <div className="flex-1 h-3 bg-gray-100 rounded-full overflow-hidden">
        <div className="stat-grow h-full rounded-full transition-all" style={{
          width: `${pct}%`,
          backgroundColor: value >= 80 ? '#ef4444' : value >= 60 ? '#f59e0b' : value >= 40 ? '#3b82f6' : '#9ca3af'
        }} />
      </div>
      <span className={`text-xs font-bold w-10 text-right ${getAbilityColor(maxVal === 170 ? value / 1.7 : value)}`}>
        {value}{suffix || ''}
      </span>
    </div>
  );
};

const DraftPlayerDetail = ({ player }) => {
  if (!player) return null;
  const p = player;
  const isPitcher = p.position === 'pitcher';
  const bats = p.batting?.bats === 'left' ? '左' : p.batting?.bats === 'switch' ? '両' : '右';
  const throws = p.physical?.throws === 'left' ? '左' : '右';
  const build = p.physical?.build === 'large' ? '大柄' : p.physical?.build === 'small' ? '小柄' : '中肉';
  const traits = p.traits || [];

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap text-xs text-gray-600">
        <span className="font-semibold text-gray-800">{FULL_POS_NAMES[p.position] || p.position}</span>
        <span className="px-1.5 py-0.5 bg-gray-100 rounded">{throws}投{bats}打</span>
        <span className="px-1.5 py-0.5 bg-gray-100 rounded">{build}</span>
        {isPitcher && p.pitching?.form && <span className="px-1.5 py-0.5 bg-gray-100 rounded">{FORM_NAMES[p.pitching.form] || p.pitching.form}</span>}
      </div>

      {traits.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {traits.map((t, i) => (
            <span key={i} className="text-xs font-bold px-1.5 py-0.5 bg-yellow-50 text-yellow-700 border border-yellow-200 rounded">
              {TRAIT_NAMES[t] || t}
            </span>
          ))}
        </div>
      )}

      {isPitcher && (
        <div>
          <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">投球能力</div>
          <div className="space-y-1">
            <StatBar label="球速" value={p.pitching?.velocity || 0} suffix="km" maxVal={170} />
            <StatBar label="制球" value={p.pitching?.control || 0} />
            <StatBar label="スタミナ" value={p.pitching?.stamina || 0} />
          </div>
          {p.pitching?.arsenal?.length > 0 && (
            <div className="mt-2">
              <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">球種</div>
              <div className="flex flex-wrap gap-1.5">
                {p.pitching.arsenal.map((b, i) => (
                  <span key={i} className="inline-flex items-center gap-1 bg-gray-50 border border-gray-200 rounded-lg px-2 py-0.5 text-xs">
                    <span className="text-gray-700">{getPitchTypeName(b.type)}</span>
                    <span className={`font-bold ${getAbilityColor(b.level)}`}>{b.level}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div>
        <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">打撃能力</div>
        <div className="space-y-1">
          <StatBar label="ミート" value={p.batting?.meet || 0} />
          <StatBar label="パワー" value={p.batting?.power || 0} />
          <StatBar label="選球眼" value={p.batting?.eye || 0} />
          <StatBar label="盗塁" value={p.batting?.steal || 0} />
          {p.batting?.bunt != null && <StatBar label="バント" value={p.batting.bunt} />}
        </div>
      </div>

      <div>
        <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">フィジカル</div>
        <div className="space-y-1">
          <StatBar label="走力" value={p.physical?.speed || 0} />
          <StatBar label="肩力" value={p.physical?.arm || 0} />
          <StatBar label="守備" value={p.fielding?.defense || 0} />
          {p.physical?.bodyStamina != null && <StatBar label="体力" value={p.physical.bodyStamina} />}
          {p.physical?.recovery != null && <StatBar label="回復" value={p.physical.recovery} />}
        </div>
      </div>

      {p.position === 'catcher' && p.catching?.lead != null && (
        <div>
          <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">捕手能力</div>
          <StatBar label="リード" value={p.catching.lead} />
        </div>
      )}

      <div>
        <div className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">素質</div>
        <div className="space-y-1">
          {p.growthPotential != null && <StatBar label="成長力" value={Math.round(p.growthPotential * 50)} />}
          {p.personality?.discipline != null && <StatBar label="プロ意識" value={p.personality.discipline} />}
          {p.personality?.mental != null && <StatBar label="精神力" value={p.personality.mental} />}
        </div>
      </div>
    </div>
  );
};

const DraftPlayerModal = ({ entry, onClose }) => {
  useEscapeToClose(onClose, !!entry);
  if (!entry) return null;
  return (
    <div className="fx-modal fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60" />
      <div className="paper relative bg-white shadow-2xl max-w-md w-full max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="sticky top-0 bg-white px-5 py-3.5 border-b border-gray-200 flex items-center justify-between z-10">
          <div className="flex items-center gap-2.5">
            <span className={`text-xs font-bold px-2 py-1 rounded-lg ${
              entry.draftRound === 'ドラフト1位' ? 'bg-red-100 text-red-700' :
              entry.draftRound?.startsWith('育成') ? 'bg-gray-100 text-gray-500' : 'bg-amber-50 text-amber-700'
            }`}>{entry.draftRound?.replace('ドラフト', '')}</span>
            <span className="font-bold text-gray-900 text-lg">{entry.name}</span>
            <span className="text-gray-500 text-sm">({entry.age}歳)</span>
          </div>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-700 text-2xl leading-none px-2 py-1 hover:bg-gray-100 rounded-lg transition-colors">✕</button>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs text-gray-500 mb-3">{entry.teamName} / {DRAFT_POSITION_NAMES[entry.position] || entry.position}</div>
          <DraftPlayerDetail player={entry.player} />
        </div>
      </div>
    </div>
  );
};

const DraftTeamSummaryScreen = ({ draftedPlayers, firstRoundData, npbStandings, userTeamName, onContinue }) => {
  const [summaryGrid] = useState(() => buildGridOrder(npbStandings));
  const [selectedEntry, setSelectedEntry] = useState(null);
  const teamPicks = useMemo(() => {
    const map = {};
    NPB_TEAMS_INFO.forEach(t => { map[t.name] = []; });
    draftedPlayers.forEach(p => { if (map[p.npbTeam]) map[p.npbTeam].push(p); });
    return map;
  }, [draftedPlayers]);

  const missHistory = useMemo(() => getLotteryMissHistory(firstRoundData), [firstRoundData]);
  const myCount = draftedPlayers.filter(p => p.teamName === userTeamName).length;

  return (
    <div className="draft-hall p-4">
      <ScreenHeader title="全球団指名一覧" sub={myCount > 0 ? `${userTeamName}から ${myCount}人 が指名されました（琥珀色の行）` : '選手の行を押すと能力が見られます'} />
      <div className="picks">
        {summaryGrid.map((team, ti) => {
          const picks = teamPicks[team.name] || [];
          if (picks.length === 0) return null;
          const sorted = [...picks].sort((a, b) => sortRoundLabel(a.draftRound) - sortRoundLabel(b.draftRound));
          const misses = missHistory[team.name] || [];
          return (
            <section key={team.name} style={{ '--i': ti, ...toneOf(team.name) }}>
              <header><TeamFlag teamName={team.name} size={20} /><span>{team.name}</span><b>{picks.length}</b></header>
              {misses.map((m, mi) => <p key={mi}>外れ{'外れ'.repeat(mi)}1位 {m.playerName}</p>)}
              {sorted.map((entry, idx) => (
                <button key={idx} type="button" onClick={() => setSelectedEntry(entry)}
                  className={`${entry.teamName === userTeamName ? 'is-own' : ''}${entry.draftRound === 'ドラフト1位' ? ' is-first' : ''}`}>
                  <span>{entry.draftRound.replace('ドラフト', '').replace('巡目', '')}</span><b>{entry.name}</b><span>{entry.age}歳</span>
                  <span>{DRAFT_POSITION_NAMES[entry.position] || entry.position}</span><span title={entry.teamName}>{entry.teamName}</span>
                </button>
              ))}
            </section>
          );
        })}
      </div>
      <NextBar><button onClick={onContinue} className="btn-primary">結果詳細へ →</button></NextBar>
      <DraftPlayerModal entry={selectedEntry} onClose={() => setSelectedEntry(null)} />
    </div>
  );
};

const DraftSummaryScreen = ({ draftedPlayers, nearMissPlayers, proBonus, draftBySource, userTeamName, onContinue }) => {
  const hasDrafted = draftedPlayers && draftedPlayers.length > 0;
  const myTeamDrafted = draftedPlayers.filter(d => d.teamName === userTeamName);
  const myTeamProBonus = proBonus?.filter(b => b.teamName === userTeamName) || [];
  const myTeamNearMiss = nearMissPlayers?.filter(n => n.teamName === userTeamName) || [];

  const sortRound = sortRoundLabel;

  return (
    <ScreenShell width="mid">
      <ScreenHeader title="ドラフト結果" sub={userTeamName} />
      {hasDrafted && draftBySource && (
        <Tally items={[
          { label: '自チームから', value: myTeamDrafted.length, unit: '人', tone: 'warn' },
          ...[['highschool', '高校'], ['university', '大学'], ['corporate', '社会人'], ['independent', '独立'], ['club', 'クラブ']]
            .map(([key, label]) => ({ label, value: draftBySource[key] || 0, unit: '人' })),
          { label: '全体', value: draftBySource.total || 0, unit: '人' },
        ]} />
      )}
      <DataStage>
        {myTeamDrafted.length > 0 && <div className="share-row"><ShareButton text={draftShareText(userTeamName, myTeamDrafted.length)} /></div>}
        {myTeamDrafted.length > 0 ? (
          <>
            {[...myTeamDrafted].sort((a, b) => sortRound(a.draftRound) - sortRound(b.draftRound)).map((entry, idx) => {
              // 能力値そのものの列挙（「守備65」「球速148km」）だけを落とす。
              // ⚠ **数字を伴うものに限ること**。能力名だけで弾くと
              //    一芸指名の「守備のスペシャリスト」まで消える
              const reasons = entry.reasons.filter(r => !/(ミート|パワー|選球眼|走力|守備|肩力|盗塁|球速|制球力?|スタミナ|俊足|変化球)\d/.test(r));
              const hand = entry.player?.physical && entry.player?.batting
                && `${entry.player.physical.throws === 'left' ? '左' : '右'}投${{ left: '左', switch: '両' }[entry.player.batting.bats] || '右'}打`;
              return (
                <article key={idx} className="my-pick" style={{ '--i': idx, ...toneOf(entry.npbTeam) }}>
                  <header><b>{entry.draftRound || '指名'}</b><span>{entry.npbTeam}</span></header>
                  <div>
                    <h3>{entry.name}<small>{[`${entry.age}歳`, POSITION_NAMES[entry.position] || entry.position, hand].filter(Boolean).join('・')}</small></h3>
                    {reasons.length > 0 && <p>{reasons.join('　')}</p>}
                  </div>
                </article>
              );
            })}
            <p className="text-sm mt-3 mb-4 bg-surface-2 px-4 py-2">指名された選手は、12月までチームに残り、来季からプロの選手になります。</p>
          </>
        ) : (
          <div className="bg-surface-2 p-10 mb-4 text-center">
            <p className="font-bold text-lg mb-1">今シーズン、自チームからのプロ指名はありませんでした</p>
            <p className="text-sm">選手がドラフト指名条件に達しませんでした。来シーズンに期待しましょう。</p>
          </div>
        )}

        {myTeamProBonus.map((bonus, idx) => (
          <div key={idx} className="bg-surface-2 px-5 py-4 mb-4">
            <h2>プロ輩出ボーナス</h2>
            <p className="budget-left my-1">+{bonus.reputationGain}<small>育成評判（いま {bonus.currentReputation}pt）</small></p>
            <p className="text-sm">
              プロ輩出 {bonus.draftCount}人{bonus.totalProduced > 0 && `・通算 ${bonus.totalProduced}人`}
              {bonus.boostedYoungPlayers > 0 && `・若手${bonus.boostedYoungPlayers}人が刺激を受けて成長`}
            </p>
          </div>
        ))}

        {myTeamNearMiss.length > 0 && (
          <div className="bg-surface-2 px-5 py-4 mb-4">
            <h2 className="mb-1">プロ候補に迫る選手</h2>
            {myTeamNearMiss.slice(0, 10).map((entry, idx) => (
              <div key={idx} className="flex flex-wrap items-baseline gap-x-4 py-1.5 border-t border-gray-600 text-sm">
                <b className="text-base">{entry.name}</b><span>{entry.age}歳・{POSITION_NAMES[entry.position] || entry.position}</span>
                <span className="ml-auto">{entry.reasons.join(' / ')}</span>
              </div>
            ))}
          </div>
        )}
      </DataStage>
      <NextBar><button onClick={onContinue} className="btn-primary">次へ進む →</button></NextBar>
    </ScreenShell>
  );
};

// 開会の1枚。押すと飛ばせる。放っておいても会議へ進む
const DraftTitleOverlay = ({ onComplete }) => {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const timer = setTimeout(leaving ? onComplete : () => setLeaving(true), leaving ? 550 : 2300);
    return () => clearTimeout(timer);
  }, [leaving, onComplete]);
  return (
    <div className={`draft-title${leaving ? ' is-out' : ''}`} onClick={() => setLeaving(true)}>
      <p>12球団が、来季の新しい選手を選ぶ。</p>
      <h1 aria-label="プロ野球ドラフト会議">{[...'プロ野球ドラフト会議'].map((c, i) => <span key={i} aria-hidden="true" style={{ '--i': i }}>{c}</span>)}</h1>
    </div>
  );
};

const DraftResultScreen = ({ draftedPlayers, nearMissPlayers, proBonus, draftBySource, firstRoundData, npbStandings, userTeamName, onContinue }) => {
  const hasDrafted = draftedPlayers && draftedPlayers.length > 0;
  const [phase, setPhase] = useState(() => hasDrafted ? 'title' : 'summary');
  const [showTitleOverlay, setShowTitleOverlay] = useState(() => hasDrafted);

  const handleTitleComplete = useCallback(() => {
    setShowTitleOverlay(false);
    // 幕が退く途中でも会議のボタンは押せる。先へ進んでいたら会議へ戻さない
    setPhase((p) => (p === 'title' ? 'conference' : p));
  }, []);

  const conferenceVisible = (phase === 'title' || phase === 'conference') && hasDrafted;

  return (
    <>
      {conferenceVisible && (
        <DraftConferenceScreen draftedPlayers={draftedPlayers} firstRoundData={firstRoundData} npbStandings={npbStandings} userTeamName={userTeamName} onComplete={() => setPhase('teamSummary')} />
      )}
      {phase === 'teamSummary' && hasDrafted && (
        <DraftTeamSummaryScreen draftedPlayers={draftedPlayers} firstRoundData={firstRoundData} npbStandings={npbStandings} userTeamName={userTeamName} onContinue={() => setPhase('summary')} />
      )}
      {phase === 'summary' && (
        <DraftSummaryScreen draftedPlayers={draftedPlayers} nearMissPlayers={nearMissPlayers} proBonus={proBonus}
          draftBySource={draftBySource} userTeamName={userTeamName} onContinue={onContinue} />
      )}
      {showTitleOverlay && (
        <DraftTitleOverlay onComplete={handleTitleComplete} />
      )}
    </>
  );
};

export default DraftResultScreen;
