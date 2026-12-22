// 伸びた選手の目玉を選ぶ（一人用のキャンプの結果とまとめ）。
// 体づくりの能力はほぼ全員が +2〜4 伸び、野球の能力（多くは +1）に必ず勝つので、ほかに伸びたものが無いときだけ出す。
// ⚠ サブ練習の伸びには `stat` が無く、`statName` だけが入っている（`campTraining.js` の `pushGrowth`）。両方で見分ける
const BODY = new Set(['bodyStamina', 'recovery', 'muscle', 'stamina', '体力', '回復', '回復力', '体幹', 'スタミナ']);
const weight = (g) => (BODY.has(g.stat) || BODY.has(g.statName) ? g.growth - 1000 : g.growth);

/**
 * 1人につき一番よく伸びた能力を1つ選び、覚醒 → 伸びの大きい順に並べて上から `count` 人。
 * 球種の習得は前の値が無く「駆け上がる」形にならないので入れない（表の札で見せる）。
 * @param entries `[{ player, growths: [{ stat, statName, before, after, growth, isAwakening }] }]`
 */
export function growthPicks(entries, count = 3) {
  const better = (a, b) => (Number(!!b.isAwakening) - Number(!!a.isAwakening)) || (weight(b) - weight(a));
  return entries
    .map(({ player, growths }) => {
      const best = growths.filter((g) => g.growth > 0 && g.stat !== 'newpitch').sort(better)[0];
      return best && { ...best, id: player.id, name: player.name };
    })
    .filter(Boolean)
    .sort(better)
    .slice(0, count);
}
