import './soloStyles.js';
import React from 'react';
import ReactDOM from 'react-dom/client';
import TitleHost from './components/TitleHost.jsx';
import { PUBLIC_EDITION } from './edition.js';
import { installClickFeedback } from './components/motion/clickFeedback.js';
import { installRowFlip } from './components/motion/rowFlip.js';
import { installSegSlide } from './components/motion/segSlide.js';
import { installScreenFit } from './components/screenFit.js';
import AskHost from './components/shell/AskHost.jsx';
import AppErrorBoundary from './components/AppErrorBoundary.jsx';

// 一人用の入口。オンラインは別の配布HTML（`online.html` → `src/onlineMain.jsx`）で、
// こちらにはオンラインの画面を入れない（監査22 B2: 1枚にまとめていた頃は 3.4MB）。
// ⚠ 本番は vercel.json の rewrites で `/online` を `online.html` へ振り分けるので、ここへは来ない。
//    来たとき（古い振り分け・ほかの置き場）は、オンラインの入口へ送り直す。
if (!PUBLIC_EDITION && window.location.pathname.replace(/\/$/, '') === '/online') {
  window.location.replace(`/online.html${window.location.search}${window.location.hash}`);
} else {
  // 一人用だけに当てる見た目の印（`index.css` の狭い画面の表）。オンラインの配布HTMLには付かない
  document.documentElement.dataset.app = 'solo';
  installClickFeedback();
  installRowFlip();
  installSegSlide();
  installScreenFit();
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <AppErrorBoundary>
        <TitleHost />
      </AppErrorBoundary>
      <AskHost />
    </React.StrictMode>,
  );
}
