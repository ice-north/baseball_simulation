// 日程画面の左列: 個人成績ランキング（打撃・投手の各部門の上位5人）。
// DateProgressScreen.jsx から切り出した。
import { TEAMS_DATA } from '../../teams-data.js';
import { SoloLeaders } from '../home/SoloHomeBoards.jsx';
import { Segments } from '../SoloSegments.jsx';
import { leagueTeamsOf, qualifierOf } from '../leagueScope.js';
import { eraOf } from '../../utils/pitchingRates.js';
import { shownSeason } from '../../season/shownStats.js';

const PlayerRankings = ({ seasonData, userTeamName, isTwoLeague, league1Teams, league2Teams, leagueNamesList, rankingLeague, setRankingLeague }) => {
  const allPlayers = [];
  const seenIds = new Set();
  const leagueTeamSet = leagueTeamsOf(seasonData, userTeamName);
  Object.entries(TEAMS_DATA || {}).forEach(([teamName, team]) => {
    if (!team?.players) return;
    if (leagueTeamSet.size > 0 && !leagueTeamSet.has(teamName)) return;
    if (isTwoLeague && rankingLeague === 'l1' && !league1Teams.includes(teamName)) return;
    if (isTwoLeague && rankingLeague === 'l2' && !league2Teams.includes(teamName)) return;
    team.players.forEach(p => {
      if (p.id != null && seenIds.has(p.id)) return;
      if (p.id != null) seenIds.add(p.id);
      allPlayers.push({ ...p, teamName });
    });
  });

  // 規定は選手成績の画面・タイトル判定と同じ式（別々に持つと「ランキング1位」と「◯◯王」が別人になる）
  const qualifier = qualifierOf(seasonData);
  const battingQualified = allPlayers.filter(p => qualifier.bat(p, p.teamName));
  const pitchingQualified = allPlayers.filter(p => qualifier.pit(p, p.teamName));

  // ⚠ 打数0（規定打席に届いても全部四死球・犠飛）は打率が NaN になり並びが乱れる（監査 2026-12-02）
  const avgRanking = [...battingQualified]
    .filter(p => (shownSeason(p)?.batting.atBats || 0) > 0)
    .map(p => ({ ...p, value: shownSeason(p)?.batting.hits / shownSeason(p)?.batting.atBats }))
    .sort((a, b) => b.value - a.value).slice(0, 5);

  const hrRanking = [...allPlayers]
    .filter(p => (shownSeason(p)?.batting?.homeruns || 0) > 0)
    .map(p => ({ ...p, value: shownSeason(p)?.batting.homeruns }))
    .sort((a, b) => b.value - a.value).slice(0, 5);

  const rbiRanking = [...allPlayers]
    .filter(p => (shownSeason(p)?.batting?.rbis || 0) > 0)
    .map(p => ({ ...p, value: shownSeason(p)?.batting.rbis }))
    .sort((a, b) => b.value - a.value).slice(0, 5);

  const eraRanking = [...pitchingQualified]
    .map(p => ({ ...p, value: eraOf(shownSeason(p)?.pitching) }))
    .sort((a, b) => a.value - b.value).slice(0, 5);

  const winRanking = [...allPlayers]
    .filter(p => (shownSeason(p)?.pitching?.wins || 0) > 0)
    .map(p => ({ ...p, value: shownSeason(p)?.pitching.wins }))
    .sort((a, b) => b.value - a.value).slice(0, 5);

  const soRanking = [...allPlayers]
    .filter(p => (shownSeason(p)?.pitching?.strikeouts || 0) > 0)
    .map(p => ({ ...p, value: shownSeason(p)?.pitching.strikeouts }))
    .sort((a, b) => b.value - a.value).slice(0, 5);

  const battingRankings = [
    { title: '打率', rows: avgRanking, format: v => v.toFixed(3).replace(/^0\./, '.') },
    { title: '本塁打', rows: hrRanking, format: v => v },
    { title: '打点', rows: rbiRanking, format: v => v },
  ];

  const pitchingRankings = [
    { title: '防御率', rows: eraRanking, format: v => v.toFixed(2) },
    { title: '勝利', rows: winRanking, format: v => v },
    { title: '奪三振', rows: soRanking, format: v => v },
  ];

  const hasAnyData = [...battingRankings, ...pitchingRankings].some(r => r.rows.length > 0);
  if (!hasAnyData && !isTwoLeague) return <div className="home-blank"><b>まだ記録がありません</b><p>試合が始まると、打率や防御率の上位の選手が並びます。</p></div>;

  // ⚠ 見た目はオンラインのホームの個人成績ランキングと同じ（#14。`home/SoloHomeBoards.jsx`）
  return (
    <div className="online online-desktop online-embed mt-3">
      <SoloLeaders
        userTeamName={userTeamName}
        note={qualifier.note}
        empty={!hasAnyData}
        tabs={isTwoLeague ? (
          <Segments
            label="ランキングのリーグ"
            value={rankingLeague}
            onChange={setRankingLeague}
            items={[
              { id: 'all', label: '全体' },
              { id: 'l1', label: leagueNamesList[0] },
              { id: 'l2', label: leagueNamesList[1] },
            ]}
          />
        ) : null}
        sections={[
          { id: 'batting', label: '打撃部門', boxes: battingRankings },
          { id: 'pitching', label: '投手部門', boxes: pitchingRankings },
        ]}
      />
    </div>
  );
};

export default PlayerRankings;
