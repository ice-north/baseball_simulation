// 一人用の「打順・守備位置ごとの試合数」と「完投・完封」（先方 Issue #32）。
// ⚠ **決まりはオンラインと同じ**（`server/recordedStats.mjs` の `slots`・`completeGames`・`shutouts`）。
//    打席に立った打順と、DH、打席のときに守っていた位置（投手は数えない）を、選手ごとにその試合で1回ずつ。
//    途中で位置を替えれば両方に1。完投は先発が最後まで1人で投げた試合（引き分け・コールドも数える）、
//    完封は完投して相手を0点。
// ⚠ オンラインはここを使わない（試合の記録から数える）。一人用の日程の試合（`daySimulation.js` が
//    `soloStats` を渡す）と采配の試合だけが数える。並行世界の試合（社会人・大学の裏の試合）は
//    数えない（世界の全選手に項目が付いて保存が膨らむ。年度別の記録にも写る）。
//    自動で消化する大会の試合（都市対抗・大学の全国大会など `autoSimulateGame(…, true)`）も数えない
//    （オンラインもリーグ戦だけ）。采配した試合は大会でも数える（采配の試合はどれも自分の球団の試合）。
// ⚠ 試合の結果・乱数には触れない（数えるだけ）

/** 1試合の帳簿（`球団名:選手id` → { order: Set, pos: Set }） */
export const createSlotLog = () => new Map();

const entryOf = (log, team, id) => {
  const key = `${team}:${id}`;
  let e = log.get(key);
  if (!e) log.set(key, (e = { order: new Set(), pos: new Set() }));
  return e;
};

/**
 * 打席の頭に呼ぶ。`defenders` は守っている野手（投手・DH を除く。呼ぶ側が選ぶ）。
 * 帳簿が無い（数えない試合）なら何もしない。
 */
export function noteAtBatSlots(log, { offense, batter, defense, defenders }) {
  if (!log || !batter) return;
  const order = batter.battingOrder;
  if (order >= 1 && order <= 9) entryOf(log, offense, batter.id).order.add(order);
  if (batter._isDH) entryOf(log, offense, batter.id).pos.add('dh');
  for (const p of defenders || []) {
    if (p?.position && p.position !== 'pitcher') entryOf(log, defense, p.id).pos.add(p.position);
  }
}

/** 守っている野手（投手・DH・打順の無い人を除く。自動の試合の観測 `atBatObserver.js` と同じ選び方） */
export const fieldersOf = (team) =>
  (team?.players || []).filter((p) => p.battingOrder >= 1 && !p._isDH && p.position && p.position !== 'pitcher');

/** 帳簿からその選手の分（無ければ null） */
export const slotsPlayedBy = (log, team, id) => log?.get(`${team}:${id}`) || null;

/**
 * 成績（`seasonStats.batting` など）の `slots` に、その試合の分（`slotsPlayedBy` の答え）を1ずつ足す。
 * 形はオンラインと同じ `{ order: { '1': 試合数 }, pos: { short: 試合数 } }`。出ていなければ項目を作らない
 */
export function addGameSlots(stats, played) {
  if (!stats || !played || !(played.order.size || played.pos.size)) return;
  const slots = (stats.slots ||= { order: {}, pos: {} });
  for (const o of played.order) slots.order[o] = (slots.order[o] || 0) + 1;
  for (const pos of played.pos) slots.pos[pos] = (slots.pos[pos] || 0) + 1;
}

/** 2つの `slots` を足したもの（年度末の通算。どちらも無ければ undefined） */
export function sumSlots(a, b) {
  if (!a && !b) return undefined;
  const out = { order: {}, pos: {} };
  for (const s of [a, b]) {
    for (const k of ['order', 'pos']) {
      for (const [key, n] of Object.entries(s?.[k] || {})) out[k][key] = (out[k][key] || 0) + (n || 0);
    }
  }
  return out;
}

/** 投げた投手の数（1人なら先発の完投）。`pitchingOf(p)` は試合の投手成績（outs・pitches） */
export const pitchersUsedOf = (players, pitchingOf) =>
  (players || []).filter((p) => {
    const q = pitchingOf(p) || {};
    return (q.pitches || q.outs) > 0;
  }).length;
