// 日程画面の右列（社会人以外）: 所属リーグの順位表（2リーグ制・大学の春秋）とプレーオフの表。
// DateProgressScreen.jsx から切り出した。
import { getTeamAbbreviation } from '../../teams-data.js';
import { SoloStandings } from '../home/SoloHomeBoards.jsx';
import { Segments } from '../SoloSegments.jsx';
import { leagueMagic } from '../../season/magicNumber.js';
import { SEASON_PHASES } from '../../season/seasonManager.js';
import { WORLD_DATA } from '../../corporate/worldData.js';
import { INDEPENDENT_LEAGUES } from '../../corporate/independentLeagueData.js';
import { UNIVERSITY_REGIONS } from '../../university/universityTeamsData.js';
import { useMemo } from 'react';
import StandingsTrend from '../../online/StandingsTrend.jsx';
import { standingsTrendOf } from '../../season/standingsTrend.js';

// 順位の推移（先方 Issue #32 の3。オンラインの順位表の下と同じ部品・同じ計算 `standingsTrend.js`）。
// 一人用の球団は見た目の表に色が無いので、リーグの中の並び順で色を振る（球団ごとに毎回同じ色）
const TREND_COLORS = ['#2563eb', '#dc2626', '#16a34a', '#d97706', '#9333ea', '#db2777', '#0891b2', '#65a30d', '#4f46e5', '#ea580c', '#0d9488', '#a16207'];
const trendColorOf = (teams) => {
  const index = new Map([...teams].sort().map((t, i) => [t, i]));
  return (team) => TREND_COLORS[(index.get(team) ?? 0) % TREND_COLORS.length];
};
const SoloTrend = ({ series, userTeamName, year }) => {
  const colorOf = useMemo(() => trendColorOf(Object.keys(series?.teams || {})), [series]);
  return (
    <StandingsTrend series={series} ownTeam={userTeamName} year={year} colorOf={colorOf}
      shortOf={getTeamAbbreviation} testId="solo-standings-trend" />
  );
};

