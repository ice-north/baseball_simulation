import React, { useEffect, useState } from 'react';
import MobileTactics from './MobileTactics.jsx';
import TapLineup, { useTapLineup } from './TapLineup.jsx';
import {
  rebaseLineupParts,
  LINEUP_BOARD_KEYS,
  TACTICS_EDITOR_KEYS,
} from './lineupBridge.js';
import { roleFor } from './tactics.js';
import { useDraftState } from './Drafts.jsx';
import GameHistory, { GameRecordButton } from './GameHistory.jsx';
import {
  decisionText,
  formatRate,
  ownOutcome,
  teamShort,
  teamLabel,
  teamNameParts,
} from './gameText.js';
import { turnLabel } from './shared.js';
import StandingsTrend from './StandingsTrend.jsx';
import TeamLineupButton from './TeamLineup.jsx';
import { ShowMore } from './PageNav.jsx';
import { Page } from './Page.jsx';
import { gamesBehind, gapText } from './standingsGap.js';
import PackSelect, { TeamIdentity } from './PackSelect.jsx';
import { packWaiting, PACK_AFTER_STOVE_TEXT } from './notices.js';
import {
  PYRAMID_LEAGUES,
  PROMOTION_PLACES,
  RELEGATION_FROM_BOTTOM,
  compareLeagueStanding,
} from './pyramidLeague.js';
import { TeamMark } from './look/Art.jsx';
export { PageNav } from './PageNav.jsx';
// 手続きの画面は `panels/PhasePanel.jsx`（監査26 で分けた。使う側はここから読める）
export { PhasePanel } from './panels/PhasePanel.jsx';


/**
 * リーグに参加する画面。
 *
 * ⚠ **ログイン直後の非参加者がここに来る**。参加するにはログインが要るが、
 *    ログインに参加者であることを求めると永遠に入れない（鶏と卵）。
 *    サーバーは非参加者にも `joinRequired` のビューを返す。
 * ⚠ **参加の画面でコードは聞かない**。アカウントは招待リンク（`Invites.jsx`）か
 *    管理者が Supabase で作らない限り増えない（公開サインアップは無効）ので、入口はそこで絞れている。
 * ⚠ 球団名は**表示名**として扱われる。内部の球団名は引き継いだ球団のまま
 *    （記録の選手キーまで名前で繋がっているため）。
 */
export function JoinLeague({ busy, join, logout }) {
  return (
    <section className="online-card online-login">
      <p className="online-eyebrow">JOIN</p>
      <h1>リーグに参加する</h1>
      {/* ⚠ **ここでは名前を聞かない**。始める手順は
          「参加する → セットを選ぶ → 球団名とプレイヤー名 → 決定」で、
          名前はセットの下で決める。2か所で聞くと、どちらが効くのか分からない */}
      <p>
        空いている球団のうち、下の階層で一番弱いものを引き継ぎます。
        このあと初期メンバーのセットを選び、球団名とプレイヤー名を決めます。
      </p>
      <button
        className="online-primary"
        disabled={busy}
        onClick={() => join({})}
      >
        参加する
      </button>
      <button disabled={busy} onClick={logout}>
        別のアカウントでログインし直す
      </button>
    </section>
  );
}

