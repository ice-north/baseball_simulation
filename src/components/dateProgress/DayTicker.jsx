// 日をまとめて進めている間の得点の流れと、止まった後のまとめ（上の帯の「次の試合」の場所に出す）。
// 新しい試合が右から入り、前の試合は左へ送られる。止まった後は横に送って全部見られる。
import { getTeamAbbreviation } from '../../teams-data.js';
import { toneVars, versusTones } from '../../season/teamTone.js';
import '../motion/dayTicker.css';

const MARK = { win: '勝', loss: '負', draw: '分' };

const Card = ({ game, own }) => {
  const [awayTone, homeTone] = versusTones(game.away, game.home, own);
  const row = (team, score, tone) => (
    <span style={toneVars(tone)}><b title={team}>{getTeamAbbreviation(team)}</b><i>{score}</i></span>
  );
  return (
    <li className={`is-${game.outcome}${game.word ? ' is-hot' : ''}`} data-testid="ticker-card">
      <p><small>{game.date.month}/{game.date.day}</small><strong>{MARK[game.outcome]}</strong></p>
      <div>{row(game.away, game.awayScore, awayTone)}{row(game.home, game.homeScore, homeTone)}</div>
      {game.word && <em>{game.word}</em>}
    </li>
  );
};

export function DayTicker({ view, userTeamName, next, onClose }) {
  const { games, wins, losses, draws, rankBefore, rank, stop } = view;
  return (
    <div className={`day-ticker${stop ? ' is-stopped' : ''}`} data-testid="day-ticker">
      <p className="ticker-head" role={stop ? 'status' : undefined}>
        {stop && <em>{stop.title}</em>}
        {games.length > 0 && <b data-testid="ticker-tally">{wins}勝{losses}敗{draws > 0 && `${draws}分`}</b>}
        {rank && rankBefore && rankBefore !== rank && <span>{rankBefore}位 → {rank}位</span>}
      </p>
      {stop && (stop.text || next) && <p className="ticker-text">{stop.text || next}</p>}
      {games.length > 0 && (
        <div className="ticker-rail">
          {/* 新しい順に並べて右から左へ置く（CSS の row-reverse）。増えるたびに付け直して、1枚分ずつ送る */}
          <ol key={games.length}>{[...games].reverse().map((g) => <Card key={g.id} game={g} own={userTeamName} />)}</ol>
        </div>
      )}
      {stop && <button type="button" className="ticker-close" onClick={onClose} aria-label="まとめを閉じる">✕</button>}
    </div>
  );
}