// プレーオフ成績表示コンポーネント
// （順位表の下に出す。日程の中のプレーオフの試合だけを読む）
const renderPlayoffBracket = (seasonData) => {
  const playoffGames = (seasonData.schedule || []).filter(g => g.phase === SEASON_PHASES.PLAYOFFS);
  if (playoffGames.length === 0) return null;
  const playoffFormat = seasonData?.settings?.playoffFormat || 'short';

  // シリーズごとの集計
  const getSeriesData = (seriesId) => {
    const games = playoffGames.filter(g => g.seriesId === seriesId && !g.result?.cancelled);
    if (games.length === 0) return null;
    const firstGame = games.find(g => g.seriesGame === 1);
    if (!firstGame || firstGame.home === 'TBD') return null;
    // seriesGame=1のhomeを「上位チーム」とする
    const team1 = firstGame.home;
    const team2 = firstGame.away;
    let team1Wins = 0, team2Wins = 0;
    const gameResults = games.sort((a, b) => a.seriesGame - b.seriesGame).map(g => {
      if (!g.result) return { game: g.seriesGame, status: 'pending' };
      const homeWon = g.result.homeScore > g.result.awayScore;
      const t1Won = (g.home === team1 && homeWon) || (g.away === team1 && !homeWon);
      if (t1Won) team1Wins++;
      else team2Wins++;
      const t1Score = g.home === team1 ? g.result.homeScore : g.result.awayScore;
      const t2Score = g.home === team2 ? g.result.homeScore : g.result.awayScore;
      return { game: g.seriesGame, t1Score, t2Score, t1Won, status: 'done' };
    });
    const maxGames = games.length;
    const maxWins = maxGames === 1 ? 1 : Math.ceil(maxGames / 2);
    const isComplete = team1Wins >= maxWins || team2Wins >= maxWins;
    const winner = isComplete ? (team1Wins >= maxWins ? team1 : team2) : null;
    return { team1, team2, team1Wins, team2Wins, gameResults, isComplete, winner };
  };

  // シリーズ表示（5戦3勝 or 1戦）
  const renderSeries = (seriesData, title, isFinal = false) => {
    if (!seriesData) return (
      <div className={`rounded-xl p-2.5 text-center border border-dashed ${isFinal ? 'bg-gray-800/40 border-yellow-700/30' : 'bg-gray-800/40 border-gray-600/30'}`}>
        <div className={`text-xs font-bold mb-1 ${isFinal ? 'text-yellow-500' : 'text-gray-400'}`}>{title}</div>
        <div className="text-gray-400 text-xs">準決勝結果待ち</div>
      </div>
    );
    const { team1, team2, team1Wins, team2Wins, gameResults, isComplete, winner } = seriesData;
    const t1Abbr = getTeamAbbreviation(team1);
    const t2Abbr = getTeamAbbreviation(team2);
    return (
      <div className={`rounded-xl overflow-hidden ${
        isFinal ? 'bg-gradient-to-b from-yellow-900/30 to-gray-800 border border-yellow-600/30 shadow-lg shadow-yellow-900/10' :
        isComplete ? 'bg-gray-800/60 border border-gray-700/30' :
        'bg-gradient-to-b from-gray-700 to-gray-800 border border-gray-600/30'
      }`}>
        {/* タイトルバー */}
        <div className={`px-2.5 py-1 ${
          isFinal ? 'bg-gradient-to-r from-yellow-700/40 via-yellow-600/30 to-yellow-700/40' :
          'bg-gradient-to-r from-gray-700 via-gray-600/30 to-gray-700'
        }`}>
          <div className={`text-xs font-bold text-center tracking-wide ${isFinal ? 'text-yellow-400' : 'text-gray-300'}`}>{title}</div>
        </div>
        <div className="p-2.5">
          {/* チーム名と勝敗 */}
          <div className="flex items-center justify-between mb-2">
            <div className={`text-sm font-bold flex-1 text-center ${winner === team1 ? 'text-yellow-300' : winner === team2 ? 'text-gray-400 line-through' : 'text-white'}`}>
              {winner === team1 && <span className="text-xs mr-0.5">👑</span>}{t1Abbr}
            </div>
            <div className="px-2.5">
              <div className="flex items-center gap-1">
                <span className={`font-black text-xl font-mono ${winner === team1 ? 'text-yellow-300' : 'text-white'}`}>{team1Wins}</span>
                <span className="text-gray-400 text-sm">-</span>
                <span className={`font-black text-xl font-mono ${winner === team2 ? 'text-yellow-300' : 'text-white'}`}>{team2Wins}</span>
              </div>
            </div>
            <div className={`text-sm font-bold flex-1 text-center ${winner === team2 ? 'text-yellow-300' : winner === team1 ? 'text-gray-400 line-through' : 'text-white'}`}>
              {winner === team2 && <span className="text-xs mr-0.5">👑</span>}{t2Abbr}
            </div>
          </div>
          {/* 各試合スコア */}
          {gameResults.length > 0 && (
            <div className="space-y-0.5 bg-gray-900/40 rounded-lg p-1.5">
              {gameResults.map(g => (
                <div key={g.game} className={`flex items-center text-xs rounded-md px-1.5 py-0.5 ${g.status === 'done' ? 'bg-gray-800/40' : ''}`}>
                  <span className="w-10 text-gray-400 text-xs">第{g.game}戦</span>
                  {g.status === 'done' ? (
                    <>
                      <span className={`flex-1 text-right font-mono ${g.t1Won ? 'text-green-400 font-bold' : 'text-gray-300'}`}>{g.t1Score}</span>
                      <span className="mx-1.5 text-gray-700">-</span>
                      <span className={`flex-1 text-left font-mono ${!g.t1Won ? 'text-green-400 font-bold' : 'text-gray-300'}`}>{g.t2Score}</span>
                    </>
                  ) : (
                    <span className="flex-1 text-center text-gray-700 text-xs">--- 未消化 ---</span>
                  )}
                </div>
              ))}
            </div>
          )}
          {isComplete && winner && isFinal && (
            <div className="mt-2 text-center py-1.5 bg-yellow-600/20 rounded-lg border border-yellow-600/20">
              <div className="text-xs font-bold text-yellow-400">🏆 {winner} 優勝!</div>
            </div>
          )}
          {isComplete && winner && !isFinal && (
            <div className="mt-1.5 text-center text-xs font-bold text-gray-300">
              {winner} → 決勝進出
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderBracketContainer = (title, content) => (
    <div className="bg-gradient-to-b from-gray-800 to-gray-900 rounded-2xl p-3 shadow-xl border border-gray-700/30 mt-3">
      <h2 className="text-base font-bold mb-3 text-white flex items-center gap-2">
        <div className="w-8 h-8 rounded-lg bg-yellow-600/30 flex items-center justify-center">
          <span className="text-yellow-400 text-sm">🏆</span>
        </div>
        <span>{title}</span>
      </h2>
      {content}
    </div>
  );

  if (playoffFormat === 'tournament') {
    const semi1 = getSeriesData('semi1');
    const semi2 = getSeriesData('semi2');
    const final_ = getSeriesData('final');
    return renderBracketContainer('プレーオフ トーナメント (5戦3勝制)', (
      <div className="flex items-stretch gap-2">
        <div className="flex-1 space-y-2">
          {renderSeries(semi1, '準決勝①')}
          {renderSeries(semi2, '準決勝②')}
        </div>
        <div className="flex items-center">
          <svg width="24" height="100" className="text-gray-400">
            <line x1="0" y1="25" x2="12" y2="25" stroke="currentColor" strokeWidth="1.5"/>
            <line x1="12" y1="25" x2="12" y2="75" stroke="currentColor" strokeWidth="1.5"/>
            <line x1="0" y1="75" x2="12" y2="75" stroke="currentColor" strokeWidth="1.5"/>
            <line x1="12" y1="50" x2="24" y2="50" stroke="currentColor" strokeWidth="1.5"/>
          </svg>
        </div>
        <div className="flex-1 flex items-center">
          {renderSeries(final_, '決勝', true)}
        </div>
      </div>
    ));
  } else if (playoffFormat === 'short') {
    const final_ = getSeriesData('final');
    if (!final_) return null;
    return renderBracketContainer('プレーオフ (3回戦2勝先取)',
      renderSeries(final_, '決勝', true)
    );
  } else {
    // 'full' or fallback
    const final_ = getSeriesData('final');
    if (!final_) return null;
    return renderBracketContainer('プレーオフ (5回戦3勝先取)',
      renderSeries(final_, '決勝', true)
    );
  }
};

const LeagueStandings = ({ seasonData, currentDate, standings, userTeamName, totalGames, headToHeadLeft, isTwoLeague, league1Teams, league2Teams, leagueNamesList, uniStandingsTab, setUniStandingsTab }) => {
  const year = seasonData?.settings?.year || 1;
  // 推移のまとまり: 2リーグ制はリーグごと、ほかは順位表の球団ひとまとめ（大学は春季・秋季で試合を分ける）
  // ⚠ 並びは順位表の並び（standings）から作る。並べ方に名前の決め手が無いので、同率のときに
  //    グラフの右端と順位表がずれないよう、元の並びも順位表に合わせる
  //    （league1Teams などは描くたびに新しい配列なので、中身の文字で覚える）
  const groupKey = isTwoLeague ? `${league1Teams.join(',')}|${league2Teams.join(',')}` : '';
  const trendGroups = useMemo(() => {
    const rows = standings || [];
    if (isTwoLeague) {
      const l1 = new Set(league1Teams), l2 = new Set(league2Teams);
      return Object.fromEntries(rows.filter((s) => l1.has(s.team) || l2.has(s.team)).map((s) => [s.team, l1.has(s.team) ? 'l1' : 'l2']));
    }
    return Object.fromEntries(rows.map((s) => [s.team, 'all']));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTwoLeague, groupKey, standings]);
  const universityMode = !!seasonData?.settings?.universityMode;
  const springRows = seasonData?.springStandings;
  const trend = useMemo(() => {
    const schedule = seasonData?.schedule;
    if (!universityMode) return standingsTrendOf(schedule, trendGroups);
    // 大学は春季と秋季で順位表を作り直す（秋季の試合は `season: 'fall'`。`dayEvents.js`）。
    // 春季の球団は春季の最終の順位表（秋季が始まる前は今の順位表）
    const groupOf = (rows) => Object.fromEntries((rows || []).map((s) => [s.team, 'all']));
    return {
      spring: standingsTrendOf(schedule, groupOf(springRows || standings), { anyPhase: true, include: (g) => g.season !== 'fall' }).all,
      fall: springRows ? standingsTrendOf(schedule, groupOf(standings), { anyPhase: true, include: (g) => g.season === 'fall' }).all : null,
    };
  }, [seasonData?.schedule, trendGroups, universityMode, springRows, standings]);
  // ⚠ 見た目はオンラインのホームの順位表と同じ（#14。`home/SoloHomeBoards.jsx`）
  const renderStandingsTable = (leagueStandings, title, trendSeries = null) => {
    const lLeader = leagueStandings[0];
    const lLeaderWins = lLeader?.wins || 0;
    const lLeaderLosses = lLeader?.losses || 0;
    const { decided: isLChampionDecided, magic: lMagic } = leagueMagic(leagueStandings, totalGames, headToHeadLeft);
    return (
      <div className="online online-desktop online-embed">
        <SoloStandings
          title={title}
          rows={leagueStandings}
          userTeamName={userTeamName}
          gapOf={(team, index) => {
            if (index === 0) return '—';
            const d = ((lLeaderWins - (team.wins || 0)) - (lLeaderLosses - (team.losses || 0))) / 2;
            return d === 0 ? '—' : d.toFixed(1);
          }}
          tagOf={(team, index) => (index !== 0 ? null : isLChampionDecided ? '優勝' : lMagic ? `M${lMagic}` : null)}
          footer={<SoloTrend series={trendSeries} userTeamName={userTeamName} year={year} />}
        />
      </div>
    );
  };

  if (isTwoLeague) {
    const l1 = standings.filter(s => league1Teams.includes(s.team)).sort((a, b) => b.winRate - a.winRate || b.wins - a.wins);
    const l2 = standings.filter(s => league2Teams.includes(s.team)).sort((a, b) => b.winRate - a.winRate || b.wins - a.wins);
    return (
      <div className="space-y-3">
        {renderStandingsTable(l1, `${leagueNamesList[0]} 順位表`, trend.l1)}
        {renderStandingsTable(l2, `${leagueNamesList[1]} 順位表`, trend.l2)}
        {renderPlayoffBracket(seasonData)}
      </div>
    );
  }

  // 大学モード: 春秋制タブ付き順位表
  const isUniversityMode = seasonData?.settings?.universityMode;
  const userLeagueName = isUniversityMode
    ? (UNIVERSITY_REGIONS.find(r => r.id === WORLD_DATA.userLeagueId)?.name || '')
    : (INDEPENDENT_LEAGUES[WORLD_DATA.userLeagueId]?.name || '');
  const curMonth = currentDate?.month || 4;
  const spStandings = seasonData?.springStandings || null;
  const isFallSeason = isUniversityMode && spStandings != null;
  const hasBothSeasons = isUniversityMode && isFallSeason && spStandings?.length > 0;

  if (!isUniversityMode) {
    return (
      <div className="space-y-3">
        {renderStandingsTable(standings, userLeagueName ? `${userLeagueName}　順位` : '順位表', trend.all)}
        {renderPlayoffBracket(seasonData)}
      </div>
    );
  }

  // 大学モード: タブ表示
  const isSummerBreak = !isFallSeason && curMonth >= 7 && curMonth <= 8;
  const isPreFall = !isFallSeason && curMonth >= 9;
  const activeTab = hasBothSeasons ? uniStandingsTab : (isFallSeason ? 'fall' : 'spring');
  const springLabel = (isSummerBreak || isPreFall || isFallSeason) ? '春季最終' : '春季';
  const fallLabel = '秋季';

  const springTableData = hasBothSeasons
    ? [...spStandings].sort((a, b) => b.winRate - a.winRate || b.wins - a.wins)
    : isFallSeason ? [] : [...standings].sort((a, b) => b.winRate - a.winRate || b.wins - a.wins);
  const fallTableData = standings;

  const showingData = activeTab === 'fall' ? fallTableData : springTableData;
  const showingTitle = activeTab === 'fall'
    ? `${userLeagueName ? userLeagueName + '　' : ''}${fallLabel}順位表`
    : `${userLeagueName ? userLeagueName + '　' : ''}${springLabel}順位`;

  return (
    <div className="space-y-3">
      <div className="online online-desktop online-embed">
        <SoloStandings
          title={showingTitle}
          rows={showingData}
          userTeamName={userTeamName}
          withRates={false}
          showGap={activeTab === 'fall'}
          gapOf={(team, index) => {
            if (index === 0) return '—';
            const leader = showingData[0];
            const gbVal = ((leader.wins - team.wins) + (team.losses - leader.losses)) / 2;
            return gbVal > 0 ? gbVal.toFixed(1) : '—';
          }}
          tabs={hasBothSeasons ? (
            <Segments
              label="春季・秋季"
              value={activeTab}
              onChange={setUniStandingsTab}
              items={[{ id: 'spring', label: springLabel }, { id: 'fall', label: fallLabel }]}
            />
          ) : null}
          footer={<SoloTrend key={activeTab} series={activeTab === 'fall' ? trend.fall : trend.spring} userTeamName={userTeamName} year={year} />}
        />
      </div>
      {renderPlayoffBracket(seasonData)}
    </div>
  );
};

export default LeagueStandings;
