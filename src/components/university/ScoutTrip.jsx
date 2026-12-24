// 大学のスカウト: 候補の増やし方を2つ並べて示す。スカウトに任せる（自動で探し続ける）／リストから探す（自分で選ぶ）。
// 出す・届く決まりは `src/university/universityScout.js`。リストは選手検索（`PlayerSearchScreen` の `scouting`）
import { useState } from 'react';
import { SCOUT_TRIP_DAYS, SCOUT_TRIP_TARGETS, aimScoutTrip, canStartScoutTrip, scoutTripFinds, startScoutTrip } from '../../university/universityScout.js';
import './scoutTrip.css';

const at = (d) => new Date(d.year, d.month - 1, d.day).getTime() / 86400000;

export default function ScoutTrip({ scout, rank, date, listed, onBrowse }) {
  const [target, setTarget] = useState(scout?._trip?.target || 'any');
  const [, redraw] = useState(0);
  if (!scout || !date) return null;
  const trip = scout._trip;
  const left = trip ? Math.max(0, Math.round(at(trip.back) - at(date))) : 0;
  const aim = (key) => { setTarget(key); aimScoutTrip(scout, key); };
  const go = () => { startScoutTrip(scout, target, date); redraw((n) => n + 1); };
  const stop = () => { delete scout._trip; redraw((n) => n + 1); };
  return (
    <div className="scout-ways">
      {(trip || canStartScoutTrip(scout, date)) && (
        <section className={`scout-trip${trip ? ' is-out' : ''}`} data-testid="scout-trip">
          <div>
            <h2>{trip ? 'スカウトが探しています' : 'スカウトに任せる'}</h2>
            <p>{trip
              ? `次の報告は${trip.back.month}月${trip.back.day}日。届いた後も、そのまま探し続けます。`
              : `${SCOUT_TRIP_DAYS}日ごとに${scoutTripFinds(rank)}人ほど、新しい候補を届けます。10月まで自動で探し続けます。`}</p>
            <div role="group" aria-label="探す守備位置">
              {Object.entries(SCOUT_TRIP_TARGETS).map(([key, { label }]) => (
                <button key={key} type="button" aria-pressed={target === key} onClick={() => aim(key)}>{label}</button>
              ))}
            </div>
          </div>
          {trip
            ? <div className="scout-left"><p>あと<b>{left}</b>日</p><button type="button" onClick={stop}>探すのをやめる</button></div>
            : <button type="button" className="scout-go" onClick={go}>探しに行かせる</button>}
          {trip && <i aria-hidden="true" style={{ '--gone': 1 - left / SCOUT_TRIP_DAYS }} />}
        </section>
      )}
      <section className="scout-trip" data-testid="scout-list">
        <div>
          <h2>リストから探す</h2>
          <p>高校生{listed}人の名簿を、守備位置や能力で絞って自分で選びます。選んだ選手は、すぐ候補に入ります。</p>
        </div>
        <button type="button" className="scout-go" onClick={onBrowse}>リストを開く</button>
      </section>
    </div>
  );
}
