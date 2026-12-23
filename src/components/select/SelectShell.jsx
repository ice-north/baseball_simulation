import React, { useEffect } from 'react';
import { UISCALE_EVENT } from '../../game/uiSettings.js';
import './select.css';

// 導入画面（球界 → リーグ・地区 → チーム）の外枠。オープニングと同じ見た目で、選んだ球界の色を画面いっぱいに敷き、
// 球界の名前の輪郭が後ろを流れる（まだ選んでいない最初の1枚は紺）。色は select.css の `.tone-…`。
const WORD = { none: '野球', university: '大学', corporate: '社会人', independent: '独立リーグ' };
const ROWS = [0, 1, 2, 3, 4];

/**
 * `fitHeight`: 1画面に収める画面は true（既定）。
 * ⚠ **縦に読み進める画面では false にすること**。`data-fit-height` が付くと
 *   `App.jsx` の自動フィットが画面ごと縮めにかかる。27リーグ並ぶリーグ選択で
 *   それをやると文字が小さくなるだけで得が無い（設計規則どおり）。
 *
 * `mode`: 選んだ球界（色が決まる。まだなら渡さない）。`step`: 道のり（球界→リーグ→チーム）の何番目か。
 * `onBack`・`backLabel`: 左上の戻るボタン。`flat`: 中身を画面の幅いっぱいに置く（球界の3枚）。
 * `decide`: 決める帯（`DecideBar`）。選ぶ前は null を渡して、帯の高さだけ空けておく（選んだときに中身が動かない）。
 */
const SelectShell = ({ title, sub, children, onBack, backLabel = '戻る', fitHeight = true, flat = false, mode = 'none', step = 0, decide }) => {
  // 画面が替わったら縮尺を測り直す（地区→チームのように選択画面の中だけで替わると App は描き直さず、
  // 前の画面に合わせた縮尺のまま残って、下に地の色の帯が出ていた）
  useEffect(() => { window.dispatchEvent(new Event(UISCALE_EVENT)); }, [title]);
  return (
    <div key={title} {...(fitHeight ? { 'data-fit-height': true } : {})}
      className={`pick tone-${mode}${flat ? ' is-flat' : ''}${decide === undefined ? '' : ' has-decide'}`}>
      <div className="pick-words" aria-hidden="true">
        {ROWS.map((i) => <span key={i} style={{ '--i': i }}>{`${WORD[mode]}　`.repeat(12)}</span>)}
      </div>
      <i className="pick-wipe" aria-hidden="true" />

      <div className="select-enter pick-body">
        <div className="pick-top">
          {onBack && <button type="button" onClick={onBack} className="pick-back">← {backLabel}</button>}
          {step > 0 && (
            <ol className="select-steps" aria-label="選ぶ順番">
              {['球界', mode === 'corporate' ? '地区' : 'リーグ', 'チーム'].map((name, i) => (
                <li key={name} aria-current={i + 1 === step ? 'step' : undefined} className={i + 1 < step ? 'is-done' : i + 1 === step ? 'is-now' : ''}>
                  <b>{i + 1}</b><span>{name}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div className="pick-head">
          <h1>{title}</h1>
          {sub && <p><span>{sub}</span></p>}
        </div>
        {children}
      </div>
      {decide}
    </div>
  );
};

export default SelectShell;
