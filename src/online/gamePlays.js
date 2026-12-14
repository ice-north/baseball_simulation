// ============================================================
// 回ごとの攻撃（打席の順）。サーバーが残した `game.plays` を読む形にする。
//
// ⚠ いしだ 2026-11-19「過去の成績をみたとき、スコアをクリックすると、その回の攻撃を
//    時系列で表示してほしい」。スコアボードの回の数字を押すと、その半回をここの形で出す。
// ⚠ 中身の作りはサーバーの `inningPlaysOf`（`server/recordedStats.mjs`）。
//    記号の並びは**両方で同じ**にすること（`PLAY_CODES`）。
// ⚠ **前からある試合には `plays` が無い**（打席の記録を残していなかった）。
//    無い試合は押せないようにする（`hasInningPlays`）。
// ============================================================
import { fenceOf, at } from './look/motionField.js';

/** 記号 → 画面の文。⚠ サーバーの `playCode` が出す記号だけを持つ */
export const PLAY_TEXT = {
  本: 'ホームラン',
  三: '三塁打',
  二: '二塁打',
  安: '安打',
  四: '四球',
  死: '死球',
  振: '三振',
  犠: '犠打',
  併: '併殺打',
  失: '失策で出塁',
  凡: '凡退',
  走: '走者が進んで得点',
  刺: '走者がアウト',
};

/**
 * アウトになった打席（色を落とすため。古い試合ではアウトもこれで数える）。⚠ 犠打もアウト1つ
 * ⚠ 2026-11-20 監査: 記号から数えると盗塁死を数えず、振り逃げ・野選を1つと数えて、
 *    約7%の半回が「2死」で終わっていた。いまの試合は行の4つ目（その行で増えたアウト。
 *    サーバーの `e.outs`）を使う。3要素の行（前からある試合）だけ記号から数える。
 */
const OUT_CODES = new Set(['振', '犠', '併', '凡', '刺']);
/** 安打（色を変える。⚠ 四球・死球・失策は安打ではない） */
const HIT_CODES = new Set(['本', '三', '二', '安']);

/**
 * その打席の色の種類（いしだ 2026-11-20「安打なら黄色、打点も付いたら赤色など、
 * 視覚的にわかりやすくして」）。点が入った打席がいちばん強い。
 *   `score` … 点が入った（赤）／`hit` … 安打（黄）／`out` … アウト（落とす）／`plain` … そのほか
 */
export const playTone = (code, runs) =>
  (Number(runs) || 0) > 0 ? 'score' : HIT_CODES.has(code) ? 'hit' : OUT_CODES.has(code) ? 'out' : 'plain';

/** その半回の鍵（「3t」＝3回表・「3b」＝3回裏） */
export const inningKey = (inning, half) => `${inning}${half === 'bottom' ? 'b' : 't'}`;

/** 回ごとの攻撃が残っている試合か（古い試合には無い） */
export const hasInningPlays = (game) =>
  !!game?.plays && Object.keys(game.plays).length > 0;

/**
 * その半回の打席を、画面に出す形へ。
 * @returns `{ team, rows: [{ order, name, code, text, runs, outs }] }`
 *   `order` は打順ではなく**その回の何人目か**、`outs` はその打席が終わったあとのアウト数。
 */
export function inningPlays(game, inning, half) {
  const rows = game?.plays?.[inningKey(inning, half)];
  if (!Array.isArray(rows)) return null;
  const team = half === 'bottom' ? game.home : game.away;
  const players = game.teams?.[team] || [];
  let outs = 0;
  let order = 0;
  return {
    team,
    rows: rows.map(([index, code, runs, rowOuts]) => {
      if (rowOuts != null) outs += Number(rowOuts) || 0;
      // 古い試合（行が3要素）: 記号から数える。⚠ 併殺はアウト2つ
      else if (OUT_CODES.has(code)) outs += code === '併' ? 2 : 1;
      const player = index == null ? null : players[index];
      if (index != null) order += 1;
      return {
        order: index == null ? null : order,
        name: player?.name || (index == null ? null : '（記録なし）'),
        code,
        text: PLAY_TEXT[code] || code,
        runs: Number(runs) || 0,
        outs: Math.min(3, outs),
        tone: playTone(code, runs),
      };
    }),
  };
}

/** その半回に入った点（スコアボードの数字と合うこと） */
export const inningRuns = (game, inning, half) =>
  (game?.plays?.[inningKey(inning, half)] || []).reduce(
    (sum, row) => sum + (Number(row?.[2]) || 0),
    0,
  );

// ============================================================
// 試合結果の図の元データ（打席ごとの結果のマス目・この試合の打球図。先方 Issue #23）。画面は `GameCharts.jsx`。
// アプリの試合の詳細（`GameCharts.kt` の写し。答え合わせは mobile/tools/expect-records.mjs）も同じ答えを出す。
//
// ⚠ どちらも**表示専用**で、試合の記録（`game.plays`）を読むだけ。保存は足さない。
//    行の形は `server/recordedStats.mjs` の `inningPlaysOf`:
//    [打者の番号, 記号, 点, アウト, 塁, 守備位置, 向き, 飛距離, 角度, カウント]
// ⚠ 前からある試合には、`plays` が無い（マス目も出せない）か、打球の記録が無い（打球図を描けない）。
//    その試合では図を描かず「記録がありません」と出す（`hasPlateGrid`・`hasBattedBalls`）。
// ⚠ 打球の点の位置は `placeOf` 1つで決める（試合の図と、のちの選手ごとの図で同じ部品を使い回す）。
// ⚠ 前は `gameCharts.js` に置いていた。アプリが写すので、android.yml の paths に入っている
//    このファイルへ寄せた（先方 Issue #29。前の読み口だけだった `gameCharts.js` は監査26 で消した）
// ============================================================

