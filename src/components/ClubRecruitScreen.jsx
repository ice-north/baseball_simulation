import { nextSeasonPlayers } from '../season/proPicks.js';
import DataStage from './motion/DataStage.jsx';
import { Stamp, Tally } from './motion/YearBoard.jsx';
import { ScreenHeader } from './GameUIComponents.jsx';
import React, { useState, useMemo } from 'react';
import { TEAMS_DATA, releasedPlayersPool } from '../teams-data.js';
import { removeFromReleasedPoolById } from '../state/pools.js';
import { addToRoster } from '../state/roster.js';
import { POSITION_NAMES, getAbilityColor } from '../utils/constants.js';
import { AbilityValue } from './AbilityValue.jsx';
import ConfirmBar from './ConfirmBar.jsx';

const ClubRecruitScreen = ({ seasonData, onComplete }) => {
  const teamNames = Object.keys(TEAMS_DATA || {});
  const userTeamName = teamNames[0] || '';
  const teamData = TEAMS_DATA[userTeamName];
  const currentRoster = nextSeasonPlayers(teamData).length;

  const [accepted, setAccepted] = useState({});
  const [confirmed, setConfirmed] = useState(false);
  // 確定の前の帯。⚠ 以前は1回押すだけで確定し、受け入れなかった人は今年はもう取れなかった
  const [reviewing, setReviewing] = useState(false);

  const candidates = useMemo(() => {
    const pool = [...releasedPlayersPool];
    const scored = pool.map(p => {
      const isPitcher = p.position === 'pitcher';
      const score = isPitcher
        ? (p.pitching?.velocity - 120) * 1.2 + (p.pitching?.control || 0) * 0.8 + (p.pitching?.stamina || 0) * 0.3
        : (p.batting?.meet || 0) + (p.batting?.power || 0) * 0.8 + (p.physical?.speed || 0) * 0.4 + (p.fielding?.defense || 0) * 0.3;
      return { player: p, score };
    });

    // クラブチームは能力の低い選手が入部希望（上位はプロ・企業に行く）
    scored.sort((a, b) => a.score - b.score);

    // 下位〜中位の選手から候補を出す（完全な底辺は除外）
    const lowerHalf = scored.slice(Math.floor(scored.length * 0.1), Math.floor(scored.length * 0.5));
    // シャッフルして5〜8人を選出
    for (let i = lowerHalf.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [lowerHalf[i], lowerHalf[j]] = [lowerHalf[j], lowerHalf[i]];
    }
    const count = 5 + Math.floor(Math.random() * 4);
    return lowerHalf.slice(0, Math.min(count, lowerHalf.length));
  }, []);

  const acceptedCount = Object.values(accepted).filter(Boolean).length;

  const handleConfirm = () => {
    const acceptedIds = new Set(
      Object.entries(accepted).filter(([, v]) => v).map(([id]) => parseInt(id))
    );

    for (const cand of candidates) {
      if (acceptedIds.has(cand.player.id)) {
        const player = { ...cand.player };
        player.isStarter = false;
        player.battingOrder = 0;
        if (!player.careerHistory) player.careerHistory = [];
        player.careerHistory.push({ type: 'club_join', year: seasonData?.year || 1, label: `${userTeamName}入部` });
        addToRoster(teamData, player);

        removeFromReleasedPoolById(player.id);
      }
    }

    setConfirmed(true);
  };

  if (confirmed) {
    return (
      <div className="p-4">
        {/* 背景は全幅のまま、本文だけ 7xl で止める（4Kで列が伸びきるのを防ぐ） */}
        <div className="fx-screen max-w-7xl mx-auto">
        <ScreenHeader title="入部受付完了" />
        <Tally items={[
          { label: '新しく入った選手', value: acceptedCount, unit: '人' },
          { label: '来季の人数', value: nextSeasonPlayers(teamData).length, unit: '人' },
        ]} />
        {acceptedCount > 0 && (
          <DataStage><div className="bg-surface-2 p-4">
            <h2 className="mb-2">入部選手</h2>
            <ul className="freshmen fx-list">
              {candidates.filter(c => accepted[c.player.id]).map(c => (
                <li key={c.player.id} className="is-scouted"><b>{c.player.name}</b><small>{POSITION_NAMES[c.player.position]}・{c.player.age}歳</small></li>
              ))}
            </ul>
          </div></DataStage>
        )}
        <div className="next-bar">
        <button
          onClick={onComplete}
          className="btn-primary"
        >
          オフシーズンへ進む
        </button>
        </div>
      </div>
      </div>
    );
  }

  return (
    <div className="p-4">
      {/* 背景は全幅のまま、本文だけ 7xl で止める（4Kで列が伸びきるのを防ぐ） */}
      <div className="fx-screen max-w-7xl mx-auto">
      <ScreenHeader title="入部希望者" sub="プロや企業チームに入れなかった選手たちです。受け入れる選手を押して選びます" />
      <Tally items={[
        { label: 'いまの人数', value: currentRoster, unit: '人' },
        { label: '入部希望', value: candidates.length, unit: '人' },
        { label: '受け入れる', value: acceptedCount, unit: '人', tone: acceptedCount > 0 ? 'warn' : undefined },
      ]} />
      <DataStage>
      {candidates.length === 0 ? (
        <div className="bg-surface-2 rounded-lg p-6 text-center">
          <p className="text-gray-300">今年は入部希望者がいませんでした。</p>
        </div>
      ) : (
        <div className="grid gap-2 lg:grid-cols-2">
          {candidates.map(({ player }) => {
            const isPitcher = player.position === 'pitcher';
            const isAccepted = accepted[player.id];
            return (
              <div
                key={player.id}
                className={`name-strip transition cursor-pointer ${isAccepted ? 'is-taken' : 'bg-surface-2'}`}
                onClick={() => setAccepted(prev => ({ ...prev, [player.id]: !prev[player.id] }))}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-yellow-400 text-xs font-bold">{POSITION_NAMES[player.position]}</span>
                    <span className="text-white font-bold">{player.name}</span>
                    <span className="text-gray-400 text-xs">({player.age}歳)</span>
                    <span className="text-gray-400 text-xs">
                      {player.physical?.throws === 'left' ? '左投' : '右投'}{player.batting?.bats === 'left' ? '左打' : player.batting?.bats === 'switch' ? '両打' : '右打'}
                    </span>
                  </div>
                  <Stamp key={isAccepted ? 'in' : 'none'} kind={isAccepted ? 'in' : 'none'}>{isAccepted ? '受入' : '見送り'}</Stamp>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-0.5 text-xs text-gray-300">
                  {isPitcher ? (
                    <>
                      <div>球速: <AbilityValue value={player.pitching?.velocity} isVel />km</div>
                      <div>制球: <span className={getAbilityColor(player.pitching?.control)}>{player.pitching?.control}</span></div>
                      <div>スタミナ: <AbilityValue value={player.pitching?.stamina} isSta /></div>
                      <div>プロ意識: <span className={getAbilityColor(player.personality?.discipline)}>{player.personality?.discipline ?? '?'}</span></div>
                    </>
                  ) : (
                    <>
                      <div>ミート: <span className={getAbilityColor(player.batting?.meet)}>{player.batting?.meet}</span></div>
                      <div>パワー: <span className={getAbilityColor(player.batting?.power)}>{player.batting?.power}</span></div>
                      <div>走力: <span className={getAbilityColor(player.physical?.speed)}>{player.physical?.speed}</span></div>
                      <div>プロ意識: <span className={getAbilityColor(player.personality?.discipline)}>{player.personality?.discipline ?? '?'}</span></div>
                    </>
                  )}
                </div>
                {player.careerHistory?.length > 0 && (
                  <div className="text-xs text-gray-400 mt-1">
                    経歴: {player.careerHistory.map(h => h.label).join(' → ')}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      </DataStage>
      <div className="next-bar">
        <button
          onClick={() => setReviewing(true)}
          className="btn-primary"
        >
          {acceptedCount > 0 ? `${acceptedCount}名を受け入れて確定` : '入部なしで確定'}
        </button>
      </div>
      {reviewing && (
        <ConfirmBar
          title={acceptedCount > 0 ? `${acceptedCount}名の入部を受け入れて確定しますか？` : '入部なしで確定しますか？'}
          detail={acceptedCount > 0
            ? candidates.filter(c => accepted[c.player.id]).map(c => c.player.name).join('・')
            : `入部希望の${candidates.length}名を、だれも受け入れません`}
          note="確定すると取り消せません。今年はもう入部を受け入れられません。"
          confirmLabel="確定する"
          confirmClass="btn-warn"
          onConfirm={() => { setReviewing(false); handleConfirm(); }}
          onCancel={() => setReviewing(false)}
        />
      )}
    </div>
    </div>
  );
};

export default ClubRecruitScreen;
