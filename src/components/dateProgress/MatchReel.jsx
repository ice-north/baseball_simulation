// 自分の試合の結果を、動きで見せる帯（スキップした試合と、采配した試合から戻ったとき）。
// 帯が走る → 得点が1回ずつ入る → 勝敗 → 順位が入れ替わる、の順。約3秒で、押すか Space/Enter ですぐ閉じる。
// ⚠ 動きは CSS だけで付ける（`motion/matchReel.css`。決まりは `motion/motion.css` の頭）。どの要素も「動きを外した形＝終わりの形」なので、
//    動きを減らす設定の人には、終わりの形がそのまま出る。
import { useEffect, useMemo } from 'react';
import { getTeamAbbreviation } from '../../teams-data.js';
import { matchStory, tournamentStory } from '../../season/dayStory.js';
import { toneVars, versusTones } from '../../season/teamTone.js';
import ShareButton from '../ShareButton.jsx';
import { cupShareText } from '../../season/shareText.js';
import { useKeyAction } from '../useKeyAction.js';
import '../motion/motion.css';
import '../motion/matchReel.css';

const SHOW_MS = 8000;
const VERDICT = { win: '勝利', loss: '敗戦', draw: '引き分け' };
const STREAK = { win: '連勝', loss: '連敗' };
const INNING_MS = 95;
const START_MS = 420;

/** 0 から数がくるくる回って止まる */
const Roll = ({ value, delay }) => (
  <span className="reel-roll" aria-label={String(value)}>
    <span style={{ '--n': value, animationDelay: `${delay}ms` }} aria-hidden="true">
      {Array.from({ length: value + 1 }, (_, i) => <i key={i}>{i}</i>)}
    </span>
  </span>
);

export function MatchReel({ seasonData, rows, userTeamName, gameId, orderBefore, tournament, onClose }) {
  // ⚠ 出した時の順位で固定する（出ている間に日が進んでも、この試合の結果のまま見せる）
  const story = useMemo(() => tournament ? tournamentStory(tournament, userTeamName) : matchStory(seasonData.schedule, rows, gameId, userTeamName, orderBefore),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gameId]);
  useEffect(() => {
    const t = setTimeout(onClose, SHOW_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId]);
  useKeyAction((e) => {
    if (e.key !== ' ' && e.key !== 'Enter' && e.key !== 'Escape') return false;
    onClose();
    return true;
  }, !!story);
  if (!story) return null;

  const { game, outcome, ranks, headline, streak } = story;
  const line = game.result.lineScore;
  const innings = Math.max(line?.away?.length || 0, line?.home?.length || 0, 0);
  const verdictAt = START_MS + innings * INNING_MS + 250;
  const ranksAt = verdictAt + 650;
  const d = game.result.decisions;
  const [awayTone, homeTone] = versusTones(game.away, game.home, userTeamName);
  const side = (key, team, score) => (
    <div className={`reel-side${team === userTeamName ? ' is-own' : ''}`} style={toneVars(key === 'away' ? awayTone : homeTone)}>
      <b title={team}>{getTeamAbbreviation(team)}</b>
      {innings > 0 && (
        <ol>
          {Array.from({ length: innings }, (_, i) => {
            const runs = line[key]?.[i];
            return (
              <li key={i} className={runs > 0 ? 'is-run' : undefined}
                style={{ animationDelay: `${START_MS + i * INNING_MS}ms` }}>{runs ?? '×'}</li>
            );
          })}
        </ol>
      )}
      <Roll value={score} delay={verdictAt - 350} />
    </div>
  );
  return (
    <div className={`match-reel is-${outcome}`} role="status" data-testid="match-reel" onClick={onClose}>
      <div className="reel-stripes" aria-hidden="true"><i /><i /><i /></div>
      <div className="reel-body">
        <div className="reel-score">
          {side('away', game.away, game.result.awayScore)}
          {side('home', game.home, game.result.homeScore)}
          {(d?.winningPitcher || d?.losingPitcher) && (
            <p style={{ animationDelay: `${verdictAt + 200}ms` }}>
              {d.winningPitcher && <span>勝 {d.winningPitcher.name}</span>}
              {d.losingPitcher && <span>敗 {d.losingPitcher.name}</span>}
              {d.savePitcher && <span>S {d.savePitcher.name}</span>}
            </p>
          )}
        </div>
        <div className="reel-verdict">
          <strong style={{ animationDelay: `${verdictAt}ms` }}>{VERDICT[outcome]}</strong>
          {streak.count >= 2 && STREAK[streak.kind] && (
            <em style={{ animationDelay: `${verdictAt + 250}ms` }}>{streak.count}{STREAK[streak.kind]}</em>
          )}
        </div>
        {!ranks && headline && (
          <div className="reel-ranks" style={{ animationDelay: `${ranksAt - 300}ms` }}>
            <p>{story.title}</p>
            <h3 className={outcome === 'win' ? 'is-hit' : undefined} style={{ animationDelay: `${ranksAt}ms` }}>{headline}</h3>
            {story.champion && <ShareButton text={cupShareText(userTeamName, story.title)} />}
          </div>
        )}
        {ranks && (
          <div className="reel-ranks" style={{ animationDelay: `${ranksAt - 300}ms` }}>
            <h3 style={{ animationDelay: `${ranksAt + 550}ms` }}>{headline}</h3>
            <ol style={{ '--rows': ranks.length }}>
              {ranks.map((r) => (
                <li key={r.team} className={r.team === userTeamName ? 'is-own' : undefined}
                  style={{ '--to': r.to, '--from': r.from, animationDelay: `${ranksAt}ms` }}>
                  <span>{r.to + 1}</span>
                  <b>{getTeamAbbreviation(r.team)}</b>
                  <small>{r.wins}-{r.losses}</small>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
      <button type="button" onClick={onClose} aria-label="閉じる">✕</button>
    </div>
  );
}
