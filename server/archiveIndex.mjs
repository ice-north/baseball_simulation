import { projectPlayerInfo, projectTeamInfo } from './projection.mjs';
import { storedGame, statisticsContext, slimGame } from './recordedViews.mjs';
import { seasonDigestOf } from './storage/seasonGuard.mjs';

/**
 * 前の索引をそのまま使う年（`buildArchiveIndex` の `retainedYears`）。本番の保存と検査用の保存で共通。
 * - 終わった年: 記録の締めの印（`archiveToken`）が前の索引と同じなら使い回す
 * - **今季**: 試合を読まなかった（軽い読みで番人のまま。`seasonDigestOf`）なら、命令は試合を
 *   変えていない（変えれば番人に触れて読み直す）ので前の索引を使う。⚠ 監査25: 軽い読みで今季の試合を
 *   読まなくした（監査23 判断1）あと、名前の変更など索引を作り直す命令は、今季の試合の索引を
 *   作るときに番人に触れて、塊まで読んで命令をやり直していた（読み2回。検査用の保存は索引を作らず見逃した）
 */
export function retainedArchiveYears(bundle, previous) {
  const league = bundle?.league;
  if (!league || !(previous?.version === 2 || previous?.version === 3)) return [];
  const year = league.season?.year;
  return Object.keys(previous.games || {}).filter((key) => {
    const season = league.records?.seasons?.[key];
    if (Number(key) === year)
      // ⚠ 番人かは WeakMap で見る（`games` を読むと番人に触れる）
      return previous.version === 3 && !!seasonDigestOf(season?.games);
    return (
      Number(key) < year &&
      !!season?.archiveToken &&
      previous.games[key].finalizedToken === season.archiveToken
    );
  });
}
export function buildArchiveIndex(bundle, retainedYears = []) {
  const league = bundle.league;
  if (!league) return null;
  const players = {};
  // ⚠ 成績の文脈（全試合をなめて作る）は全員で1つ。1人ごとに作ると
  //    参加者×24人ぶん、保存のたびに全試合をなめ直す
  const context = league.members.length ? statisticsContext(league) : null;
  for (const member of league.members) {
    players[member.userId] = {};
    for (const p of league.game.teams[member.teamName].players) {
      const info = projectPlayerInfo(bundle, member.userId, p.id, context);
      delete info.revision;
      players[member.userId][p.id] = info;
    }
  }
  const teams = buildTeamsIndex(bundle, context);
  const games = {};
  const years = new Set([
    league.season.year,
    ...Object.keys(league.records?.seasons || {}).map(Number),
  ]);
  for (const year of years) {
    if (retainedYears.includes(String(year))) continue;
    const ids = new Set(
      Object.keys(league.records?.seasons?.[year]?.games || {}),
    );
    if (year === league.season.year)
      for (const game of league.season.results) ids.add(String(game.gameId));
    // 勝敗投手は id と名前だけ（`slimGame`。索引が試合の数×約4KB 軽くなる）
    games[year] = Object.fromEntries(
      [...ids].map((id) => [id, slimGame(storedGame(league, id, year))]),
    );
  }
  return { players, teams, games };
}
/**
 * 球団の索引（他球団を開いたときの球団情報）だけ。
 * ⚠ 球団情報には**今の起用**（打順・ローテ・役割）が入るので、編成の保存でも作り直す。
 *    選手・試合の索引（全試合をなめて重い）は編成の保存では変わらないので、
 *    保存側は `archiveUnchanged` のときこれだけ作り直す（`supabaseStore.attemptCommand`）
 */
export function buildTeamsIndex(bundle, context = undefined) {
  const league = bundle.league;
  if (!league) return null;
  // ⚠ 成績の文脈は全球団で1つ（球団ごとに作ると、球団の数だけ全試合をなめ直す）
  if (context === undefined)
    context = league.members.length ? statisticsContext(league) : null;
  return Object.fromEntries(
    (league.members.length ? league.season.settings.teamNames : []).map(
      (name) => [name, projectTeamInfo(bundle, league.members[0].userId, name, context)],
    ),
  );
}
export function archiveReferences(meta) {
  return new Set(
    [meta, ...(meta?.previous || [])]
      .filter(Boolean)
      .flatMap((index) => [
        index.players?.path,
        index.teams?.path,
        // 年ごとの試合の索引は塊（`blocks`）に分けて上げる。前の形は `path` 1つ
        ...Object.values(index.games || {}).flatMap((x) =>
          x?.blocks ? Object.values(x.blocks).map((b) => b?.path) : [x?.path],
        ),
      ])
      .filter(Boolean),
  );
}
