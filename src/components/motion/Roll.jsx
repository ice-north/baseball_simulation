// 数字が桁ごとに回って止まる（出たときは 0 から、値が変わったときは前の値から）。動きは motion.css の .roll。
// ⚠ 本物の字は透明にしてそのまま置き、回る列は ::before で描く。読み上げ・コピー・画面検査が読む字は `value` のまま。
// 表の中の細かい数字には使わない（一度に回すのは、その画面でいちばん見せたい1〜6個だけ）
export function Roll({ value }) {
  const text = String(value);
  return (
    <span className="roll">
      {[...text].map((c, i) => {
        // 桁は右から数える（桁が増えても、一の位は一の位のまま回る）
        const place = text.length - i;
        return c >= '0' && c <= '9'
          ? <i key={place} style={{ '--d': c, '--p': place }}>{c}</i>
          : <span key={`s${place}`}>{c}</span>;
      })}
    </span>
  );
}
