// 数が前の値から後の値まで駆け上がる（動きは motion.css の .fx-count）。読み上げは後の値だけ。
import './motion.css';

const MAX_STEPS = 24; // 差が大きいときは間を飛ばす

export function CountUp({ from, to, delay = 0 }) {
  const steps = Math.min(MAX_STEPS, Math.abs(to - from));
  const at = (i) => (steps === 0 ? to : Math.round(from + ((to - from) * i) / steps));
  return (
    <span className="fx-count" role="img" aria-label={String(to)}>
      <span style={{ '--fx-steps': steps, animationDelay: `${delay}ms` }} aria-hidden="true">
        {Array.from({ length: steps + 1 }, (_, i) => <i key={i}>{at(i)}</i>)}
      </span>
    </span>
  );
}
