// ============================================================
// 試合の分かれ目（先方 Issue #30 の B）: 勝つ見込み（`winExpectancy.js`）がいちばん大きく動いた打席を1〜3つ。
//
// サーバーが試合の詳細を読むときに1試合ぶんだけ数えて載せる（`projectGameInfo` の `turningPoints`。保存しない）。
// 画面（Web の試合の詳細・アプリの試合の詳細）は載ってきた文と数を並べるだけ。
// 采配（代打・継投）があった打席には、その印を文の頭に付ける（`look/liveBoard.js` の `change`）。
// 代打は試合の記録の代打の印（2026-12-13 から）で分かる。印の無い古い試合は打順の巡りからの見立てで、
// 守備固め・代走で入った人の最初の打席も「代打」と出る（`change.sure` が false。ここでは見分けていない）。
// ⚠ 読むのはその打席の1つ目の交代（`change`）だけ。投手交代と代打が重なった打席（`changes`）は継投だけが付く
// ⚠ 打席の記録（`plays`）の無い古い試合は null
// ============================================================
import { liveScenes, basesText } from './look/playByPlay.js';
import { basesBeforeOf } from './look/playMotion.js';
import { liveBoard } from './look/liveBoard.js';
import { homeWinChance } from './winExpectancy.js';

/** 分かれ目に選ぶ、勝つ見込みの動きの下限（10%）と、選ぶ数の上限 */
export const TURN_MIN = 0.1;
export const TURN_MAX = 3;

const stateOf = (scenes, i) => {
  const s = scenes[i];
  const sb = s.scoreBefore || { home: 0, away: 0 };
  return { inning: s.inning, half: s.half, outs: s.outsBefore || 0, bases: basesBeforeOf(scenes, i) || 0, diff: (sb.home || 0) - (sb.away || 0) };
};

/** 試合の最後の結果（本拠地から見て 勝ち1・負け0・引き分け0.5） */
const finalOf = (game, scenes) => {
  const last = scenes[scenes.length - 1]?.score;
  const home = Number.isFinite(game.homeScore) ? game.homeScore : last?.home ?? 0;
  const away = Number.isFinite(game.awayScore) ? game.awayScore : last?.away ?? 0;
  return home > away ? 1 : home < away ? 0 : 0.5;
};

/**
 * 打席ごとの本拠地の勝つ見込み（その打席の前と後）`[{ before, after }]`。
 * 後は次の打席の前（最後の打席の後は試合の結果）
 */
export function winChanceLine(game) {
  const scenes = liveScenes(game);
  if (!scenes.length) return { scenes, line: [] };
  // 同じ場面（回・表裏・アウト・塁・点差）は1回だけ数える（1試合の読みで数十回呼ぶ）
  const memo = new Map();
  const before = scenes.map((_, i) => {
    const st = stateOf(scenes, i);
    const key = `${st.inning}${st.half}${st.outs}${st.bases}:${st.diff}`;
    if (!memo.has(key)) memo.set(key, homeWinChance(st));
    return memo.get(key);
  });
  const end = finalOf(game, scenes);
  return { scenes, line: before.map((b, i) => ({ before: b, after: i + 1 < scenes.length ? before[i + 1] : end })) };
}

/**
 * 試合の分かれ目 `[{ inning, half, team, before, after, text, tactic? }]`（打席の順）。無ければ null。
 * `team` は勝った球団（引き分けは本拠地）の内部名、`before`・`after` はその球団の勝つ見込み（0〜100 の整数）。
 * `tactic` は文に付けた采配の印（`'pinch'` 代打＝攻める側・`'pitcher'` 継投＝守る側）。無い打席は項目ごと無い。
 * `text` は「7回裏 2死一・二塁 代打 田中の左中間へのタイムリー二塁打！」の形（球団名は入れない。画面が短い名前を足す）
 */
export function turningPointsOf(game) {
  if (!game?.plays || !Object.keys(game.plays).length) return null;
  const { scenes, line } = winChanceLine(game);
  if (!scenes.length) return null;
  const board = liveBoard(scenes);
  const end = finalOf(game, scenes);
  const side = end >= 0.5 ? 'home' : 'away';
  const view = (p) => (side === 'home' ? p : 1 - p);
  const picked = line
    .map((w, i) => ({ i, swing: Math.abs(w.after - w.before) }))
    .filter((x) => x.swing >= TURN_MIN)
    .sort((a, b) => b.swing - a.swing || a.i - b.i)
    .slice(0, TURN_MAX)
    .sort((a, b) => a.i - b.i);
  if (!picked.length) return null;
  return picked.map(({ i }) => {
    const s = scenes[i];
    const change = board[i]?.change;
    // ⚠ 采配の印は打者の居る場面だけ（打席の外の進塁の場面に継投が付くと、交代が走塁の手柄のように読める）
    const batted = !!s.batter?.name && s.code !== '走' && s.code !== '刺';
    const kind = !batted ? null : change?.kind === 'pinch' ? 'pinch' : change?.kind === 'pitcher' && change.to?.name ? 'pitcher' : null;
    const tactic = kind === 'pinch' ? '代打 ' : kind === 'pitcher' ? `継投（${change.from?.name || ''}→${change.to.name}）、` : '';
    const who = batted ? `${s.batter.name}の` : '';
    const where = `${s.inning}回${s.half === 'b' ? '裏' : '表'} ${s.outsBefore || 0}死${basesText(basesBeforeOf(scenes, i) || 0)}`;
    return {
      inning: s.inning,
      half: s.half,
      team: game[side],
      before: Math.round(view(line[i].before) * 100),
      after: Math.round(view(line[i].after) * 100),
      text: `${where} ${tactic}${who}${s.phrase || ''}`.trim(),
      ...(kind ? { tactic: kind } : {}),
    };
  });
}
