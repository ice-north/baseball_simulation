// トレード画面（PC）の「補強から探す」。入口は `src/online/TradeScreen.jsx`。
import { useState, useMemo } from 'react';
import { teamShort } from '../gameText.js';
import { PlayerStatsButton } from '../PlayerPerformance.jsx';
import {
  ROLE_LABELS,
  factorText,
  searchCandidates,
  ROLE_FILTERS,
  AGE_FILTERS,
  OWNER_FILTERS,
} from '../tradeThoughts.js';
import { rosterGroup } from '../../utils/constants.js';
import {
  teamUsage,
  reinforcePoints,
  tradeSlot,
  TRADE_FILTERS,
  surplusPlayers,
  TRADE_SLOTS,
} from '../tradeSearch.js';
import { ValueTier } from './TradeOdds.jsx';
import { useLeagueWeak } from './tradeRosters.js';
import { HeaderRow, PlayerCells, columnCount } from './TradeTable.jsx';

/** 候補の表の列（前に足す分）。`PlayerCells` の前に置く */
const CANDIDATE_LEAD = (
  <>
    <th>球団</th>
    <th title="今の自球団の一番手と比べた、その持ち場での力の差（目安）">差</th>
    <th title="名簿から推定した、その球団での立場（主力＝守備位置の一番手・先発ローテ・抑え／控え＝二番手・主な中継ぎ／余り＝それ以外）。CPU球団は、その選手を出すときに値段へ乗せる上乗せも出します">
      立場
    </th>
    <th title="その球団で、一番手がリーグの下から3分の1に入る持ち場（弱い順）。★はこちらの余りの選手が、その球団の一番手を上回る持ち場">
      相手が欲しい持ち場
    </th>
  </>
);

const CANDIDATE_LEAD_COLUMNS = 4;

/**
 * 立場（とCPU球団の出し渋り）。⚠ 出し渋りは**この選手だけが抜けて何も入らないとき**の倍率（`dropOfPlayer`）。
 * CPU は交換の後の名簿で穴を測る（要望 #12 案A）ので、実際の上乗せは出す選手しだいで小さくなる（上限の目安）
 */
function RoleCell({ candidate }) {
  const { role, drop } = candidate;
  return (
    <td className="online-trade-role">
      <b className={`is-${role}`}>{ROLE_LABELS[role]}</b>
      {drop && (
        <small
          className={drop.spare ? 'is-easy' : 'is-hold'}
          title={
            drop.spare
              ? '抜けても球団の持ち場の力がほとんど落ちないので、CPUは値段に上乗せを乗せません'
              : `抜けると穴が空くので、CPUはこの選手の値段に最大${factorText(drop.factor)}を乗せます（同じ持ち場の選手を出すなど、穴を埋める交換なら小さくなります）`
          }
        >
          {drop.spare ? '出しやすい' : `出し渋る ${factorText(drop.factor)}`}
        </small>
      )}
    </td>
  );
}

/** 相手が欲しい持ち場の札。⚠ 全球団を読み終えるまでは「読んでいます」（読めていない球団を混ぜた順位で出さない） */
export function WantChips({ wants, loading, limit = 3 }) {
  if (!wants) return <span className="online-muted">{loading}</span>;
  if (!wants.length) return <span className="online-muted">なし</span>;
  return (
    <span className="online-trade-wants">
      {wants.slice(0, limit).map((w) => (
        <span
          key={w.slot.key}
          className={`online-trade-want${w.offer ? ' is-offer' : ''}`}
          title={`${w.slot.label}の一番手は${w.teams}球団中${w.rank}位${w.offer ? '。こちらの余りの選手が、この球団の一番手を上回ります' : ''}`}
        >
          {w.offer && '★'}
          {w.slot.label}
        </span>
      ))}
    </span>
  );
}

