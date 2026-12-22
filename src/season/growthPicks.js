// 伸びた選手の目玉を選ぶ（一人用のキャンプの結果とまとめ）。
// 体づくりの能力はほぼ全員が大きく伸びる（基礎体力）ので、半分に見る。そのままだと目玉が毎回「体力」になる
const BODY = new Set(['bodyStamina', 'recovery', 'muscle', 'stamina']);
const weight = (g) => (BODY.has(g.stat) ? g.growth / 2 : g.growth);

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
