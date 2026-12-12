// トレード画面（PC）の比べる表・交換後の名簿・損得の欄。入口は `src/online/TradeScreen.jsx`。
import { useMemo } from 'react';
import { teamShort } from '../gameText.js';
import { posTone, POS, posInk } from '../api.js';
import { ROSTER_LIMIT, ONLINE_ROSTER_TARGETS } from '../shared.js';
import { tradeMerits, meritSummaryText } from '../tradeMerit.js';
import { PlayerStatsButton, ConditionMark, RoleMark } from '../PlayerPerformance.jsx';
import { formatStat } from '../statsView.js';
import { pitchTypes } from '../playerColumns.js';
import { playablePositions } from '../lineupEdit.js';
import { rosterShortfall, rostersAfterTrade } from '../trades.js';
import { rosterCounts } from '../../utils/constants.js';
import { AbilityValue } from '../../components/AbilityValue.jsx';
import { TRADE_ODDS } from '../tradeSearch.js';
import { PlayerFace, TeamMark } from '../look/Art.jsx';
import { ValueTier } from './TradeOdds.jsx';
import { SIDE_TEXT } from './TradeResult.jsx';
import { KINDS, GROUPS } from './tradeRosters.js';

export function HeaderRow({ kind, lead = null }) {
  const k = KINDS[kind];
  return (
    <tr>
      <th className="online-lineup-slot" />
      {lead}
      <th className="online-lineup-person">選手</th>
      <th className="online-trade-poscell">{kind === 'pitcher' ? '投' : '守備'}</th>
      <th>年齢</th>
      <th
        className="is-sep"
        title="CPU球団がトレードで付ける値段の段（リーグ全員の上3分の1が高・下3分の1が低）。若いほど高い"
      >
        値段
      </th>
      {k.abilities.map((a, i) => (
        <th key={a.key} className={i === 0 ? 'is-sep' : ''} title={a.title}>
          {a.label}
        </th>
      ))}
      {k.stats.map((column, i) => (
        <th
          key={column.id}
          className={i === 0 ? 'is-sep is-stat' : 'is-stat'}
          title={`今季の${column.label}`}
        >
          {k.statLabel[column.id] || column.label}
        </th>
      ))}
      {kind === 'pitcher' && <th className="is-sep online-trade-pitches">変化球</th>}
    </tr>
  );
}

export const columnCount = (kind) =>
  5 + KINDS[kind].abilities.length + KINDS[kind].stats.length + (kind === 'pitcher' ? 1 : 0);

/** 1人ぶんの列（自球団と相手で**同じ部品**を使う） */
export function PlayerCells({ player, kind, lineup, team }) {
  const k = KINDS[kind];
  return (
    <>
      <td className="online-lineup-person">
        <PlayerFace player={player} team={team} size={24} />
        <span onClick={(e) => e.stopPropagation()}>
          <PlayerStatsButton player={player} category={k.category} group="basic" />
        </span>
        <ConditionMark player={player} />
        {/* ⚠ 起用の札は自球団だけ（相手の打順・ローテは公開していない） */}
        <RoleMark player={player} lineup={lineup} />
      </td>
      <td className="online-trade-poscell">
        {kind === 'pitcher' ? (
          player.physical?.throws === 'left' ? '左' : '右'
        ) : (
          <span
            className="online-lineup-playable"
            title="本職と、ほかに守れる位置（適性の高い順）"
          >
            <span className={`online-lineup-pos is-bench ${posTone(player.position)}`}>{POS[player.position] || '?'}</span>
            {playablePositions(player)
              .filter((e) => e.position !== player.position)
              .slice(0, 2)
              .map((e) => (
                <span key={e.position} className={posInk(e.position)}>{POS[e.position]}</span>
              ))}
          </span>
        )}
      </td>
      <td>{player.age ?? '—'}</td>
      <td className="is-sep online-trade-tier">
        <ValueTier player={player} />
      </td>
      {k.abilities.map((a, i) => (
        <td key={a.key} className={i === 0 ? 'is-sep' : ''}>
          <AbilityValue value={a.get(player)} isVel={a.isVel} isSta={a.isSta} placeholder="—" />
        </td>
      ))}
      {k.stats.map((column, i) => (
        <td key={column.id} className={i === 0 ? 'is-sep is-stat' : 'is-stat'}>
          {formatStat(column, column.get(player))}
        </td>
      ))}
      {kind === 'pitcher' && (
        <td className="is-sep online-trade-pitches" title={pitchTypes(player)}>
          {pitchTypes(player) || '—'}
        </td>
      )}
    </>
  );
}

