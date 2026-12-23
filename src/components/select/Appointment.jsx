import React from 'react';
import { teamTone, toneVars } from '../../season/teamTone.js';
import './select.css';

// 就任の1枚。世界を作っている間（画面が止まる時間）に出す。
// ⚠ 作り始めると画面の処理が止まるので、名前が出そろうまで `APPOINTMENT_MS` だけ待ってから作り始める。
//    作っている間も動いてよいのは transform と opacity だけ（ほかは止まって見える）
export const APPOINTMENT_MS = 1000;

export default function Appointment({ kicker = '監督就任', name, league, note, mode }) {
  return (
    <div className={`appointment tone-${mode}`} role="status" style={toneVars(teamTone(name))}>
      <i className="appoint-band" aria-hidden="true" /><i className="appoint-band" aria-hidden="true" />
      <div>
        <p className="appoint-kicker">{kicker}</p>
        <h1 aria-label={name}>
          {[...name].map((c, i) => <span key={i} aria-hidden="true" style={{ '--i': i, '--n': name.length }}>{c}</span>)}
        </h1>
        {league && <p className="appoint-league">{league}</p>}
        <p className="appoint-note">{note}</p>
        <div className="load-line" aria-hidden="true" />
      </div>
    </div>
  );
}
