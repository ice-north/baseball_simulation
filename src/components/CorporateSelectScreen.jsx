import { tell } from './shell/ask.js';
import React, { useState } from 'react';
import { RANK_LABELS, RANK_ORDER } from '../utils/constants.js';
import SelectShell from './select/SelectShell.jsx';
import { WORLDS } from './opening/openingScene.js';
import { teamTone, toneVars } from '../season/teamTone.js';
import TeamCrest from './names/TeamCrest.jsx';
import DecideBar from './select/DecideBar.jsx';
import ModeFigure from './select/ModeFigure.jsx';
import { Roll } from './motion/Roll.jsx';
import { REGIONS, getTeamsByRegion, RANK_ABILITY_RANGE, setTeamDisplayName, resetTeamDisplayName, findTeamNameClash, clearGameSessionTeams, addGameSessionCustomTeam } from '../corporate/corporateTeamsData.js';

const TYPE_LABELS = {
  corporate: { label: '企業', color: 'bg-blue-800 text-blue-200' },
  club: { label: 'クラブ', color: 'bg-green-800 text-green-200' },
  custom: { label: '作成', color: 'bg-purple-800 text-purple-200' },
};

// 就任先を選ぶための判断材料。ランクは「チームの強さ」だが、
// プレイヤーが知りたいのは「どれくらい難しいか」。強いチームほど楽で、
// **クラブはキャンプが無く実践経験も少ない**ぶん1段階難しい
// （corporateInit.js の proChance / standout はクラブを除外している）。
const DIFFICULTY = ['やさしい', 'ふつう', 'ややむずかしい', 'むずかしい', '高難度'];
const difficultyOf = (team) =>
  Math.min(4, (RANK_ORDER[team.rank] ?? 3) + (team.type === 'club' ? 1 : 0));

/** 所属選手の能力の目安（RANK_ABILITY_RANGE と同じ値。クラブは初期能力が低い） */
function strengthOf(team) {
  const r = RANK_ABILITY_RANGE[team.rank] || RANK_ABILITY_RANGE.C;
  const scale = team.type === 'club' ? 0.75 : 1;
  return { min: Math.round(r.min * scale), max: Math.round(r.max * scale), star: r.starChance };
}

// モードごとの性格。**選ぶ前に「何が違うのか」が分かる**ようにする。
// 以前は幅384pxのカードを縦に3枚並べるだけで、1280px画面の左右が空いていた。
const MODES = [
  {
    key: 'university', title: '大学野球', sub: '4年で選手が入れ替わる',
    lead: '春季・秋季リーグを戦い、選手をプロへ送り出す。',
    points: [
      ['選手の集め方', 'スポーツ推薦スカウト'],
      ['育成の期間', '4年で卒業。回転が速い'],
      ['年に2度の優勝機会', '春秋のリーグ戦'],
    ],
    difficulty: 2,
  },
  {
    key: 'corporate', title: '社会人野球', sub: '企業かクラブかで別ゲーム',
    lead: '企業チームまたはクラブチームの監督に就任する。',
    points: [
      ['選手の集め方', 'スカウトで交渉して獲る'],
      ['企業', '予算とスカウトで強化できる'],
      ['クラブ', 'キャンプが無く自然成長のみ'],
    ],
    difficulty: 3,
  },
  {
    key: 'independent', title: '独立リーグ', sub: 'リーグごと作る',
    lead: 'リーグを立ち上げ、トライアウトで選手を集める。',
    points: [
      ['選手の集め方', 'トライアウトで指名'],
      ['自由度', 'チーム数・日程まで設計できる'],
      ['育つ理由', '出場機会そのものが経験値'],
    ],
    difficulty: 2,
  },
];

const DIFF_DOTS = (n) => (
  <span className="inline-flex gap-0.5 align-middle">
    {[0, 1, 2, 3, 4].map(i => (
      <span key={i} className={`mode-dot${i < n ? ' is-on' : ''}`} />
    ))}
  </span>
);

const ModeSelectScreen = ({ onSelectIndependent, onSelectCorporate, onSelectUniversity, onBack }) => {
  const handlers = {
    university: onSelectUniversity, corporate: onSelectCorporate, independent: onSelectIndependent,
  };
  return (
    <SelectShell flat step={1} title="どの球界で始めるか" sub="どれも同じ1つの球界。違うのは、どのチームを操作し、どのカレンダーで進むか" onBack={onBack}>
        <div className="mode-slabs">
          {MODES.map((m, i) => (
            <button key={m.key} type="button" onClick={handlers[m.key]} className={`mode-slab tone-${m.key}`}>
              {/* ⚠ header 要素にしない（ボタンの読み上げの名前から球界の名前が抜ける） */}
              <span className="mode-title"><strong>{m.title}</strong></span>
              <span className="mode-line"><b>{WORLDS[i].line}</b></span>
              <ModeFigure mode={m.key} />
              <span className="mode-lead">{m.lead}</span>
              {/* 3つの軸で並べると、モード間の違いが縦に読み比べられる */}
              <span className="mode-points">{m.points.map(([k, v]) => <span key={k}><b>{k}</b>{v}</span>)}</span>
              <span className="mode-level">難易度の目安 {DIFF_DOTS(m.difficulty)}</span>
              <span className="mode-go" aria-hidden="true"><b>この球界で始める →</b></span>
            </button>
          ))}
        </div>
    </SelectShell>
  );
};

