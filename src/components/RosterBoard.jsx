// トライアウトの「現在の編成」: 守備位置ごとの枠に、いま居る選手と今回の指名が並ぶ。指名した選手は、候補の行から自分の枠へ飛んでくる。
import { useLayoutEffect, useRef } from 'react';
import { POSITION_NAMES } from '../utils/constants.js';
import './rosterBoard.css';

export const ROSTER_GROUPS = [
  { key: 'pitcher', label: '投手', min: 5, ideal: 10 },
  { key: 'catcher', label: '捕手', min: 1, ideal: 2 },
  { key: 'infielder', label: '内野手', min: 4, ideal: 6 },
  { key: 'outfielder', label: '外野手', min: 3, ideal: 6 },
];
const surname = (name) => String(name || '').split(/[\s　]/)[0];

/** 指名した選手の枠。`from`: 押した行の場所 `{ id, rect }` */
function PickedSlot({ player, from }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (from.current?.id !== player.id || !el?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const a = from.current.rect, b = el.getBoundingClientRect();
    from.current = null;
    el.animate([
      { transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(1.6)`, transformOrigin: '0 0', offset: 0 },
      { transform: 'none', transformOrigin: '0 0', offset: 1 },
    ], { duration: 420, easing: 'cubic-bezier(0.3, 0.8, 0.2, 1)' });
    el.animate([{ boxShadow: '0 0 0 4px #fff' }, { boxShadow: '0 0 0 0 transparent' }], { delay: 420, duration: 380 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <li ref={ref} className="is-filled is-picked" title={player.name}>{surname(player.name)}</li>;
}

/** `groupOf`: 選手の守備位置 → 組、`best`: 組 → いちばん良い候補、`onPick(player, el)`: おすすめを選ぶ（決めるのは下の帯） */
export function RosterBoard({ existing, picked, groupOf, best, pendingId, canPick, onPick, from }) {
  // 自分の番でない間も、おすすめは押せないまま置いておく（消すと、下の表が指名のたびに上下する）
  const total = existing.length + picked.length;
  return (
    <div className="roster-board" data-testid="tryout-composition">
      <h3>現在の編成 ({total}/24人){existing.length > 0 && <small>（現有{existing.length}＋指名{picked.length}）</small>}</h3>
      <div>
        {ROSTER_GROUPS.map(({ key, label, min, ideal }) => {
          const old = existing.filter((p) => groupOf(p.position) === key), now = picked.filter((p) => groupOf(p.position) === key);
          const n = old.length + now.length;
          const short = min - n;
          const rec = n < ideal ? best[key] : null;
          return (
            <section key={key} data-testid="tryout-group" className={short > 0 ? 'is-short' : undefined} style={{ '--slots': ideal }}>
              <header><b>{label} {n}/{ideal}</b>{short > 0 && <em>編成不足: {label}があと{short}人必要</em>}</header>
              <ul>
                {old.map((p) => <li key={p.id} className="is-filled" title={p.name}>{surname(p.name)}</li>)}
                {now.map((p) => <PickedSlot key={p.id} player={p} from={from} />)}
                {Array.from({ length: Math.max(0, ideal - n) }, (_, i) => <li key={`e${i}`} className={i < short ? 'is-need' : undefined} aria-hidden="true" />)}
              </ul>
              {rec && (
                <button type="button" data-testid="tryout-recommend" disabled={!canPick} aria-pressed={pendingId === rec.id} onClick={(e) => onPick(rec, e.currentTarget)}>
                  <small>おすすめ</small><b>{rec.name}</b>
                  <span>{POSITION_NAMES[rec.position]} {rec.age}歳 {rec.position === 'pitcher'
                    ? `${rec.pitching?.velocity || 0}km 制球${rec.pitching?.control || 0}` : `ミート${rec.batting?.meet || 0} パワー${rec.batting?.power || 0}`}</span>
                </button>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
