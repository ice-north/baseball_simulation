// ============================================================
// 試合の結果・予定の一覧（PC とスマホWeb）。
// `LeaguePanels.jsx` から分けた（使う側は前と同じく `LeaguePanels.jsx` から読める）。
// ============================================================
import React, { useState } from 'react';
import GameHistory, { GameRecordButton } from '../GameHistory.jsx';
import { decisionText, ownOutcome, teamShort, teamLabel, teamNameParts } from '../gameText.js';
import { turnLabel } from '../shared.js';
import { ShowMore } from '../PageNav.jsx';
import { TeamMark } from '../look/Art.jsx';

// 試合の一覧に最初に出す数と「続きを表示」で足す数。⚠ **1ターン分（リーグ全体で6試合）**。
//    以前は PC 6試合・スマホ2試合ごとのページ送りで、下が空いたまま「1/3」と出ていた（X1・M1）
const SCORE_STEP = 6;
export function Results({ view, compact = false }) {
  const [mode, setMode] = useState('results');
  const [shown, setShown] = useState(SCORE_STEP);
  const [scope, setScope] = useState(compact ? 'own' : 'league');
  const all = mode === 'results' ? [...view.results].reverse() : view.upcoming;
  const list =
    scope === 'own'
      ? all.filter(
          (game) => game.home === view.teamName || game.away === view.teamName,
        )
      : all;
  const scopes = [
    ['own', '自球団'],
    ['league', 'リーグ全体'],
  ];
  return (
    <section className="online-card online-results">
      <div className="online-card-heading">
        <h2>試合</h2>
        {compact ? (
          <select
            aria-label="試合の表示範囲"
            value={scope}
            onChange={(event) => {
              setScope(event.target.value);
              setShown(SCORE_STEP);
            }}
          >
            {scopes.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        ) : (
          // ⚠ PCは切り替えをボタンで並べる（ほかのページの切り替えと同じ形）
          <div className="online-segments" role="group" aria-label="試合の表示範囲">
            {scopes.map(([id, label]) => (
              <button
                key={id}
                aria-pressed={scope === id}
                onClick={() => {
                  setScope(id);
                  setShown(SCORE_STEP);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="online-segments">
        {[
          ['results', '結果'],
          ['upcoming', '日程'],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-pressed={mode === id}
            onClick={() => {
              setMode(id);
              setShown(SCORE_STEP);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="online-score-list">
      {list.length ? (
        list.slice(0, shown).map((g) => {
          const outcome = mode === 'results' && ownOutcome(g, view.teamName);
          const decisions = decisionText(g.decisions);
          // ⚠ PCは正式名を**都市と愛称の間で**折る（`teamNameParts`）。字の途中で折ると
          //    「姫路シー／ホース」と愛称が割れていた（再監査 F18）。スマホは略称
          const name = (team) =>
            compact
              ? teamShort(team)
              : teamNameParts(team).map((part, i) => (
                  <span className="online-team-part" key={i}>
                    {part}
                  </span>
                ));
          return (
            <article className="online-score" key={g.gameId || g.id}>
              <header>
                {/* ⚠ 日付ではなくターン。オンラインはターンで進む */}
                <small>{turnLabel(g.date)}</small>
                {outcome && (
                  <span className={`online-outcome is-${outcome.tone}`}>
                    {outcome.mark}
                  </span>
                )}
                {mode === 'results' && view.gameDetailsAvailable && (
                  <GameRecordButton
                    game={g}
                    year={view.year}
                    ownTeam={view.teamName}
                  />
                )}
              </header>
              <div>
                <span title={teamLabel(g.away)}>
                  <TeamMark team={g.away} size={22} />
                  {name(g.away)}
                </span>
                {/* ⚠ 日程の対戦は「vs」を小さく薄く出す。以前の大きな白い「×」は、
                    野球の表では負け・中止の印に読めた */}
                {mode === 'results' ? (
                  <strong>{`${g.awayScore} – ${g.homeScore}`}</strong>
                ) : (
                  <em className="online-score-vs">vs</em>
                )}
                <span title={teamLabel(g.home)}>
                  <TeamMark team={g.home} size={22} />
                  {name(g.home)}
                </span>
              </div>
              {decisions && (
                <small className="online-score-decisions">{decisions}</small>
              )}
            </article>
          );
        })
      ) : (
        <p className="online-empty">
          {mode === 'results'
            ? '試合結果はまだありません。'
            : '今後の試合予定はありません。'}
        </p>
      )}
      </div>
      <ShowMore shown={shown} count={list.length} step={SCORE_STEP} setShown={setShown} />
      {view.gameDetailsAvailable && <GameHistory view={view} />}
    </section>
  );
}
