// マニュアルの部品。色と形は `motion/book.css` の「マニュアル」が決めるので、本文には色のクラスを書かない

/** 1項目（見出し・範囲・本文） */
export const Entry = ({ title, range, children }) => (
  <section className="manual-entry">
    <h4>{title}{range && <span>{range}</span>}</h4>
    <div>{children}</div>
  </section>
);

// 数字の列は右へそろえる: 見出しの列を除き、その列の値が全部「数で始まる短い字」のとき
const NUMERIC = /^(約|上位|下位|最大|\+|-|±|×|—|Lv|\.|$)?[\d.〜～]|^(—|なし|全員|)$/;
const isNumeric = (v) => typeof v === 'number' || (typeof v === 'string' && v.length <= 12 && !v.includes('・') && NUMERIC.test(v));

/** 表。行の1つ目は見出し。`head` を省くと見出しの行なし */
export const Table = ({ head, rows }) => {
  const num = rows[0].map((_, i) => i > 0 && rows.every((r) => isNumeric(r[i])));
  const cls = (i) => (num[i] ? 'num' : undefined);
  return (
    <div className="manual-table">
      <table>
        {head && <thead><tr>{head.map((h, i) => <th key={i} className={cls(i)}>{h}</th>)}</tr></thead>}
        <tbody>
          {rows.map((r, y) => <tr key={y}>{r.map((c, i) => (i ? <td key={i} className={cls(i)}>{c}</td> : <th key={i} scope="row">{c}</th>))}</tr>)}
        </tbody>
      </table>
    </div>
  );
};

/** 順番のある流れ（番号と、することの大きい字） */
export const Steps = ({ items }) => (
  <ol className="manual-steps">
    {items.map(([title, body], i) => <li key={i}><b>{title}</b>{body && <span>{body}</span>}</li>)}
  </ol>
);
