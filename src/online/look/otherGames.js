// ============================================================
// 「動きで見る」の他球場の途中経過（先方 Issue #28 の4段目「中継の小物」）。
//
// サーバー（`projectGameInfo`）が、同じ日のほかの試合の回ごとの得点を試合の詳細に載せる（`otherGamesOf`。保存はしない）。
// 画面は、見ている場面の回に合わせて「何回まで終わったか」の点を出す（`otherScoresAt`）。
// ⚠ ほかの試合は同じ時刻に始まったものとして、見ている回の前の回まで（同じ回の表を見ているときは、その前の回まで）
//    の点を出す。試合が先に終わっていれば「終了」。回ごとの得点の無い古い試合は載せない
// ⚠ 表示だけ。記録は変えない
// ============================================================

/** 載せる試合の数の上限（1日の試合は多くても数試合。帯が長くなりすぎない） */
export const OTHER_GAMES_MAX = 6;

const sameDay = (a, b) => !!a && !!b && a.year === b.year && a.month === b.month && a.day === b.day;

/**
 * 同じ日のほかの試合の回ごとの得点 `[{ away, home, lineScore: { away: [..], home: [..] } }]`（無ければ null）。
 * @param games その年の試合（`records.seasons[year].games` か今季の結果の並び）
 */
export function otherGamesOf(games, game) {
  if (!game?.date) return null;
  const list = Array.isArray(games) ? games : Object.values(games || {});
  const out = [];
  const seen = new Set([String(game.gameId)]);
  for (const g of list) {
    // ⚠ 同じ試合が記録と今季の結果の両方にあることがある（1つだけ載せる）
    if (!g || g === game || seen.has(String(g.gameId)) || !sameDay(g.date, game.date)) continue;
    seen.add(String(g.gameId));
    // ⚠ 今季の結果の並び（`season.results`）は回ごとの得点を `result.lineScore` に持つ
    const ls = g.lineScore ?? g.result?.lineScore;
    if (!Array.isArray(ls?.away) || !ls.away.length) continue;
    out.push({ gameId: g.gameId, away: g.away, home: g.home, lineScore: { away: [...ls.away], home: Array.isArray(ls.home) ? [...ls.home] : [] } });
  }
  out.sort((a, b) => (Number(a.gameId) || 0) - (Number(b.gameId) || 0));
  return out.length ? out.slice(0, OTHER_GAMES_MAX) : null;
}

const sum = (list, n) => list.slice(0, n).reduce((a, v) => a + (Number(v) || 0), 0);

/**
 * 見ている場面の回での、ほかの試合の途中経過 `[{ away, home, awayRuns, homeRuns, label }]`。
 * `label` は「3回終了」「終了」。1回はまだ何も出さない（空の並び）
 */
export function otherScoresAt(others, scene) {
  if (!Array.isArray(others) || !scene?.inning) return [];
  const done = scene.inning - 1;
  if (done < 1) return [];
  return others.map((g) => {
    const innings = Math.max(g.lineScore.away.length, g.lineScore.home.length);
    const over = done >= innings;
    const n = over ? innings : done;
    return { away: g.away, home: g.home, awayRuns: sum(g.lineScore.away, n), homeRuns: sum(g.lineScore.home, n), label: over ? '終了' : `${n}回終了` };
  });
}
