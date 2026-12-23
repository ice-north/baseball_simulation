// 月の変わり目の1枚（`components/dateProgress/MonthTurn.jsx`）の材料と、月ごとの空の色。読むだけで、状態は変えない。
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
export const SKIES = {
  1: ['#3f658f', '215, 230, 255'], 2: ['#466592', '225, 228, 255'], 3: ['#53639a', '245, 222, 255'],
  4: ['#66609a', '255, 212, 232'], 5: ['#286f84', '212, 255, 226'], 6: ['#32698c', '205, 240, 245'],
  7: ['#1f6c9f', '200, 236, 255'], 8: ['#196bab', '205, 240, 255'], 9: ['#4b629a', '255, 230, 196'],
  10: ['#755b7c', '255, 206, 160'], 11: ['#5f5e86', '255, 218, 190'], 12: ['#3a6a99', '205, 230, 255'],
};

/** 画面の地をその月の空にする。null で元（タイトル・はじめ方）に戻す */
export function applySky(month) {
  const root = document.documentElement;
  const sky = SKIES[month];
  if (!sky) { root.style.removeProperty('--sky'); root.style.removeProperty('--lamp'); return; }
  root.style.setProperty('--sky', sky[0]);
  root.style.setProperty('--lamp', `rgb(${sky[1]})`);
}