const HIT = new Set(['本', '三', '二', '安']);
const WALK = new Set(['四', '死']);
/** マス目に書く1字（塁打は数字、そのほかは記号） */
const CELL_TEXT = { 三: '3', 二: '2' };

/** マスの色の種類: 安打＝`hit`（赤）・四死球＝`walk`（青）・アウト＝`out`（灰）・失策出塁＝`error` */
export const cellTone = (code) => (HIT.has(code) ? 'hit' : WALK.has(code) ? 'walk' : code === '失' ? 'error' : 'out');

/** 半回の鍵を試合の順に並べる（「1t」「1b」「2t」…） */
function halfKeys(plays) {
  return Object.keys(plays || {})
    .map((key) => ({ key, inning: parseInt(key, 10), half: key.slice(-1) }))
    .filter((k) => Number.isFinite(k.inning) && (k.half === 't' || k.half === 'b'))
    .sort((a, b) => a.inning - b.inning || (a.half === 't' ? -1 : 1));
}

/**
 * 打席ごとの結果のマス目。球団ごとに、打者を打順（出た順）に並べ、打席の順にマスを付ける。
 * 打席の外の行（「走」「刺」）はマスにしない。
 * @returns `{ [球団名]: [{ index, name, order, cells: [{ inning, code, text, label, tone, runs }] }] }`
 */
export function plateGrid(game) {
  const result = { [game.away]: new Map(), [game.home]: new Map() };
  // 何人目の打者か（球団ごと）。途中で退いた選手は箱の `battingOrder` が 0 になるので、
  // その人の打順は「初めて打席に立ったのが何人目か」から 1〜9 に直す（代打はその打順の下に並ぶ）。
  const seen = { [game.away]: 0, [game.home]: 0 };
  for (const { key, inning, half } of halfKeys(game.plays)) {
    const team = half === 'b' ? game.home : game.away;
    const players = game.teams?.[team] || [];
    for (const row of game.plays[key] || []) {
      if (!Array.isArray(row) || row[0] == null) continue;
      const [index, code, runs] = row;
      const slot = (seen[team]++ % 9) + 1;
      let entry = result[team].get(index);
      if (!entry) {
        const p = players[index];
        entry = {
          index,
          name: p?.name || '（記録なし）',
          order: p?.battingOrder > 0 ? p.battingOrder : slot,
          first: result[team].size,
          cells: [],
        };
        result[team].set(index, entry);
      }
      entry.cells.push({
        inning,
        code,
        text: CELL_TEXT[code] || code,
        label: PLAY_TEXT[code] || code,
        tone: cellTone(code),
        runs: Number(runs) || 0,
      });
    }
  }
  return Object.fromEntries(
    Object.entries(result).map(([team, map]) => [
      team,
      [...map.values()].sort((a, b) => a.order - b.order || a.first - b.first),
    ]),
  );
}

/** マス目を出せる試合か（打席の記録がある試合） */
export const hasPlateGrid = (game) =>
  Object.values(game?.plays || {}).some((rows) => Array.isArray(rows) && rows.length > 0);

/**
 * この試合の打球（前へ飛んだ打席）。打席の記録の6〜9個目（守備位置・向き・飛距離・角度）がある行だけ。
 * @returns `[{ team, name, code, text, kind, dir, dist, la, inning, half }]`
 *   `kind` … `homer`（本塁打）・`hit`（安打）・`error`（失策で出塁）・`out`（アウト）
 */
export function battedBalls(game) {
  const balls = [];
  for (const { key, inning, half } of halfKeys(game?.plays)) {
    const team = half === 'b' ? game.home : game.away;
    const players = game.teams?.[team] || [];
    for (const row of game.plays[key] || []) {
      if (!Array.isArray(row) || row[0] == null) continue;
      const [index, code, , , , pos, dir, dist, la] = row;
      if (!Number.isInteger(pos) || !Number.isFinite(dir) || !Number.isFinite(dist)) continue;
      balls.push({
        team,
        name: players[index]?.name || '（記録なし）',
        code,
        text: PLAY_TEXT[code] || code,
        kind: code === '本' ? 'homer' : HIT.has(code) ? 'hit' : code === '失' ? 'error' : 'out',
        dir,
        dist,
        la: Number(la) || 0,
        inning,
        half,
      });
    }
  }
  return balls;
}

/** 打球図を描ける試合か（古い試合には打球の記録が無い） */
export const hasBattedBalls = (game) => battedBalls(game).length > 0;

/** 図の外側の距離（メートル）。本塁打はフェンスの外、ここまでに収める */
export const SPRAY_REACH = 135;

/**
 * 打球の点の位置（メートル。本塁が原点・一塁側が +x・外野方向が +y）。
 * 本塁打はフェンスの少し外（飛距離がフェンスより長ければその距離）。ほかはフェンスの内側に収める。
 */
export function placeOf(ball) {
  const fence = fenceOf(ball.dir);
  const dist =
    ball.kind === 'homer'
      ? Math.min(SPRAY_REACH, Math.max(ball.dist, fence + 6))
      : Math.max(0, Math.min(ball.dist, fence - 1));
  return at(ball.dir, dist);
}

/** 球団の絞り込み（`'all'` なら全部）をかけた打球 */
export const ballsOf = (balls, team) => (team === 'all' ? balls : balls.filter((b) => b.team === team));
