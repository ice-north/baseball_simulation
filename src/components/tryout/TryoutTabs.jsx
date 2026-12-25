// トライアウト（一人用）の「指名」以外の切り替え: うちの戦力・指名の表・各球団
import { POSITION_NAMES, getMentalGrade, getRankColor } from '../../utils/constants.js';
import { groupOf, overallOf } from '../../season/tryoutEval.js';
import { ROSTER_GROUPS } from '../RosterBoard.jsx';
import { Grade, OverallPlate, TRYOUT_ABILITIES, abilityKeysOf } from './abilities.jsx';

const surname = (name) => String(name || '').split(/[\s　]/)[0];

/** うちの戦力（現有＋今回の指名）。組ごとに総合の高い順 */
export function SquadView({ players, picked }) {
  if (!players.length) return <p className="tryout-blank">まだ選手がいません。指名した選手がここに並びます</p>;
  return (
    <div className="squad-view">
      {players.length > 24 && <p className="squad-over">24人を超えています。トライアウトの後に{players.length - 24}人の解雇が必要です</p>}
      {ROSTER_GROUPS.map(({ key, label, ideal }) => {
        const rows = players.filter((p) => groupOf(p.position) === key).sort((a, b) => overallOf(b) - overallOf(a));
        if (!rows.length) return null;
        const keys = abilityKeysOf(key);
        return (
          <section key={key}>
            <h3>{label}<b>{rows.length}</b><small>／{ideal}人が目安</small></h3>
            <table className="cand-table">
              <thead><tr><th>総合</th><th className="cand-who-head">名前</th>{keys.map((k) => <th key={k}>{TRYOUT_ABILITIES[k].label}</th>)}<th>精神</th></tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td><OverallPlate value={overallOf(p)} /></td>
                    <td className="cand-who"><div><span className="cand-pos">{POSITION_NAMES[p.position]}</span><p><b>{p.name}</b>{picked.has(p.id) && <i className="source-tag is-own">指名</i>}</p><small>{p.age || '?'}歳</small></div></td>
                    {keys.map((k) => <td key={k} className="cand-num"><Grade ability={TRYOUT_ABILITIES[k]} player={p} /></td>)}
                    <td className="cand-num"><b className={`grade ${getRankColor(getMentalGrade(p))}`}>{getMentalGrade(p)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}

/** 指名の表: 縦に巡目、横に球団 */
export function DraftSheet({ history, teams, own }) {
  if (!history.length) return <p className="tryout-blank">まだ指名がありません</p>;
  const rounds = [...new Set(history.map((h) => h.round))].sort((a, b) => a - b);
  const at = new Map(history.map((h) => [`${h.round}/${h.team}`, h]));
  return (
    <div className="draft-sheet">
      <table>
        <thead><tr><th>巡目</th>{teams.map((t) => <th key={t} className={t === own ? 'is-own' : undefined}>{t}</th>)}</tr></thead>
        <tbody>
          {rounds.map((r) => (
            <tr key={r}>
              <th>{r}</th>
              {teams.map((t) => {
                const h = at.get(`${r}/${t}`);
                return <td key={t} className={t === own ? 'is-own' : undefined}>{h?.player ? <><span>{POSITION_NAMES[h.player.position]}</span><b>{h.player.name}</b><small>{h.player.age}歳</small></> : <small>{h?.reason || ''}</small>}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 各球団が今回集めた選手 */
export function TeamsView({ rosters, own }) {
  const shown = rosters.filter((t) => t.players.length > 0);
  if (!shown.length) return <p className="tryout-blank">まだ指名がありません</p>;
  return (
    <div className="teams-view">
      {shown.map(({ name, players }) => (
        <section key={name} className={name === own ? 'is-own' : undefined}>
          <h3>{name}<b>{players.length}</b><small>人</small></h3>
          {ROSTER_GROUPS.map(({ key, label }) => {
            const list = players.filter((p) => groupOf(p.position) === key);
            return <div key={key}><span>{label} {list.length}</span><ul>{list.map((p) => <li key={p.id} title={`${p.name} ${p.age}歳`}>{surname(p.name)}</li>)}</ul></div>;
          })}
        </section>
      ))}
    </div>
  );
}
