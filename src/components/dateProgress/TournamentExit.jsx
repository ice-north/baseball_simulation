// 大会で負けて終わった日の見せ方: 画面を少し暗くして、静かな1行と、その大会の歩みを出す（最後の大会なら4年生の名前も）。
// 終わったかどうかと文は `season/dayStory.js` の `tournamentExit`。操作は止めない（どこを押しても閉じ、押した先はそのまま動く）。
import { useEffect } from 'react';
import { getTeamAbbreviation } from '../../teams-data.js';
import { ScoreTable } from './CupScoreboard.jsx';
import { useKeyAction } from '../useKeyAction.js';
import '../motion/motion.css';

const SHOW_MS = 10000;

export function TournamentExit({ exit, match, ownTeam, seniors, onClose }) {
  useEffect(() => {
    const t = setTimeout(onClose, SHOW_MS);
    // ⚠ この1枚を出した click がまだ window まで届いていないことがあるので、開いた後の click だけで閉じる
    const openedAt = performance.now();
    const onClick = (e) => { if (e.timeStamp > openedAt) onClose(); };
    window.addEventListener('click', onClick);
    return () => { clearTimeout(t); window.removeEventListener('click', onClick); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useKeyAction((e) => {
    if (e.key !== ' ' && e.key !== 'Enter' && e.key !== 'Escape') return false;
    onClose();
    return true;
  });
  const after = 1.3 + exit.games.length * 0.22;
  return (
    <div className="cup-exit" role="status" data-testid="tournament-exit">
      <p>{exit.title}</p>
      <h2>{exit.headline}</h2>
      {match?.box?.line && <ScoreTable match={match} ownTeam={ownTeam} />}
      <ol>
        {exit.games.map((g, i) => (
          <li key={i} className={g.won ? 'is-won' : undefined} style={{ animationDelay: `${1.1 + i * 0.22}s` }}>
            <small>{g.round}</small>
            <b>{g.own} - {g.other}</b>
            <span>{getTeamAbbreviation(g.opponent)}</span>
          </li>
        ))}
      </ol>
      {seniors.length > 0 && (
        <div className="cup-seniors" style={{ animationDelay: `${after + 0.3}s` }}>
          <small>4年生の最後の大会</small>
          <p>{seniors.map((name) => <span key={name}>{name}</span>)}</p>
        </div>
      )}
    </div>
  );
}
