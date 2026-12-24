// 目立った成果のあった選手（キャンプの結果とまとめの先頭）。表を読む前に「誰が・なぜ選ばれたか」を見せる。
// 選ぶ決まりと理由の文は `src/season/growthPicks.js`。
import { CountUp } from './CountUp.jsx';
import { POSITION_NAMES } from '../../utils/constants.js';
import './motion.css';

const FULL = (p) => (p.stat === 'velocity' || p.statName === '球速' ? 170 : 100);

function Body({ p, i }) {
  if (p.kind === 'pitch') return <p className="is-text"><strong>{p.text}</strong></p>;
  if (p.kind === 'total') {
    return (
      <>
        <p><small>伸びた能力を全部足して</small><strong>+{p.total}</strong></p>
        <div className="growth-parts">{p.parts.map((x) => <span key={x}>{x}</span>)}</div>
      </>
    );
  }
  const pct = (v) => `${Math.max(2, Math.min(100, (v / FULL(p)) * 100))}%`;
  return (
    <>
      <p>
        <small>{p.statName} {p.before}</small><small aria-hidden="true">→</small>
        <CountUp from={p.before} to={p.after} delay={i * 180 + 250} />
        <strong>+{p.growth}</strong>
      </p>
      <div className="growth-bar" aria-hidden="true">
        <i style={{ '--fx-from': pct(p.before), '--fx-to': pct(p.after), '--fx-split': `${Math.min(100, (p.before / Math.max(1, p.after)) * 100)}%` }} />
      </div>
    </>
  );
}

/** `title`: 何の3人か（「第1クールで目立った選手」） */
export function GrowthSpotlight({ picks, title }) {
  if (!picks.length) return null;
  return (
    <section className="growth-top">
      <h2>{title}<small>覚醒・新しい球種・大きな伸びのあった{picks.length}人</small></h2>
      <ul className="growth-spotlight" data-testid="growth-spotlight">
        {picks.map((p, i) => (
          <li key={p.id} className={p.isAwakening ? 'is-awake' : undefined} style={{ '--at': `${i * 0.18}s` }}>
            <em className="growth-why">{p.reason}</em>
            <header><b>{p.name}</b><span>{POSITION_NAMES[p.position]}</span></header>
            <Body p={p} i={i} />
          </li>
        ))}
      </ul>
    </section>
  );
}
