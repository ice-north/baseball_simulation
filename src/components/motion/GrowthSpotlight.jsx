// 伸びた選手の目玉（キャンプの結果とまとめの先頭）。表を読む前に「誰が何をどれだけ伸ばしたか」を見せる。
// 選ぶ決まりは `src/season/growthPicks.js`。
import { CountUp } from './CountUp.jsx';
import './motion.css';

const FULL = (stat) => (stat === 'velocity' ? 170 : 100);

export function GrowthSpotlight({ picks }) {
  if (!picks.length) return null;
  return (
    <ul className="growth-spotlight" data-testid="growth-spotlight">
      {picks.map((p, i) => {
        const pct = (v) => `${Math.max(2, Math.min(100, (v / FULL(p.stat)) * 100))}%`;
        return (
          <li key={p.id} className={p.isAwakening ? 'is-awake' : undefined} style={{ '--at': `${i * 0.18}s` }}>
            <header>
              <b>{p.name}</b><span>{p.statName}</span>
              {p.isAwakening && <em>覚醒</em>}
            </header>
            <p>
              <small>{p.before}</small><small aria-hidden="true">→</small>
              <CountUp from={p.before} to={p.after} delay={i * 180 + 250} />
              <strong>+{p.growth}</strong>
            </p>
            <div className="growth-bar" aria-hidden="true">
              <i style={{ '--fx-from': pct(p.before), '--fx-to': pct(p.after), '--fx-split': `${Math.min(100, (p.before / Math.max(1, p.after)) * 100)}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
