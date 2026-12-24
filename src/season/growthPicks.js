// キャンプで目立った成果のあった選手を選ぶ（一人用のキャンプの結果とまとめの先頭）。
// 選んだ理由をそのまま札に出すので、理由の言えない人は選ばない（いしだ 2026-12-24「なぜ上に出ているのか分からない」）。
//   覚醒 → 新しい球種 → 1つの能力の伸びがチーム1番 → 伸びの合計がチームの上位、の順に、1人1回まで
// 体づくりの能力はほぼ全員が伸びるので、「1つの能力」には入れない（合計には入る）。
// ⚠ サブ練習の伸びには `stat` が無く、`statName` だけが入っている（`campTraining.js` の `pushGrowth`）。両方で見分ける
const BODY = new Set(['bodyStamina', 'recovery', 'muscle', 'stamina', '体力', '回復', '回復力', '体幹', 'スタミナ']);
const isBody = (g) => BODY.has(g.stat) || BODY.has(g.statName);
/** 覚えた球種（失敗は null）。メイン練習は `growth` に出来が、サブ練習は `after` に「カーブLv32(成功)」が入る */
const learned = (g) => {
  if (g.stat === 'newpitch') return g.growth > 0 ? { text: g.statName, level: g.after } : null;
  if (g.statName === '新球種') return /Lv\d/.test(g.after) ? { text: g.after, level: Number(g.after.match(/Lv(\d+)/)[1]) } : null;
  return null;
};
const isPitch = (g) => g.stat === 'newpitch' || g.statName === '新球種';

/** メイン練習とサブ練習で同じ能力が伸びたら、1つにまとめる（前は最初の値、後は最後の値） */
function joined(ups) {
  const by = new Map();
  for (const g of ups) {
    const had = by.get(g.statName);
    by.set(g.statName, had ? { ...had, stat: had.stat || g.stat, after: g.after, growth: had.growth + g.growth, isAwakening: had.isAwakening || g.isAwakening } : { ...g });
  }
  return [...by.values()];
}

/**
 * @param entries `[{ player, growths: [{ stat, statName, before, after, growth, isAwakening }] }]`
 * @returns `[{ id, name, position, kind, reason, … }]`。kind が awake / stat なら前後の値、pitch なら `text`、total なら `total` と内訳 `parts`
 */
export function growthPicks(entries, count = 3) {
  const people = entries.map(({ player, growths }) => {
    const ups = joined(growths.filter((g) => g.growth > 0 && !isPitch(g)));
    const pitch = growths.map(learned).filter(Boolean).sort((a, b) => b.level - a.level)[0];
    const awakePitch = growths.some((g) => isPitch(g) && g.isAwakening && learned(g));
    return { player, ups, pitch, awakePitch, total: ups.reduce((n, g) => n + g.growth, 0) };
  });
  const out = [], used = new Set();
  const add = (p, card) => {
    if (out.length >= count || used.has(p.player.id)) return;
    used.add(p.player.id);
    out.push({ id: p.player.id, name: p.player.name, position: p.player.position, ...card });
  };
  const value = (g) => ({ stat: g.stat, statName: g.statName, before: g.before, after: g.after, growth: g.growth });
  const byGrowth = (a, b) => b.g.growth - a.g.growth || b.p.total - a.p.total;
  const rows = people.flatMap((p) => p.ups.map((g) => ({ p, g })));

  for (const { p, g } of rows.filter(({ g: x }) => x.isAwakening).sort(byGrowth)) add(p, { kind: 'awake', reason: '覚醒', isAwakening: true, ...value(g) });
  for (const p of people.filter((x) => x.pitch).sort((a, b) => b.pitch.level - a.pitch.level)) {
    add(p, { kind: 'pitch', reason: p.awakePitch ? '覚醒・新しい球種' : '新しい球種', isAwakening: p.awakePitch, text: p.pitch.text });
  }
  // 1つの能力: 同じ能力でいちばん伸びた人だけ。+1 は大勢いるので数えない。最後の1枠は合計の1番に空けておく
  const seen = new Set();
  for (const { p, g } of rows.filter(({ g: x }) => !isBody(x) && x.growth >= 2).sort(byGrowth)) {
    if (out.length >= count - 1) break;
    if (seen.has(g.statName) || used.has(p.player.id)) continue;
    const top = Math.max(...rows.filter(({ g: x }) => x.statName === g.statName).map(({ g: x }) => x.growth));
    const same = rows.filter(({ g: x }) => x.statName === g.statName && x.growth === top).length;
    seen.add(g.statName);
    if (g.growth === top) add(p, { kind: 'stat', reason: `${g.statName}の伸びがチーム1番${same > 1 ? 'タイ' : ''}`, ...value(g) });
  }
  const ranked = people.filter((p) => p.total > 0).sort((a, b) => b.total - a.total);
  for (const p of ranked) {
    const place = 1 + ranked.filter((q) => q.total > p.total).length;
    add(p, { kind: 'total', reason: `伸びの合計がチーム${place}番${ranked.filter((q) => q.total === p.total).length > 1 ? 'タイ' : ''}`, total: p.total,
      parts: [...p.ups].sort((a, b) => b.growth - a.growth).slice(0, 3).map((g) => `${g.statName}+${g.growth}`) });
  }
  return out;
}

/** 結果の帯に出す数: 伸びた人数・伸びの合計・覚醒・覚えた球種 */
export function growthTotals(entries) {
  const all = entries.flatMap(({ growths }) => growths);
  return {
    people: entries.filter(({ growths }) => growths.some((g) => g.growth > 0 && !isPitch(g))).length,
    total: all.filter((g) => !isPitch(g)).reduce((n, g) => n + Math.max(0, Number(g.growth) || 0), 0),
    // フォーム・打席の変更にも isAwakening が付くので、能力が伸びたものと覚えた球種だけ数える
    awake: all.filter((g) => g.isAwakening && (g.growth > 0 || learned(g))).length,
    pitches: all.filter(learned).length,
  };
}
