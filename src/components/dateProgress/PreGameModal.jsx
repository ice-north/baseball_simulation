import TeamCrest from '../names/TeamCrest.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { TEAMS_DATA, LEAGUE_SETTINGS } from '../../teams-data.js';
import { ensureCompleteLineup } from '../../game/lineup.js';
import { getScheduleByDate } from '../../season/scheduleGenerator.js';
import { CondMark } from '../CondMark.jsx';
import './preGame.css';
import { POSITION_COLORS, POSITION_NAMES, FORM_SHORT } from '../../utils/constants.js';
import { getPitchTypeName } from '../../season/yearProgressionSystem.js';
import { AbilityRadar, teamRadarAxes } from '../AbilityRadar.jsx';
import { AbilityValue, overallRating } from '../AbilityValue.jsx';
import { candidatesForSlot } from '../lineup/soloLineupOrder.js';
import { positionFitness } from '../../online/lineupEdit.js';
import { useEscapeToClose } from '../useEscapeToClose.js';
import { getAutoManagerPref } from '../../game/managedGamePrefs.js';
import { formatEra } from '../../utils/pitchingRates.js';
import { shownSeason } from '../../season/shownStats.js';
import { toneVars, versusTones } from '../../season/teamTone.js';

const ROLE_LABEL = { ace: '先発', complete: '先発', quality: '先発', short: '先発', opener: '先発', auto_s: '先発', auto_r: '中継', closer: '抑え', setup: 'セット', ace_relief: '中エース', long: 'ロング', onepoint: 'ワンポ', behind: 'ビハ', mopup: '敗処' };
const BATS = { left: '左', switch: '両' };

const Tired = ({ value }) => {
  const f = Math.round(value || 0);
  return <i className={`pg-tired ${f >= 80 ? 'is-heavy' : f >= 60 ? 'is-warn' : ''}`} title={`疲労 ${f}`} style={{ '--n': Math.min(1, f / 150) }} />;
};
const Pos = ({ pos }) => <span className={`pg-pos ${POSITION_COLORS[pos] || 'bg-gray-700'}`}>{POSITION_NAMES[pos] || pos}</span>;
const Bat = ({ player }) => {
  const b = shownSeason(player)?.batting;
  if (!b?.atBats) return <span className="pg-bat is-none">―</span>;
  return <span className="pg-bat"><b>{(b.hits / b.atBats).toFixed(3).replace(/^0/, '')}</b><span>{b.homeruns || 0}本</span><span>{b.rbis || 0}点</span></span>;
};

/** その守備位置をどれだけ守れるか。`only` は心配なときだけ出す（スタメンの行） */
const FITS = [[90, '得意', 'is-good'], [80, '守れる', ''], [50, '不安', 'is-low'], [0, '苦手', 'is-bad']];
const Fit = ({ player, pos, only = false }) => {
  if (pos === 'dh' || pos === 'pitcher') return only ? null : <span className="pg-fit">DH</span>;
  const value = positionFitness(player, pos);
  if (only && value >= 80) return null;
  const [, label, tone] = FITS.find(([min]) => value >= min);
  return <span className={`pg-fit ${tone}`} title={`${POSITION_NAMES[pos]}の適性 ${Math.round(value)}`}>{label}</span>;
};
const avgOf = (player) => {
  const b = shownSeason(player)?.batting;
  return b?.atBats ? (b.hits / b.atBats).toFixed(3).replace(/^0/, '') : '―';
};

/** 先発どうしの対決の片方 */
const Duelist = ({ pitcher, side }) => {
  if (!pitcher) return <div className={`pg-duelist ${side}`}><p>先発は未定</p></div>;
  const s = shownSeason(pitcher)?.pitching;
  const p = pitcher.pitching || {};
  return (
    <div key={pitcher.id} className={`pg-duelist ${side}`}>
      <p><small>先発・{pitcher.physical?.throws === 'left' ? '左' : '右'}{FORM_SHORT[p.form] ? `・${FORM_SHORT[p.form]}` : ''}</small><b>{pitcher.name}</b></p>
      <dl>
        <div><dt>球速</dt><dd>{p.velocity || 0}</dd></div>
        <div><dt>制球</dt><dd>{p.control || 0}</dd></div>
        <div><dt>スタミナ</dt><dd>{p.stamina || 0}</dd></div>
        <div><dt>防御率</dt><dd>{formatEra(s)}</dd></div>
        <div><dt>勝敗</dt><dd>{s?.wins || 0}-{s?.losses || 0}</dd></div>
      </dl>
      <p className="pg-balls">{(p.arsenal || []).filter(a => a.type !== 'straight').map(a => `${getPitchTypeName(a.type)}${a.level}`).join('　') || '変化球なし'}</p>
    </div>
  );
};

