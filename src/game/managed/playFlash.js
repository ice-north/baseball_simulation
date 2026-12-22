// 采配の試合で、一瞬の帯（`components/motion/FlashBand.jsx`）に出す場面を決める。読むだけで、試合は変えない。

/** 点の入り方の言葉（取った側から見た、前と後の点差） */
function scoringWords(before, after, runs, firstRuns) {
  if (firstRuns) return '先制';
  if (before <= 0 && after > 0) return before === 0 ? '勝ち越し' : '逆転';
  if (after === 0) return '同点';
  return before < 0 ? `${runs}点を返す` : `${runs}点を追加`;
}

const HITS = { triple: '三塁打', double: '二塁打' };

/**
 * @param entry 試合の記録の最後の1球（`resultType`・`count`＝投げる前のカウント・`isTop`）
 * @param before 前の得点 `{ home, away }`
 * @param after 今の得点
 * @param userSide 自分の側 'home' | 'away'
 * @returns `{ text, sub, big, good }` か null（ふつうの1球）
 */
export function playFlash({ entry, before, after, userSide }) {
  const side = after.home > before.home ? 'home' : after.away > before.away ? 'away' : null;
  const homer = entry?.resultType === 'homerun';
  if (side) {
    const other = side === 'home' ? 'away' : 'home';
    const runs = after[side] - before[side];
    const words = scoringWords(before[side] - before[other], after[side] - after[other], runs, before.home + before.away === 0);
    const score = `${after.away} - ${after.home}`;
    const good = side === userSide;
    if (homer) return { text: runs === 4 ? '満塁本塁打' : '本塁打', sub: `${words}　${score}`, big: true, good };
    return { text: words, sub: score, big: words === '逆転', good };
  }
  const batting = entry?.isTop ? 'away' : 'home';
  if (HITS[entry?.resultType]) return { text: HITS[entry.resultType], sub: null, big: false, good: batting === userSide };
  if (['called_strike', 'swinging_strike'].includes(entry?.resultType) && entry.count?.strikes === 2)
    return { text: '三振', sub: null, big: false, good: batting !== userSide };
  return null;
}
