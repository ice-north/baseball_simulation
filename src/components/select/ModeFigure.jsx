import React from 'react';

// 「どの球界で始めるか」の3枚に載せる、球界の仕組みの図（字と形だけ。動きは select.css）。
//   大学: 1年から4年へ背が伸びながら進み、4年が上へ抜けて、新しい1年が入る
//   社会人: 勝ち上がりの線が、1回戦から決勝まで伸びる
//   独立: 4球団の勝ち数の棒が伸び縮みし、順位が入れ替わる
const FIGURES = {
  university: (
    <>
      {[0, 1, 2, 3].map((i) => <text key={i} x={45 + i * 70} y="92">{i + 1}年</text>)}
      {[0, 1, 2, 3].map((i) => <rect key={i} className="mf-year" style={{ '--i': i }} x="30" y="14" width="30" height="62" />)}
    </>
  ),
  corporate: (
    <>
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <circle key={i} cx="22" cy={9 + i * 11.7} r="2.6" />)}
      <path className="mf-base" d="M22 9H90V20.7H22M22 32.4H90V44.1H22M22 55.8H90V67.5H22M22 79.2H90V90.9H22M90 14.8H160V38.2H90M90 61.6H160V85H90M160 26.5H230V73.3H160M230 50H292" />
      <path className="mf-win" pathLength="1" d="M22 67.5H90V61.6H160V73.3H230V50H292" />
      <circle className="mf-goal" cx="292" cy="50" r="6" />
    </>
  ),
  independent: (
    <>
      {[0, 1, 2, 3].map((i) => <text key={i} x="16" y={20 + i * 23}>{i + 1}</text>)}
      {[0, 1, 2, 3].map((i) => <rect key={i} className={`mf-club mf-club-${i}`} x="32" y="8" width="262" height="14" />)}
    </>
  ),
};

export default function ModeFigure({ mode }) {
  return <svg className={`mode-figure is-${mode}`} viewBox="0 0 320 100" aria-hidden="true">{FIGURES[mode]}</svg>;
}