export function Login({ local, login, busy }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  return (
    <section className="online-card online-login">
      <p className="online-eyebrow">ONLINE LEAGUE</p>
      <h1>今日の球団を、見に行こう。</h1>
      <p>参加者みんなで育てる独立リーグ。留守の間も、ペナントは少しずつ進みます。</p>
      {local ? (
        <div className="online-actions">
          <button disabled={busy} onClick={() => login({ user: 'player1' })}>
            プレイヤー1で入る
          </button>
          <button disabled={busy} onClick={() => login({ user: 'player2' })}>
            プレイヤー2で入る
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            login({ email, password });
          }}
        >
          <label>
            メールアドレス
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            パスワード
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <button className="online-primary" disabled={busy}>
            ログイン
          </button>
        </form>
      )}
    </section>
  );
}
/** 順位表の印（「M3」「昇格決定」など）。マジックはサーバーが数える（`leagueRaces`） */
function raceTag(races, team) {
  const r = (races || []).find((x) => x.team === team);
  if (!r) return null;
  const done = { first: '1位決定', promotion: '昇格決定', survive: '残留決定', relegated: '降格決定' };
  const magic = { first: '1位', promotion: '昇格', survive: '残留' };
  return r.clinched ? done[r.kind] : `${magic[r.kind]}M${r.magic}`;
}
/**
 * 順位表。部ごとに分け、昇格・降格の線を引く。
 * ⚠ **`view.standings` は全球団を通した並び**。1部と2部を混ぜたまま出すと、
 *    2部の首位が表の1位に見えて「優勝争い」と取り違える（実測で起きた）。
 *    ⚠ 前は `teamLeagues` が無い古いビュー向けに1つの表で出す逃げ道があった（版9から必ず載るので外した。2026-12-02）
 */

/**
 * その部でいちばん良い値（打率は大きい方、防御率は小さい方）。
 * ⚠ 値の無い球団（開幕前）は数えない。全球団が「—」のときは `null`。
 */
function bestOf(rows, pick, lowerIsBetter = false) {
  const list = rows.map(pick).filter((v) => v != null);
  if (!list.length) return null;
  return lowerIsBetter ? Math.min(...list) : Math.max(...list);
}

