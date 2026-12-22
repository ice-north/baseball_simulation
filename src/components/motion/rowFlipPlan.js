// 押す前と後の行の場所から、どの行をどれだけ滑らせるかを決める（`rowFlip.js`。検査は `solo-motion-check`）
const MAX_SHIFT = 420; // 遠くから来る行は、ここから滑らせる（画面を横切って読めなくなるので）
const clamp = (v) => Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, v));

export function movedRows(before, after, viewHeight) {
  const was = new Map();
  for (const r of before) was.set(r.key, was.has(r.key) ? null : r); // 同じ印が2つあるものは、どちらから来たか決められない
  const count = new Map();
  for (const r of after) count.set(r.key, (count.get(r.key) || 0) + 1);
  const shift = new Map(); // 行の要素 → その行を滑らせる量
  // 行を先に決める（行の中の札は、行に乗って動く分を引く。引かないと二重に動く）
  return [...after].sort((a, b) => Boolean(a.row) - Boolean(b.row)).flatMap((r) => {
    const from = was.get(r.key);
    if (!from || count.get(r.key) > 1) return [];
    // 縦だけを見る（選んだだけで列の幅が少し変わり、横に数px ずれることがある）
    const carried = shift.get(r.row);
    const dy = clamp(from.y - r.y) - (carried || 0);
    if (Math.abs(dy) < 2) return [];
    const seen = (y) => y > -60 && y < viewHeight;
    if (!seen(r.screenY) && !seen(from.screenY)) return [];
    if (r.isRow) shift.set(r.el, dy);
    return [{ ...r, dy }];
  });
}
