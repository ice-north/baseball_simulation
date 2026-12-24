// ============================================================
// チュートリアルヒント - src/components/TutorialHint.jsx
//
// 画面の要所に置く、開閉可能なヒント吹き出し。チュートリアルがONかつ
// そのヒントが未読のときだけ表示される。内容は子要素として自由に書ける。
//
//   <TutorialHint id="dateprogress-intro" title="日程を進める">
//     「1日進める」で試合が消化されます。…
//   </TutorialHint>
//
// idはヒントごとにユニークにすること（既読管理のキーになる）。
// ============================================================
import React, { useState, useEffect } from 'react';
import { isTutorialEnabled, isHintSeen, markHintSeen, setTutorialEnabled, TUTORIAL_EVENT } from '../game/tutorial.js';

export default function TutorialHint({ id, title, children, className = '' }) {
  const compute = () => isTutorialEnabled() && !isHintSeen(id);
  const [visible, setVisible] = useState(compute);

  useEffect(() => {
    const onChange = () => setVisible(compute());
    window.addEventListener(TUTORIAL_EVENT, onChange);
    return () => window.removeEventListener(TUTORIAL_EVENT, onChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!visible) return null;

  // ⚠ 枠は不透明な紙（`shell/paper.css` の `.hint-board`）。中の text-cyan-200 などは紙の上の色に読み替わる。
  //    ヒントはほとんど地色（明るい紙）の上に置かれる。以前の半透明の bg-cyan-950/40 は紙が透けて、
  //    本文が 3.1:1、「ヒントを今後表示しない」が 2.47:1 だった（7つの画面が使う）
  return (
    <div className={`paper hint-board mb-3 ${className}`}>
      <div className="flex-1 min-w-0">
        {title && <div className="hint-title">{title}</div>}
        <div className="text-sm text-gray-100 leading-relaxed">{children}</div>
        <div className="mt-2 flex items-center gap-3">
          <button
            onClick={() => { markHintSeen(id); setVisible(false); }}
            className="btn-primary text-xs px-2.5 py-1 rounded"
          >
            分かった
          </button>
          <button
            onClick={() => setTutorialEnabled(false)}
            className="text-xs text-gray-300 hover:text-gray-200 underline"
          >
            ヒントを今後表示しない
          </button>
        </div>
      </div>
    </div>
  );
}
