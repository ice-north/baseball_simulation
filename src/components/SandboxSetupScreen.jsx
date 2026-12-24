import { tell } from './shell/ask.js';
import React, { useState } from 'react';
import { TEAMS_DATA, LEAGUE_SETTINGS } from '../teams-data.js';
import { rosterShortage } from '../game/lineup.js';
import { addToRoster, addManyToRoster, removeFromRosterById } from '../state/roster.js';
import { POSITION_NAMES, FORM_OPTIONS } from '../utils/constants.js';
import { generateRandomPlayerName } from '../data/playerNames.js';
import { importDraftedPlayers, convertDraftedPlayerToSandboxPlayer } from '../game/saveSystem.js';
import { getObRegistry, convertObToPlayer } from '../game/obRegistry.js';
import NumberInput from './NumberInput.jsx';
import { ScreenShell, ScreenHeader } from './GameUIComponents.jsx';
import BookStage from './motion/BookStage.jsx';
import { NextBar } from './motion/YearBoard.jsx';
import { teamTone } from '../season/teamTone.js';
import ArsenalFields from './ArsenalFields.jsx';
import { reservePlayerIds } from '../state/playerIds.js';

/**
 * 箱庭モード用のデフォルト選手を作成
 */
function createDefaultPlayer(id, position = 'pitcher') {
  const isPitcher = position === 'pitcher';
  const name = generateRandomPlayerName();
  return {
    id,
    name,
    age: 22,
    position,
    battingOrder: 0,
    isStarter: false,
    isTwoWay: false,
    batting: {
      meet: isPitcher ? 30 : 50,
      power: isPitcher ? 25 : 50,
      eye: isPitcher ? 25 : 50,
      bats: 'right',
      steal: isPitcher ? 20 : 50
    },
    physical: {
      speed: isPitcher ? 40 : 50,
      arm: 50,
      throws: 'right',
      bodyStamina: 50,
      recovery: 50
    },
    fielding: {
      defense: isPitcher ? 40 : 50
    },
    catching: {
      lead: position === 'catcher' ? 50 : 30
    },
    pitching: {
      velocity: isPitcher ? 140 : 120,
      control: isPitcher ? 50 : 30,
      stamina: isPitcher ? 100 : 50,
      form: 'overhand',
      arsenal: isPitcher
        ? [{ id: 1, type: 'straight', level: 100 }, { id: 2, type: 'slider', level: 40 }, { id: 3, type: 'curve', level: 30 }]
        : [{ id: 1, type: 'slider', level: 10 }]
    },
    traits: [],
    positionFitness: generateDefaultFitness(position),
    professionalCareer: { isDrafted: false, draftYear: null, draftTeam: null, achievements: [] },
    fatigue: 0,
    experience: 0,
    seasonStats: {
      batting: { games: 0, atBats: 0, hits: 0, doubles: 0, triples: 0, homeruns: 0, rbis: 0, walks: 0, strikeouts: 0, stolenBases: 0 },
      pitching: { games: 0, wins: 0, losses: 0, saves: 0, holds: 0, inningsPitched: 0, runsAllowed: 0, earnedRuns: 0, hits: 0, homeruns: 0, walks: 0, strikeouts: 0, pitches: 0 }
    },
    careerStats: {
      batting: { games: 0, atBats: 0, hits: 0, doubles: 0, triples: 0, homeruns: 0, rbis: 0, walks: 0, strikeouts: 0, stolenBases: 0 },
      pitching: { games: 0, wins: 0, losses: 0, saves: 0, holds: 0, inningsPitched: 0, runsAllowed: 0, earnedRuns: 0, hits: 0, homeruns: 0, walks: 0, strikeouts: 0, pitches: 0 }
    }
  };
}

