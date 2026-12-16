import React from 'react';
import { formatRate } from './gameText.js';
import StandingsTrend from './StandingsTrend.jsx';
import TeamLineupButton from './TeamLineup.jsx';
import { gamesBehind, gapText } from './standingsGap.js';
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
// ほかの画面は `panels/` に受け持ちごとに分けた（使う側は前と同じくここから読める）。
// ⚠ 順位表（`Standings`）はここに残す。アプリ（`mobile/` の `LeagueBoards.kt`）の注が
//    「Web 版 LeaguePanels.jsx の Standings」を写し元に挙げていて、android.yml の paths もこのファイルを見ている
export { JoinLeague, Login } from './panels/Entry.jsx';
export { Results } from './panels/Results.jsx';
export { Notices } from './panels/Notices.jsx';
export { formatDeadline } from './panels/deadline.js';
export { PendingPackPanel, packStartText } from './panels/PendingPackPanel.jsx';
export { LineupPanel } from './panels/LineupPanel.jsx';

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
