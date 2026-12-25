// トライアウト（一人用）の右の板: 選んだ候補の能力・スカウトの言葉と、うちの同じ組の選手に混ぜたときの順番。
import { POSITION_NAMES, getAbilityRank, getRankColor, normalizeAbility } from '../../utils/constants.js';
import { getPitchTypeName } from '../../season/yearProgressionSystem.js';
import { affiliationOf, groupOf, overallOf, standingOf } from '../../season/tryoutEval.js';
import { ROSTER_GROUPS } from '../RosterBoard.jsx';
import { OverallPlate, TRYOUT_ABILITIES, abilityKeysOf } from './abilities.jsx';
import { ScoutTags, SourceTag, handsOf } from './CandidateTable.jsx';

const SHOWN = 6; // 順番に並べる人数
export default function CandidateCard({ player, squad, picked, onDetail }) {
  const { rank, of, rows } = standingOf(player, squad);
  const label = ROSTER_GROUPS.find((g) => g.key === groupOf(player.position))?.label || '';
  // 候補が見える所を切り出す
  const from = Math.max(0, Math.min(rank - 3, of - SHOWN));
  const keys = [...abilityKeysOf(player.position), player.position === 'pitcher' ? 'defense' : 'eye'];
  const pitches = player.position === 'pitcher' || player.isTwoWay ? (player.pitching?.arsenal || []).filter((a) => a.type !== 'straight') : [];
  const fits = Object.entries(player.positionFitness || {}).filter(([pos, v]) => pos !== 'pitcher' && pos !== player.position && v >= 50).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const say = player.scoutComment || {};
  return (
    <aside className="cand-card" data-testid="tryout-card" aria-label={`${player.name}の評価`}>
      <header key={player.id}>
        <OverallPlate value={overallOf(player)} />
        <div><small>{POSITION_NAMES[player.position]} {player.age}歳 {handsOf(player)}</small><h3>{player.name}</h3><small>{affiliationOf(player)} <SourceTag player={player} /></small></div>
      </header>
      <dl key={`n${player.id}`}>
        {keys.map((k) => {
          const a = TRYOUT_ABILITIES[k], v = a.get(player), r = getAbilityRank(v, a.vel, a.sta);
          return <div key={k}><dt>{a.label}</dt><dd className={getRankColor(r)}>{r}<small>{v}</small></dd><i style={{ '--to': `${Math.max(3, Math.min(100, normalizeAbility(v, a.vel, a.sta)))}%` }} /></div>;
        })}
      </dl>
      {pitches.length > 0 && <p className="cand-line">変化球 {pitches.map((a) => <span key={a.type}>{getPitchTypeName(a.type)}<b className={getRankColor(getAbilityRank(a.level || 0))}>{getAbilityRank(a.level || 0)}</b></span>)}</p>}
      {fits.length > 0 && player.position !== 'pitcher' && <p className="cand-line">ほかに守れる {fits.map(([pos, v]) => <span key={pos}>{POSITION_NAMES[pos]}<b>{v}</b></span>)}</p>}
      <div className="cand-words">
        <p><ScoutTags comment={say} /></p>
        <p>{[say.potentialHint, say.talentHint, say.text].filter(Boolean).join(' ')}</p>
      </div>
      <section>
        <h4>{of > 1 ? <>うちの{label}で <b>{rank}</b>番手<small>／{of}人</small></> : <>まだ{label}がいない</>}</h4>
        <ol>
          {rows.slice(from, from + SHOWN).map((r, i) => (
            <li key={r.player.id} className={r.player === player ? 'is-new' : undefined}>
              <span>{from + i + 1}</span><b>{r.player.name}</b><small>{picked.has(r.player.id) ? '指名' : ''} {r.player.age}歳</small><em>{getAbilityRank(r.value)}</em>
              <i style={{ width: `${Math.min(100, r.value)}%` }} />
            </li>
          ))}
        </ol>
      </section>
      <button type="button" onClick={() => onDetail(player)}>くわしい能力と経歴</button>
    </aside>
  );
}
