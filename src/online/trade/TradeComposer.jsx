// トレード画面（PC）の交換案を組む所（相手選び・交換案の一覧）。入口は `src/online/TradeScreen.jsx`。
import { useState, useContext, useMemo } from 'react';
import { teamLabel } from '../gameText.js';
import { POS } from '../api.js';
import { TRADE_NOTE_MAX } from '../social.js';
import { Choice } from '../Choice.jsx';
import { PYRAMID_LEAGUES, compareLeagueStanding } from '../pyramidLeague.js';
import { PlayerStatsButton } from '../PlayerPerformance.jsx';
import { kindOf } from '../playerColumns.js';
import { rostersAfterTrade, rosterShortfall } from '../trades.js';
import { rosterGroup } from '../../utils/constants.js';
import { AbilityValue } from '../../components/AbilityValue.jsx';
import { cpuTradeRule } from '../tradeSearch.js';
import { TeamMark } from '../look/Art.jsx';
import { WantChips } from './ReinforcePanel.jsx';
import { ValueTier, TierContext, cpuOutlook, ThoughtsPanel, OddsMeter } from './TradeOdds.jsx';
import { SIDE_TEXT, DealConfirm, TradeResult } from './TradeResult.jsx';
import { useLeagueWeak, KINDS, usePartnerRoster, byOverall, GROUPS } from './tradeRosters.js';
import { TradeTable, MeritPanel, NO_OTHERS, Impact } from './TradeTable.jsx';

/** 部ごとの球団の並び（順位の順） */
function leagueGroups(view) {
  const names = view.teamNames || [];
  const standing = new Map((view.standings || []).map((s) => [s.team, s]));
  const rows = names.map((team) => standing.get(team) || { team, wins: 0, losses: 0, draws: 0 });
  return PYRAMID_LEAGUES.map((league) => ({
    id: league.id,
    name: league.name,
    rows: rows
      .filter((r) => view.teamLeagues?.[r.team] === league.id)
      .sort(compareLeagueStanding)
      .map((r, i) => ({ ...r, place: standing.has(r.team) ? i + 1 : null })),
  })).filter((g) => g.rows.length);
}

/**
 * 相手の球団を選ぶ（PC）。部（1部・2部）の見出しで分け、球団マークと球団名のそろったカードの格子に並べる
 * （いしだ 2026-11-24「相手球団の並びが文字だけ且つ並びも整列していないため、見えにくい」）。
 * ⚠ マークは**新しい見た目が切でも出す**（`TeamMark` の `always`。切のときは新しい字を読まない）。
 * ⚠ **どちらが人でどちらがCPUか分かるようにする**（札。返事が返るまでの時間が全く違う）。
 *    読み上げの名前は「球団名（CPU）」のまま（検査もこれで探す）。
 * ⚠ 自球団も同じ格子に置く（押せない）。6球団ずつの段がそろい、自分がどの部か分かる
 * ⚠ ボタン列には `role="group"` と「相手の球団」の名前を付ける（`Choice` と同じ決まり）
 */
