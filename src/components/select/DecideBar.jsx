import React from 'react';
import { teamTone, toneVars } from '../../season/teamTone.js';

// 就任先を選ぶと下から上がる帯。球団の色で、選び直すたびに名前が入り直す（key）。
export default function DecideBar({ id, name, rank, note, label, onDecide }) {
  return (
    <div className="decide-bar" style={toneVars(teamTone(name))}>
      <div className="decide-name" key={id}>
        {rank && <b>{rank}</b>}
        <div><strong>{name}</strong>{note && <span>{note}</span>}</div>
      </div>
      <button type="button" onClick={onDecide}>{label}</button>
    </div>
  );
}
