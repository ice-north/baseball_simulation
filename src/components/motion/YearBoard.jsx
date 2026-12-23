// 1年の節目の画面（契約更改・決算・シーズン終了・卒業レポートなど）で共通に使う部品。見た目は `motion/year.css`。
import { Roll } from './Roll.jsx';
import './DataStage.jsx';
import './year.css';

/**
 * 球団の色の帯に、その画面でいちばん見せたい数字を大きく並べる。
 * @param items `[{ label, value, unit, note, tone }]`（空の要素は飛ばす。tone: 'warn' は濃紺の面に琥珀の字で目立たせる）
 */
export function Tally({ items, children }) {
  return (
    <div className="tally">
      <dl>
        {items.filter(Boolean).map((i) => (
          <div key={i.label} className={i.tone ? `is-${i.tone}` : undefined}>
            <dt>{i.label}</dt>
            <dd><Roll value={i.value} />{i.unit && <small>{i.unit}</small>}</dd>
            {i.note && <p>{i.note}</p>}
          </div>
        ))}
      </dl>
      {children}
    </div>
  );
}

/** 決めた印。`kind`: in（契約・合格・受入）/ out（解雇）/ end（引退）/ none（まだ押していない。静かに出す） */
export const Stamp = ({ kind, children }) => <span className={`seal is-${kind}${kind === 'none' ? '' : ' fx-stamp'}`}>{children}</span>;

/** 次へ進むボタンの帯。長い画面でも下に残る */
export const NextBar = ({ children }) => <div className="next-bar">{children}</div>;
