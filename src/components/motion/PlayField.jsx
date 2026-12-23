// 采配の試合の小さい球場: 打球が線になって飛び、走者が塁を回る。
// 次の1球を押せば前の動きは終わりの形になる（待たせない）。まとめて進めている間（`still`）は、塁の走者だけを出す。
import { useLayoutEffect, useRef, useState } from 'react';
import { BASE_POINTS, FENCE, flightOf, runnerMoves } from '../../game/managed/fieldShow.js';
import './playField.css';

const STEP_MS = 300; // 1つの塁を走る時間
const line = (pts) => pts.map((p) => `${p.x},${p.y}`).join(' ');
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function Runner({ at, move, seq, tone }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (!move || calm() || !ref.current?.animate) return undefined;
    const path = BASE_POINTS.slice(move.from, move.to + 1);
    const frames = path.map((p) => ({ transform: `translate(${p.x}px, ${p.y}px)`, opacity: 1 }));
    if (move.to === 4) frames.push({ ...frames.at(-1), opacity: 0 });
    const run = ref.current.animate(frames, { duration: STEP_MS * (frames.length - 1), easing: 'linear' });
    return () => run.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);
  const p = BASE_POINTS[at];
  return (
    <g ref={ref} style={{ transform: `translate(${p.x}px, ${p.y}px)`, opacity: at === 4 ? 0 : 1 }}>
      <circle r="6.5" fill={tone} stroke="#0b1a2a" strokeWidth="2" />
    </g>
  );
}

/** `last`: 投球の記録の最後の1行、`half`: いまの回の表裏（変わったら走者は動かさない）、`tone`: 攻める側の色 */
export function PlayField({ bases, score, half, last, tone, still }) {
  const prev = useRef(null);
  const [scene, setScene] = useState({ seq: 0, moves: [], flight: null });
  useLayoutEffect(() => {
    const was = prev.current;
    prev.current = { bases, score, half, last };
    if (!was || was.last === last) return;
    const runs = score.home + score.away - was.score.home - was.score.away;
    setScene((s) => ({
      seq: s.seq + 1,
      moves: still || was.half !== half ? [] : runnerMoves(was.bases, bases, { runs, homer: last?.resultType === 'homerun', special: !!last?.isSpecial }),
      flight: still ? null : flightOf(last?.batted, last?.resultType),
    }));
  }, [bases, score, half, last, still]);

  const { seq, moves, flight } = scene;
  const on = bases.map((v, i) => v && { id: v.id ?? `base${i}`, at: i + 1 }).filter(Boolean);
  const runners = [...on, ...moves.filter((m) => m.to === 4).map((m) => ({ id: m.id, at: 4 }))];
  return (
    <svg viewBox="0 0 200 180" className="play-field" role="img" aria-label={`走者 ${on.length ? on.map((r) => `${r.at}塁`).join('・') : 'なし'}`}>
      <polygon className="pf-grass" points={`${line([BASE_POINTS[0]])} ${line(FENCE)}`} />
      <polyline key={`f${flight?.homer ? seq : ''}`} className={`pf-fence${flight?.homer ? ' is-over' : ''}`} points={line(FENCE)} />
      <polygon className="pf-dirt" points={line(BASE_POINTS.slice(0, 4))} />
      {BASE_POINTS.slice(0, 4).map((p, i) => <rect key={i} className={`pf-base${on.some((r) => r.at === i) ? ' is-on' : ''}`} x={p.x - 4} y={p.y - 4} width="8" height="8" transform={`rotate(45 ${p.x} ${p.y})`} />)}
      {flight && (
        <g key={seq} className={flight.homer ? 'pf-ball is-homer' : flight.hit ? 'pf-ball is-hit' : 'pf-ball'} style={{ '--ms': `${flight.ms}ms` }}>
          <path d={flight.d} pathLength="1" />
          <circle className="pf-ring" cx={flight.end.x} cy={flight.end.y} r="9" />
          <circle className="pf-dot" cx={flight.end.x} cy={flight.end.y} r="4" />
        </g>
      )}
      {runners.map((r) => <Runner key={r.id} at={r.at} move={moves.find((m) => m.id === r.id)} seq={seq} tone={tone} />)}
    </svg>
  );
}