const CorporateTeamSelectScreen = ({ onSelect, onBack }) => {
  const [selectedRegion, setSelectedRegion] = useState(null);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [editingNameId, setEditingNameId] = useState(null);
  const [editNameValue, setEditNameValue] = useState('');
  const [, setRefreshKey] = useState(0);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', city: '' });

  // ゲームセッション用チームをコンポーネント初期化時にクリア（useEffectだとレンダー後で遅い）
  useState(() => { clearGameSessionTeams(); return true; });

  const regionTeams = selectedRegion
    ? getTeamsByRegion(selectedRegion)
    : [];

  const startEditName = (e, team) => {
    e.stopPropagation();
    setEditingNameId(team.id);
    setEditNameValue(team.displayName);
  };

  const saveEditName = (teamId) => {
    if (editNameValue.trim()) {
      // ⚠ 名前はチームの鍵になる。ほかのチームと同じ名前にすると2球団が重なる
      const clash = findTeamNameClash(editNameValue, teamId);
      if (clash) {
        tell(`「${editNameValue.trim()}」はほかのチームが使っています`, '別の名前にしてください。');
        return;
      }
      setTeamDisplayName(teamId, editNameValue.trim());
    }
    setEditingNameId(null);
    setRefreshKey(prev => prev + 1);
  };

  const handleResetName = (e, teamId) => {
    e.stopPropagation();
    resetTeamDisplayName(teamId);
    setRefreshKey(prev => prev + 1);
  };

  const handleConfirm = () => {
    if (selectedTeam) {
      onSelect(selectedTeam);
    }
  };

  const handleCreateTeam = () => {
    if (!createForm.name.trim() || !createForm.city.trim()) {
      tell('チーム名と都市名を入力してください');
      return;
    }
    if (findTeamNameClash(createForm.name)) {
      tell(`「${createForm.name.trim()}」はほかのチームが使っています`, '別の名前にしてください。');
      return;
    }
    const newTeam = addGameSessionCustomTeam({
      name: createForm.name.trim(),
      city: createForm.city.trim(),
      region: selectedRegion,
      type: 'corporate',
      rank: 'D',
    });
    newTeam.displayName = newTeam.name;
    setShowCreateForm(false);
    setCreateForm({ name: '', city: '' });
    setRefreshKey(prev => prev + 1);
    setSelectedTeam(newTeam);
  };

  // 地区選択
  if (!selectedRegion) {
    return (
      <SelectShell mode="corporate" step={2} title="地区を選択" sub="監督として就任する地区を選んでください" onBack={onBack}>
          <div className="pick-grid is-3">
            {REGIONS.map(region => {
              const teams = getTeamsByRegion(region.id);
              const corpCount = teams.filter(t => t.type === 'corporate').length;
              const clubCount = teams.filter(t => t.type === 'club').length;
              return (
                <button
                  key={region.id}
                  onClick={() => setSelectedRegion(region.id)}
                  className="pick-card"
                >
                  <span className="pick-card-head"><strong>{region.name}</strong><span className="pick-facts"><span><span className="select-count"><Roll value={teams.length} /></span>チーム</span></span></span>
                  <span className="select-ratio" aria-hidden="true"><i style={{ flexGrow: corpCount }} /><i style={{ flexGrow: clubCount }} /></span>
                  <small>企業 {corpCount}　クラブ {clubCount}</small>
                </button>
              );
            })}
          </div>
      </SelectShell>
    );
  }

  // チーム選択
  // ⚠ ここは共通カード（`TeamSelectCard`）に置き換えないこと。行の中に
  //    改名・初期化の操作を持っていて、置き換えると機能が落ちる。
  //    外枠と質感だけ他の選択画面と揃える。
  return (
    <SelectShell
      title={`${REGIONS.find(r => r.id === selectedRegion)?.name} のチーム`}
      sub={`監督として就任するチームを選んでください（全${regionTeams.length}チーム）`}
      fitHeight={false}
      onBack={() => { setSelectedRegion(null); setSelectedTeam(null); }}
      backLabel="地区選択に戻る"
      mode="corporate"
      step={3}
      decide={selectedTeam && (
        <DecideBar
          id={selectedTeam.id}
          name={selectedTeam.displayName}
          rank={selectedTeam.rank}
          note={`${TYPE_LABELS[selectedTeam.type]?.label || 'クラブ'}・${selectedTeam.city}・${DIFFICULTY[difficultyOf(selectedTeam)]}`}
          label={`${selectedTeam.displayName}（${selectedTeam.city}）で開始`}
          onDecide={handleConfirm}
        />
      )}
    >

        <div className="pick-grid is-2 is-rows">
          {regionTeams.map(team => {
            const typeInfo = TYPE_LABELS[team.type] || TYPE_LABELS.club;
            const isClub = team.type === 'club';
            const isSelected = selectedTeam?.id === team.id;
            const diff = difficultyOf(team);
            const st = strengthOf(team);
            return (
              <div
                key={team.id}
                onClick={() => { if (editingNameId !== team.id) setSelectedTeam(team); }}
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) setSelectedTeam(team); }}
                className={`corp-pick${isSelected ? ' is-picked' : ''}`}
                style={toneVars(teamTone(team.displayName))}
              >
                {editingNameId === team.id ? (
                  <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
                    <input
                      type="text"
                      value={editNameValue}
                      onChange={(e) => setEditNameValue(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') saveEditName(team.id); if (e.key === 'Escape') setEditingNameId(null); }}
                      className="bg-gray-700 border border-gray-500 text-white px-2 py-1 rounded flex-1 min-w-0 focus:border-blue-400 focus:outline-none text-sm"
                      autoFocus
                    />
                    <button onClick={() => saveEditName(team.id)} className="btn-primary px-2 py-1 rounded text-xs shrink-0">保存</button>
                    <button onClick={() => setEditingNameId(null)} className="text-gray-300 hover:text-white text-xs shrink-0">取消</button>
                  </div>
                ) : (
                  <>
                    <div className="corp-name">
                      <b className="pick-rank">{team.rank}</b>
                      <TeamCrest name={team.displayName} size={30} />
                      <strong>{team.displayName}</strong>
                      <em className={isClub ? 'is-club' : undefined}>{typeInfo.label}</em>
                      <span>{team.city}</span>
                      <span className="corp-tools">
                        {!team.isCustom && <button type="button" onClick={(e) => startEditName(e, team)} className="corp-rename">改名</button>}
                        {team.displayName !== team.name && <button type="button" onClick={(e) => handleResetName(e, team.id)}>戻す</button>}
                      </span>
                    </div>
                    {/* 就任先を決めるための材料。ランクだけでは中身が分からなかった */}
                    <div className="corp-facts">
                      <span>{RANK_LABELS[team.rank]}</span>
                      <span>戦力<b>{st.min}〜{st.max}</b></span>
                      <span>主力級<b>{Math.round(st.star * 100)}%</b></span>
                      {team.budget != null && <span>予算<b>{team.budget}</b></span>}
                      <span>{DIFFICULTY[diff]}</span>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
        <div className="pick-note">
          戦力＝所属選手の能力の目安 ／ 主力級＝突出した選手が出る確率 ／
          クラブはキャンプが無く成長も遅いぶん難しい
        </div>

        {/* チーム作成（企業チーム・Dランク固定、Dクラブ1つと自動入れ替え） */}
        {showCreateForm ? (
          <div className="mt-4 bg-[#143250] p-5">
            <h3 className="text-white font-bold mb-1">企業チームを立ち上げる</h3>
            <p className="text-gray-300 text-xs mb-3">Dランクからのスタート。Dランクのクラブチーム1つと入れ替わります。</p>
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <label className="text-gray-300 text-xs">チーム名</label>
                <input
                  type="text"
                  value={createForm.name}
                  onChange={(e) => setCreateForm(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full bg-gray-700 border border-gray-600 text-white px-3 py-2 rounded focus:border-purple-400 focus:outline-none"
                  placeholder="例: 札幌ベアーズ"
                  autoFocus
                />
              </div>
              <div>
                <label className="text-gray-300 text-xs">所在都市</label>
                <input
                  type="text"
                  value={createForm.city}
                  onChange={(e) => setCreateForm(prev => ({ ...prev, city: e.target.value }))}
                  className="w-full bg-gray-700 border border-gray-600 text-white px-3 py-2 rounded focus:border-purple-400 focus:outline-none"
                  placeholder="例: 札幌"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={handleCreateTeam} className="btn-secondary px-4 py-2 rounded transition">作成してゲーム開始</button>
              <button onClick={() => setShowCreateForm(false)} className="text-gray-300 hover:text-white px-4 py-2">取消</button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setShowCreateForm(true)}
            className="pick-new"
          >
            + 企業チームを立ち上げる（Dランクスタート）
          </button>
        )}

    </SelectShell>
  );
};

export { ModeSelectScreen, CorporateTeamSelectScreen };
