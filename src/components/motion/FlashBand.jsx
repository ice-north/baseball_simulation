// 一瞬の帯。`flash` が新しいもの（`key` が違うもの）に替わるたびに1回出て、勝手に消える。操作は止めない。
import './motion.css';

// ⚠ 外側は `contents`（枠を持たせない）。画面が入る動き（`.fx-screen` の子）が付くと、動いている間は
//    中の position: fixed の基準がその枠になり、帯が違う場所に出る
export const FlashBand = ({ flash }) => flash && (
  <div key={flash.key} className={`contents${flash.finale ? ' flash-finale' : ''}`} style={{ '--hold': `${flash.hold ?? (flash.big ? 1500 : 850)}ms` }}>
  <div role="status" data-testid="flash-band"
    className={`flash-band${flash.big ? ' is-big' : ''}${flash.good === false ? ' is-bad' : ''}`}
  >
    <strong>{flash.text}</strong>
    {flash.sub && <span>{flash.sub}</span>}
  </div>
  </div>
);
