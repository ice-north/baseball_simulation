import React from 'react';

// 就任先を選ぶと下から上がる帯。選び直すたびに名前が入り直す（key）。
export default function DecideBar({ id, name, rank, note, accent, label, onDecide }) {
  return (
    <div className="decide-bar" style={{ '--tone': accent }}>
      <div className="decide-name" key={id}>
        {rank && <b>{rank}</b>}
        <div><strong>{name}</strong>{note && <span>{note}</span>}</div>
      </div>
      <button type="button" onClick={onDecide}>{label}</button>
    </div>
  );
}
