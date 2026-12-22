// チームランキングの勝敗。
import { WORLD_DATA } from '../corporate/worldData.js';

// 全ての「順位表」ソースを走査し、チーム名→通算成績のマップを作る。
// 同じチームが複数箇所（レギュラーシーズン＋春秋リーグ等）にあれば全て合算。
// TEAMS_DATA上の team.wins 直接カウントもあれば拾う（トーナメント勝ち星等）。
export const buildStandingsMap = (seasonData) => {
  const map = {};
  const add = (s) => {
    if (!s?.team) return;
    const w = s.wins || 0, l = s.losses || 0, d = s.draws || 0, gp = s.gamesPlayed || (w + l + d);
    if (w + l + d + gp === 0) return;
    if (!map[s.team]) map[s.team] = { wins: 0, losses: 0, draws: 0, gamesPlayed: 0 };
    map[s.team].wins += w;
    map[s.team].losses += l;
    map[s.team].draws += d;
    map[s.team].gamesPlayed += gp;
  };
  (seasonData?.standings || []).forEach(add);
  // 自分のリーグは `seasonData` と `WORLD_DATA` の両方にあるので、同じ顔ぶれの順位表は足さない
  const shown = [seasonData?.standings, seasonData?.springStandings]
    .filter(t => t?.length).map(t => new Set(t.map(s => s.team)));
  const addTable = (table) => {
    if (!table?.length) return;
    if (shown.some(set => set.size === table.length && table.every(s => set.has(s.team)))) return;
    table.forEach(add);
  };
  Object.values(WORLD_DATA.independentLeagues || {}).forEach(ld => addTable(ld?.standings));
  Object.values(WORLD_DATA.universityLeagues || {}).forEach(ld => {
    ['spring', 'fall'].forEach(season => {
      addTable(ld?.[season]?.standings);
      addTable(ld?.[season]?.standingsA);
      addTable(ld?.[season]?.standingsB);
    });
  });
  return map;
};