function PartnerPicker({ view, partners, humans, league, value, disabled, onChange }) {
  const groups = leagueGroups(view);
  const owners = view.teamOwners || {};
  // 各球団の弱い持ち場（要望 #11。補強から探すの「相手が欲しい持ち場」と同じ）
  const weak = useLeagueWeak(league || { teams: {}, total: 0 });
  const loadedTeams = Object.keys(league?.teams || {}).length;
  return (
    <div className="online-trade-partners" role="group" aria-label="相手の球団">
      <span className="online-choice-label">相手の球団</span>
      {groups.map((g) => (
        <div key={g.id} className="online-trade-partner-league">
          <h3>{g.name}</h3>
          <div className="online-trade-partner-grid">
            {g.rows.map((r) => {
              const own = r.team === view.teamName;
              const human = own || humans?.has(r.team);
              const record = `${r.wins}勝${r.losses}敗${r.draws ? `${r.draws}分` : ''}`;
              const body = (
                <>
                  <TeamMark team={r.team} size={34} always className="online-trade-partner-mark" />
                  <span className="online-trade-partner-text">
                    <b>{teamLabel(r.team)}</b>
                    <small>
                      <span className={`online-trade-partner-kind is-${own ? 'own' : human ? 'human' : 'cpu'}`}>
                        {own ? '自球団' : human ? owners[r.team] || '参加者' : 'CPU'}
                      </span>
                      {r.place ? `${r.place}位 · ` : ''}
                      {record}
                    </small>
                    {!own && league && (
                      <small className="online-trade-partner-wants" aria-label="欲しい持ち場">
                        <WantChips
                          wants={weak ? weak[r.team] || [] : null}
                          loading={`読んでいます（${loadedTeams}/${league.total}）`}
                          limit={2}
                        />
                      </small>
                    )}
                  </span>
                </>
              );
              if (own || !partners.includes(r.team))
                return (
                  <div key={r.team} className="online-trade-partner is-own" data-team={r.team} title={teamLabel(r.team)}>
                    {body}
                  </div>
                );
              return (
                <button
                  key={r.team}
                  type="button"
                  className={`online-trade-partner ${human ? 'is-human' : 'is-cpu'}`}
                  data-team={r.team}
                  aria-label={`${teamLabel(r.team)}${human ? '' : '（CPU）'}`}
                  aria-pressed={value === r.team}
                  title={teamLabel(r.team)}
                  disabled={disabled}
                  onClick={() => onChange(r.team)}
                >
                  {body}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** 交換で名簿が成り立たなくなるか（どちらかの球団）。⚠ サーバーと同じ判定 */
export function dealProblems(myRoster, theirRoster, giveIds, getIds) {
  if (!theirRoster) return [];
  const after = rostersAfterTrade(myRoster, theirRoster, giveIds, getIds);
  return [...rosterShortfall(after.from), ...rosterShortfall(after.to)];
}

/**
 * 交換案の欄（狭い）。選んだ選手を1行ずつ、主な能力と値段の段で。
 * `detail` のときは名前を押すと能力と成績を開く（スマホの返事。表が無いので、ここで確かめる）
 */
export function DealList({ side, players, onRemove, busy, detail = false, emptyText }) {
  const tierOf = useContext(TierContext);
  return (
    <div className={`online-trade-deal-side is-${side}`}>
      <h4>
        {SIDE_TEXT[side]}
        <small>{players.length}人</small>
      </h4>
      {players.length ? (
        <ul>
          {players.map((player) => {
            const k = KINDS[kindOf(player)];
            return (
              <li key={player.id}>
                <span className="online-trade-deal-name">
                  {detail ? (
                    <PlayerStatsButton player={player} panel="abilities" />
                  ) : (
                    <b>{player.name}</b>
                  )}
                  <small>
                    {POS[player.position]}·{player.age}歳
                  </small>
                </span>
                <span className="online-trade-deal-values">
                  {/* ⚠ 値段の段が引けないとき（スマホの返事。全球団の名簿を読まない）は欄ごと出さない。
                      以前は「値—」が全員に並んでいた */}
                  {tierOf(player) && (
                    <span title="値段（CPU球団の見立て）">
                      値<ValueTier player={player} />
                    </span>
                  )}
                  {k.brief.map((key) => {
                    const a = k.abilities.find((x) => x.key === key);
                    return (
                      <span key={key} title={a.title}>
                        {a.label}
                        <AbilityValue value={a.get(player)} isVel={a.isVel} isSta={a.isSta} placeholder="—" />
                      </span>
                    );
                  })}
                </span>
                {onRemove && (
                  <button
                    type="button"
                    className="online-trade-remove"
                    aria-label={`${player.name}を外す`}
                    disabled={busy}
                    onClick={() => onRemove(side, player.id)}
                  >
                    外す
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="online-muted">
          {emptyText ||
            (side === 'give' ? '自球団の行を押して選びます' : '相手の行を押して選びます')}
        </p>
      )}
    </div>
  );
}

/**
 * 提案を作る／逆提案を作る。左に守備位置ごとの表（自球団と相手）、右に交換案。
 * `give` は自球団が出す選手、`get` は相手からもらう選手（いつも**自分から見た**向き）。
 */
export function TradeComposer({
  view,
  partners,
  humans,
  league = null,
  lockedPartner = null,
  initialPartner = null,
  initialGive = [],
  initialGet = [],
  initialGroup = null,
  submitLabel,
  confirmLabel,
  busy,
  // 提案できない理由（ストーブリーグの間など。空なら提案できる）。ボタンを止めて、理由を下に出す
  blocked = '',
  onSubmit,
  onCancel,
}) {
  const [chosen, setChosen] = useState(
    lockedPartner || initialPartner || partners[0] || '',
  );
  const tierOf = useContext(TierContext);
  // 確認の欄を開いているか・直前の結果（`TradeResult`）
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState(null);
  // ⚠ 相手の一覧は参加者の出入りで変わる。選んでいた相手が居なくなったら先頭へ
  const partner =
    lockedPartner || (partners.includes(chosen) ? chosen : partners[0] || '');
  const [give, setGive] = useState(initialGive);
  const [get, setGet] = useState(initialGet);
  // 相手へのひとこと（人の球団だけ。CPU球団は読まないので出さない）
  const [note, setNote] = useState('');
  const [group, setGroup] = useState(() => {
    if (initialGroup) return initialGroup;
    const first = initialGive
      .map((id) => (view.roster || []).find((p) => p.id === id))
      .find(Boolean);
    return first ? rosterGroup(first.position) : 'pitcher';
  });
  const theirs = usePartnerRoster(view, partner);
  const myRoster = view.roster || [];
  const theirRoster = theirs.roster;
  // ⚠ 名簿から居なくなった選手（別のトレードで移った）は選択から外して数える
  const giveIds = give.filter((id) => myRoster.some((p) => p.id === id));
  const getIds = theirRoster
    ? get.filter((id) => theirRoster.some((p) => p.id === id))
    : get;
  const givePlayers = giveIds.map((id) => myRoster.find((p) => p.id === id));
  const getPlayers = theirRoster
    ? getIds.map((id) => theirRoster.find((p) => p.id === id))
    : [];
  const toggle = (side, id) => {
    const [list, setList] = side === 'give' ? [give, setGive] : [get, setGet];
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
    // 中身を変えたら確認をやり直す（確かめた内容と送る内容を食い違わせない）
    setConfirming(false);
    setResult(null);
  };
  // ⚠ 逆提案（相手が決まっている）は参加者どうし。CPU球団は逆提案を受けない
  const cpu = !lockedPartner && !humans?.has(partner);
  const send = async () => {
    const outcome = await onSubmit(partner, giveIds, getIds, {
      give: givePlayers,
      get: getPlayers,
      note: cpu ? '' : note.trim(),
      reset: () => {
        setGive([]);
        setGet([]);
        setNote('');
      },
    });
    setConfirming(false);
    setResult(outcome || null);
  };
  const problems = dealProblems(myRoster, theirRoster, giveIds, getIds);
  const empty = giveIds.length + getIds.length === 0;
  // 相手以外の球団の名簿（弱い持ち場の順位。自球団も入れる。`ThoughtsPanel` と同じ）
  const others = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(league?.teams || {})
          .filter(([name]) => name !== partner)
          .map(([name, data]) => [name, data.roster || []]),
      ),
    [league?.teams, partner],
  );
  // ⚠ 弱い持ち場の順位は**全球団が読めてから**出す。読めた球団だけで比べると、開いた直後に
  //    「弱い遊撃（3位/3）」が出て、読み終わると消える
  //    読めなかった球団は待たない（`useLeagueWeak` と同じ）
  const othersReady =
    Object.keys(others).length + (league?.failed || 0) >= Math.max(0, (league?.total ?? 0) - 1);
  const rule = cpu ? cpuTradeRule(theirs.info) : null;
  const outlook = cpu
    ? cpuOutlook({
        rule,
        give: givePlayers,
        get: getPlayers,
        valueOf: tierOf.valueOf || (() => undefined),
        roster: theirRoster,
        myRoster: view.roster,
      })
    : null;
  const inGroup = (players) =>
    players.filter((p) => rosterGroup(p.position) === group).sort(byOverall);
  const kind = group === 'pitcher' ? 'pitcher' : 'fielder';
  const pickedIn = (id) =>
    [...givePlayers, ...getPlayers].filter((p) => rosterGroup(p.position) === id)
      .length;
  return (
    <div className="online-trade-composer">
      {!lockedPartner && (
        <PartnerPicker
          view={view}
          partners={partners}
          humans={humans}
          league={league}
          value={partner}
          disabled={busy}
          onChange={(name) => {
            setChosen(name);
            setGet([]);
            setConfirming(false);
          }}
        />
      )}
      <div className="online-trade-work">
        <div className="online-trade-board">
          <Choice
            label="守備位置"
            options={Object.fromEntries(
              GROUPS.map((g) => [
                g.id,
                pickedIn(g.id) ? `${g.label}（${pickedIn(g.id)}人選択）` : g.label,
              ]),
            )}
            value={group}
            onChange={setGroup}
          />
          <div className="online-lineup-scroll">
            <TradeTable
              kind={kind}
              busy={busy}
              onToggle={toggle}
              sections={[
                {
                  key: 'mine',
                  side: 'give',
                  label: '自球団の選手',
                  title: `${teamLabel(view.teamName)}（自球団）`,
                  team: view.teamName,
                  note: '押すと「出す」に入ります。能力の高い順',
                  players: inGroup(myRoster),
                  picked: giveIds,
                  lineup: view.lineup,
                },
                {
                  key: 'theirs',
                  side: 'get',
                  label: '相手の選手',
                  title: teamLabel(partner),
                  team: partner,
                  note: '押すと「もらう」に入ります。能力の高い順',
                  players: theirRoster ? inGroup(theirRoster) : [],
                  picked: getIds,
                  empty: theirs.error
                    ? `名簿を読めませんでした（${theirs.error}）`
                    : theirRoster
                      ? undefined
                      : '名簿を読んでいます…',
                },
              ]}
            />
          </div>
        </div>
        <aside className="online-trade-deal" aria-label="交換案">
          <h3>交換案</h3>
          <DealList side="give" players={givePlayers} onRemove={toggle} busy={busy} />
          <DealList side="get" players={getPlayers} onRemove={toggle} busy={busy} />
          <MeritPanel
            partner={partner}
            theirRoster={theirRoster}
            give={givePlayers}
            getIds={getIds}
            others={othersReady ? others : NO_OTHERS}
            outlook={outlook}
          />
          <Impact
            view={view}
            partner={partner}
            theirRoster={theirRoster}
            giveIds={giveIds}
            getIds={getIds}
          />
          {/* ⚠ CPU球団だけ（参加者の球団は人が決める）。逆提案を作るときも出さない */}
          {cpu && (
            <ThoughtsPanel partner={partner} theirRoster={theirRoster} league={league} />
          )}
          {cpu && (
            <OddsMeter
              rule={rule}
              give={givePlayers}
              get={getPlayers}
              valueOf={tierOf.valueOf || (() => undefined)}
              roster={theirRoster}
              myRoster={view.roster}
            />
          )}
          {/* ⚠ 人の球団だけ。CPU球団はひとことを読まない（サーバーも捨てる） */}
          {!cpu && (
            <label className="online-trade-note">
              <span>相手へのひとこと（なくても送れます）</span>
              <textarea
                rows={2}
                maxLength={TRADE_NOTE_MAX}
                value={note}
                disabled={busy}
                placeholder="例: 捕手が足りなくて困っています"
                onChange={(e) => setNote(e.target.value)}
              />
              <small className="online-muted">
                {note.length}/{TRADE_NOTE_MAX}字
              </small>
            </label>
          )}
          {confirming && !(!partner || empty || problems.length > 0 || !theirRoster) ? (
            <DealConfirm
              give={givePlayers}
              get={getPlayers}
              note={
                cpu
                  ? 'CPU球団はその場で答えます。受けた場合はすぐに選手が入れ替わり、取り消せません。'
                  : '相手が受けた時点で選手が入れ替わり、取り消せません（返事が来るまでは取り下げられます）。'
              }
              confirmLabel={confirmLabel}
              busy={busy}
              onConfirm={send}
              onBack={() => setConfirming(false)}
            />
          ) : (
            <div className="online-actions">
              <button
                className="online-primary"
                disabled={busy || !!blocked || !partner || empty || problems.length > 0 || !theirRoster}
                onClick={() => {
                  setResult(null);
                  setConfirming(true);
                }}
              >
                {submitLabel}
              </button>
              {onCancel && (
                <button type="button" disabled={busy} onClick={onCancel}>
                  やめる
                </button>
              )}
            </div>
          )}
          <TradeResult result={result} />
          {blocked && <p className="online-muted">{blocked}</p>}
          {problems.length > 0 && (
            <p className="online-muted">
              交換のあとどちらかの名簿が成り立たないため、提案できません。
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
