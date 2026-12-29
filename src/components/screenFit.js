// 画面スケール（ズーム）。'auto' はビューポートに合わせて自動で縮め、情報量と並びを保ったまま1画面に収める。
// `main.jsx` が1回だけ `installScreenFit` を呼び、画面を描き直した側（App・タイトル）が `refitScreen` を呼ぶ。
//
// ⚠ **かつては横幅しか見ておらず、一度も発動していなかった**。
// レイアウトが flex/% の流動幅なので `root.scrollWidth` は常にビューポート幅と
// 一致し、`natural > vw` が成立しない。実測でも 1024px 幅で zoom は 1 のままだった。
// 実際に溢れるのは**縦**で、1536×864（Full HDの125%スケーリング。実世界で最も多い
// 構成のひとつ）ではブラウザの可視高が約730pxしかなく、試合画面が下へ切れていた。
//
// ⚠ **縦のフィットは「1画面に収める設計の画面」だけに掛けること**（`data-fit-height`）。
// 能力ランキングのように縦に読み進める画面（自然高1900px超）まで縮めると、
// 文字が小さくなるだけで何の得もない。
import { getUiScale, UISCALE_EVENT } from '../game/uiSettings.js';

let pending = 0;
const applyFit = () => {
  pending = 0;
  const root = document.getElementById('root');
  if (!root) return;
  const scale = getUiScale();
  if (scale !== 'auto') { root.style.zoom = scale; return; }
  root.style.zoom = '1'; // 一旦等倍で自然サイズを測る
  const de = document.documentElement;
  const vw = de.clientWidth, vh = de.clientHeight;
  // ⚠ 幅が md（768px）未満では縮めない。PC 向けの横幅の画面を 390px に収めようとして
  //   いつも下限の0.7になり、文字が小さくなるうえ、収まりきらずに横へはみ出し、
  //   縦では下に地色の帯が残っていた。狭い画面は等倍のまま横に送って読む
  if (vw < 768) return;
  let z = root.scrollWidth > vw ? vw / root.scrollWidth : 1;
  if (root.querySelector('[data-fit-height]') && root.scrollHeight > vh) {
    z = Math.min(z, vh / root.scrollHeight);
  }
  // 下限0.7。これ以上縮めると text-xs(12px) が 8px 台になって読めない
  root.style.zoom = z < 1 ? String(Math.max(0.7, z)) : '1';
};

/** 測り直して当てる。rAFで束ねるので、1フレームに何度呼ばれても実測は1回 */
export const refitScreen = () => { if (!pending) pending = requestAnimationFrame(applyFit); };

export function installScreenFit() {
  window.addEventListener('resize', refitScreen);
  window.addEventListener(UISCALE_EVENT, refitScreen);
  refitScreen();
}
