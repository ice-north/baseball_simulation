// 打席の数字: 終わった打席の打率・防御率などが、前の値から後の値へ桁ごとに回る（采配の試合の掲示板の下の1行）。
import { useEffect, useRef, useState } from 'react';
import { plateNumbers } from '../../game/managed/plateNumbers.js';
import { Roll } from './Roll.jsx';
import './motion.css';

/** 前の値で出してから、後の値に替える（Roll が前の値から回る） */
function Turn({ from, to }) {
  const [value, setValue] = useState(from);
  useEffect(() => {
    const t = setTimeout(() => setValue(to), 260);
    return () => clearTimeout(t);
  }, [to]);
  return <Roll value={value} />;
}

const Side = ({ kind, name, result, numbers }) => (
  <p>
    <i>{kind}</i><b>{name}</b>{result && <em>{result}</em>}
    {numbers.map((n) => (
      <span key={n.label} className={n.better == null ? undefined : n.better ? 'is-up' : 'is-down'}>
        {n.label}{n.from !== n.to && <s>{n.from}</s>}<strong><Turn from={n.from} to={n.to} /></strong>
      </span>
    ))}
  </p>
);

/** まとめて進めている間（`quiet`）は動かさず、止まったところで最後の打席だけ出す */
export function PlateTicker({ homeTeam, awayTeam, quiet }) {
  const seen = useRef(null);
  const latest = useRef(null);
  const [shown, setShown] = useState(null);
  useEffect(() => {
    const now = { home: homeTeam, away: awayTeam };
    const next = seen.current && plateNumbers(seen.current, now);
    seen.current = now;
    if (next) latest.current = { ...next, key: (latest.current?.key ?? 0) + 1 };
    if (!quiet) setShown(latest.current);
  }, [homeTeam, awayTeam, quiet]);
  return (
    <div className="plate-ticker" data-testid="plate-ticker">
      {shown && (
        <div key={shown.key}>
          <Side kind="打" {...shown.batter} />
          {shown.pitcher && <Side kind="投" {...shown.pitcher} />}
        </div>
      )}
    </div>
  );
}