/** 絞り込みのボタンの列（1つ選ぶ） */
function FilterRow({ label, options, value, onChange }) {
  return (
    <div className="online-trade-filters" role="group" aria-label={label}>
      <span className="online-trade-filter-label">{label}</span>
      {options.map((f) => (
        <button
          key={f.key || 'all'}
          type="button"
          aria-pressed={value === f.key}
          onClick={() => onChange(f.key)}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}

/**
 * 補強から探す（PC）。⚠ トレードは「自球団のどこを強くしたいか」から始まる（いしだ 2026-11-13）。
 * 相手球団を先に選ぶ形だと、欲しい選手を探すのに11球団を1つずつ開くしかなかった。
 *   - 欲しい持ち場 … 捕手〜右翼・先発・中継ぎ・抑えのボタン。小さい字で自球団の一番手のリーグ順位
 *   - 候補 … 押した持ち場を他球団の誰が担えるか。立場・相手が欲しい持ち場の列つき。型・立場・年齢・球団で絞れる。
 *     「考える」で下の提案へ
 *   - 余りを出す … 起用していない選手のうち、他球団なら一番手になれる人と、その球団
 * ⚠ **トレード画面の一番上に置く**（要望 #11。以前は届いた提案の下にあり、弱さの表の奥で見つけにくかった）。
 * ⚠ 力は画面の目安（`tradeSearch.js`。アプリと同じ式）。試合の強さはサーバーの演算で決まる。
 *    立場・欲しい持ち場・出し渋りの式は `tradeThoughts.js`（画面では数えない）。
 */
export function ReinforcePanel({ view, league, humans, busy, onStart }) {
  const [mode, setMode] = useState(null);
  const [filterKey, setFilterKey] = useState('');
  const [roleKey, setRoleKey] = useState('');
  const [ageKey, setAgeKey] = useState('');
  const [ownerKey, setOwnerKey] = useState('');
  const mine = useMemo(() => view.roster || [], [view.roster]);
  const usage = useMemo(() => teamUsage(view.lineup), [view.lineup]);
  const others = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(league.teams)
          .filter(([name]) => name !== view.teamName)
          .map(([name, data]) => [name, data.roster || []]),
      ),
    [league.teams, view.teamName],
  );
  const loaded = Object.keys(others).length;
  const expected = Math.max(0, league.total - 1);
  // ⚠ 読めなかった球団は待たない。待つと順位が「読んでいます（10/11）」のまま止まった（2026-11-29 監査）
  const pending = loaded + (league.failed || 0) < expected;
  const loading = `読んでいます（${loaded}/${expected}）`;
  const points = useMemo(
    () => reinforcePoints(mine, usage, others),
    [mine, usage, others],
  );
  const pointOf = useMemo(
    () => new Map(points.map((p) => [p.slot.key, p])),
    [points],
  );
  const weak = useLeagueWeak(league);
  const slot = mode && mode !== 'surplus' ? tradeSlot(mode) : null;
  const filters = TRADE_FILTERS.filter(
    (f) => !slot || f.pitcher == null || f.pitcher === slot.pitcher,
  );
  const filter = filters.find((f) => f.key === filterKey) || null;
  const { rows: candidates, total: matched } = useMemo(
    () =>
      slot
        ? searchCandidates(slot.key, mine, usage, others, {
            filter,
            role: roleKey,
            age: ageKey,
            owner: ownerKey,
            humans,
            weak,
          })
        : { rows: [], total: 0 },
    [slot, mine, usage, others, filter, roleKey, ageKey, ownerKey, humans, weak],
  );
  const surplus = useMemo(
    () => (mode === 'surplus' ? surplusPlayers(mine, usage, others) : []),
    [mode, mine, usage, others],
  );
  const kind = slot?.pitcher ? 'pitcher' : 'fielder';
  return (
    <section
      className="online-card online-trade-search"
      aria-label="補強から探す"
    >
      <h2>補強から探す</h2>
      <p className="online-muted">
        欲しい持ち場を押すと、そこを担える他球団の選手が出ます（力は能力と適性から出した目安です）。
        ボタンの小さい字は、自球団の一番手のリーグ順位です（赤いのが下半分）。
        {pending && ` 各球団の名簿を読んでいます（${loaded}/${expected}）。`}
        {league.failed > 0 &&
          ` 読めなかった球団が${league.failed}つあります。順位は読めた球団の中での順位です。`}
      </p>
      <div className="online-trade-slots" role="group" aria-label="欲しい持ち場">
        {TRADE_SLOTS.map((s) => {
          const point = pointOf.get(s.key);
          const low = !pending && point && point.rank > point.teams / 2;
          return (
            <button
              key={s.key}
              type="button"
              data-slot={s.key}
              className={low ? 'is-weak' : undefined}
              aria-pressed={mode === s.key}
              title={
                point?.holder
                  ? `今の一番手: ${point.holder.name}${s.key === 'sp' ? '（ローテの5番手）' : ''}`
                  : '今の一番手: 居ない'
              }
              onClick={() => setMode(mode === s.key ? null : s.key)}
            >
              <b>{s.label}</b>
              <small className="online-trade-rank">
                {pending ? (
                  loading
                ) : (
                  <>
                    {point.teams}球団中<b>{point.rank}</b>位
                  </>
                )}
                {point?.noBackup && <span className="online-trade-nobackup">・控えなし</span>}
              </small>
            </button>
          );
        })}
        <button
          type="button"
          className="online-trade-surplus-button"
          aria-pressed={mode === 'surplus'}
          onClick={() => setMode(mode === 'surplus' ? null : 'surplus')}
        >
          <b>余りを出す</b>
          <small>起用していない選手の行き先</small>
        </button>
      </div>
      {slot && (
        <div
          className="online-trade-candidates"
          aria-label={`${slot.label}の候補`}
        >
          <h3>{slot.label}の候補</h3>
          <FilterRow
            label="型で絞る"
            options={[{ key: '', label: 'すべて' }, ...filters]}
            value={filter?.key || ''}
            onChange={setFilterKey}
          />
          <FilterRow label="立場" options={ROLE_FILTERS} value={roleKey} onChange={setRoleKey} />
          <FilterRow label="年齢" options={AGE_FILTERS} value={ageKey} onChange={setAgeKey} />
          <FilterRow label="球団" options={OWNER_FILTERS} value={ownerKey} onChange={setOwnerKey} />
          <p className="online-muted online-trade-matched" role="status">
            条件に合う候補 <b>{matched}</b>人
            {matched > candidates.length && `（力の高い${candidates.length}人を表示）`}
          </p>
          <div className="online-lineup-scroll">
            <table
              className="online-lineup-table online-trade-table online-trade-candidate-table"
              data-kind={kind}
            >
              <thead>
                <HeaderRow kind={kind} lead={CANDIDATE_LEAD} />
              </thead>
              <tbody>
                {candidates.map((c) => (
                  <tr
                    key={`${c.team}-${c.player.id}`}
                    className="online-lineup-row is-static"
                  >
                    <td className="online-lineup-slot">
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`${c.player.name}でトレードを考える`}
                        onClick={() =>
                          onStart({
                            partner: c.team,
                            get: [c.player.id],
                            group: rosterGroup(c.player.position),
                          })
                        }
                      >
                        考える
                      </button>
                    </td>
                    <td className="online-trade-team">
                      {teamShort(c.team)}
                      {c.human && <small className="online-trade-human">参加者</small>}
                    </td>
                    <td
                      className={
                        c.diff > 0
                          ? 'online-trade-diff is-up'
                          : 'online-trade-diff is-down'
                      }
                    >
                      {c.diff > 0 ? '+' : ''}
                      {Math.round(c.diff)}
                    </td>
                    <RoleCell candidate={c} />
                    <td className="online-trade-want-cell">
                      <WantChips wants={c.wants} loading={loading} />
                    </td>
                    <PlayerCells player={c.player} kind={kind} team={c.team} />
                  </tr>
                ))}
                {!candidates.length && (
                  <tr>
                    <td
                      colSpan={columnCount(kind) + CANDIDATE_LEAD_COLUMNS}
                      className="online-muted online-trade-empty"
                    >
                      {loaded
                        ? 'この条件の候補は居ません。'
                        : '名簿を読んでいます…'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {mode === 'surplus' && (
        <div className="online-trade-candidates" aria-label="余りを出す">
          <h3>余りを出す</h3>
          <p className="online-muted">
            打順・先発ローテ・抑え・主な中継ぎ（4人）に入っていない選手のうち、他球団ならその持ち場の一番手を上回る人です。
            相手に穴があるところへ出すと、相手にも得があります。球団を押すと、その選手を出す提案を作ります。
          </p>
          <div className="online-lineup-scroll">
            <table className="online-lineup-table online-trade-surplus">
              <thead>
                <tr>
                  <th>選手</th>
                  <th>年齢</th>
                  <th>値段</th>
                  <th>活きる持ち場</th>
                  <th>一番手になれる球団</th>
                </tr>
              </thead>
              <tbody>
                {surplus.map((entry) => (
                  <tr
                    key={entry.player.id}
                    className="online-lineup-row is-static"
                  >
                    <td>
                      <PlayerStatsButton
                        player={entry.player}
                        category={entry.slot.pitcher ? 'pitching' : 'batting'}
                      />
                    </td>
                    <td>{entry.player.age ?? '—'}</td>
                    <td>
                      <ValueTier player={entry.player} />
                    </td>
                    <td>{entry.slot.label}</td>
                    <td className="online-trade-wanted">
                      {entry.wantedBy.map((team) => (
                        <button
                          key={team}
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            onStart({
                              partner: team,
                              give: [entry.player.id],
                              group: rosterGroup(entry.player.position),
                            })
                          }
                        >
                          {teamShort(team)}
                        </button>
                      ))}
                    </td>
                  </tr>
                ))}
                {!surplus.length && (
                  <tr>
                    <td colSpan={5} className="online-muted online-trade-empty">
                      {loaded
                        ? '他球団で一番手になれる控えは居ません。'
                        : '名簿を読んでいます…'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
