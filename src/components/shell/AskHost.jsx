// 確認と知らせの窓を描く（頼み方は `ask.js`）。画面のどこから頼んでも、いちばん上に1枚だけ出る。
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useEscapeToClose } from '../useEscapeToClose.js';
import { answerAsk, currentAsk, subscribeAsk } from './ask.js';
import './ask.css';

function AskWindow({ item }) {
  const box = useRef(null);
  const isAsk = item.kind === 'ask';
  useEscapeToClose(() => answerAsk(item, !isAsk));
  // 開いたら決めるボタンへ。戻せない操作だけは「やめる」から（Enter の連打で消さない）。閉じたら元のボタンへ戻す
  useEffect(() => {
    const before = document.activeElement;
    box.current?.querySelector('[data-first]')?.focus({ preventScroll: true });
    return () => { if (before?.isConnected) before.focus?.({ preventScroll: true }); };
  }, []);
  // Tab を窓の中で回す
  const onKeyDown = (e) => {
    if (e.key !== 'Tab') return;
    const all = [...box.current.querySelectorAll('button')];
    const i = all.indexOf(document.activeElement);
    e.preventDefault();
    all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus();
  };
  return (
    <div className="fx-modal ask-back">
      <div ref={box} role="alertdialog" aria-modal="true" aria-labelledby="ask-title" onKeyDown={onKeyDown}
        data-testid="ask" data-kind={item.kind} className={`paper solo-window ask ${item.danger ? 'is-danger' : ''}`}>
        <h2 id="ask-title">{item.title}</h2>
        {item.detail && <p>{item.detail}</p>}
        <div className="ask-buttons">
          {isAsk && <button type="button" data-first={item.danger || undefined} className="ask-no" onClick={() => answerAsk(item, false)}>{item.no}</button>}
          <button type="button" data-first={!item.danger || undefined} className="ask-yes" onClick={() => answerAsk(item, true)}>{isAsk ? item.yes : '閉じる'}</button>
        </div>
      </div>
    </div>
  );
}

let made = 0;
const ids = new WeakMap();
const keyOf = (item) => { if (!ids.has(item)) ids.set(item, ++made); return ids.get(item); };

export default function AskHost() {
  const item = useSyncExternalStore(subscribeAsk, currentAsk);
  return item ? <AskWindow key={keyOf(item)} item={item} /> : null;
}