/** @param action 見出しの右に置くもの（PC のホームの「スポーツ新聞」ボタン）。スマホ版は渡さない */
export function Standings({ view, action = null }) {
  const leagues = PYRAMID_LEAGUES.map((league) => ({
    league,
    rows: view.standings
      .filter((s) => view.teamLeagues?.[s.team] === league.id)
      .sort(compareLeagueStanding),
  })).filter((group) => group.rows.length);
  return (
    <section className="online-card">
      {action ? (
        <div className="online-standings-head">
          <h2>リーグ順位</h2>
          {action}
        </div>
      ) : (
        <h2>リーグ順位</h2>
      )}
      {leagues.map(({ league, rows }) => {
        // ⚠ 最良の印は**その部の中**で比べる（1部と2部を通すと、2部の表に
        //    印がひとつも付かない）
        const bestAverage = bestOf(
          rows,
          (r) => view.teamStats?.[r.team]?.average ?? null,
        );
        const bestEra = bestOf(
          rows,
          (r) => view.teamStats?.[r.team]?.era ?? null,
          true,
        );
        // すぐ上の順位の球団とのゲーム差（`standingsGap.js`）
        const gaps = gamesBehind(rows);
        return (
        <React.Fragment key={league.id}>
        <table className="online-standings">
          <caption>{league.name}</caption>
          <thead>
            <tr>
              <th>球団</th>
              <th>勝</th>
              <th>敗</th>
              <th>分</th>
              <th>勝率</th>
              {/* ゲーム差（すぐ上の球団との。先方要望 2026-11-20「勝率と打率の間に」） */}
              <th className="online-standings-gap" title="すぐ上の順位の球団とのゲーム差">差</th>
              {/* ⚠ チーム打率・チーム防御率は**サーバーが選手成績から足し上げる**
                  （`teamSeasonStats`）。順位表は勝敗しか持っていない */}
              <th>打率</th>
              <th>防</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s, i) => {
              const up = league && league.up.length && i < PROMOTION_PLACES[0];
              const down =
                league &&
                league.down.length &&
                i >= rows.length - RELEGATION_FROM_BOTTOM[0];
              const race = raceTag(view.races, s.team);
              const stats = view.teamStats?.[s.team];
              return (
                <tr
                  key={s.team}
                  className={[
                    s.team === view.teamName ? 'online-own online-own-text' : '',
                    up ? 'is-promotion' : '',
                    down ? 'is-relegation' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <th>
                    {/* ⚠ 順位は**バッジ**にする（中継の順位表と同じ見え方）。
                        1位・2位・3位で色を変え、表彰台が一目で分かるように */}
                    <span
                      className={`online-rank${
                        i < 3 ? ` is-podium is-podium-${i + 1}` : ''
                      }`}
                    >
                      {i + 1}
                    </span>
                    {/* 球団名を押すと、その球団のスタメンと投手陣を開く（先方要望 2026-11） */}
                    {/* ⚠ 36px（ロゴの小さい表示に替わる 32px より上）。左上のロゴと同じ絵で出す */}
                    <TeamMark team={s.team} size={36} className="online-standings-mark" />
                    <TeamLineupButton view={view} team={s.team} />
                    {/* ⚠ 人が持っている球団だけ、名前を括弧で添える。
                        CPUに付けると誰かが持っているように見える。
                        呼び名が球団名と同じときはサーバーが空で返す */}
                    {view.teamOwners &&
                      Object.hasOwn(view.teamOwners, s.team) && (
                        <small
                          className="online-owner"
                          // オーナーのひとこと（ホームの「オーナーたち」にも出す）
                          title={
                            view.members?.find((m) => m.teamName === s.team)?.comment ||
                            undefined
                          }
                        >
                          （{view.teamOwners[s.team] || 'プレイヤー'}）
                        </small>
                      )}
                    {up ? <small className="online-move">昇格圏</small> : null}
                    {down ? (
                      <small className="online-move">降格圏</small>
                    ) : null}
                    {race && <small className="online-move is-race">{race}</small>}
                  </th>
                  <td className="is-win">{s.wins}</td>
                  <td className="is-loss">{s.losses}</td>
                  <td className="online-muted">{s.draws || 0}</td>
                  {/* ⚠ 勝率のセルの後ろに**横棒**を敷く（中継の順位表と同じ。
                      数字を読まなくても差が見える）。5割を真ん中にすると
                      ほとんどの球団が同じ長さになるので、.300〜.700 を
                      セル幅いっぱいに割り当てる */}
                  <td
                    className="online-standings-rate"
                    style={{
                      '--rate': `${Math.max(
                        0,
                        Math.min(100, ((s.winRate || 0) - 0.3) * 250),
                      )}%`,
                    }}
                  >
                    {formatRate(s.winRate)}
                  </td>
                  <td className="online-standings-gap">{gapText(gaps[i])}</td>
                  {/* ⚠ 打席・投球回が0なら「—」。開幕前は全球団がこれ */}
                  <td
                    className={
                      stats?.average != null && stats.average === bestAverage
                        ? 'is-best'
                        : undefined
                    }
                  >
                    {stats?.average != null ? formatRate(stats.average) : '—'}
                  </td>
                  <td
                    className={
                      stats?.era != null && stats.era === bestEra
                        ? 'is-best'
                        : undefined
                    }
                  >
                    {stats?.era != null ? stats.era.toFixed(2) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <StandingsTrend series={view.standingsTrend?.[league.id]} ownTeam={view.teamName} year={view.year} />
        </React.Fragment>
        );
      })}
    </section>
  );
}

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
/**
 * お知らせの種類ごとの見出し。
 * ⚠ **種類を足したらここにも足すこと**。昇降格（`promotion`）は
 *    `picks` ではなく `moves` を持つので、`noticeItems` も合わせて見る。
 *    以前は `n.picks.length` を直接読んでいて、1年目の終わりに
 *    昇降格のお知らせが入るとリーグ便りごと画面が落ちていた。
 */
const NOTICE_LABELS = {
  // リーグ全体で年0〜5人のプロ指名（`server/proDraft.mjs`）。外していた頃より前の年度の
  // お知らせも同じ種類で残っている
  draft: 'NPBドラフト',
  tryout: 'トライアウト',
  promotion: '昇格・降格',
  trade: 'トレード',
};
/** 締め切りの日時を日本時間で「11/8(日) 0:00」の形にする */
export function formatDeadline(iso) {
  const d = new Date(new Date(iso).getTime() + 9 * 3600000);
  if (Number.isNaN(d.getTime())) return '';
  const week = '日月火水木金土'[d.getUTCDay()];
  const minutes = String(d.getUTCMinutes()).padStart(2, '0');
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${week}) ${d.getUTCHours()}:${minutes}`;
}
const noticeItems = (notice) => notice?.picks || notice?.moves || [];
const leagueName = (id) =>
  PYRAMID_LEAGUES.find((league) => league.id === id)?.name || id;
const tierOf = (id) =>
  PYRAMID_LEAGUES.find((league) => league.id === id)?.tier ?? 0;
const isPromotion = (move) => tierOf(move.to) < tierOf(move.from);

// リーグ便りに最初に出す人数と「続きを表示」で足す数（X1。ページ送りはやめた）
const NEWS_STEP = 8;
export function Notices({ view, compact = false }) {
  const [selected, setSelected] = useState('notice:0');
  const [shown, setShown] = useState(NEWS_STEP);
  const [kind, index] = selected.split(':');
  const notice = view.notices[Number(index)];
  const history = view.history[Number(index)];
  const picks = kind === 'notice' ? noticeItems(notice) : [];
  const label = compact ? teamShort : teamLabel;
  useEffect(() => {
    if (!view.notices.length && !view.history.length) return;
    if ((kind === 'notice' && !notice) || (kind === 'history' && !history)) {
      setSelected(view.notices.length ? 'notice:0' : 'history:0');
      setShown(NEWS_STEP);
    }
  }, [kind, notice, history, view.notices.length, view.history.length]);
  return (
    <section className="online-card">
      <h2>リーグ便り</h2>
      {view.notices.length + view.history.length ? (
        <>
          <label className="online-sr-only" htmlFor="online-news-select">
            見るお知らせ
          </label>
          <select
            id="online-news-select"
            value={selected}
            onChange={(e) => {
              setSelected(e.target.value);
              setShown(NEWS_STEP);
            }}
          >
            {view.notices.map((n, i) => (
              <option key={`n:${i}`} value={`notice:${i}`}>
                {n.year}年 {NOTICE_LABELS[n.type] || 'お知らせ'}
                （{noticeItems(n).length}
                {n.type === 'promotion' ? '球団' : '人'}）
              </option>
            ))}
            {view.history.map((h, i) => (
              <option key={`h:${i}`} value={`history:${i}`}>
                {h.year}年の最終順位
              </option>
            ))}
          </select>
          {kind === 'notice' ? (
            <>
              <div
                className={`online-news-list ${compact ? 'is-compact' : ''}`}
              >
                {picks.slice(0, shown).map((p, j) =>
                  notice?.type === 'promotion' ? (
                    <article key={j}>
                      <b>{label(p.teamId)}</b>
                      <span>
                        {leagueName(p.from)} → {leagueName(p.to)}
                        {isPromotion(p) ? '（昇格）' : '（降格）'}
                      </span>
                    </article>
                  ) : (
                    <article key={j}>
                      <b>
                        {typeof p.round === 'number' ? `${p.round}巡` : p.round}{' '}
                        {p.name}
                        {/* ドラフトは元の球団も出す（どこから抜かれたか） */}
                        {notice?.type === 'draft' && p.npbTeam && p.team ? `（${teamShort(p.team)}）` : ''}
                      </b>
                      <span>→ {p.npbTeam || label(p.team)}</span>
                    </article>
                  ),
                )}
              </div>
              <ShowMore shown={shown} count={picks.length} step={NEWS_STEP} setShown={setShown} />
            </>
          ) : (
            history?.standings.map((s, i) => (
              <p className="online-history-row" key={s.team}>
                {i + 1}. {teamLabel(s.team)}　{s.wins}勝{s.losses}敗
              </p>
            ))
          )}
        </>
      ) : (
        <p>リーグの動きがここに届きます。</p>
      )}
    </section>
  );
}

/**
 * 途中参加した人の初期メンバー選択。
 *
 * ⚠ **リーグ全体の手続きではない**。締め切りも全員の決定も関係しないので、
 *    選んだ時点で保存する（`pack` 命令）。
 * ⚠ 名簿に入るのは**今季の試合が終わった時**（開幕前なら最初の試合の前）。それまで球団はCPUが動かす。
 *    画面にそう書くこと——書かないと「選んだのに選手が変わらない」と見える。
 */
/**
 * 途中参加した人の選んだセットが名簿に入る時の文（「11/9(月) 0:00 から」「今季の試合が終わった後から」）。
 * ⚠ 前は「キャンプが終わった後の開幕から」。いまはシーズンが終わればすぐ入り、ストーブリーグから自分で決める（2026-12-12）
 */
export function packStartText(waiting) {
  if (waiting?.seasonEnd) return '今季の試合が終わった後（ストーブリーグ）から';
  if (!waiting?.joinsAt) return '次の進行から';
  return `${formatDeadline(waiting.joinsAt)} から${waiting.estimated ? '（予定）' : ''}`;
}

/**
 * 途中参加した人が、セットを使わずに**いまの名簿（引き継いだ選手）のまま**自分の球団にする（`pack` の `keep`）。
 * ⚠ いしだ 2026-12-12: 2年目の開幕前に参加し、そのシーズンを引き継いだ選手と戦った人が、契約更改で
 *    「いまいる選手たちの更改」をしたかった。押すとすぐ自分の球団になり、開いている手続きを自分で決める
 */
function KeepRoster({ busy, run, command }) {
  const [asking, setAsking] = useState(false);
  return (
    <section className="online-card online-keep-roster" aria-label="いまの選手で続ける">
      <h3>いまの選手で続ける</h3>
      <p className="online-muted">
        {'セットを使わず、いま名簿にいる選手（引き継いだ選手）をそのままあなたの球団にします。' +
          '押すとすぐあなたの球団になり、開いている手続き（契約更改など）をあなたが決めます。セットは選べなくなります。'}
      </p>
      <div className="online-actions">
        {asking ? (
          <>
            <button
              className="online-primary"
              disabled={busy}
              onClick={() => run(() => command('pack', { keep: true }))}
            >
              いまの選手で続ける（取り消せません）
            </button>
            <button disabled={busy} onClick={() => setAsking(false)}>
              やめる
            </button>
          </>
        ) : (
          <button disabled={busy} onClick={() => setAsking(true)}>
            いまの選手で続ける
          </button>
        )}
      </div>
    </section>
  );
}

export function PendingPackPanel({ view, busy, run, command, mobile, setTab }) {
  // 選び終えた後に「セットを選び直す」を押したか
  const [choosing, setChoosing] = useState(false);
  const pending = view.pendingPack;
  if (!pending) return null;
  const waiting = packWaiting(view);
  // ⚠ **選び終えたら「参加の準備ができました」に切り替える**。以前は選んだ後も
  //    セットの一覧がそのまま残り、変わるのは上の一文と「保存しました」だけだった。
  //    いしだが実際に「決めた後も画面がそのまま」と止まったと思った。
  //    選び直しはキャンプまでできるので、一覧は「セットを選び直す」で開く
  if (waiting && !choosing) {
    const body = (
      <>
        <dl className="online-join-ready">
          <div>
            <dt>初期メンバー</dt>
            <dd>
              「{waiting.packName}」
              {waiting.feature && <small>{waiting.feature}</small>}
            </dd>
          </div>
          <div>
            <dt>あなたの球団になる日</dt>
            <dd>{packStartText(waiting)}</dd>
          </div>
        </dl>
        {/* ⚠ 日本語の文は JSX の中で改行しない（改行が空白になって「それまでは 引き継いだ」と出る） */}
        {/* ⚠ ストーブリーグがもう開いているときは「契約更改・トライアウト…はあなたが決めます」と言わない（`PACK_AFTER_STOVE_TEXT`） */}
        {waiting.afterStove && (
          <p>
            <strong>{PACK_AFTER_STOVE_TEXT}</strong>
          </p>
        )}
        <p className="online-muted">
          {waiting.afterStove
            ? 'それまでは引き継いだ選手でCPUが戦い、トレードもできません。セットは名簿に入るまで選び直せます。'
            : '選んだ24人は、今季の試合が終わった時点（開幕前に参加したときは最初の試合の前）で名簿に入り、' +
              '契約更改・トライアウト・キャンプはあなたが決めます。それまでは引き継いだ選手でCPUが戦い、' +
              'トレードもできません。セットは名簿に入るまで選び直せます。'}
        </p>
        <TeamIdentity view={view} busy={busy} run={run} command={command} />
        <div className="online-actions">
          {setTab && (
            <button className="online-primary" onClick={() => setTab('today')}>
              ホームへ
            </button>
          )}
          <button disabled={busy} onClick={() => setChoosing(true)}>
            セットを選び直す
          </button>
        </div>
      </>
    );
    if (!mobile)
      return (
        <Page title="初期メンバー選択" sub="参加の準備ができました。">
          <section className="online-card online-decision">{body}</section>
          <KeepRoster busy={busy} run={run} command={command} />
        </Page>
      );
    return (
      <>
        <section className="online-card online-decision">
          <h2>参加の準備ができました</h2>
          {body}
        </section>
        <KeepRoster busy={busy} run={run} command={command} />
      </>
    );
  }
  const chosen = pending.packs.find((p) => p.id === pending.chosen);
  const status = chosen
    ? `いま選んでいるのは「${chosen.name}」です。名簿に入るまでは何度でも選び直せます。`
    : 'まだ選んでいません。決めずに名簿に入る時を迎えると、1つ目のセットになります。';
  const startText = packStartText({ joinsAt: pending.joinsAt, seasonEnd: pending.seasonEnd, estimated: !pending.joinsInCamp });
  const body = (
    <>
      {/* ⚠ PCは「20セットから1つ選びます」をセットの一覧の説明に任せる（2回出さない） */}
      {/* ⚠ ストーブリーグがもう開いているときは、その年の契約更改・トライアウトに間に合わないと先に書く
          （「契約更改・トライアウト・キャンプはあなたが決めます」とは言わない。`PACK_AFTER_STOVE_TEXT`） */}
      {pending.afterStove ? (
        <p>
          {mobile && '20セットから1つ選びます。'}
          <strong>{PACK_AFTER_STOVE_TEXT}</strong>
          {`${startText}あなたの球団になります。それまでは引き継いだ選手でCPUが戦います。`}
        </p>
      ) : (
        <p>
          {mobile && '20セットから1つ選びます。'}
          {'選んだ24人は'}
          <strong>今季の試合が終わった時点（開幕前に参加したときは最初の試合の前）で名簿に入り</strong>
          {`、${startText}あなたの球団になります。` +
            '契約更改・トライアウト・キャンプはあなたが決めます。それまでは引き継いだ選手でCPUが戦います。'}
        </p>
      )}
      {mobile && <p className="online-muted">{status}</p>}
      {waiting && (
        <div className="online-actions">
          <button disabled={busy} onClick={() => setChoosing(false)}>
            選び直さずに戻る
          </button>
        </div>
      )}
      <PackSelect
        packs={pending.packs}
        part="pendingPacks"
        plan={{ packId: pending.chosen }}
        busy={busy}
        view={view}
        run={run}
        command={command}
        onChange={(next) =>
          run(async () => {
            await command('pack', { packId: next.packId });
            setChoosing(false);
          })
        }
      />
    </>
  );
  // ⚠ PCはほかのページと同じ枠（見出し・補足はページの上）
  if (!mobile)
    return (
      <Page title="初期メンバー選択" sub={status}>
        <section className="online-card online-decision">{body}</section>
        <KeepRoster busy={busy} run={run} command={command} />
      </Page>
    );
  return (
    <>
      <section className="online-card online-decision">
        <h2>初期メンバー選択</h2>
        {body}
      </section>
      <KeepRoster busy={busy} run={run} command={command} />
    </>
  );
}

/**
 * スマホ版の「打順」カード（打順・守備・控えの2タップの表＋采配の入口）。
 *
 * ⚠ **スマホ専用**。PCの打順・先発・投手の役割はスタメン設定・投手起用（PC専用の表）、
 *    方針と自動采配は `DesktopTactics` で決める。以前はPCもここを使っていて、
 *    同じものがコンボボックス版と一人用の画面の移植の2通りで編集できていた。
 * ⚠ 打順の編集は2タップの表（`TapLineup.jsx`）、方針・采配は下書き（`lineup.plan`。
 *    PCの「方針・采配」と同じ入れ物）。保存は**まとめて1回**送る（どちらの「保存」でも
 *    両方を送る）。それぞれ自分の項目だけを最新の編成に載せる（`rebaseLineupParts`）ので、
 *    PCや別の端末で保存されたほかの項目を古い値に戻さない。
 */
export function LineupPanel({
  view,
  busy,
  run,
  command,
  onShowRoster,
  hidden = false,
}) {
  const [plan, setPlan] = useDraftState('lineup.plan', () =>
    structuredClone(view.lineup),
  );
  const [dirty, setDirty] = useDraftState('lineup.dirty', false);
  const [baseLineup, setBaseLineup] = useDraftState('lineup.base', () =>
    structuredClone(view.lineup),
  );
  const tap = useTapLineup(view);
  const [showTactics, setShowTactics] = useState(false);
  const [saveError, setSaveError] = useState('');
  const save = () =>
    run(async () => {
      setSaveError('');
      try {
        const parts = [];
        if (tap.dirty)
          parts.push({
            keys: LINEUP_BOARD_KEYS,
            plan: tap.plan,
            base: tap.baseLineup,
          });
        if (dirty)
          parts.push({ keys: TACTICS_EDITOR_KEYS, plan, base: baseLineup });
        await command('lineup', rebaseLineupParts(parts, view.lineup));
        setDirty(false);
        if (tap.dirty) tap.markSaved();
      } catch (error) {
        setSaveError(error.message);
        throw error;
      }
    });
  const discard = () => {
    tap.discard();
    setPlan(structuredClone(view.lineup));
    setBaseLineup(structuredClone(view.lineup));
    setDirty(false);
    setSaveError('');
  };
  useEffect(() => {
    if (!dirty) {
      setPlan(structuredClone(view.lineup));
      setBaseLineup(structuredClone(view.lineup));
    }
  }, [view.lineup, dirty, setPlan, setBaseLineup]);
  const change = (next) => {
    if (next.starters && next.starters !== plan.starters && next.pitcherRoles) {
      next = {
        ...next,
        pitcherRoles: Object.fromEntries(
          Object.entries(next.pitcherRoles).map(([id, role]) => [
            id,
            roleFor(
              role,
              next.starters.some((x) => String(x) === id),
            ),
          ]),
        ),
      };
    }
    setPlan(next);
    setDirty(true);
  };
  return (
    <section className="online-card online-lineup-card" hidden={hidden}>
      <div className="online-card-heading">
        <div>
          <h2>打順</h2>
          <p className="online-muted">次の試合から反映</p>
        </div>
        <button onClick={() => setShowTactics(true)}>方針・采配</button>
        {onShowRoster && (
          <button
            onClick={onShowRoster}
            aria-label="投手・控えを含む選手成績 →"
          >
            選手成績
          </button>
        )}
      </div>
      <TapLineup
        view={view}
        tap={tap}
        busy={busy}
        otherDirty={dirty}
        saveError={saveError}
        onSave={save}
        onDiscard={discard}
      />
      {showTactics && (
        <MobileTactics
          view={view}
          plan={plan}
          change={change}
          busy={busy}
          dirty={dirty || tap.dirty}
          save={save}
          error={saveError}
          close={() => setShowTactics(false)}
        />
      )}
    </section>
  );
}
