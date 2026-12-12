import React, { useState, useMemo } from 'react';
import { ScreenShell, ScreenHeader } from './GameUIComponents.jsx';
import { SegmentBar, Segments } from './SoloSegments.jsx';
import { POSITION_NAMES } from '../utils/constants.js';
import PlayerDetailModal from './PlayerDetailModal.jsx';
import { formatInnings } from '../utils/physics.js';
import { eraValue } from '../utils/pitchingRates.js';
import {
  NPB_TEAMS_GRID,
  ROUND_ORDER,
  MIN_ERA_OUTS,
} from './hallOfFame/hallOfFameData.js';
import NpbDraftTab from './hallOfFame/NpbDraftTab.jsx';
import RosterTab from './hallOfFame/RosterTab.jsx';
import StatsTab from './hallOfFame/StatsTab.jsx';
import TeamHistoryTab from './hallOfFame/TeamHistoryTab.jsx';
import TournamentsTab from './hallOfFame/TournamentsTab.jsx';
import AlmanacTab from './hallOfFame/AlmanacTab.jsx';
import WatchTab from './hallOfFame/WatchTab.jsx';
import AlumniTab from './hallOfFame/AlumniTab.jsx';

const HallOfFameScreen = ({ hallOfFamePlayers = [], allTeams = {}, teamHistory = [], seasonData, onClose }) => {
  const [activeTab, setActiveTab] = useState('npbdraft');
  const [statCategory, setStatCategory] = useState('avg');
  const [expandedPlayer, setExpandedPlayer] = useState(null);
  const [modalPlayer, setModalPlayer] = useState(null);
  const [refreshWatch, setRefreshWatch] = useState(0);   // 注目リスト解除後の再描画

  // OB名鑑: プロへ送り出した教え子（team.npbAlumni）を年度降順で集約
  const alumniByYear = useMemo(() => {
    const rows = [];
    Object.entries(allTeams || {}).forEach(([teamName, team]) => {
      (team?.npbAlumni || []).forEach(a => rows.push({ ...a, fromTeam: teamName }));
    });
    const byYear = {};
    rows.forEach(a => {
      const y = a.draftYear || 0;
      if (!byYear[y]) byYear[y] = [];
      byYear[y].push(a);
    });
    Object.values(byYear).forEach(list => list.sort((x, y) => (y.draftScore || 0) - (x.draftScore || 0)));
    return Object.keys(byYear)
      .map(Number)
      .sort((a, b) => b - a)
      .map(year => ({ year, players: byYear[year] }));
  }, [allTeams]);
  const alumniTotal = useMemo(
    () => alumniByYear.reduce((s, g) => s + g.players.length, 0),
    [alumniByYear]
  );

  const openModal = (entry) => {
    // draftStats にドラフト時点の能力値スナップショットが入っている
    const ds = entry.draftStats || {};
    const normalized = {
      ...entry,
      physical: { ...(ds.physical || {}), ...(entry.physical || {}), throws: entry.throws || entry.physical?.throws || 'right' },
      batting: { ...(ds.batting || {}), ...(entry.batting || {}), bats: entry.bats || entry.batting?.bats || 'right' },
      fielding: ds.fielding || entry.fielding,
      pitching: ds.pitching || entry.pitching,
      positionFitness: ds.positionFitness || entry.positionFitness,
      traits: ds.traits || entry.traits,
    };
    setModalPlayer(normalized);
  };
  const [selectedTeamForHistory, setSelectedTeamForHistory] = useState(null);
  const [expandedYear, setExpandedYear] = useState(null);
  const [draftHistoryYear, setDraftHistoryYear] = useState(null);
  const [npbDraftYear, setNpbDraftYear] = useState(null);
  const [selectedDraftIndexes, setSelectedDraftIndexes] = useState(() => new Set());

  const toggleDraftSelection = (idx) => {
    setSelectedDraftIndexes(prev => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const getPositionName = (pos) => POSITION_NAMES[pos] || pos;
  const isCorporate = !!seasonData?.settings?.corporateMode;

  // NPBドラフト指名選手（年度別）
  const npbDraftedPlayers = useMemo(() =>
    hallOfFamePlayers.filter(p =>
      p.departureType === 'npb_drafted' || (p.reason && p.reason.includes('NPBドラフト'))
    ).sort((a, b) => (b.year || 0) - (a.year || 0)),
    [hallOfFamePlayers]
  );

  const npbDraftYears = useMemo(() => {
    const years = new Set();
    npbDraftedPlayers.forEach(p => { if (p.year) years.add(p.year); });
    return [...years].sort((a, b) => b - a);
  }, [npbDraftedPlayers]);

  // 選択年のドラフトデータを球団別に整理
  const npbDraftGridData = useMemo(() => {
    if (!npbDraftYear) return null;
    const yearPlayers = npbDraftedPlayers.filter(p => p.year === npbDraftYear);
    const byTeam = {};
    NPB_TEAMS_GRID.forEach(t => { byTeam[t.name] = []; });
    yearPlayers.forEach(p => {
      if (byTeam[p.npbTeam]) byTeam[p.npbTeam].push(p);
    });
    Object.values(byTeam).forEach(list => {
      const ro = {};
      ROUND_ORDER.forEach((r, i) => { ro[r] = i; });
      list.sort((a, b) => (ro[a.draftRound] ?? 99) - (ro[b.draftRound] ?? 99));
    });
    return { byTeam, total: yearPlayers.length, yearPlayers };
  }, [npbDraftYear, npbDraftedPlayers]);

  // 自動的に最新年を選択
  React.useEffect(() => {
    if (npbDraftYears.length > 0 && !npbDraftYear) {
      setNpbDraftYear(npbDraftYears[0]);
    }
  }, [npbDraftYears, npbDraftYear]);

  // 入団記録用
  const draftedPlayers = useMemo(() =>
    hallOfFamePlayers.filter(p =>
      p.departureType === 'npb_drafted' || (p.reason && p.reason.includes('NPBドラフト'))
    ).sort((a, b) => (b.year || 0) - (a.year || 0)),
    [hallOfFamePlayers]
  );

  const allPlayersForStats = useMemo(() => {
    const players = [];
    hallOfFamePlayers.forEach(p => {
      if (p.careerStats) {
        players.push({
          name: p.name, position: p.position,
          teamName: p.teamName || p.team, careerStats: p.careerStats,
          status: p.departureType === 'npb_drafted' ? 'NPB' : '引退',
          age: p.age, yearsPlayed: p.yearsPlayed
        });
      }
    });
    const seenIds = new Set();
    Object.entries(allTeams).forEach(([teamName, team]) => {
      if (!team?.players) return;
      team.players.forEach(p => {
        if (p.id != null && seenIds.has(p.id)) return;
        if (p.id != null) seenIds.add(p.id);
        if (p.careerStats) {
          const sb = p.seasonStats?.batting || {};
          const sp = p.seasonStats?.pitching || {};
          const cb = p.careerStats.batting || {};
          const cpitch = p.careerStats.pitching || {};
          const combinedBatting = {};
          const combinedPitching = {};
          // 数の項目だけ足す（打順・守備位置 `slots` は形が違う。完投・完封は付いた選手にだけある。`gameSlots.js`）
          const sum = (c, s, out) => new Set([...Object.keys(c), ...Object.keys(s)]).forEach(k => {
            if (typeof (c[k] ?? s[k]) === 'number') out[k] = (c[k] || 0) + (s[k] || 0);
          });
          sum(cb, sb, combinedBatting);
          sum(cpitch, sp, combinedPitching);
          players.push({
            name: p.name, position: p.position, teamName,
            careerStats: { batting: combinedBatting, pitching: combinedPitching }, status: '現役',
            age: p.age, yearsPlayed: p.yearsPlayed
          });
        }
      });
    });
    return players;
  }, [hallOfFamePlayers, allTeams]);

  const draftHistoryByYear = useMemo(() => {
    const records = [];
    Object.entries(allTeams).forEach(([teamName, team]) => {
      if (!team?.players) return;
      team.players.forEach(p => {
        if (p.draftInfo) {
          records.push({
            name: p.name, position: p.position, teamName,
            draftYear: p.draftInfo.year, draftRound: p.draftInfo.round,
            draftAge: p.draftInfo.age || p.age,
            source: p.draftInfo.source || '',
            isPitcher: p.position === 'pitcher',
          });
        }
      });
    });
    hallOfFamePlayers.forEach(p => {
      if (p.draftInfo) {
        records.push({
          name: p.name, position: p.position, teamName: p.teamName || p.team,
          draftYear: p.draftInfo.year, draftRound: p.draftInfo.round,
          draftAge: p.draftInfo.age || p.age,
          source: p.draftInfo.source || '',
          isPitcher: p.position === 'pitcher',
        });
      }
    });
    const grouped = {};
    records.forEach(r => {
      if (!grouped[r.draftYear]) grouped[r.draftYear] = [];
      grouped[r.draftYear].push(r);
    });
    Object.values(grouped).forEach(list => list.sort((a, b) => a.draftRound - b.draftRound));
    return grouped;
  }, [allTeams, hallOfFamePlayers]);

  const draftYears = useMemo(() =>
    Object.keys(draftHistoryByYear).map(Number).sort((a, b) => a - b),
    [draftHistoryByYear]
  );

  // ===== 年鑑（歴代タイトル・記録）データ =====
  // teamHistory[].awards（OffSeasonScreenで各年に凍結）から集計する。
  const TITLE_DEFS = [
    { key: 'battingChampion', label: '首位打者', stat: 'avg',        color: 'text-blue-300',   higher: true,  fmt: v => v },
    { key: 'homeRunKing',     label: '本塁打王', stat: 'homeruns',    color: 'text-red-300',    higher: true,  fmt: v => `${v}本` },
    { key: 'rbiKing',         label: '打点王',   stat: 'rbis',        color: 'text-orange-300', higher: true,  fmt: v => `${v}点` },
    { key: 'stolenBaseKing',  label: '盗塁王',   stat: 'stolenBases', color: 'text-emerald-300',higher: true,  fmt: v => `${v}個` },
    { key: 'winsLeader',      label: '最多勝',   stat: 'wins',        color: 'text-green-300',  higher: true,  fmt: v => `${v}勝` },
    { key: 'eraChampion',     label: '最優秀防御率', stat: 'era',     color: 'text-cyan-300',   higher: false, fmt: v => v },
    { key: 'savesLeader',     label: '最多セーブ', stat: 'saves',     color: 'text-purple-300', higher: true,  fmt: v => `${v}S` },
    { key: 'strikeoutKing',   label: '最多奪三振', stat: 'strikeouts',color: 'text-indigo-300', higher: true,  fmt: v => `${v}K` },
  ];

  const almanac = useMemo(() => {
    const withAwards = (teamHistory || []).filter(h => h.awards).sort((a, b) => b.year - a.year);
    // 通算タイトル数（選手別）
    const titleCounts = {}; // name -> { name, team, total, byKey: {key: n} }
    // 歴代シーズン記録（各タイトルの最高値）
    const bestSeason = {}; // key -> { name, team, year, value }
    // 球団別リーグ優勝回数
    const champCounts = {}; // team -> n

    withAwards.forEach(h => {
      TITLE_DEFS.forEach(def => {
        const a = h.awards[def.key];
        if (!a || !a.name) return;
        const rawVal = a[def.stat];
        const num = parseFloat(rawVal);
        // タイトル数
        if (!titleCounts[a.name]) titleCounts[a.name] = { name: a.name, team: a.team, total: 0, byKey: {} };
        titleCounts[a.name].total++;
        titleCounts[a.name].byKey[def.key] = (titleCounts[a.name].byKey[def.key] || 0) + 1;
        titleCounts[a.name].team = a.team; // 最新の所属
        // シーズン記録（防御率は小さいほど良い）
        if (!isNaN(num)) {
          const cur = bestSeason[def.key];
          const better = !cur || (def.higher ? num > cur.value : num < cur.value);
          if (better) bestSeason[def.key] = { name: a.name, team: a.team, year: h.year, value: num, display: def.fmt(rawVal) };
        }
      });
      const champ = h.leagueChampion || h.standings?.[0]?.team;
      if (champ) champCounts[champ] = (champCounts[champ] || 0) + 1;
    });

    const titleRanking = Object.values(titleCounts).sort((a, b) => b.total - a.total).slice(0, 20);
    const champRanking = Object.entries(champCounts).map(([team, n]) => ({ team, n })).sort((a, b) => b.n - a.n);

    // 引退者のセカンドキャリア（監督/コーチ/スカウト）を新しい順に
    const roleOrder = { manager: 0, coach: 1, scout: 2 };
    const secondCareers = (hallOfFamePlayers || [])
      .filter(p => p.secondCareer)
      .map(p => ({
        name: p.name, team: p.secondCareer.team || p.teamName || p.team,
        role: p.secondCareer.role, title: p.secondCareer.title,
        year: p.secondCareer.year ?? p.year ?? 0, position: p.position,
      }))
      .sort((a, b) => (b.year - a.year) || (roleOrder[a.role] - roleOrder[b.role]));

    return { years: withAwards, titleRanking, bestSeason, champRanking, secondCareers };
  }, [teamHistory, hallOfFamePlayers]);

  const battingCategories = [
    { key: 'avg', label: '打率', getValue: (s) => { const ab = s.batting?.atBats || 0; return ab >= 30 ? (s.batting?.hits || 0) / ab : 0; }, format: (v) => v > 0 ? v.toFixed(3) : '.000', minAB: 30 },
    { key: 'hits', label: '安打', getValue: (s) => s.batting?.hits || 0, format: (v) => v },
    { key: 'homeruns', label: 'HR', getValue: (s) => s.batting?.homeruns || 0, format: (v) => v },
    { key: 'rbis', label: '打点', getValue: (s) => s.batting?.rbis || 0, format: (v) => v },
    { key: 'stolenBases', label: '盗塁', getValue: (s) => s.batting?.stolenBases || 0, format: (v) => v },
    { key: 'atBats', label: '打数', getValue: (s) => s.batting?.atBats || 0, format: (v) => v },
  ];

  const pitchingCategories = [
    // inningsPitched はアウト数（3で1回）。防御率は 自責点 × 27 ÷ アウト数、規定は10回＝30アウト。
    { key: 'era', label: '防御率', getValue: (s) => { const outs = s.pitching?.inningsPitched || 0; return outs >= MIN_ERA_OUTS ? eraValue(s.pitching?.earnedRuns, outs) : 999; }, format: (v) => v < 999 ? v.toFixed(2) : '-', ascending: true, minIP: MIN_ERA_OUTS },
    { key: 'wins', label: '勝利', getValue: (s) => s.pitching?.wins || 0, format: (v) => v },
    { key: 'saves', label: 'S', getValue: (s) => s.pitching?.saves || 0, format: (v) => v },
    { key: 'strikeouts', label: '奪三振', getValue: (s) => s.pitching?.strikeouts || 0, format: (v) => v },
    { key: 'inningsPitched', label: '投球回', getValue: (s) => s.pitching?.inningsPitched || 0, format: (v) => (v > 0 ? formatInnings(v) : '0回') },
  ];

  const allCategories = [...battingCategories, ...pitchingCategories];
  const currentCategory = allCategories.find(c => c.key === statCategory) || battingCategories[0];

  const rankings = useMemo(() => {
    const cat = currentCategory;
    let eligible = allPlayersForStats.filter(p => {
      const val = cat.getValue(p.careerStats);
      if (cat.minAB && (p.careerStats.batting?.atBats || 0) < cat.minAB) return false;
      if (cat.minIP && (p.careerStats.pitching?.inningsPitched || 0) < cat.minIP) return false;
      if (cat.ascending) return val < 999;
      return val > 0;
    });
    eligible.sort((a, b) => {
      const va = cat.getValue(a.careerStats);
      const vb = cat.getValue(b.careerStats);
      return cat.ascending ? va - vb : vb - va;
    });
    return eligible.slice(0, 50);
  }, [allPlayersForStats, statCategory, currentCategory]);

  const statusColor = (status) => {
    if (status === '現役') return 'text-green-400';
    if (status === 'NPB') return 'text-yellow-400';
    return 'text-gray-400';
  };

  const teamNames = useMemo(() => {
    const names = new Set();
    teamHistory.forEach(entry => {
      entry.standings?.forEach(s => names.add(s.team));
    });
    Object.keys(allTeams).forEach(t => names.add(t));
    return [...names];
  }, [teamHistory, allTeams]);

  const selectedTeamHistory = useMemo(() => {
    if (!selectedTeamForHistory) return [];
    return teamHistory
      .map(entry => {
        const record = entry.standings?.find(s => s.team === selectedTeamForHistory);
        if (!record) return null;
        return { year: entry.year, ...record };
      })
      .filter(Boolean)
      .sort((a, b) => b.year - a.year);
  }, [selectedTeamForHistory, teamHistory]);

  const yearSummaries = useMemo(() => {
    return [...teamHistory].sort((a, b) => b.year - a.year);
  }, [teamHistory]);

  return (
    <ScreenShell>
        {/* ⚠ 切り替えはチーム情報と同じオンラインの丸い切り替え（X2。`SoloSegments.jsx`）。
            8つあるので見出しの右に詰めず、見出しの下に1列で並べる */}
        <ScreenHeader title="資料室" />
        <SegmentBar className="mb-4">
          <Segments
            label="資料室の区分"
            value={activeTab}
            onChange={setActiveTab}
            items={[
              { id: 'npbdraft', label: 'NPBドラフト' },
              { id: 'roster', label: '入団記録' },
              { id: 'stats', label: '通算成績' },
              { id: 'teamhistory', label: 'チーム成績' },
              { id: 'almanac', label: '年鑑' },
              { id: 'tournaments', label: '大会記録' },
              { id: 'alumni', label: 'OB名鑑' },
              { id: 'watch', label: '注目選手' },
            ]}
          />
        </SegmentBar>

        {/* NPBドラフトタブ（3×4グリッド年度別表示） */}
        {activeTab === 'npbdraft' && <NpbDraftTab getPositionName={getPositionName} npbDraftGridData={npbDraftGridData} npbDraftYear={npbDraftYear} npbDraftYears={npbDraftYears} openModal={openModal} setNpbDraftYear={setNpbDraftYear} />}

        {/* 入団記録タブ（球団別グリッド表示） */}
        {activeTab === 'roster' && <RosterTab draftHistoryByYear={draftHistoryByYear} draftHistoryYear={draftHistoryYear} draftYears={draftYears} getPositionName={getPositionName} isCorporate={isCorporate} setDraftHistoryYear={setDraftHistoryYear} />}

        {/* 通算成績ランキングタブ */}
        {activeTab === 'stats' && <StatsTab battingCategories={battingCategories} currentCategory={currentCategory} getPositionName={getPositionName} openModal={openModal} pitchingCategories={pitchingCategories} rankings={rankings} setStatCategory={setStatCategory} statCategory={statCategory} statusColor={statusColor} />}

        {/* チーム成績タブ */}
        {activeTab === 'teamhistory' && <TeamHistoryTab expandedYear={expandedYear} selectedTeamForHistory={selectedTeamForHistory} selectedTeamHistory={selectedTeamHistory} setExpandedYear={setExpandedYear} setSelectedTeamForHistory={setSelectedTeamForHistory} teamHistory={teamHistory} teamNames={teamNames} yearSummaries={yearSummaries} />}

        {/* 大会記録タブ（全モード） */}
        {activeTab === 'tournaments' && <TournamentsTab seasonData={seasonData} />}

        {activeTab === 'almanac' && <AlmanacTab TITLE_DEFS={TITLE_DEFS} almanac={almanac} seasonData={seasonData} />}

        {/* 注目選手: 高校時代に目を付けた選手を、進路が分かれた後も追い続ける */}
        {activeTab === 'watch' && <WatchTab refreshWatch={refreshWatch} setRefreshWatch={setRefreshWatch} />}

        {/* OB名鑑: プロへ送り出した教え子を能力込みで保存・閲覧 */}
        {activeTab === 'alumni' && <AlumniTab alumniByYear={alumniByYear} alumniTotal={alumniTotal} setModalPlayer={setModalPlayer} />}

        {onClose && (
          <div className="text-center mt-4">
            <button
              onClick={onClose}
              className="bg-gray-700 hover:bg-gray-600 text-white px-6 py-2 rounded-lg text-sm transition"
            >
              戻る
            </button>
          </div>
        )}
      {modalPlayer && <PlayerDetailModal player={modalPlayer} onClose={() => setModalPlayer(null)} />}
    </ScreenShell>
  );
};

export default HallOfFameScreen;
