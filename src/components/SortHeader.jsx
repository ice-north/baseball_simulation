import React from 'react';

/**
 * 並べ替えできる表の見出し（押すとその列で並べ替え。今の列には向きの矢印）。
 * 選手一覧の画面（社会人の運営・スカウト・退団、大学スカウト、契約更改）で共通。
 *
 * - `k`: この列の並べ替えキー。`activeKey`/`asc`/`onSort` は画面の並べ替え状態
 * - `variant`:
 *   - `'cyan'`（既定）: 今の列は水色の字、矢印は ` ▲`/` ▼`。`className` は字の色の前に付く
 *   - `'fill'`: 今の列は地を灰色に、矢印は `↑`/`↓`。`className` は末尾に付く
 * - `pad`: 余白のクラス。`textClass`: `'fill'` のとき余白の後ろに足す字の大きさ
 * - `titles`: 見出しの文字 → 説明（native title。Tooltipで<th>を包むと列がズレるため）
 * - `stopPropagation`: 押したときに親（行や表）へ伝えない
 *
 * ⚠ 画面の HTML を変えないよう、クラスの並びと空白は元の各画面の写しのまま
 */
const SortHeader = ({
  k, label, activeKey, asc, onSort,
  variant = 'cyan', pad, textClass, className, titles, stopPropagation = false,
}) => {
  const active = activeKey === k;
  const onClick = (e) => {
    if (stopPropagation) e.stopPropagation();
    onSort(k);
  };
  if (variant === 'fill') {
    return (
      <th
        title={titles ? titles[label] : undefined}
        className={`${pad || 'py-1 px-1'} cursor-pointer hover:text-white hover:bg-gray-600 transition select-none${textClass ? ` ${textClass}` : ''} ${active ? 'bg-gray-600 text-white is-sorted' : ''} ${className || ''}`}
        onClick={onClick}
      >
        {label}{active ? (asc ? '↑' : '↓') : ''}
      </th>
    );
  }
  return (
    <th onClick={onClick}
      className={`${pad || 'py-1.5 px-1.5'} cursor-pointer hover:text-white transition select-none whitespace-nowrap ${className || ''} ${active ? 'text-cyan-400 is-sorted' : 'text-gray-400'}`}>
      {label}{active ? (asc ? ' ▲' : ' ▼') : ''}
    </th>
  );
};

export default SortHeader;
