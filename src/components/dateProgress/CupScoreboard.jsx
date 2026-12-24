// 大会の試合のスコアボード。`ScoreTable` は表だけ（負けて終わった日の1枚にも置く）、`CupScoreboard` は組み合わせ表の得点を押したときの窓。
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { getTeamAbbreviation } from '../../teams-data.js';
import { teamTone, toneVars } from '../../season/teamTone.js';
import { boardOf } from '../../season/dayStory.js';
import { useEscapeToClose } from '../useEscapeToClose.js';
import './cupScoreboard.css';

export function ScoreTable({ match, ownTeam }) {
  const b = boardOf(match);
  const innings = b.line ? Math.max(9, b.line.away.length, b.line.home.length) : 0;
  return (
    <div className="score-table">
      <table>
        <thead><tr><th scope="col"><span className="sr-only">球団</span></th>{Array.from({ length: innings }, (_, i) => <th key={i} scope="col">{i + 1}</th>)}<th scope="col">計</th>{b.hits && <><th scope="col">安</th><th scope="col">失</th></>}</tr></thead>
        <tbody>
          {['away', 'home'].map((s) => (
            <tr key={s} className={b[s] === ownTeam ? 'is-own' : undefined}>
              <th scope="row" title={b[s]} style={toneVars(teamTone(b[s]))}>{getTeamAbbreviation(b[s])}</th>
              {Array.from({ length: innings }, (_, i) => {
                const runs = b.line[s][i];
                return <td key={i} className={runs > 0 ? 'is-run' : undefined}>{runs ?? '×'}</td>;
              })}
              <td className="is-total">{b.score[s]}</td>
              {b.hits && <><td>{b.hits[s]}</td><td>{b.errors[s]}</td></>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function CupScoreboard({ match, roundName, ownTeam, onClose }) {
  const box = useRef(null);
  const b = boardOf(match);
  useEscapeToClose(onClose);
  useEffect(() => {
    const before = document.activeElement;
    box.current?.querySelector('button')?.focus({ preventScroll: true });
    return () => { if (before?.isConnected) before.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(
    <div className="fx-modal fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <section ref={box} role="dialog" aria-modal="true" aria-label={`${b.away} 対 ${b.home}`} data-testid="cup-scoreboard" className="paper solo-window bg-surface-2 cup-board" onClick={(e) => e.stopPropagation()}>
        <header>
          <small>{roundName}</small>
          <h3>{match.winner}<span>の勝ち</span></h3>
        </header>
        <ScoreTable match={match} ownTeam={ownTeam} />
        {b.pitchers.length > 0 && <p>{b.pitchers.map(([mark, name]) => <span key={mark}><b>{mark}</b>{name}</span>)}</p>}
        {b.homers.length > 0 && <p><span><b>本塁打</b>{b.homers.map((h) => `${h.name}${h.count > 1 ? ` ${h.count}本` : ''}（${getTeamAbbreviation(h.team)}）`).join('、')}</span></p>}
        {!b.line && <p>この試合は、回ごとの得点が残っていません。</p>}
        <button type="button" onClick={onClose}>閉じる</button>
      </section>
    </div>,
    document.body,
  );
}
