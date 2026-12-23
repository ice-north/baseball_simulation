import React, { useEffect } from 'react';
import { UISCALE_EVENT } from '../../game/uiSettings.js';
import './select.css';

// ============================================================
// 導入画面（モード選択 / リーグ選択 / チーム選択）の外枠
//
// 【なぜ必要か】3つの選択画面がそれぞれ `bg-gradient-to-b from-gray-900 to-gray-800`
// を直に書いていて、**タイトル画面（夜の球場）から入った瞬間に世界が消えて**
// ただの暗い板になっていた。タイトルと同じ夜を薄く引き継ぐ。
//
// ⚠ **タイトル画面ほど描き込まないこと**。ここは選ぶための画面で、
//   主役はカード。球場は「地平線の光」だけに留める
//   （照明塔まで描いたら、カードより背景が強くなった）。
// ⚠ 中身は**縦中央に置く**。以前は上寄せで、6校のリーグだと
//   上1/3で終わって下2/3が空のグラデーションだった。
// ============================================================

/**
 * `fitHeight`: 1画面に収める画面は true（既定）。
 * ⚠ **縦に読み進める画面では false にすること**。`data-fit-height` が付くと
 *   `App.jsx` の自動フィットが画面ごと縮めにかかる。27リーグ並ぶリーグ選択で
 *   それをやると文字が小さくなるだけで得が無い（設計規則どおり）。
 * ⚠ 代わりに内部スクロール（`overflow-y-auto`）を足すのも避けること。
 *   実測でカードの下段が途中で切れ、不具合に見えた。
 *
 * `mode`: 選んだ球界（色が決まる。まだなら渡さない）。`step`: 道のり（球界→リーグ→チーム）の何番目か。
 * `decide`: 決める帯（`DecideBar`）。選ぶ前は null を渡して、帯の高さだけ空けておく（選んだときに中身が動かない）。
 */
const SelectShell = ({ kicker, title, sub, children, footer, fitHeight = true, mode = 'none', step = 0, decide }) => {
  // 画面が替わったら縮尺を測り直す（地区→チームのように選択画面の中だけで替わると App は描き直さず、
  // 前の画面に合わせた縮尺のまま残って、下に地の色の帯が出ていた）
  useEffect(() => { window.dispatchEvent(new Event(UISCALE_EVENT)); }, [title]);
  return (
  <div key={title} {...(fitHeight ? { 'data-fit-height': true } : {})}
       className={`tone-${mode} min-h-screen relative overflow-hidden flex justify-center px-6 pt-10 ${decide === undefined ? 'pb-10' : 'pb-36 md:pb-28'} ${fitHeight ? 'items-center' : 'items-start'}`}
       style={{ backgroundColor: '#1b3a5c' }}>
    {/* 地平線の光。タイトルの照明がこちらまで届いている、という一枚 */}
    <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%]"
         style={{ background: 'linear-gradient(0deg, rgba(74,150,110,0.34) 0%, rgba(60,110,150,0.16) 45%, transparent 100%)' }} />
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[40%]"
         style={{ background: 'radial-gradient(120% 100% at 50% 0%, rgba(110,185,255,0.42) 0%, transparent 70%)' }} />

    <div className="select-decor" aria-hidden="true">
      <i className="select-beam" />
      {kicker && <span className="select-word">{kicker}</span>}
    </div>
    <i className="select-wipe" aria-hidden="true" />

    <div className="select-enter relative w-full max-w-5xl">
      {step > 0 && (
        <ol className="select-steps" aria-label="選ぶ順番">
          {['球界', mode === 'corporate' ? '地区' : 'リーグ', 'チーム'].map((name, i) => (
            <li key={name} aria-current={i + 1 === step ? 'step' : undefined}
              className={i + 1 < step ? `is-done${i + 2 === step ? ' is-last-done' : ''}` : i + 1 === step ? 'is-now' : ''}>
              <b>{i + 1}</b>{name}
            </li>
          ))}
        </ol>
      )}
      <header className="text-center mb-7">
        {kicker && (
          <p className="text-xs font-bold select-kicker tracking-[0.3em] mb-2">{kicker}</p>
        )}
        <h1 className="text-3xl font-black text-white leading-tight">{title}</h1>
        {/* 見出しの下に1本。タイトル画面のロゴ下と同じ手で、画面同士を繋ぐ */}
        <div className="select-line mx-auto mt-3 h-0.5 w-56" />
        {sub && <p className="text-sm text-gray-300 mt-3">{sub}</p>}
      </header>

      {children}

      {footer && <div className="mt-7">{footer}</div>}
    </div>
    {decide}
  </div>
);
};

export default SelectShell;
