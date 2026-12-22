// 順位の1年: 開幕から最終日まで、順位表の棒が伸びながら球団が入れ替わる（シーズン終了の画面）。
// 画面に入ったら1回だけ流れ、押すと最後まで飛ぶ。動きを減らす設定の人には、終わりの形だけ出す。
import { useEffect, useRef, useState } from 'react';
import { Roll } from './Roll.jsx';
import './motion.css';

const DAY_MS = 130;
const lengthOf = (days) => Math.min(Math.max(days * DAY_MS, 4000), 10000);
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** `races`: `[{ label, race }]`（大学は春季と秋季の2つ） */
export function SeasonRace({ races, userTeamName }) {
  const [picked, setPicked] = useState(races.length - 1);
  return (
    <div className="bg-surface-2 rounded-2xl border border-gray-700/50 p-4 mb-5" data-testid="season-race">
      <div className="flex items-center gap-2 mb-3">
        <h3 className="text-base font-black text-white">順位の1年{races.length === 1 && races[0].label && `（${races[0].label}）`}</h3>
        {races.length > 1 && (
          <div className="flex gap-1 ml-2">
            {races.map((r, i) => (
              <button key={r.label} onClick={() => setPicked(i)} className={`px-3 py-1 rounded text-xs ${i === picked ? 'seg-on' : 'seg'}`}>{r.label}</button>
            ))}
          </div>
        )}
      </div>
      <Race key={picked} race={races[picked].race} userTeamName={userTeamName} />
    </div>
  );
}

function Race({ race, userTeamName }) {
  const { frames, moments, maxWins } = race;
  const end = frames.length - 1;
  const [at, setAt] = useState(() => (still() ? end : 0));
  const [run, setRun] = useState(0); // 0 = まだ流していない。増えるたびに頭から流す
  const box = useRef(null);
  const playing = run > 0 && at < end;

  useEffect(() => {
    if (still()) return undefined;
    const seen = new window.IntersectionObserver(([e]) => { if (e.isIntersecting) { setRun((n) => n || 1); seen.disconnect(); } }, { threshold: 0.6 });
    seen.observe(box.current);
    return () => seen.disconnect();
  }, []);

  const skip = useRef(false);
  useEffect(() => {
    if (run === 0) return undefined;
    skip.current = false;
    const start = performance.now(), length = lengthOf(frames.length);
    let id = requestAnimationFrame(function step(now) {
      const next = skip.current ? end : Math.min(end, Math.max(0, Math.floor(((now - start) / length) * (end + 1))));
      setAt(next);
      if (next < end) id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, [run, end, frames.length]);

  const { date, rows } = frames[at];
  const byName = [...rows].sort((a, b) => a.team.localeCompare(b.team)); // 並びを変えず、置き場所だけ動かす
  return (
    <div ref={box} className={`race${playing ? ' is-playing' : ''}`} onClick={() => { skip.current = true; }} style={{ '--step': `${Math.max(lengthOf(frames.length) / frames.length, 260)}ms` }}>
      <div className="race-head">
        <b data-testid="race-date"><Roll value={date.month} />月<Roll value={date.day} />日</b>
        <i style={{ transform: `scaleX(${end ? at / end : 1})` }} />
        {playing
          ? <button className="btn-secondary px-3 py-1 rounded text-xs">最後まで飛ばす</button>
          : <button className="btn-secondary px-3 py-1 rounded text-xs" onClick={(e) => { e.stopPropagation(); setAt(0); setRun((n) => n + 1); }}>{run ? 'もう一度見る' : '1年を見る'}</button>}
      </div>
      <ol style={{ '--n': rows.length }}>
        {byName.map((r) => (
          <li key={r.team} className={r.team === userTeamName ? 'is-own' : undefined} style={{ '--rank': r.rank, '--w': r.wins / maxWins }}>
            <b>{r.rank + 1}</b>
            <div><span>{r.team}</span></div>
            <em>{r.wins}勝{r.losses}敗{r.draws > 0 ? `${r.draws}分` : ''}</em>
            <small>{r.behind > 0 ? `${r.behind.toFixed(1)}差` : ''}</small>
          </li>
        ))}
      </ol>
      {moments.length > 0 && (
        <div className="race-moments">
          {moments.map((m) => (
            <p key={m.label} className={at >= m.at && (run > 0 || at === end) ? 'is-on' : undefined}><span>{m.label}</span><strong>{m.value}</strong><small>{m.sub}</small></p>
          ))}
        </div>
      )}
    </div>
  );
}