const PreGameModal = ({ seasonData, userTeamName, formatDate, getStartingPitcher, handleGameChoice, setShowGameChoiceModal, tournamentInfo }) => {
  // 選んでいるもの: スタメンの打順（swapTarget）か、控えの選手（selectedBench）のどちらか1つ。もう1人を押すと入れ替わる
  const [swapTarget, setSwapTarget] = useState(null);
  const [selectedBench, setSelectedBench] = useState(null);
  const [swapKind, setSwapKind] = useState('order'); // スタメンどうしで替えるもの: order 打順・pos 守備位置
  const [, setTick] = useState(0);
  // 右の列: bench 控え／相手の lineup スタメン・bullpen 投手・power 戦力。スタメンを選んでいる間は、いつも控え
  const [sideTab, setSideTab] = useState('lineup');
  // おまかせ采配の入／切。以前は「試合采配」のあとの2つ目のスタメン画面で選んでいた（UI点検 S9）。
  // 初期値は前の試合で選んだもの（保存はしない）
  const [autoManager, setAutoManager] = useState(getAutoManagerPref);
  useEscapeToClose(() => setShowGameChoiceModal(false));
  // 狭い画面では候補の表が下から出て重なるので、スタメンを上へ送って両方を見せる
  const lineupRef = useRef(null);
  const picking = swapTarget !== null;
  useEffect(() => {
    if (picking && window.matchMedia('(max-width: 767px)').matches) lineupRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [picking]);

  const isTournament = !!tournamentInfo;
  // ⚠ 相手の名簿が無い大会（大学の全国大会）では「試合采配」を出さない。以前は押しても窓が閉じるだけだった
  const canManage = tournamentInfo?.canManage !== false;
  let opponentName, isHome;
  if (isTournament) {
    opponentName = tournamentInfo.opponentName;
    isHome = true;
  } else {
    const todayGames = getScheduleByDate(seasonData.schedule, seasonData.currentDate);
    const userGame = todayGames.find(g => !g.result && (g.home === userTeamName || g.away === userTeamName));
    opponentName = userGame ? (userGame.home === userTeamName ? userGame.away : userGame.home) : '';
    isHome = userGame ? userGame.home === userTeamName : true;
  }
  const userTeam = TEAMS_DATA[userTeamName];
  const opponentTeam = TEAMS_DATA[opponentName];
  const isPitcherPlayer = (p) => p.position === 'pitcher';

  const getStarters = (team, teamName) => {
    if (!team?.players) return [];
    const settings = team.lineupSettings;
    if (settings?.battingOrder?.length > 0) {
      // ローテーションから先発投手を取得
      const rotationStarter = getStartingPitcher(teamName);
      const starters = settings.battingOrder
        .sort((a, b) => a.battingOrder - b.battingOrder)
        .map(entry => {
          // 投手枠（battingOrder 9, position pitcher）はローテ投手で上書き
          if (entry.position === 'pitcher' && rotationStarter) {
            return { ...rotationStarter, _position: 'pitcher', _battingOrder: entry.battingOrder };
          }
          const player = team.players.find(p => p.id === entry.playerId && p.isActive !== false);
          return player ? { ...player, _position: entry.position, _battingOrder: entry.battingOrder } : null;
        })
        .filter(Boolean);
      return starters;
    }
    // AIチーム: 打順は前の試合のもの（試合の直前に組み直す）。投手の枠だけ今日の先発（予告）に替える。
    // ⚠ 替えないと、9番に前の試合の先発、「相手先発投手」に今日の先発が出て食い違っていた
    const rotationStarter = getStartingPitcher(teamName);
    return team.players
      .filter(p => p.battingOrder > 0 && p.battingOrder <= 9 && p.isActive !== false)
      .sort((a, b) => a.battingOrder - b.battingOrder)
      .map(p => (p.position === 'pitcher' && rotationStarter && p.id !== rotationStarter.id
        ? { ...rotationStarter, battingOrder: p.battingOrder }
        : p));
  };

  const userStarters = getStarters(userTeam, userTeamName);
  const lineup = userTeam?.lineupSettings?.battingOrder || [];
  const [before] = useState(() => lineup.map(e => ({ ...e }))); // 窓を開いたときの打順（元に戻す・変えた印）
  const starterIds = new Set(lineup.map(e => e.playerId));
  const currentStarter = getStartingPitcher(userTeamName);
  if (currentStarter) starterIds.add(currentStarter.id);

  const benchFielders = (userTeam?.players || []).filter(p => !starterIds.has(p.id) && !isPitcherPlayer(p) && p.isActive !== false);
  const rotation = userTeam?.pitchingRotation;
  const rotationStarters = (rotation?.starters || []).map(id => userTeam?.players?.find(p => p.id === id)).filter(p => p && p.isActive !== false);
  const benchPitchers = (userTeam?.players || []).filter(p => isPitcherPlayer(p) && !starterIds.has(p.id) && p.isActive !== false);
  const opponentStarter = getStartingPitcher(opponentName);
  const opponentStarters = getStarters(opponentTeam, opponentName);

  const getSubPositions = (player, mainPosition) => {
    if (!player?.positionFitness || mainPosition === 'pitcher') return [];
    const allPositions = ['catcher', 'first', 'second', 'short', 'third', 'left', 'center', 'right'];
    return allPositions
      .filter(pos => pos !== mainPosition && (player.positionFitness[pos] ?? 0) >= 80)
      .map(pos => {
        const fitness = player.positionFitness[pos] ?? 0;
        return `${POSITION_NAMES[pos]}${fitness < 100 ? '△' : ''}`;
      }).join('');
  };

  const handleSwap = (order) => {
    if (selectedBench !== null) {
      // 控え先選択済み → このスタメン枠と交代
      handleSubstitute(selectedBench, order);
      setSelectedBench(null);
      return;
    }
    if (swapTarget === null) {
      setSwapTarget(order);
    } else if (swapTarget === order) {
      setSwapTarget(null);
    } else {
      const entry1 = lineup.find(e => e.battingOrder === swapTarget);
      const entry2 = lineup.find(e => e.battingOrder === order);
      if (entry1 && entry2 && swapKind === 'pos') {
        [entry1.position, entry2.position] = [entry2.position, entry1.position];
      } else if (entry1 && entry2) {
        entry1.battingOrder = order;
        entry2.battingOrder = swapTarget;
        lineup.sort((a, b) => a.battingOrder - b.battingOrder);
      }
      setSwapTarget(null);
      setTick(t => t + 1);
    }
  };

  const handleSubstitute = (benchPlayerId, starterOrder) => {
    const starterEntry = lineup.find(e => e.battingOrder === starterOrder);
    if (starterEntry && starterEntry.position !== 'pitcher') {
      if (userTeam.players.find(p => p.id === benchPlayerId)) {
        starterEntry.playerId = benchPlayerId;
        setSwapTarget(null);
        setTick(t => t + 1);
      }
    }
  };

  const isMoved = (e) => !before.some(b => b.playerId === e.playerId && b.battingOrder === e.battingOrder && b.position === e.position);
  const movedCount = lineup.filter(e => e.position !== 'pitcher' && isMoved(e)).length;
  const clearPick = () => { setSwapTarget(null); setSelectedBench(null); };
  // ⚠ 配列は同じまま中身だけ戻す（参照を握っている側とずれないように。`soloLineupOrder.js` の注意と同じ）
  const undoAll = () => { lineup.splice(0, lineup.length, ...before.map(e => ({ ...e }))); clearPick(); setTick(t => t + 1); };

  // ⚠ 打順の補完は窓を開く前に済んでいる。ここで先発を選び直して、その人が打順（二刀流・DH）にも居ると
  //    1人足りない打順で始まっていたので、始める直前にもう一度通す
  const start = (choice, opts) => {
    if (userTeam?.lineupSettings) ensureCompleteLineup(userTeam, LEAGUE_SETTINGS.useDH);
    handleGameChoice(choice, opts);
  };
  const handleSelectStarter = (pitcherId) => {
    if (!rotation || !userTeam) return;
    const idx = rotation.starters.indexOf(pitcherId);
    if (idx >= 0) {
      rotation.currentStarterIndex = idx;
      rotation._userSelectedStarter = true;
      setTick(t => t + 1);
    }
  };

  // 打順の1行。`isUser` は押して入れ替えられる。`player.id` で滑らせる（`motion/rowFlip.js`）
  const starterRow = (player, i, isUser = false) => {
    const order = player._battingOrder || (i + 1);
    const pos = player._position || player.position;
    const fixed = !isUser || pos === 'pitcher';
    const picked = isUser && swapTarget === order && selectedBench === null;
    const open = !fixed && !picked && (swapTarget !== null || selectedBench !== null);
    const Row = fixed ? 'div' : 'button';
    return (
      <Row key={player.id} {...(fixed ? {} : { type: 'button', onClick: () => handleSwap(order), 'aria-pressed': picked, 'data-flip': player.id })}
        className={`pg-row ${picked ? 'is-picked' : open ? 'is-open' : ''} ${!fixed && lineup.some(e => e.playerId === player.id && isMoved(e)) ? 'is-moved' : ''}`}>
        <span className="pg-order">{order}</span>
        <Pos pos={pos} />
        <b className="pg-name">{player.name}</b>
        <CondMark level={player.condition} size={17} />
        <span className="pg-hand">{pos === 'pitcher' ? '' : BATS[player.batting?.bats] || '右'}</span>
        {pos !== 'pitcher' && <Tired value={player.fatigue} />}
        {isUser && pos !== 'pitcher' && <Fit player={player} pos={pos} only />}
        {isUser && <small className="pg-sub">{getSubPositions(player, pos)}</small>}
        {pos === 'pitcher' ? <span className="pg-bat"><b>{player.pitching?.velocity || 0}</b><span>km/h</span></span> : <Bat player={player} />}
      </Row>
    );
  };

  const target = swapTarget !== null ? lineup.find(e => e.battingOrder === swapTarget) : null;
  const targetPlayer = target && userTeam.players.find(p => p.id === target.playerId);
  // 控えの1行。スタメンを選んでいる間は、その守備位置の適性が先頭に出る。`now` はいま出ている選手（見比べる相手）
  const benchRow = (player, now = false) => {
    const picked = !now && selectedBench === player.id;
    const pick = () => {
      if (target) handleSubstitute(player.id, swapTarget);
      else { setSelectedBench(picked ? null : player.id); setSwapTarget(null); }
    };
    const Row = now ? 'div' : 'button';
    return (
      <Row key={now ? 'now' : player.id} {...(now ? {} : { type: 'button', onClick: pick, 'aria-pressed': picked, 'data-flip': player.id })}
        className={`pg-row ${now || picked ? 'is-picked' : target ? 'is-open' : ''}`}>
        {target ? <Fit player={player} pos={target.position} /> : <Pos pos={player.position} />}
        <b className="pg-name">{player.name}</b>
        <CondMark level={player.condition} size={17} />
        <span className="pg-hand">{BATS[player.batting?.bats] || '右'}</span>
        <Tired value={player.fatigue} />
        <span className="pg-abil">
          <AbilityValue value={player.batting?.meet} /><AbilityValue value={player.batting?.power} /><AbilityValue value={player.physical?.speed} /><AbilityValue value={player.fielding?.defense} />
          <b>{avgOf(player)}</b>
        </span>
      </Row>
    );
  };
  const benchList = target ? candidatesForSlot(benchFielders, target.position) : benchFielders;
  const side = target ? 'bench' : sideTab;

  const pitcherRow = (pitcher, teamRotation) => {
    const role = teamRotation?.pitcherRoles?.[pitcher.id];
    const s = shownSeason(pitcher)?.pitching;
    const era = formatEra(s, null);
    return (
      <div key={pitcher.id} className="pg-row">
        <span className="pg-hand">{pitcher.physical?.throws === 'left' ? '左' : '右'}</span>
        <b className="pg-name">{pitcher.name}</b>
        <small className="pg-role">{role ? ROLE_LABEL[role] || role : ''}</small>
        <Tired value={pitcher.fatigue} />
        <span className="pg-bat"><b>{pitcher.pitching?.velocity || 0}</b><span>km/h</span></span>
        <span className="pg-bat">{era ? <><b>{era}</b><span>{s.wins || 0}勝{s.losses || 0}敗</span>{(s.saves || 0) > 0 && <span>{s.saves}S</span>}</> : '―'}</span>
      </div>
    );
  };

  const recordOf = (name) => {
    const st = (seasonData.standings || []).find(s => s.team === name);
    return st ? `${st.wins ?? 0}勝${st.losses ?? 0}敗${st.draws ? `${st.draws}分` : ''}` : '';
  };
  // 警戒する打者: スタメンでいちばん総合力の高い野手
  const keyHitter = opponentStarters.filter(p => p.position !== 'pitcher').reduce((best, p) => ((overallRating(p) ?? 0) > (best ? overallRating(best) ?? 0 : -1) ? p : best), null);
  const oppStarterIds = new Set(opponentStarters.map(p => p.id));
  const oppBullpen = (opponentTeam?.players || []).filter(p => isPitcherPlayer(p) && !oppStarterIds.has(p.id) && p.id !== opponentStarter?.id).slice(0, 8);

  // ⚠ **3段（ヘッダー / 本文 / フッター）の flex 列にして、スクロールするのは本文だけにする。**
  //    以前はカードの高さが中身なりに伸び、実測で自然高 **1060px**。1536×730 では
  //    「試合采配 / 試合スキップ」が **y=825〜879** と画面外に出ていて、
  //    1シーズン75回、毎回スクロールして次に押すものを探させていた。
  //    ⚠ 本文には `min-h-0` が要る——無いと flex 子要素が親をはみ出してフッターが押し出され、
  //      直したつもりで元に戻る（CLAUDE.md「flex内スクロール領域には必ず付ける」）。
  //    ⚠ この画面には自動フィットの zoom が掛からない（`data-fit-height` を持たない）ので、
  //      高さは自前で閉じること。
  const [ownTone, otherTone] = versusTones(userTeamName, opponentName, userTeamName);
  return (
    <div className="fx-modal fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-2 md:p-3">
      <div className="paper solo-window pregame" role="dialog" aria-modal="true" aria-label={`${formatDate(seasonData.currentDate)}の試合`}>
        {/* 見出し（固定）: 日付と対戦。球団名は切らずに折り返す */}
        <header className="pg-head">
          <p>
            <b>{formatDate(seasonData.currentDate)} の試合</b>
            {isTournament && tournamentInfo.title && <span>{tournamentInfo.title}{tournamentInfo.subtitle ? `　${tournamentInfo.subtitle}` : ''}</span>}
            <button type="button" onClick={() => setShowGameChoiceModal(false)} aria-label="閉じる">✕</button>
          </p>
          <div className="pg-versus">
            <h2 style={toneVars(ownTone)} className="vs-left"><TeamCrest name={userTeamName} size={58} /><small>{isHome ? 'ホーム' : 'ビジター'}　{recordOf(userTeamName)}</small>{userTeamName}</h2>
            <span className="vs-mark">VS</span>
            <h2 style={toneVars(otherTone)} className="vs-right"><TeamCrest name={opponentName} size={58} /><small>{!isHome ? 'ホーム' : 'ビジター'}　{recordOf(opponentName)}</small>{opponentName}</h2>
          </div>
        </header>

        {/* 本文（ここだけスクロールする） */}
        <div className="pg-body">
          <section className="pg-duel" aria-label="先発の対決">
            <Duelist pitcher={currentStarter} side="is-own" />
            <Duelist pitcher={opponentStarter} side="is-other" />
          </section>
          {rotationStarters.length > 0 && (
            <div className="pg-rotation" role="group" aria-label="先発を選ぶ">
              <span>先発を選ぶ</span>
              {rotationStarters.map(p => {
                const f = p.fatigue || 0;
                return (
                  <button key={p.id} type="button" aria-pressed={p.id === currentStarter?.id} disabled={f >= 80} onClick={() => handleSelectStarter(p.id)}
                    title={f >= 80 ? '疲れていて投げられません' : `疲労 ${Math.round(f)}`}>
                    <b>{p.name}</b><Tired value={f} />
                  </button>
                );
              })}
            </div>
          )}

          <div className="pg-cols">
            <section ref={lineupRef}>
              <h3>スタメン
                <span role="group" aria-label="スタメンどうしで入れ替えるもの">
                  {[['order', '打順'], ['pos', '守備位置']].map(([id, label]) => (
                    <button key={id} type="button" onClick={() => setSwapKind(id)} aria-pressed={swapKind === id} className={swapKind === id ? 'seg-on' : 'seg'}>{label}を入れ替え</button>
                  ))}
                </span>
              </h3>
              <div>{userStarters.map((p, i) => starterRow(p, i, true))}</div>
              <p className="pg-hint" role="status">
                <span>{selectedBench !== null ? '代える選手を、スタメンから押してください'
                  : target ? `もう1人押すと${swapKind === 'pos' ? '守備位置' : '打順'}を入れ替え。控えを押すと交代`
                  : '選手を押すと、代わりの候補が出ます'}</span>
                {movedCount > 0 && <button type="button" onClick={undoAll}>変更を元に戻す（{movedCount}）</button>}
              </p>
            </section>

            <section className={target ? 'pg-side is-picking' : 'pg-side'}>
              <h3>{target ? <>{target.battingOrder}番・{POSITION_NAMES[target.position]}の候補</> : side === 'bench' ? '控え' : '相手'}
                {target ? <span><button type="button" onClick={clearPick} className="seg">選ぶのをやめる</button></span> : (
                  <span role="group" aria-label="右に出すもの">
                    {[['bench', '控え'], ['lineup', '相手スタメン'], ['bullpen', '相手投手'], ['power', '戦力']].map(([id, label]) => (
                      <button key={id} type="button" onClick={() => { setSideTab(id); clearPick(); }} aria-pressed={side === id} className={side === id ? 'seg-on' : 'seg'}>{label}</button>
                    ))}
                  </span>
                )}
              </h3>
              {side === 'bench' && <div key={target ? 'pick' : 'bench'}>
                <p className="pg-legend" aria-hidden="true"><span>ミ</span><span>パ</span><span>走</span><span>守</span><b>打率</b></p>
                {targetPlayer && benchRow(targetPlayer, true)}
                {benchList.map(p => benchRow(p))}
                {benchList.length === 0 && <p className="pg-none">控えの野手はいません</p>}
                {!target && benchPitchers.length > 0 && <><h4>控えの投手</h4>{benchPitchers.map(p => pitcherRow(p, rotation))}</>}
              </div>}
              {side === 'lineup' && <div>
                {opponentStarters.map((p, i) => starterRow(p, i))}
                {opponentStarters.length === 0 && <p className="pg-none">スタメンはまだ決まっていません</p>}
                {opponentStarters.length > 0 && !opponentTeam?.lineupSettings?.battingOrder?.length && <p className="pg-none">予想です。試合の直前に組み直します</p>}
              </div>}
              {side === 'bullpen' && <div>
                {oppBullpen.map(p => pitcherRow(p, opponentTeam?.pitchingRotation))}
                {oppBullpen.length === 0 && <p className="pg-none">情報がありません</p>}
              </div>}
              {side === 'power' && (opponentTeam ? <div className="pg-power"><AbilityRadar axes={teamRadarAxes(opponentTeam)} size={250} /></div> : <p className="pg-none">情報がありません</p>)}
              {side !== 'bench' && keyHitter && (
                <p className="pg-key"><small>気をつける打者</small><b>{keyHitter.name}</b><span>ミート{keyHitter.batting?.meet || 0}　パワー{keyHitter.batting?.power || 0}</span></p>
              )}
            </section>
          </div>
        </div>

        {/* 次に押すもの（固定） */}
        <footer className="pg-foot">
          {!canManage && <p>この大会の試合は、結果だけを決めて進みます</p>}
          {canManage && (
            <button type="button" onClick={() => setAutoManager(v => !v)} aria-pressed={autoManager} className="pg-auto"
              title={autoManager
                ? '代打・継投・守備固めを、相手の球団と同じ決まりでベンチが決めます'
                : '自分の球団の選手交代は手動で行います（相手の球団はベンチが決めます）'}>
              おまかせ采配 <b>{autoManager ? '入' : '切'}</b>
            </button>
          )}
          <button type="button" onClick={() => start('skip')} className={canManage ? 'pg-skip' : 'pg-go'}>試合スキップ</button>
          {canManage && <button type="button" onClick={() => start('manage', { autoManager })} className="pg-go">試合采配</button>}
        </footer>
      </div>
    </div>
  );
};

export default PreGameModal;
