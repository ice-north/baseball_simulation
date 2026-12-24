// 調子の印（一人用）。色の丸に、上から下へ5段階の矢印。絵文字は端末で形が変わるので使わない。
// 丸に色が付いているので、紙・球団の色・濃紺のどの上でも同じに見える。言葉は乗せると出る
import { CONDITION_LABELS, CONDITION_LEVELS } from '../game/condition.js';

const TURN = { 4: -90, 3: -45, 2: 0, 1: 45, 0: 90 };
const FILL = { 4: '#c2231b', 3: '#c25a08', 2: '#5c6a78', 1: '#2459cf', 0: '#5a32a3' };

export function CondMark({ level, size = 18 }) {
  const v = level ?? CONDITION_LEVELS.NORMAL;
  return (
    <svg role="img" aria-label={`調子: ${CONDITION_LABELS[v]}`} width={size} height={size} viewBox="0 0 20 20" className="inline-block shrink-0 align-middle">
      <title>{`調子: ${CONDITION_LABELS[v]}`}</title>
      <circle cx="10" cy="10" r="10" fill={FILL[v]} />
      <path d="M4.5 10H15M10.4 5.2 15.2 10l-4.8 4.8" transform={`rotate(${TURN[v]} 10 10)`} fill="none" stroke="#fff" strokeWidth="2.6" />
    </svg>
  );
}
