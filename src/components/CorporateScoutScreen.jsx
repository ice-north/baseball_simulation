import React, { useState, useEffect } from 'react';
import SortHeader from './SortHeader.jsx';
import PlayerDetailModal from './PlayerDetailModal.jsx';
import { TEAMS_DATA } from '../teams-data.js';
import { POSITION_NAMES } from '../utils/constants.js';
import { AbilityValue } from './AbilityValue.jsx';
import {
  getScoutedCandidates,
  generateRivalInterest,
  negotiateWithCompetition,
  processAIScoutRecruitment,
  getFavoriteBonus,
  estimateRivalCount,
  getScoutRecommendation,
  pickRandomDestination,
} from '../corporate/scoutingSystem.js';
import ConfirmBar from './ConfirmBar.jsx';

const CorporateScoutScreen = ({ seasonData, allTeams, draftedPlayerIds = [], onComplete }) => {
  const teamNames = Object.keys(TEAMS_DATA || {});
  const userTeamName = teamNames[0] || '';
  const teamData = TEAMS_DATA[userTeamName];

  const [candidates, setCandidates] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [aiResults, setAiResults] = useState(null);
  const [phase, setPhase] = useState('scout');
  const [negotiationResults, setNegotiationResults] = useState([]);
  const [allResults, setAllResults] = useState([]);
  const [sortKey, setSortKey] = useState('rate');
  const [sortAsc, setSortAsc] = useState(false);
  const [selectedScoutId, setSelectedScoutId] = useState(null);
  const [modalPlayer, setModalPlayer] = useState(null);
  // 下に出す確認の帯: 'negotiate' 選んだ候補と交渉する / 'skip' 獲得なしで終える / 'finish' 交渉を終える。
  // 1つの state にして、2本同時には出さない。
  // ⚠ 以前は終える2つも1回押すだけで終わり、その年はもう交渉できなかった
  const [pendingBar, setPendingBar] = useState(null);

  const staff = teamData?.corporateData?.staff || [];
  const scouts = staff.filter(s =>
    (s.abilities?.scoutingEye || 0) >= 30 || (s.abilities?.negotiation || 0) >= 30
  );
  const selectedScout = scouts.find(s => s.id === selectedScoutId) || null;
  const teamRank = teamData?.corporateData?.rank || 'C';

  useEffect(() => {
    if (candidates.length > 0) return;
    const draftedSet = new Set(draftedPlayerIds);
    const scouted = getScoutedCandidates(teamData).filter(p => !draftedSet.has(p.id));
    const withRivals = generateRivalInterest(scouted);
    setCandidates(withRivals);
  }, []);

  // 選び直したら帯は落とす（帯は押したときの選び方で出しているので、別の候補の帯に見える）
  const toggleSelect = (playerId) => {
    setPendingBar(null);
    setSelectedIds(prev =>
      prev.includes(playerId) ? prev.filter(id => id !== playerId) : [...prev, playerId]
    );
  };

  const getRateColor = (rate) => {
    if (rate >= 80) return 'text-pink-400';
    if (rate >= 70) return 'text-red-400';
    if (rate >= 60) return 'text-orange-400';
    if (rate >= 50) return 'text-yellow-400';
    if (rate >= 40) return 'text-green-400';
    if (rate >= 30) return 'text-blue-400';
    return 'text-gray-300';
  };

  const recColor = (g) => ({ S: 'text-red-400', A: 'text-orange-400', B: 'text-yellow-400', C: 'text-green-400', D: 'text-blue-400', F: 'text-gray-400' }[g] || 'text-gray-400');

  const getScoutNegotiationBonus = (scout) => {
    if (!scout) return 0;
    const neg = scout.abilities?.negotiation || 0;
    const eye = scout.abilities?.scoutingEye || 0;
    return Math.round((neg * 0.7 + eye * 0.3) / 5);
  };

  const handleNegotiate = () => {
    // ⚠ 終える帯はここ（とフェーズを替える所）で落とす。残すと、結果から「追加交渉する」で
    //    戻ったときに、押していない「獲得なしで終えますか？」の帯がまた出た
    setPendingBar(null);
    const results = [];
    const removedIds = new Set();
    selectedIds.forEach(id => {
      const player = candidates.find(c => c.id === id);
      if (player) {
        if ((player._negotiationAttempts || 0) >= 3) {
          const dest = pickRandomDestination(player, teamData);
          results.push({ player, success: false, rate: 0, rivalResult: 'max_attempts', rivalTeamName: dest, scoutName: selectedScout?.name || null });
          return;
        }
        player._negotiationAttempts = (player._negotiationAttempts || 0) + 1;
        const scoutBonus = getScoutNegotiationBonus(selectedScout);
        const modifiedRate = Math.min(95, (player.recruitRate || 0) + scoutBonus);
        const result = negotiateWithCompetition(teamData, { ...player, recruitRate: modifiedRate }, teamData, seasonData?.year || 1);
        results.push({ player, ...result, scoutName: selectedScout?.name || null });
        if (result.success || result.rivalResult) {
          removedIds.add(id);
        } else if (player._negotiationAttempts >= 3) {
          const dest = pickRandomDestination(player, teamData);
          results[results.length - 1].rivalResult = 'max_attempts';
          results[results.length - 1].rivalTeamName = dest;
          removedIds.add(id);
        }
      }
    });
    setNegotiationResults(results);
    setAllResults(prev => [...prev, ...results]);
    setCandidates(prev => prev.filter(c => !removedIds.has(c.id)));
    setSelectedIds([]);
    setPhase('results');
  };

  const handleContinue = () => {
    setPendingBar(null);
    if (candidates.length > 0) {
      setPhase('scout');
      setNegotiationResults([]);
    } else {
      handleFinalize();
    }
  };

  const handleFinalize = () => {
    const year = seasonData?.year || 1;
    const aiRes = processAIScoutRecruitment(TEAMS_DATA, userTeamName, year);
    setAiResults(aiRes);
    setPhase('confirmed');
  };

  const handleSkip = () => {
    const year = seasonData?.year || 1;
    setNegotiationResults([]);
    setSelectedIds([]);
    const aiRes = processAIScoutRecruitment(TEAMS_DATA, userTeamName, year);
    setAiResults(aiRes);
    setPhase('confirmed');
  };

  const handleSort = (key) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(key === 'age' || key === 'name');
    }
  };

  const getAbilityVal = (p, key) => {
    const sa = p.scoutedAbilities || {};
    const map = {
      velocity: sa.pitching?.velocity, control: sa.pitching?.control, stamina: sa.pitching?.stamina,
      meet: sa.batting?.meet, power: sa.batting?.power, eye: sa.batting?.eye,
      speed: sa.physical?.speed, defense: sa.fielding?.defense,
      professionalism: sa.professionalism, recovery: sa.physical?.recovery,
    };
    const v = map[key];
    return (v === '?' || v === undefined) ? -1 : (typeof v === 'number' ? v : parseInt(v));
  };

  const getSortValue = (p, key) => {
    const recGradeOrder = { S: 6, A: 5, B: 4, C: 3, D: 2, F: 1 };
    switch (key) {
      case 'rate': return p.recruitRate || 0;
      case 'age': return p.age || 99;
      case 'name': return p.name || '';
      case 'rec': return recGradeOrder[getScoutRecommendation(p, teamRank, teamData)] || 0;
      case 'rivals': return estimateRivalCount(p);
      default: return getAbilityVal(p, key);
    }
  };

  const sortedCandidates = [...candidates].sort((a, b) => {
    const va = getSortValue(a, sortKey);
    const vb = getSortValue(b, sortKey);
    if (sortKey === 'name') {
      return sortAsc ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va));
    }
    return sortAsc ? va - vb : vb - va;
  });

  const reputation = teamData?.corporateData?.reputation || 0;
  const rank = teamData?.corporateData?.rank || 'C';
  const totalAcquired = allResults.filter(r => r.success).length;
  const totalAiRecruited = aiResults ? Object.values(aiResults).reduce((sum, arr) => sum + arr.length, 0) : 0;

  const sortHead = { activeKey: sortKey, asc: sortAsc, onSort: handleSort };

  // 能力表示は共通の AbilityValue に統一（球速/スタミナの正規化・S〜F色を一元化）
  const renderVal = (val, isVel, isSta) => <AbilityValue value={val} isVel={isVel} isSta={isSta} />;

  if (phase === 'results') {
    const successes = negotiationResults.filter(r => r.success);
    const remaining = candidates.length;

    return (
      <div className="p-4">
        {/* 背景は全幅のまま、本文だけ 7xl で止める（4Kで列が伸びきるのを防ぐ） */}
        <div className="fx-screen max-w-7xl mx-auto">
        {/* ⚠ 地色（明るい紙）の上の見出しは text-ink / text-ink-sub */}
        <h1 className="text-xl font-bold text-ink mb-2">交渉結果</h1>
        <p className="text-sm text-ink-sub mb-5">
          {negotiationResults.length}名に打診 → {successes.length}名が入団承諾
          {totalAcquired > 0 && <span className="text-ink-accent font-bold ml-2">(累計{totalAcquired}名獲得)</span>}
        </p>

        <div className="space-y-3 mb-6">
          {negotiationResults.map(({ player: p, success, rate, rivalResult, rivalTeamName, scoutName, noRivalBonus }, i) => {
            const favBonus = getFavoriteBonus(teamData, p.id);
            const invBonus = (p._investigationCount || 0) * 7;
            const destLabel = rivalTeamName
              ? <span className="text-orange-400 font-bold">{rivalTeamName}</span>
              : <span className="text-gray-300">独立リーグトライアウト</span>;
            return (
              <div key={p.id} style={{ '--i': i }} className={`offer-result${success ? ' is-hit' : ''} p-4 rounded-lg border ${
                // ⚠ 面は不透明に（半透明だと明るい地色の上で淡くなり、載っている文字が消える）。
                //    結果の色は枠が持つ
                success ? 'bg-surface-2 border-green-600'
                  : rivalResult ? 'bg-surface-2 border-red-700'
                  : 'bg-surface-2 border-yellow-700'
              }`}>
                <div className="flex items-center gap-3 text-base">
                  <span className={`offer-mark font-black text-xl w-8 text-center ${
                    success ? 'text-green-400' : rivalResult ? 'text-red-400' : 'text-yellow-400'
                  }`}>
                    {success ? 'O' : rivalResult ? 'X' : '△'}
                  </span>
                  <span className="text-yellow-400 font-bold">{POSITION_NAMES[p.position]}</span>
                  <span className="text-white font-bold text-lg">{p.name}</span>
                  <span className="text-gray-300 text-sm">({p.age}歳)</span>
                  <span className="text-gray-400 text-sm">{p._scoutSource}</span>
                </div>
                <div className="ml-11 mt-2 flex items-center gap-4 flex-wrap text-sm">
                  <span className={`font-bold ${getRateColor(rate)}`}>
                    交渉成功率 {rate}%
                  </span>
                  {scoutName && <span className="text-cyan-400">担当: {scoutName}</span>}
                  {invBonus > 0 && <span className="text-cyan-400">調査+{invBonus}%</span>}
                  {favBonus > 0 && <span className="text-yellow-400">★絆+{favBonus}%</span>}
                  {(p._pipeStrength || 0) > 0 && <span className="text-purple-400">OBパイプ+{p._pipeStrength >= 3 ? 12 : p._pipeStrength === 2 ? 8 : 5}%</span>}
                  {noRivalBonus > 0 && <span className="text-green-400">競合なし+{noRivalBonus}%</span>}
                </div>
                <div className="ml-11 mt-1.5 text-sm">
                  {success ? (
                    <span className="text-green-400 font-bold">入団が決まりました! キャンプから合流します。</span>
                  ) : rivalResult === 'max_attempts' ? (
                    <span className="text-red-400">
                      交渉回数の上限(3回)に達しました → {destLabel}へ
                    </span>
                  ) : rivalResult === 'declined' ? (
                    <span className="text-gray-400">
                      本人が入団を辞退しました → {destLabel}へ
                    </span>
                  ) : rivalResult ? (
                    <span className="text-gray-400">
                      {destLabel}への入団が決まりました
                    </span>
                  ) : (
                    <span className="text-yellow-500">
                      条件面で折り合いがつきませんでした
                      {(p._negotiationAttempts || 0) < 3
                        ? `（残り${3 - (p._negotiationAttempts || 0)}回交渉可能）`
                        : ''}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-4">
          {remaining > 0 && (
            <button onClick={handleContinue}
              className="btn-primary px-6 py-2.5 rounded-lg text-sm"
            >追加交渉する (残り{remaining}名)</button>
          )}
          <button onClick={() => (remaining > 0 ? setPendingBar('finish') : handleFinalize())}
            className="btn-primary px-6 py-2.5 rounded-lg text-sm"
          >交渉を終了する</button>
        </div>
        {pendingBar === 'finish' && (
          <ConfirmBar
            title="今年のスカウトの交渉を終えますか？"
            detail={`獲得${totalAcquired}名・まだ交渉できる候補${remaining}名`}
            note="終えると取り消せません。今年はもう交渉できません。"
            confirmLabel="交渉を終える"
            confirmClass="btn-warn"
            onConfirm={() => { setPendingBar(null); handleFinalize(); }}
            onCancel={() => setPendingBar(null)}
          />
        )}
      </div>
      </div>
    );
  }

  if (phase === 'confirmed') {
    return (
      <div className="p-4">
        {/* 背景は全幅のまま、本文だけ 7xl で止める（4Kで列が伸びきるのを防ぐ） */}
        <div className="fx-screen max-w-7xl mx-auto">
        <h1 className="text-xl font-bold text-ink mb-4">スカウト入団完了</h1>
        {totalAcquired > 0 ? (
          <div className="mb-5">
            <p className="text-ink-accent font-bold text-base mb-3">今シーズンは{totalAcquired}名を獲得しました</p>
            <div className="space-y-2">
              {allResults.filter(r => r.success).map(({ player: p }, i) => (
                <div key={i} className="flex items-center gap-3 text-sm bg-surface-2 border border-green-700 rounded-lg p-3">
                  <span className="text-yellow-400 font-bold">{POSITION_NAMES[p.position]}</span>
                  <span className="text-white font-bold text-base">{p.name}</span>
                  <span className="text-gray-300">({p.age}歳)</span>
                  <span className="text-cyan-400">{p._scoutSource}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-ink-sub text-base mb-5">今シーズンは選手を獲得しませんでした。</p>
        )}

        {totalAiRecruited > 0 && (
          <div className="mb-5">
            <h2 className="text-base font-bold text-ink mb-3">他チームのスカウト獲得 ({totalAiRecruited}名)</h2>
            {/* 1列で並べると160チーム超で縦4000px近くなり、横は左400pxしか使わない。
                多段にして1〜2画面に収める（情報は減らさない） */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-1">
              {Object.entries(aiResults).map(([team, players]) => (
                <div key={team} className="text-sm text-ink-sub">
                  {team}: {players.map(p => `${p.name}(${POSITION_NAMES[p.position]})`).join(', ')}
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="text-sm text-ink-sub mb-4">
          現在のロスター: {teamData?.players?.length || 0}名
          {totalAcquired > 0 && <span className="text-ink-accent font-bold ml-2">(入団した選手はキャンプから合流します)</span>}
        </p>
        <button onClick={onComplete}
          className="btn-primary px-8 py-2.5 rounded-lg text-base"
        >完了</button>
      </div>
      </div>
    );
  }

  return (
    <div className="p-4">
      {/* 背景は全幅のまま、本文だけ 7xl で止める（4Kで列が伸びきるのを防ぐ） */}
      <div className="fx-screen max-w-7xl mx-auto">
      <h1 className="text-xl font-bold text-ink mb-2">スカウト交渉 - {seasonData?.year || 1}年目</h1>
      <div className="flex items-center gap-5 text-sm text-ink-sub mb-3">
        <span>注目度: <span className={reputation >= 50 ? 'text-ink-accent font-bold' : 'text-ink'}>{reputation}</span></span>
        <span>ランク: <span className="text-ink font-bold">{rank}</span></span>
        <span>ロスター: {teamData?.players?.length || 0}名</span>
        <span>選択中: <span className="text-ink-accent font-bold">{selectedIds.length}名</span></span>
        {totalAcquired > 0 && <span className="text-ink-accent font-bold">獲得済: {totalAcquired}名</span>}
      </div>

      {scouts.length > 0 && (
        <div className="mb-3 p-3 bg-surface-2 rounded-lg border border-gray-700">
          <div className="text-sm text-gray-300 mb-2 font-bold">担当スカウト (交渉成功率に影響)</div>
          <div className="flex gap-2 flex-wrap">
            <button
              onClick={() => { setPendingBar(null); setSelectedScoutId(null); }}
              className={`px-3 py-1.5 rounded text-sm font-bold transition ${
                !selectedScoutId ? 'seg-on' : 'seg'
              }`}
            >指定なし</button>
            {scouts.map(s => {
              const bonus = getScoutNegotiationBonus(s);
              return (
                <button
                  key={s.id}
                  onClick={() => { setPendingBar(null); setSelectedScoutId(s.id); }}
                  className={`px-3 py-1.5 rounded text-sm font-bold transition ${
                    selectedScoutId === s.id ? 'seg-on' : 'seg'
                  }`}
                >
                  {s.name}
                  <span className="text-gray-400 ml-1.5">{s.grade}級</span>
                  <span className={`ml-1.5 ${bonus > 0 ? 'text-green-400' : 'text-gray-400'}`}>
                    交渉{s.abilities?.negotiation || 0}
                  </span>
                  {bonus > 0 && <span className="text-green-400 ml-1">+{bonus}%</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {candidates.length > 0 ? (
        <div className="overflow-x-auto mb-4 bg-surface-2 rounded-lg">
          {/* ⚠ 表の行は背景を持たないので不透明なカードに載せる（明るい地色の上で文字が消える） */}
          <table className="w-full text-sm border-collapse">
            <thead className="bg-surface-2 border-b border-gray-700">
              <tr className="text-left">
                <th className="px-1.5 py-2 w-8"></th>
                <SortHeader {...sortHead} k="rec" label="推薦" />
                <SortHeader {...sortHead} k="name" label="選手名" />
                <SortHeader {...sortHead} k="age" label="齢" />
                <th className="px-1.5 py-2 text-gray-400 whitespace-nowrap">体</th>
                <th className="px-1.5 py-2 text-gray-400 whitespace-nowrap">守備</th>
                <th className="px-1.5 py-2 text-gray-400 whitespace-nowrap min-w-[5rem]">出身</th>
                <SortHeader {...sortHead} k="meet" label="ミ" />
                <SortHeader {...sortHead} k="power" label="パ" />
                <SortHeader {...sortHead} k="eye" label="眼" />
                <SortHeader {...sortHead} k="speed" label="走" />
                <SortHeader {...sortHead} k="defense" label="守" />
                <SortHeader {...sortHead} k="velocity" label="球速" />
                <SortHeader {...sortHead} k="control" label="制" />
                <SortHeader {...sortHead} k="stamina" label="ス" />
                <SortHeader {...sortHead} k="professionalism" label="プ" />
                <SortHeader {...sortHead} k="recovery" label="回" />
                <SortHeader {...sortHead} k="rate" label="交渉%" />
                <SortHeader {...sortHead} k="rivals" label="他球団" />
              </tr>
            </thead>
            <tbody>
              {sortedCandidates.map(player => {
                const selected = selectedIds.includes(player.id);
                const sa = player.scoutedAbilities || {};
                const rate = player.recruitRate || 0;
                const scoutBonus = getScoutNegotiationBonus(selectedScout);
                const adjustedRate = Math.min(95, rate + scoutBonus);
                const favBonus = getFavoriteBonus(teamData, player.id);
                const invBonus = (player._investigationCount || 0) * 7;
                const rec = getScoutRecommendation(player, teamRank, teamData);
                const rivals = estimateRivalCount(player);

                return (
                  <tr
                    key={player.id}
                    onClick={() => toggleSelect(player.id)}
                    className={`cursor-pointer border-b border-gray-800 transition ${
                      selected ? 'bg-green-900/40' : 'hover:bg-gray-600'
                    }`}
                  >
                    <td className="px-1.5 py-2 text-center">
                      <div className="flex items-center gap-1 justify-center">
                        <span className={`inline-block w-4 h-4 rounded border text-xs leading-4 text-center ${
                          selected ? 'bg-green-600 border-green-500 text-white' : 'border-gray-600'
                        }`}>
                          {selected ? '✓' : ''}
                        </span>
                        <button
                          onClick={e => { e.stopPropagation(); setModalPlayer(player); }}
                          className="px-1 py-0.5 rounded text-xs font-bold seg transition"
                        >詳</button>
                      </div>
                    </td>
                    <td className="px-1.5 py-2 text-center">
                      <span className={`font-bold ${recColor(rec)}`}>{rec}</span>
                    </td>
                    <td className="px-1.5 py-2 text-white font-bold whitespace-nowrap">{player.name}</td>
                    <td className="px-1.5 py-2 text-gray-300 text-center">{player.age}</td>
                    <td className="px-1.5 py-2 text-center">
                      <span className={player.physical?.build === 'large' ? 'text-orange-400' : player.physical?.build === 'small' ? 'text-cyan-400' : 'text-gray-300'}>
                        {player.physical?.build === 'large' ? '大柄' : player.physical?.build === 'small' ? '小柄' : '中肉'}
                      </span>
                    </td>
                    <td className="px-1.5 py-2 text-yellow-400 text-center font-bold">{POSITION_NAMES[player.position]}</td>
                    <td className="px-1.5 py-2 text-cyan-400 whitespace-nowrap">{player._scoutSource}</td>
                    <td className="px-1.5 py-2 text-center">{renderVal(sa.batting?.meet)}</td>
                    <td className="px-1.5 py-2 text-center">{renderVal(sa.batting?.power)}</td>
                    <td className="px-1.5 py-2 text-center">{renderVal(sa.batting?.eye)}</td>
                    <td className="px-1.5 py-2 text-center">{renderVal(sa.physical?.speed)}</td>
                    <td className="px-1.5 py-2 text-center">{renderVal(sa.fielding?.defense)}</td>
                    <td className="px-1.5 py-2 text-center">{renderVal(sa.pitching?.velocity, true)}</td>
                    <td className="px-1.5 py-2 text-center">{renderVal(sa.pitching?.control)}</td>
                    <td className="px-1.5 py-2 text-center">{renderVal(sa.pitching?.stamina, false, true)}</td>
                    <td className="px-1.5 py-2 text-center">{renderVal(sa.professionalism)}</td>
                    <td className="px-1.5 py-2 text-center">{renderVal(sa.physical?.recovery)}</td>
                    <td className="px-1.5 py-2 text-center whitespace-nowrap">
                      <span className={`font-bold ${getRateColor(rivals === 0 ? Math.min(95, adjustedRate + 12) : adjustedRate)}`}>
                        {rivals === 0 ? Math.min(95, adjustedRate + 12) : adjustedRate}%
                      </span>
                      {scoutBonus > 0 && <span className="text-green-400 text-xs ml-1">+{scoutBonus}</span>}
                      {invBonus > 0 && <span className="text-cyan-400 text-xs ml-1">調+{invBonus}</span>}
                      {favBonus > 0 && <span className="text-yellow-400 text-xs ml-1">★+{favBonus}</span>}
                      {(player._pipeStrength || 0) > 0 && <span className="text-purple-400 text-xs ml-1">OB</span>}
                      {rivals === 0 && <span className="text-green-400 text-xs ml-1">競合なし</span>}
                      {(player._negotiationAttempts || 0) > 0 && (
                        <span className={`text-xs ml-1 ${player._negotiationAttempts >= 2 ? 'text-red-400' : 'text-orange-400'}`}>
                          残{3 - player._negotiationAttempts}回
                        </span>
                      )}
                    </td>
                    <td className="px-1.5 py-2 text-center">
                      {rivals > 0 ? (
                        <span className={`font-bold ${rivals >= 3 ? 'text-red-400' : rivals >= 2 ? 'text-orange-400' : 'text-yellow-400'}`}>
                          {rivals}社
                        </span>
                      ) : <span className="text-green-600 text-xs">なし</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bg-surface-2 rounded-lg p-8 text-center mb-4">
          <p className="text-gray-300 text-base mb-2">スカウト候補者がいません</p>
          <p className="text-gray-400 text-sm">シーズン中にチーム運営画面からスカウトを派遣してください</p>
        </div>
      )}

      <div className="flex items-center gap-4">
        {/* ⚠ 押した瞬間には交渉しない。交渉は1人3回までの回数を使い、断られた候補はほかの球団に
            取られて一覧から消えるので、帯で決める（以前はこのボタンだけ1回で決まっていた） */}
        <button
          onClick={() => setPendingBar('negotiate')}
          disabled={selectedIds.length === 0}
          className={`px-6 py-2.5 rounded-lg font-bold text-base ${
            'btn-primary'
          }`}
        >交渉開始 ({selectedIds.length}名)</button>
        <button onClick={() => setPendingBar('skip')}
          className="btn-secondary px-4 py-2.5 rounded-lg text-sm"
        >獲得なしで進む</button>
      </div>
      {pendingBar === 'negotiate' && selectedIds.length > 0 && (() => {
        const picked = selectedIds.map(id => candidates.find(c => c.id === id)).filter(Boolean);
        const scoutBonus = getScoutNegotiationBonus(selectedScout);
        return (
          <ConfirmBar
            title={`${picked.length}名と交渉しますか？`}
            detail={selectedScout ? `担当スカウト: ${selectedScout.name}（交渉+${scoutBonus}%）` : '担当スカウト: 指定なし'}
            note="交渉は1人3回まで。断られると、ほかの球団に取られて候補から消えることがあります。取り消せません。"
            confirmLabel="交渉する"
            confirmClass="btn-warn"
            onConfirm={() => { setPendingBar(null); handleNegotiate(); }}
            onCancel={() => setPendingBar(null)}
          >
            <div className="flex flex-wrap gap-x-4 gap-y-0.5">
              {picked.map(p => {
                const rate = Math.min(95, (p.recruitRate || 0) + scoutBonus);
                const shown = estimateRivalCount(p) === 0 ? Math.min(95, rate + 12) : rate;
                return (
                  <span key={p.id} className="whitespace-nowrap">
                    <span className="text-white font-bold">{p.name}</span>
                    <span className="text-gray-300">（{POSITION_NAMES[p.position]}・{shown}%{(p._negotiationAttempts || 0) > 0 ? `・残${3 - p._negotiationAttempts}回` : ''}）</span>
                  </span>
                );
              })}
            </div>
          </ConfirmBar>
        );
      })()}
      {pendingBar === 'skip' && (
        <ConfirmBar
          title={totalAcquired > 0 ? '今年のスカウトを、ここで終えますか？' : '今年のスカウトを、獲得なしで終えますか？'}
          detail={`${totalAcquired > 0 ? `獲得${totalAcquired}名・` : ''}候補${candidates.length}名と交渉せずに終えます`}
          note="終えると取り消せません。今年はもう交渉できません。"
          confirmLabel="終える"
          confirmClass="btn-warn"
          onConfirm={() => { setPendingBar(null); handleSkip(); }}
          onCancel={() => setPendingBar(null)}
        />
      )}
      {modalPlayer && <PlayerDetailModal player={modalPlayer} onClose={() => setModalPlayer(null)} />}
    </div>
    </div>
  );
};

export default CorporateScoutScreen;
