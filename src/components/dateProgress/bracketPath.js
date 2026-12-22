/**
 * 自分のチームの勝ち上がりの道（SVG の path の d）。出ていない・まだ1つも進んでいなければ null。
 * 勝った試合（と不戦の回）は次の回の入口まで進み、負けた・まだの試合の手前で止まる。
 * 位置は描く側と同じ計算を受け取る（`teamY(回, 試合, 上か)`・`midY(回, 試合)`）
 */
export function championPath(rounds, team, { teamY, midY, left, step, tail }) {
  let d = '';
  for (let ri = 0; ri < rounds.length; ri++) {
    const mi = rounds[ri].findIndex((m) => m.team1 === team || m.team2 === team);
    if (mi < 0) { if (d) break; continue; }
    const m = rounds[ri][mi];
    if (m.winner !== team) break;
    const x = left + ri * step, mid = midY(ri, mi), last = ri === rounds.length - 1;
    const bye = m.isBye && !(m.team1 && m.team2);
    if (!d) d = `M${x} ${bye ? mid : teamY(ri, mi, m.team1 === team)}`;
    if (!bye) d += ` H${x + step / 2} V${mid}`;
    d += ` H${last ? x + step / 2 + tail : x + step}`;
  }
  return d || null;
}
