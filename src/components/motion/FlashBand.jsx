// 一瞬の帯。`flash` が新しいもの（`key` が違うもの）に替わるたびに1回出て、勝手に消える。操作は止めない。
import './motion.css';

export const FlashBand = ({ flash }) => flash && (
  <div key={flash.key} role="status" data-testid="flash-band"
    className={`flash-band${flash.big ? ' is-big' : ''}${flash.good === false ? ' is-bad' : ''}`}
    style={{ '--hold': `${flash.hold ?? (flash.big ? 1500 : 850)}ms` }}>
    <strong>{flash.text}</strong>
    {flash.sub && <span>{flash.sub}</span>}
  </div>
);
