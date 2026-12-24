// 就任の案内（`src/components/select/Briefing.jsx`）に出すもの。どれも名簿から決まり、保存しない。
import { calcPlayerOverall } from './dispatchSystem.js';

const INFIELD = new Set(['first', 'second', 'third', 'short']);
const GROUPS = [
  { key: 'pitcher', label: '投手', has: (pos) => pos === 'pitcher' },
  { key: 'catcher', label: '捕手', has: (pos) => pos === 'catcher' },
  { key: 'infield', label: '内野手', has: (pos) => INFIELD.has(pos) },
  { key: 'outfield', label: '外野手', has: () => true },
];
const NEXT = {
  tryout: { sub: 'まずはトライアウトで選手を集めましょう！', button: 'トライアウトへ進む' },
  camp: { sub: 'まずは所属している選手を確認して、キャンプへ進みましょう！', button: 'キャンプへ進む' },
  season: { sub: 'まずは所属している選手を確認して、開幕の準備へ進みましょう！', button: '開幕の準備へ進む' },
};

/** `next`: 次に始まること（tryout / camp / season）、`drafted`: トライアウトで集め終えたところか */
export function briefingOf({ teamName, players = [], next, drafted = false }) {
  const list = (players || []).filter(Boolean).map((p) => ({ p, power: calcPlayerOverall(p) })).sort((a, b) => b.power - a.power);
  const rest = new Set(list.map(({ p }) => p));
  const groups = GROUPS.map(({ key, label, has }) => {
    const mine = [...rest].filter((p) => has(p.position));
    mine.forEach((p) => rest.delete(p));
    return { key, label, players: mine };
  });
  return {
    title: drafted ? `${list.length}人の選手がそろいました` : `${teamName}の監督となりました`,
    ...NEXT[next],
    groups,
    stars: new Set(list.slice(0, 3).map(({ p }) => p.id)),
    count: list.length,
  };
}
