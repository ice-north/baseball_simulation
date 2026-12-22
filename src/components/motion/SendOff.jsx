// 送り出し: チームを去る選手を1人ずつ、名前と行き先で見せる（大学の卒業、社会人・独立の引退と退団）。
// 押す・Space/Enter で次の1人、「まとめて見る」（1人のときは「閉じる」）か Esc で終わる。放っておいても進む。誰も居なければ何も出さない。
import { useEffect, useState } from 'react';
import { useKeyAction } from '../useKeyAction.js';
import './motion.css';

/** `people`: [{ name, role（守備位置など）, to（行き先）, note, lead（いちばんの行き先） }] */
export function SendOff({ title, people, onDone }) {
  const [at, setAt] = useState(0);
  const open = at < people.length;
  const next = () => setAt((n) => n + 1);
  const end = () => setAt(people.length);
  useEffect(() => {
    if (!open) { onDone(); return undefined; }
    const t = setTimeout(next, people[at].lead ? 3000 : people.length > 8 ? 1700 : 2200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);
  useKeyAction((e) => {
    if (e.key === 'Escape') { end(); return true; }
    if (e.key !== ' ' && e.key !== 'Enter') return false;
    next();
    return true;
  }, open);
  if (!open) return null;
  const p = people[at];
  return (
    <div className="send-off" data-testid="send-off" onClick={next}>
      <p className="send-off-title">{title}<span>{at + 1} / {people.length}</span></p>
      <div key={at} className={`send-off-one${p.lead ? ' is-lead' : ''}`} role="status">
        <small>{p.role}</small>
        <h2>{p.name}</h2>
        <i aria-hidden="true" />
        <strong>{p.to}</strong>
        {p.note && <span>{p.note}</span>}
      </div>
      <p className="send-off-gone">{people.slice(0, at).map((g, i) => <span key={i}>{g.name}</span>)}</p>
      <button type="button" onClick={(e) => { e.stopPropagation(); end(); }}>{people.length > 1 ? 'まとめて見る' : '閉じる'}</button>
    </div>
  );
}
