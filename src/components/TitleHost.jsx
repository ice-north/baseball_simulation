// タイトル画面を先に出し、ゲーム本体（`App.jsx`。通信の8割）は後ろで読み込む。
// 本体が届く前に押されたボタンは覚えておき、届いたら続きをする。
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import StartScreen from './StartScreen.jsx';
import { firstSaveSlots, knownSaveSlots } from '../game/saveStore.js';
import { isFirstVisit } from './opening/Opening.jsx';
import { subscribeTitle, titleStage } from './titleStage.js';
import { refitScreen } from './screenFit.js';
import { ask } from './shell/ask.js';

const RELOADED = 'baseballSim_reloaded';
const loadApp = () => import('../App.jsx');

// 開いている間に新しい版が出ると、前の版の本体はもう置いていない。1回だけ、ページごと読み直す
async function lost() {
  let first = false;
  try { first = navigator.onLine && !sessionStorage.getItem(RELOADED); sessionStorage.setItem(RELOADED, '1'); } catch { /* 覚えられなければ聞く */ }
  if (first || await ask({ title: 'ゲームを読み込めませんでした', detail: '通信のつながる所で、もう一度読み込んでください。', yes: 'もう一度読み込む', no: '閉じる' })) window.location.reload();
}

// 本体を取っておくだけ（動かすのは後）。印は公開版のビルドが付ける（tools/public-copy.mjs の `gameLater`）
const fetchAhead = () => { const link = document.getElementById('game-code'); if (link?.dataset.href) { link.href = link.dataset.href; link.rel = 'modulepreload'; } };

export default function TitleHost() {
  const { actions, away } = useSyncExternalStore(subscribeTitle, titleStage);
  const [App, setApp] = useState(null);
  const [slots, setSlots] = useState(knownSaveSlots);
  const [waiting, setWaiting] = useState(null); // 本体を待っているボタン: { name, args, resolve }
  const loading = useRef(false);

  const start = () => {
    if (loading.current) return;
    loading.current = true;
    loadApp().then((m) => {
      try { sessionStorage.removeItem(RELOADED); } catch { /* 無くてよい */ }
      setApp(() => React.memo(m.default)); // memo: タイトルを描き直しても、本体は描き直さない
      document.fonts?.load("900 40px 'Opening Head'", '大').catch(() => {}); // 次の画面で使う字
    }, () => { loading.current = false; setWaiting(null); lost(); });
  };

  useEffect(() => {
    firstSaveSlots().then(setSlots);
    // オープニングの間は動かさない（絵が引っかかる）。取っておくのは先に始める
    if (isFirstVisit()) fetchAhead(); else start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(refitScreen);
  useEffect(() => {
    if (!actions || !waiting) return;
    setWaiting(null);
    waiting.resolve(actions[waiting.name](...waiting.args));
  }, [actions, waiting]);

  const call = (name) => (...args) => {
    if (actions) return actions[name](...args);
    start();
    return new Promise((resolve) => { setWaiting((now) => now || { name, args, resolve }); });
  };
  const known = actions?.saveSlots || slots || [null, null, null];
  return (
    <>
      {!away && (
        <StartScreen
          onNewGame={call('onNewGame')} onSandbox={call('onSandbox')} onContinue={call('onContinue')} onEdit={call('onEdit')}
          onEditNames={call('onEditNames')} onEditLogos={call('onEditLogos')} onManual={call('onManual')} onContinueAutosave={call('onContinueAutosave')}
          hasSaveData={known.some(Boolean)} saveSlots={known} waiting={!!waiting} onOpeningEnd={start}
        />
      )}
      {App && <App />}
    </>
  );
}
