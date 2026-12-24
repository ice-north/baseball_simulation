import React from 'react';
import TeamCrest from '../names/TeamCrest.jsx';
import { teamTone, toneVars } from '../../season/teamTone.js';

// チーム選択のカード（大学・独立リーグで共有）。左の札がその球団の色で、始めた後の画面の色と同じ。
// 選ぶと、球団の色が左から広がってカード全体を塗る。見た目は select.css の `.team-pick`

/** `meter`: `{ label, value, max }`。`chips`: 得意分野など、`note`: ランクの説明や本拠地 */
const TeamSelectCard = ({ name, rank, note, meter, chips = [], selected = false, onClick }) => (
  <button type="button" onClick={onClick} aria-pressed={selected} className={`team-pick${selected ? ' is-picked' : ''}`} style={toneVars(teamTone(name))}>
    <i className="team-crest" aria-hidden="true"><TeamCrest name={name}>{name.trim()[0] || '?'}</TeamCrest></i>
    <span className="team-pick-body">
      <strong title={name} style={{ '--len': name.length }}>{name}</strong>
      {note && <small>{note}</small>}
      {meter && (
        <span className="team-meter">{meter.label}<i aria-hidden="true"><s className="stat-grow" style={{ width: `${Math.max(0, Math.min(100, (meter.value / meter.max) * 100))}%` }} /></i><b>{meter.value}</b></span>
      )}
      {chips.length > 0 && <span className="team-chips">{chips.map((c) => <em key={c}>{c}</em>)}</span>}
    </span>
    {rank && <b className="pick-rank">{rank}</b>}
  </button>
);

export default TeamSelectCard;
