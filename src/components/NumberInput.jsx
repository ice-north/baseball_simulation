import { useState } from 'react';

/**
 * 数の入力欄。打っている途中（空欄・範囲の外）はそのまま見せ、範囲に入った数だけ `onChange` に渡し、
 * 欄を離れたときに範囲へ丸める。1文字ごとに丸めると、年齢に「25」と打つ途中の「2」が16になって打てない。
 * `allowEmpty` は空欄を `null` で渡す（「条件なし」）。
 */
export default function NumberInput({ value, min, max, step = 1, decimal = false, allowEmpty = false, onChange, className, ...rest }) {
  const [draft, setDraft] = useState(null);
  const parse = (text) => (decimal ? parseFloat(text) : parseInt(text, 10));
  const typed = (text) => {
    setDraft(text);
    const n = parse(text);
    if (text === '' && allowEmpty) onChange(null);
    else if (n >= min && n <= max) onChange(n);
  };
  const leave = () => {
    if (draft === null) return;
    const n = parse(draft);
    if (!Number.isNaN(n)) onChange(Math.max(min, Math.min(max, n)));
    setDraft(null);
  };
  return (
    <input type="number" min={min} max={max} step={step} value={draft ?? value ?? ''}
      onChange={(e) => typed(e.target.value)} onBlur={leave} className={className} {...rest} />
  );
}