/**
 * 選手の表。`sections` ごとに見出しの行を置き、同じ列で並べる。
 * `onToggle` があれば行を押して選ぶ（交換案に入れる／外す）。無ければ見るだけ。
 */
export function TradeTable({ kind, sections, onToggle, busy }) {
  const count = columnCount(kind);
  return (
    <table className="online-lineup-table online-trade-table" data-kind={kind}>
      <thead>
        <HeaderRow kind={kind} />
      </thead>
      {sections.map((section) => (
        <tbody key={section.key} aria-label={section.label} data-side={section.side}>
          <tr className="online-lineup-group">
            <th colSpan={count}>
              {section.title}
              {section.note && <small>{section.note}</small>}
            </th>
          </tr>
          {section.players.map((player) => {
            const picked = section.picked?.includes(player.id);
            const toggle = () => !busy && onToggle?.(section.side, player.id);
            return (
              <tr
                key={player.id}
                data-player={player.id}
                className={[
                  'online-lineup-row',
                  onToggle ? '' : 'is-static',
                  picked ? `is-picked is-${section.side}` : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={onToggle ? toggle : undefined}
              >
                <td className="online-lineup-slot">
                  {onToggle ? (
                    <button
                      type="button"
                      className="online-trade-toggle"
                      aria-pressed={!!picked}
                      aria-label={`${player.name}を${SIDE_TEXT[section.side]}選手に${picked ? 'しない' : 'する'}`}
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggle();
                      }}
                    >
                      {picked ? SIDE_TEXT[section.side] : '＋'}
                    </button>
                  ) : (
                    <span className={`online-trade-chip is-${section.side}`}>
                      {SIDE_TEXT[section.side]}
                    </span>
                  )}
                </td>
                <PlayerCells player={player} kind={kind} lineup={section.lineup} team={section.team} />
              </tr>
            );
          })}
          {!section.players.length && (
            <tr>
              <td colSpan={count} className="online-muted online-trade-empty">
                {section.empty || 'この守備位置の選手は居ません。'}
              </td>
            </tr>
          )}
        </tbody>
      ))}
    </table>
  );
}

/** 交換のあとの1球団の人数と構成。⚠ 条件はサーバーと同じ `rosterShortfall` */
function TeamImpact({ name, own, before, after }) {
  const was = rosterCounts(before);
  const now = rosterCounts(after);
  const problems = rosterShortfall(after);
  return (
    <div
      className={`online-trade-impact-team ${problems.length ? 'is-bad' : ''}`}
      data-team={name}
    >
      <h4>
        <TeamMark team={name} size={18} />
        {teamShort(name)}
        <small>{own ? '自球団' : '相手'}</small>
      </h4>
      <p className="online-trade-impact-size">
        {before.length === after.length ? (
          <>{after.length}人</>
        ) : (
          <>
            {before.length} → <b>{after.length}</b>人
          </>
        )}
        <small> / 上限{ROSTER_LIMIT}</small>
      </p>
      <ul>
        {GROUPS.map((g) => {
          const delta = now[g.id] - was[g.id];
          return (
            <li
              key={g.id}
              className={delta > 0 ? 'is-up' : delta < 0 ? 'is-down' : ''}
              title={`${g.label}（目安 ${ONLINE_ROSTER_TARGETS[g.id]}人）`}
            >
              {g.short}
              {delta ? (
                <>
                  {was[g.id]}→<b>{now[g.id]}</b>
                </>
              ) : (
                now[g.id]
              )}
            </li>
          );
        })}
      </ul>
      {problems.length > 0 && (
        <p role="alert" className="online-trade-problem">
          {problems.join('・')}
        </p>
      )}
    </div>
  );
}

