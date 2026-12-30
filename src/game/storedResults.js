// 終わった試合の結果を日程と結果の一覧に残す形。
// ⚠ 試合の計算が返す結果には、両チームの選手の写し（1試合で約160KB）と試合中の記録が付いている。成績・勝敗投手は
//    試合の直後に付け終えていて、残した後に読む所は無い。前は一人用だけ残したままで、大学の10月のセーブが
//    108MB（うち73MBがこれ）になり、オートセーブのたびに画面が固まっていた（2026-12-30）
export const NOT_STORED = ['homeTeam', 'awayTeam', 'decisionLog', 'pitcherAppearances'];

export function slimResult(result) {
  // 勝敗投手がまだ付いていない古い保存は、写しから数える（`gameInfo.js`）ので残す
  if (!result?.decisions || !NOT_STORED.some((key) => key in result)) return result;
  const rest = { ...result };
  for (const key of NOT_STORED) delete rest[key];
  return rest;
}

/** 前に作った保存を読んだとき: 残っている写しを外す（書き換える） */
export function slimSeasonResults(season) {
  for (const list of [season?.schedule, season?.results]) {
    if (Array.isArray(list)) for (const game of list) if (game?.result) game.result = slimResult(game.result);
  }
}
