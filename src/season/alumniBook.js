// 資料室の「OB名鑑」に並べる、プロへ送り出した選手（`team.npbAlumni`）。年度の新しい順、評価の高い順。
// ⚠ `npbAlumni` は**どの球団にも**付く（指名された球団ごと）。自分の教え子は `teamName` で絞る。
//    以前は絞らず、3年遊んだだけで「教え子 205名」と、ほとんどがよその球団の選手だった（監査 2026-12-28）
/** @param {string|null} teamName この球団だけ。null で球界の全部 */
export function alumniByYear(teams, teamName = null) {
  const byYear = new Map();
  for (const [name, team] of Object.entries(teams || {})) {
    if (teamName && name !== teamName) continue;
    for (const a of team?.npbAlumni || []) {
      const y = a.draftYear || 0;
      if (!byYear.has(y)) byYear.set(y, []);
      byYear.get(y).push({ ...a, fromTeam: name });
    }
  }
  return [...byYear].sort((a, b) => b[0] - a[0])
    .map(([year, players]) => ({ year, players: players.sort((x, y) => (y.draftScore || 0) - (x.draftScore || 0)) }));
}
