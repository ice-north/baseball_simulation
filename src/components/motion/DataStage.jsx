// 表と札の紙の板（選手成績・能力ランキング・選手検索・チーム・チームランキング・トレード・スカウト・チーム運営）。
// 見た目は `shell/paper.css`（paper paper-soft）と `motion/data.css`。
// ⚠ 地色（画面の地）に直に載る行（絞り込み・件数の注記）は包まない。紙の上の濃い字になって、地色の上で読めなくなる
import '../shell/paper.css';
import './data.css';

export default function DataStage({ children, className = '' }) {
  return <div className={`paper paper-soft data-paper ${className}`}>{children}</div>;
}

/**
 * 同じ物差しで並べる帯（予算と人件費など）。左から順に伸びる
 * @param rows `[{ label, total, parts: [{ label, value, tone }] }]`（tone は 0〜4。色の濃さ）
 */
export function StackBars({ rows, unit = '' }) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <div className="stack-bars">
      {rows.map((r) => (
        <div key={r.label}>
          <p><span>{r.label}</span><b>{r.total.toLocaleString()}<small>{unit}</small></b></p>
          <div className="stack-bar" style={{ width: `${(100 * r.total) / max}%` }}>
            {r.parts.filter((p) => p.value > 0).map((p) => <i key={p.label} className={`is-tone-${p.tone}`} style={{ flexGrow: p.value }} />)}
          </div>
          <ul>
            {r.parts.map((p) => (
              <li key={p.label}><i className={`is-tone-${p.tone}`} aria-hidden="true" />{p.label}<b>{p.value.toLocaleString()}<small>{unit}</small></b></li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
