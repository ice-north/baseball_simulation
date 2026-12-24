// 大学のスカウト: 選手を探しに行く板。下の表が「いま分かっている候補」でしかないことと、増やし方を、同じ場所で示す。
// 出す・戻る決まりは `src/university/universityScout.js`。
import { useState } from 'react';
import { SCOUT_TRIP_DAYS, SCOUT_TRIP_TARGETS, canStartScoutTrip, scoutTripFinds, startScoutTrip } from '../../university/universityScout.js';
import './scoutTrip.css';

const at = (d) => new Date(d.year, d.month - 1, d.day).getTime() / 86400000;

export default function ScoutTrip({ scout, rank, date }) {
  const [target, setTarget] = useState('any');
  const [, redraw] = useState(0);
  if (!scout || !date) return null;
  const trip = scout._trip;
  if (trip) {
    const left = Math.max(0, Math.round(at(trip.back) - at(date))), gone = 1 - left / SCOUT_TRIP_DAYS;
    return (
      <section className="scout-trip is-out" data-testid="scout-trip" role="status">
        <div>
          <h2>{trip.target === 'any' ? '選手' : SCOUT_TRIP_TARGETS[trip.target].label}を探しています</h2>
          <p>{trip.back.month}月{trip.back.day}日に戻り、新しい候補が下の表に加わります。日程を進めてください。</p>
        </div>
        <p className="scout-left">あと<b>{left}</b>日</p>
        <i aria-hidden="true" style={{ '--gone': gone }} />
      </section>
    );
  }
  if (!canStartScoutTrip(scout, date)) return null;
  return (
    <section className="scout-trip" data-testid="scout-trip">
      <div>
        <h2>ほかにも選手はいます</h2>
        <p>下の表は、いま分かっている候補だけです。スカウトを出すと、{SCOUT_TRIP_DAYS}日で{scoutTripFinds(rank)}人ほど新しい候補が見つかります（10月まで、何度でも）。</p>
        <div role="group" aria-label="探す守備位置">
          {Object.entries(SCOUT_TRIP_TARGETS).map(([key, { label }]) => (
            <button key={key} type="button" aria-pressed={target === key} onClick={() => setTarget(key)}>{label}</button>
          ))}
        </div>
      </div>
      <button type="button" className="scout-go" onClick={() => { if (startScoutTrip(scout, target, date)) redraw((n) => n + 1); }}>
        選手を探しに行く<span aria-hidden="true"> →</span>
      </button>
    </section>
  );
}