/** 交換のあとの両球団。⚠ 相手の名簿が読めるまでは出さない（数えられない） */
export function Impact({ view, partner, theirRoster, giveIds, getIds }) {
  if (!theirRoster) return null;
  const myRoster = view.roster || [];
  const after = rostersAfterTrade(myRoster, theirRoster, giveIds, getIds);
  return (
    <div className="online-trade-impact" aria-label="交換のあとの名簿">
      <TeamImpact name={view.teamName} own before={myRoster} after={after.from} />
      <TeamImpact name={partner} before={theirRoster} after={after.to} />
    </div>
  );
}

/** 届いた提案の「相手へのメリット」は他球団の名簿を読まない（弱い持ち場の順位を出さない） */
export const NO_OTHERS = {};

const ODDS_TONE = { likely: 'good', depends: 'plain', short: 'bad', lopsided: 'bad' };

/**
 * 相手に与えるメリット（いしだ 2026-11-24「選手を配置したときに相手に与えるメリットを表示してください」）。
 * 出す選手ごとに、相手での役割（一番手・ローテ・抑え・控え）と、今の一番手との差・弱い持ち場を補うか・
 * 戦力の上がりを札で出し、交換全体の相手の戦力の増減を添える。式は `tradeMerit.js`（アプリと同じ）。
 * ⚠ 相手の名簿が読めるまでは出さない。`others` は相手以外の球団の名簿（弱い持ち場の順位。無ければ順位を出さない）。
 * ⚠ CPU球団なら、CPUの見込み（`cpuOutlook`。メーターと同じ）も札にして並べる
 */
export function MeritPanel({ theirRoster, give, getIds, others, outlook = null, partner }) {
  // ⚠ 選手の並びは描くたびに作り直されるので、id の並びで覚える
  const giveKey = give.map((p) => p.id).join(',');
  const getKey = getIds.join(',');
  const merits = useMemo(
    () => (theirRoster ? tradeMerits(theirRoster, give, getIds, others) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [theirRoster, giveKey, getKey, others],
  );
  if (!merits) return null;
  const tags = [...merits.tags];
  if (outlook && !outlook.pending)
    tags.push({ text: `CPUの見込み: ${TRADE_ODDS[outlook.odds]}`, tone: ODDS_TONE[outlook.odds] });
  return (
    <section className="online-trade-merit" aria-label="相手へのメリット">
      <h4>
        {teamShort(partner)}へのメリット
        <small>出す選手が相手でどう使われるか</small>
      </h4>
      {merits.players.length ? (
        <ul>
          {merits.players.map((m) => (
            <li key={m.id} data-player={m.id}>
              <b>{m.name}</b>
              <span className="online-trade-merit-tags">
                {m.tags.map((t) => (
                  <span key={t.text} className={`online-trade-merit-tag is-${t.tone}`}>
                    {t.text}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="online-muted">出す選手を選ぶと、相手での役割と得が出ます。</p>
      )}
      {tags.length > 0 && (
        <div className="online-trade-merit-total">
          <span className="online-trade-merit-tags">
            {tags.map((t) => (
              <span key={t.text} className={`online-trade-merit-tag is-${t.tone}`}>
                {t.text}
              </span>
            ))}
          </span>
          <p className="online-muted">{meritSummaryText(merits)}</p>
        </div>
      )}
    </section>
  );
}
