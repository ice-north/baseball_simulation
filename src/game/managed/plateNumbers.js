// 采配の試合で、終わった打席の前と後の数字（打率・防御率など）を出す。読むだけで、試合は変えない。
// 1球の前と後のチームを見比べて、打席の結果（`atBatResults`）が増えた打者を探す。

const avgOf = (p) => {
  const ab = (p.seasonStats?.batting?.atBats || 0) + (p.gameStats?.atBats || 0);
  const hits = (p.seasonStats?.batting?.hits || 0) + (p.gameStats?.hits || 0);
  return ab > 0 ? hits / ab : null;
};
const eraOf = (p) => {
  const outs = (p.seasonStats?.pitching?.inningsPitched || 0) + (p.stats?.pitching?.outs || 0);
  const earned = (p.seasonStats?.pitching?.earnedRuns || 0) + (p.stats?.pitching?.earnedRuns ?? p.stats?.pitching?.runsAllowed ?? 0);
  return outs > 0 ? (earned * 27) / outs : null;
};
const batting = (p, key) => (p.seasonStats?.batting?.[key] || 0) + (p.gameStats?.[key] || 0);
const showAvg = (v) => (v == null ? '.---' : v.toFixed(3).replace(/^0/, ''));
const showEra = (v) => (v == null ? '-.--' : v.toFixed(2));

/** 前と後の1組。`better`: 良くなった true・悪くなった false・見た目が同じ null */
const pair = (label, before, after, show, higherIsBetter) => {
  const from = show(before), to = show(after);
  return { label, from, to, better: from === to ? null : before == null ? null : (after > before) === higherIsBetter };
};

/** @returns `{ batter: { name, result, numbers }, pitcher: { name, numbers } | null }`。打席が終わっていなければ null */
export function plateNumbers(before, after) {
  for (const [bat, field] of [['away', 'home'], ['home', 'away']]) {
    const old = new Map(before[bat].players.map((p) => [p.id, p]));
    const batter = after[bat].players.find((p) => old.has(p.id)
      && (p.gameStats?.atBatResults?.length || 0) > (old.get(p.id).gameStats?.atBatResults?.length || 0));
    if (!batter) continue;
    const was = old.get(batter.id);
    const count = (label, key) => (batting(batter, key) > batting(was, key) ? [pair(label, batting(was, key), batting(batter, key), String, true)] : []);
    const oldField = new Map(before[field].players.map((p) => [p.id, p]));
    const pitcher = after[field].players.find((p) => oldField.has(p.id) && p.stats?.pitching && p.stats.pitching !== oldField.get(p.id).stats?.pitching);
    return {
      batter: {
        name: batter.name, result: batter.gameStats.atBatResults.at(-1),
        numbers: [pair('打率', avgOf(was), avgOf(batter), showAvg, true), ...count('本塁打', 'homeruns'), ...count('打点', 'rbis')],
      },
      pitcher: pitcher ? { name: pitcher.name, numbers: [pair('防御率', eraOf(oldField.get(pitcher.id)), eraOf(pitcher), showEra, false)] } : null,
    };
  }
  return null;
}
