// 月の変わり目の1枚（`components/dateProgress/MonthTurn.jsx`）の材料と、月ごとの空の色。読むだけで、状態は変えない。
import { SKIES } from './skies.js';
import { compareStandings } from './seasonManager.js';
import { outcomesOf } from './dayStory.js';
import { seasonRace } from './seasonRace.js';

const monthIndex = (d) => (d.year || 0) * 12 + d.month;

/**
 * 先月の自分のリーグ戦のまとめ。
 * @param rows 自分のリーグの順位表
 * @returns `{ month, last, record: { wins, losses, draws } | null, ranks: { from, to } | null }`。
 *   record は先月にリーグ戦が無ければ null、ranks は順位表を作り直せないときと、先月が最初の月のとき null（from だけ null）
 */
export function monthTurn(seasonData, rows, team) {
  const { schedule, currentDate } = seasonData;
  const now = monthIndex(currentDate);
  const inLast = (g) => monthIndex(g.date) === now - 1;
  const last = currentDate.month === 1 ? 12 : currentDate.month - 1;
  // 大学は春季と秋季で順位表が替わるので、先月に試合のあったほうだけを数える
  for (const fall of [true, false]) {
    const outcomes = outcomesOf((schedule || []).filter(inLast), team, { fall });
    if (outcomes.length === 0) continue;
    const count = (kind) => outcomes.filter((o) => o === kind).length;
    const race = seasonRace(schedule, [...(rows || [])].sort(compareStandings), team, { fall });
    const rankAt = (limit) => {
      const frame = race?.frames.filter((f) => monthIndex(f.date) <= limit).at(-1);
      const row = frame?.rows.find((r) => r.team === team);
      return row ? row.rank + 1 : null;
    };
    const to = rankAt(now - 1);
    return { month: currentDate.month, last, record: { wins: count('win'), losses: count('loss'), draws: count('draw') },
      ranks: to ? { from: rankAt(now - 2), to } : null };
  }
  return { month: currentDate.month, last, record: null, ranks: null };
}

/** 月ごとの空（画面の地の上の色）と照明の色。明るさはどの月もそろえる（地の上の灰色の字が読めるように） */
export { SKIES };

/** 画面の地をその月の空にする。null で元（タイトル・はじめ方）に戻す */
export function applySky(month) {
  const root = document.documentElement;
  const sky = SKIES[month];
  if (!sky) { root.style.removeProperty('--sky'); root.style.removeProperty('--lamp'); return; }
  root.style.setProperty('--sky', sky[0]);
  root.style.setProperty('--lamp', `rgb(${sky[1]})`);
}
