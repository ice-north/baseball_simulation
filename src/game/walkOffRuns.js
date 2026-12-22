// サヨナラの得点の数え方（自動の試合・采配の試合・オンラインで共通）。
// 9回以降の裏は、勝ち越しの1点が入った時点で試合が終わる。本塁打だけは全員の生還を数える
// （以前は安打・失策で本塁に届いた走者を全員数え、同点の満塁から二塁打で3点差の勝ちになっていた。監査 2026-12-22 D2）

/** 本塁打以外で、この打席に入ってよい点の上限（サヨナラの場面でなければ上限なし） */
export const walkOffRunLimit = ({ inning, isTopInning, score }) =>
  (!isTopInning && inning >= 9 ? Math.max(1, score.away - score.home + 1) : Infinity);

/** サヨナラが決まった後の、後ろの走者（`from` は 0〜2。打者は -1）の塁。前の走者に詰まったら手前で止まる */
export const baseAfterWalkOff = (bases, from, advancement) => {
  let to = Math.min(from + advancement, 2);
  while (to > 0 && bases[to]) to--;
  return to;
};