function generateDefaultFitness(position) {
  const fitness = {
    pitcher: 0, catcher: 0, first: 0, second: 0, third: 0,
    short: 0, left: 0, center: 0, right: 0
  };
  fitness[position] = 100;
  // 近いポジションに適正をつける
  if (position === 'second') { fitness.short = 40; fitness.third = 20; }
  if (position === 'short') { fitness.second = 40; fitness.third = 30; }
  if (position === 'third') { fitness.first = 30; fitness.short = 20; }
  if (position === 'first') { fitness.third = 20; }
  if (position === 'left') { fitness.center = 30; fitness.right = 30; }
  if (position === 'center') { fitness.left = 40; fitness.right = 40; }
  if (position === 'right') { fitness.left = 30; fitness.center = 30; }
  if (position === 'catcher') { fitness.first = 20; }
  return fitness;
}

const POSITIONS = ['pitcher', 'catcher', 'first', 'second', 'third', 'short', 'left', 'center', 'right'];

const SandboxSetupScreen = ({ allTeams, onComplete, generateOptimalLineup, generatePitchingRotation, generateAllTeamsLineup }) => {
  const [activeTeam, setActiveTeam] = useState(allTeams[0]);
  const [editingPlayer, setEditingPlayer] = useState(null);
  const [editFormData, setEditFormData] = useState(null);
  const [, setUpdateTrigger] = useState(0);
  const [showObPicker, setShowObPicker] = useState(false);

  const forceUpdate = () => setUpdateTrigger(prev => prev + 1);

  const team = TEAMS_DATA[activeTeam] || { name: activeTeam, players: [] };

  // 新しいIDを生成
  // 選手追加
  const addPlayer = (position) => {
    const newPlayer = createDefaultPlayer(reservePlayerIds()(), position);
    addToRoster(TEAMS_DATA[activeTeam], newPlayer);
    forceUpdate();
    startEditPlayer(newPlayer);
  };

  // 選手削除
  const removePlayer = (playerId) => {
    if (removeFromRosterById(TEAMS_DATA[activeTeam], playerId)) {
      forceUpdate();
    }
  };

  // 編集開始
  const startEditPlayer = (player) => {
    setEditingPlayer(player);
    setEditFormData(JSON.parse(JSON.stringify(player)));
  };

  const cancelEdit = () => {
    setEditingPlayer(null);
    setEditFormData(null);
  };

  const updateAbility = (category, field, value) => {
    const numValue = Math.max(0, Math.min(100, parseInt(value) || 0));
    setEditFormData(prev => ({
      ...prev,
      [category]: { ...prev[category], [field]: numValue }
    }));
  };

  const savePlayerEdit = () => {
    if (!editFormData || !editingPlayer) return;
    const playerIndex = TEAMS_DATA[activeTeam].players.findIndex(p => p.id === editingPlayer.id);
    if (playerIndex !== -1) {
      TEAMS_DATA[activeTeam].players[playerIndex] = editFormData;
      setEditingPlayer(null);
      setEditFormData(null);
      forceUpdate();
    }
  };

  // ドラフト指名選手をJSONからインポートして現在のチームに追加
  const handleImportDraftedPlayers = () => {
    importDraftedPlayers((importedPlayers) => {
      if (!TEAMS_DATA[activeTeam]) return;
      const nextId = reservePlayerIds();
      const converted = importedPlayers.map(p => {
        const player = convertDraftedPlayerToSandboxPlayer(p, nextId());
        return player;
      });
      addManyToRoster(TEAMS_DATA[activeTeam], converted);
      forceUpdate();
      tell(`ドラフト指名選手を${converted.length}人読み込みました`, `「${activeTeam}」に入りました。`);
    });
  };

  // OB名鑑（歴代の教え子）から現在のチームに追加
  const handleAddOb = (ob) => {
    if (!TEAMS_DATA[activeTeam]) return;
    const player = convertObToPlayer(ob, reservePlayerIds()());
    addToRoster(TEAMS_DATA[activeTeam], player);
    forceUpdate();
  };

  // 全チームの選手数チェック
  // ⚠ 人数だけでなく、打順が組めること（投手1人・野手8人、DH制は9人）も確かめる。
  //    以前は16人いれば始められ、投手ばかりの球団があると開幕後に1日も進めなかった
  const startProblems = () => allTeams.flatMap(teamName => {
    const t = TEAMS_DATA[teamName];
    const players = t?.players || [];
    if (players.length < 16) return [`${teamName}: 選手が${16 - players.length}人足りません（最低16人）`];
    const missing = rosterShortage(players, !!LEAGUE_SETTINGS.useDH);
    return missing.length ? [`${teamName}: 試合を組むのに${missing.join('・')}が足りません`] : [];
  });
  const canStart = () => startProblems().length === 0;

  const pitchers = team.players.filter(p => p.position === 'pitcher');
  const fielders = team.players.filter(p => p.position !== 'pitcher');

  const toneOf = (name) => { const t = teamTone(name); return { '--c': t.solid, '--ct': t.on, '--team': t.solid }; };
  // 選手の札（押すと編集、右端で外す）
  const cards = (list, line) => list.length === 0 ? <p className="book-note">まだいません</p> : (
    <div className="maker-cards">
      {list.map(player => (
        <div key={player.id}>
          <button type="button" className="is-open" onClick={() => startEditPlayer(player)}>
            <b>{player.name}</b><small>{POSITION_NAMES[player.position]}・{player.age}歳</small>
            <span>{line(player)}</span>
          </button>
          <button type="button" className="is-drop" onClick={() => removePlayer(player.id)} aria-label={`${player.name}を外す`} title="外す">✕</button>
        </div>
      ))}
    </div>
  );

  return (
    <ScreenShell>
      <ScreenHeader title="箱庭モード - チーム設定" sub="各チームの選手を自由に設定してください（最低16人/チーム）" />
      <BookStage>
        {/* 球団のタブ（球団の色） */}
        <div className="club-tabs">
          {allTeams.map((teamName) => {
            const count = TEAMS_DATA[teamName]?.players?.length || 0;
            return (
              <button key={teamName} onClick={() => setActiveTeam(teamName)} aria-pressed={activeTeam === teamName} style={toneOf(teamName)}>
                <span>{teamName}</span> <i className={count < 16 ? 'is-short' : undefined}>({count}人)</i>
              </button>
            );
          })}
        </div>

        <div key={activeTeam} className="bg-surface-2 p-4 space-y-3" style={toneOf(activeTeam)}>
          <h2>{team.name} <span className="year-tag">{team.players.length}</span> 人</h2>
          <div className="maker-row">
            <button
              onClick={() => {
                generateOptimalLineup(activeTeam);
                generatePitchingRotation(activeTeam);
                forceUpdate();
              }}
              className="btn-secondary px-3 py-2 text-sm"
            >
              オーダーを自動で組む
            </button>
            <button onClick={() => { generateAllTeamsLineup(); forceUpdate(); }} className="btn-secondary px-3 py-2 text-sm">
              全チーム一括編成
            </button>
            <button onClick={handleImportDraftedPlayers} className="btn-secondary px-3 py-2 text-sm" title="資料室からエクスポートしたドラフト指名選手JSONを読み込み">
              ドラフト指名選手をインポート
            </button>
            <button onClick={() => setShowObPicker(true)} className="btn-secondary px-3 py-2 text-sm" title="これまでプロへ送り出した歴代の教え子を呼び出す">
              OB名鑑から追加
            </button>
          </div>
          <div className="maker-row">
            <span>選手を足す</span>
            {POSITIONS.map(pos => (
              <button key={pos} onClick={() => addPlayer(pos)} className="btn-secondary px-3 py-1.5 text-sm">+ {POSITION_NAMES[pos]}</button>
            ))}
          </div>

          <h3 className="font-bold pt-2">投手（{pitchers.length}人）</h3>
          {cards(pitchers, p => `${p.pitching?.velocity}km/h　制球${p.pitching?.control}　スタミナ${p.pitching?.stamina}`)}
          <h3 className="font-bold pt-2">野手（{fielders.length}人）</h3>
          {cards(fielders, p => `ミート${p.batting?.meet}　パワー${p.batting?.power}　走力${p.physical?.speed}　守備${p.fielding?.defense}`)}
        </div>

        <NextBar>
          <button
            onClick={() => {
              const problems = startProblems();
              if (problems.length > 0) {
                tell('まだ始められません', problems);
                return;
              }
              onComplete();
            }}
            // 押せない理由が分かるよう、無効にはせず押したときに足りないものを出す
            aria-disabled={!canStart()}
            className="btn-primary"
          >
            シーズン開始 →
          </button>
        </NextBar>
      </BookStage>

      <BookStage>
      {/* 選手編集モーダル */}
      {editingPlayer && editFormData && (
        <div className="fx-modal fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4">
          <div className="bg-surface-2 rounded-lg p-5 max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h2>選手編集</h2>
              <button onClick={cancelEdit} className="text-2xl px-2" aria-label="閉じる">✕</button>
            </div>

            {/* 基本情報 */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
              <div>
                <label className="block text-sm font-bold mb-1">名前</label>
                <div className="flex gap-1">
                  <input type="text" value={editFormData.name}
                    onChange={(e) => setEditFormData(prev => ({ ...prev, name: e.target.value }))}
                    className="flex-1 min-w-0" />
                  <button
                    onClick={() => setEditFormData(prev => ({ ...prev, name: generateRandomPlayerName() }))}
                    className="btn-secondary px-2 py-1 rounded text-xs"
                    title="名前をおまかせで決める"
                  >
                    おまかせ
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-sm font-bold mb-1">年齢</label>
                <NumberInput min={16} max={50} value={editFormData.age || 22}
                  onChange={(age) => setEditFormData(prev => ({ ...prev, age }))}
                  className="w-full min-w-0" />
              </div>
              <div>
                <label className="block text-sm font-bold mb-1">ポジション</label>
                <select value={editFormData.position}
                  onChange={(e) => setEditFormData(prev => ({ ...prev, position: e.target.value }))}
                  className="w-full min-w-0">
                  {POSITIONS.map(pos => (
                    <option key={pos} value={pos}>{POSITION_NAMES[pos]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-bold mb-1">打席 / 投げ手</label>
                <div className="flex gap-1">
                  <select value={editFormData.batting?.bats || 'right'}
                    onChange={(e) => setEditFormData(prev => ({ ...prev, batting: { ...prev.batting, bats: e.target.value } }))}
                    className="flex-1 min-w-0">
                    <option value="right">右打</option>
                    <option value="left">左打</option>
                    <option value="switch">両打</option>
                  </select>
                  <select value={editFormData.physical?.throws || 'right'}
                    onChange={(e) => setEditFormData(prev => ({ ...prev, physical: { ...prev.physical, throws: e.target.value } }))}
                    className="flex-1 min-w-0">
                    <option value="right">右投</option>
                    <option value="left">左投</option>
                  </select>
                </div>
              </div>
            </div>

            {/* 能力値 */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
              {/* 打撃 */}
              <div className="bg-gray-700 p-3">
                <h3 className="text-sm font-bold text-white mb-2">打撃</h3>
                {[
                  { key: 'meet', label: 'ミート' },
                  { key: 'power', label: 'パワー' },
                  { key: 'eye', label: '選球眼' },
                  { key: 'steal', label: '盗塁' }
                ].map(({ key, label }) => (
                  <div key={key} className="flex items-center gap-2 mb-1.5">
                    <label className="text-xs text-gray-300 w-14">{label}</label>
                    <NumberInput min={0} max={100} value={editFormData.batting?.[key] || 0}
                      onChange={(v) => updateAbility('batting', key, v)}
                      className="flex-1 min-w-0" />
                  </div>
                ))}
              </div>

              {/* 身体 */}
              <div className="bg-gray-700 p-3">
                <h3 className="text-sm font-bold text-white mb-2">身体</h3>
                {[
                  { key: 'speed', label: '走力' },
                  { key: 'arm', label: '肩力' },
                  { key: 'bodyStamina', label: '体力' },
                  { key: 'recovery', label: '回復' }
                ].map(({ key, label }) => (
                  <div key={key} className="flex items-center gap-2 mb-1.5">
                    <label className="text-xs text-gray-300 w-14">{label}</label>
                    <NumberInput min={0} max={100} value={editFormData.physical?.[key] || 0}
                      onChange={(v) => updateAbility('physical', key, v)}
                      className="flex-1 min-w-0" />
                  </div>
                ))}
              </div>

              {/* 守備・捕手 */}
              <div className="bg-gray-700 p-3">
                <h3 className="text-sm font-bold text-white mb-2">守備</h3>
                <div className="flex items-center gap-2 mb-1.5">
                  <label className="text-xs text-gray-300 w-14">守備力</label>
                  <NumberInput min={0} max={100} value={editFormData.fielding?.defense || 0}
                    onChange={(v) => updateAbility('fielding', 'defense', v)}
                    className="flex-1 min-w-0" />
                </div>
                <div className="flex items-center gap-2 mb-1.5">
                  <label className="text-xs text-gray-300 w-14">Cリード</label>
                  <NumberInput min={0} max={100} value={editFormData.catching?.lead || 0}
                    onChange={(v) => updateAbility('catching', 'lead', v)}
                    className="flex-1 min-w-0" />
                </div>
              </div>
            </div>

            {/* 投手能力 */}
            <div className="bg-gray-700 p-3 mb-4">
              <h3 className="text-sm font-bold text-white mb-2">投球</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
                <div className="flex items-center gap-2">
                  <label className="text-xs text-gray-300 w-10">球速</label>
                  <NumberInput min={80} max={170} value={editFormData.pitching?.velocity || 120}
                    onChange={(velocity) => setEditFormData(prev => ({ ...prev, pitching: { ...prev.pitching, velocity } }))}
                    className="flex-1 min-w-0" />
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs text-gray-300 w-10">制球</label>
                  <NumberInput min={0} max={100} value={editFormData.pitching?.control || 0}
                    onChange={(v) => updateAbility('pitching', 'control', v)}
                    className="flex-1 min-w-0" />
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs text-gray-300 w-14">スタミナ</label>
                  <NumberInput min={0} max={200} value={editFormData.pitching?.stamina || 0}
                    onChange={(stamina) => setEditFormData(prev => ({ ...prev, pitching: { ...prev.pitching, stamina } }))}
                    className="flex-1 min-w-0" />
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs text-gray-300 w-14">フォーム</label>
                  <select value={editFormData.pitching?.form || 'overhand'}
                    onChange={(e) => setEditFormData(prev => ({ ...prev, pitching: { ...prev.pitching, form: e.target.value } }))}
                    className="flex-1 min-w-0">
                    {FORM_OPTIONS.map(o => <option key={o.key} value={o.key}>{o.short}</option>)}
                  </select>
                </div>
              </div>

              {/* 変化球 */}
              <ArsenalFields arsenal={editFormData.pitching?.arsenal}
                onChange={(arsenal) => setEditFormData(prev => ({ ...prev, pitching: { ...prev.pitching, arsenal } }))} />
            </div>

            {/* 守備位置適正 */}
            <div className="bg-gray-700 p-3 mb-4">
              <h3 className="text-sm font-bold text-white mb-2">守備位置適正 (0-100)</h3>
              <div className="grid grid-cols-3 md:grid-cols-5 gap-2">
                {POSITIONS.map(pos => (
                  <div key={pos} className="flex items-center gap-1">
                    <label className="text-xs text-gray-300 w-8">{POSITION_NAMES[pos].slice(0, 2)}</label>
                    <NumberInput min={0} max={100}
                      value={editFormData.positionFitness?.[pos] || 0}
                      onChange={(v) => setEditFormData(prev => ({ ...prev, positionFitness: { ...prev.positionFitness, [pos]: v } }))}
                      className="flex-1 min-w-0 text-center" />
                  </div>
                ))}
              </div>
            </div>

            {/* ボタン */}
            <div className="flex justify-end gap-3">
              <button onClick={cancelEdit} className="px-5 py-2 btn-secondary rounded transition text-sm">キャンセル</button>
              <button onClick={savePlayerEdit} className="btn-primary px-5 py-2 rounded transition text-sm">保存</button>
            </div>
          </div>
        </div>
      )}

      {/* OB名鑑ピッカー: 歴代の教え子を選んでチームに追加 */}
      {showObPicker && (() => {
        const obs = getObRegistry();
        return (
          <div className="fx-modal fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setShowObPicker(false)}>
            <div className="bg-surface-2 rounded-xl border border-gray-700 w-full max-w-3xl flex flex-col" style={{ maxHeight: '85vh' }} onClick={e => e.stopPropagation()}>
              <div className="px-4 py-3 border-b border-gray-700 flex items-center gap-2 flex-shrink-0">
                <h3 className="font-bold">OB名鑑</h3>
                <span className="text-xs text-gray-300">プロへ送り出した歴代の教え子 {obs.length}名</span>
                <span className="text-xs text-gray-300 ml-1">→「{activeTeam}」に追加</span>
                <button onClick={() => setShowObPicker(false)} className="ml-auto text-gray-300 hover:text-white text-xl leading-none px-1">✕</button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-3">
                {obs.length === 0 ? (
                  <div className="text-center py-10 text-gray-300 text-sm">
                    まだOBがいません。<br />
                    <span className="text-gray-300">通常モードでドラフト指名された所属選手がここに蓄積されます。</span>
                  </div>
                ) : (
                  <div className="space-y-1">
                    {obs.map((ob, i) => {
                      const isP = ob.position === 'pitcher';
                      const abil = isP
                        ? `速${ob.pitching?.velocity ?? '-'} 制${ob.pitching?.control ?? '-'} スタ${ob.pitching?.stamina ?? '-'}`
                        : `ミ${ob.batting?.meet ?? '-'} パ${ob.batting?.power ?? '-'} 走${ob.physical?.speed ?? '-'} 守${ob.fielding?.defense ?? '-'}`;
                      return (
                        <div key={`${ob.playerId}-${ob.draftYear}-${i}`} className="flex items-center gap-2 border-b border-gray-700/40 px-2 py-1.5 text-xs">
                          <span className="text-gray-300 w-6 text-center">{POSITION_NAMES[ob.position] || '-'}</span>
                          <span className="text-white font-bold w-24 truncate">{ob.name}</span>
                          <span className="text-gray-300 w-8 text-right tabular-nums">{ob.age}歳</span>
                          <span className="text-gray-300 truncate w-32 hidden md:block">{ob.fromTeam || '—'}</span>
                          <span className="text-amber-300 truncate w-32 hidden lg:block">{ob.npbTeam}</span>
                          <span className="text-gray-200 font-mono tabular-nums flex-1 truncate">{abil}</span>
                          <button
                            onClick={() => handleAddOb(ob)}
                            className="btn-primary px-2 py-1 rounded flex-shrink-0"
                          >
                            追加
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="px-4 py-2 border-t border-gray-700 text-xs text-gray-300 flex-shrink-0">
                指名時点の能力で復元されます。同じ選手を複数回追加することもできます。
              </div>
            </div>
          </div>
        );
      })()}
      </BookStage>
    </ScreenShell>
  );
};

export default SandboxSetupScreen;
