import { tell } from './shell/ask.js';
import React, { useState, useEffect, useRef } from 'react';
import { Zones } from './opening/Backdrop.jsx';
import { SpinBall } from './opening/SpinBall.jsx';
import './opening/title.css';
import { calmMotion, isFirstVisit, Opening } from './opening/Opening.jsx';
import { forgetMoments } from './dateProgress/seenMoments.js';
import { getEmergencyInfo, promoteEmergencyToSlot, clearEmergencySave, getAutosaveInfo, AUTOSAVE_PREV_KEY, isAutosaveEnabled, setAutosaveEnabled } from '../game/saveStore.js';
import { isTutorialEnabled, setTutorialEnabled, resetTutorialProgress } from '../game/tutorial.js';
import { isDevToolsEnabled } from '../game/devTools.js';
import { isUiSoundOn, playUiTone, setUiSoundOn } from '../game/uiSound.js';
import { getUiScale, cycleUiScale, UI_SCALE_LABEL } from '../game/uiSettings.js';
import { PUBLIC_EDITION } from '../edition.js';
import { FEEDBACK_URL, PUBLIC_VERSION, RELEASES, hasUnseenRelease, markReleaseSeen } from '../releases.js';
import LegalLinks from './LegalLinks.jsx';
import EmergencyBackupNotice from './EmergencyBackupNotice.jsx';

// タイトル画面（2026-12-23 に作り直し。オープニングと同じ紺・紙・3つの球界の色）。
// 左（スマホは上）の紺に題字とボール、右（下）の紙にメニュー。見た目は `opening/title.css`。
// ⚠ 題字の `h1` の字の場所へ、オープニングが1字ずつ降りてくる（`Opening.jsx` の lettersOf）。中身は1つの文のまま置く

const StartScreen = ({ onNewGame, onSandbox, onContinue, onEdit, onEditNames, onEditLogos, onManual, onContinueAutosave, hasSaveData, saveSlots = [], waiting = false, onOpeningEnd }) => {
  const [showSlotSelect, setShowSlotSelect] = useState(false);
  const [showEditSlotSelect, setShowEditSlotSelect] = useState(false);
  const [showNews, setShowNews] = useState(false);
  const [unseen, setUnseen] = useState(() => PUBLIC_EDITION && hasUnseenRelease());
  const [emergencyInfo, setEmergencyInfo] = useState(null);
  const [autosaveInfo, setAutosaveInfo] = useState(null);
  const [prevAutosave, setPrevAutosave] = useState(null);
  const [tutorialOn, setTutorialOn] = useState(isTutorialEnabled());
  const [autosaveOn, setAutosaveOn] = useState(isAutosaveEnabled());
  const [soundOn, setSoundOn] = useState(isUiSoundOn());
  const [uiScale, setUiScaleState] = useState(getUiScale());
  // オープニング: 'play' 流れている / 'open' 開いてこの画面が見え始めた / 'done' 終わった（題字はもう置いてある） / null 流していない
  const [opening, setOpening] = useState(() => (isFirstVisit() ? 'play' : null));
  const playing = opening === 'play' || opening === 'open';
  const headingRef = useRef(null);

  // 前回クラッシュ時の緊急バックアップ／オートセーブの有無をチェック
  useEffect(forgetMoments, []);
  // 公開版のページの下にある紹介文（tools/public/about.html）は、タイトルにいる間だけ出す
  useEffect(() => {
    const about = document.getElementById('about');
    if (!about) return undefined;
    about.hidden = false;
    return () => { about.hidden = true; };
  }, []);
  useEffect(() => {
    getEmergencyInfo().then(setEmergencyInfo);
    getAutosaveInfo().then(setAutosaveInfo);
    getAutosaveInfo(AUTOSAVE_PREV_KEY).then(setPrevAutosave);
  }, []);

  const fmtDate = (ts) => {
    if (!ts) return '';
    const d = new Date(ts);
    return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  // 確認は EmergencyBackupNotice が出す（上書きするスロットの中身つき）
  const handleRestoreEmergency = async (slotIndex) => {
    const r = await promoteEmergencyToSlot(slotIndex);
    if (r.success) {
      // ⚠ **ロードできてから緊急保存を消す**（SaveLoadScreen と同じ）。以前は先に消していたため、
      //    ロードに失敗すると緊急保存も失われ、やり直す手段が無くなった
      const loaded = await onContinue(slotIndex);
      if (loaded?.success) {
        clearEmergencySave();
        setEmergencyInfo(null);
      }
    } else {
      tell('復元できませんでした', r.error);
    }
  };

  const hasAutosave = !!((autosaveInfo || prevAutosave) && onContinueAutosave);
  const canContinue = hasSaveData || hasAutosave;

  const handleContinue = () => {
    const filledSlots = saveSlots.map((s, i) => s ? i : -1).filter(i => i >= 0);
    // オートセーブ選択肢が無く、スロットが1つだけなら直接その1件を続行
    if (filledSlots.length === 1 && !hasAutosave) {
      onContinue(filledSlots[0]);
      return;
    }
    setShowSlotSelect(true);
  };

  // セーブスロット1件ぶんの行。コンティニュー／エディットで共有する
  const slotRow = (slot, index, onPick) => (
    <button key={index} type="button" onClick={() => slot && onPick(index)} disabled={!slot} className="title-slot">
      <b>スロット{index + 1}</b>
      {slot ? (
        <>
          <strong>{slot.teamName || '（チーム名なし）'}</strong>
          <span>{slot.year}年目 {slot.date.month}/{slot.date.day}
            {slot.timestamp && `　保存 ${new Date(slot.timestamp).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`}</span>
        </>
      ) : <span>空</span>}
    </button>
  );
  const autosaveRow = (label, info, onPick) => (
    <button type="button" onClick={onPick} className="title-slot">
      <b>{label}</b>
      {info.teamName && <strong>{info.teamName}</strong>}
      <span>{info.year ? `${info.year}年目` : ''}{info.date ? ` ${info.date.month}/${info.date.day}` : ''}{info.timestamp ? `　保存 ${fmtDate(info.timestamp)}` : ''}</span>
    </button>
  );
  const item = (label, onClick, { main = false, disabled = false } = {}) => (
    <button type="button" onClick={onClick} disabled={disabled} className={`title-item${main ? ' is-main' : ''}`}><span>{label}</span></button>
  );
  // ⚠ 目立たせるのは「次に押すもの」1つだけ。セーブがあれば つづきから、無ければ はじめから
  const options = [
    { label: 'チュートリアル', value: tutorialOn ? 'ON' : 'OFF', on: tutorialOn,
      onClick: () => { const n = !tutorialOn; setTutorialEnabled(n); setTutorialOn(n); if (n) resetTutorialProgress(); },
      title: 'ゲーム中に操作ヒントを表示するかどうか' },
    { label: 'オートセーブ', value: autosaveOn ? 'ON' : 'OFF', on: autosaveOn,
      onClick: () => { const n = !autosaveOn; setAutosaveEnabled(n); setAutosaveOn(n); },
      title: '開幕の時と、約1週間進むごとに自動で保存します' },
    { label: '効果音', value: soundOn ? 'ON' : 'OFF', on: soundOn,
      onClick: () => { const n = !soundOn; setUiSoundOn(n); setSoundOn(n); if (n) playUiTone('tap'); },
      title: 'ボタンを押したときの音です' },
    { label: '画面スケール', value: UI_SCALE_LABEL[uiScale] || uiScale, on: true,
      onClick: () => setUiScaleState(cycleUiScale()),
      title: '画面が横にはみ出す場合は「自動」または縮小を選ぶと1画面に収まります' },
    ...(calmMotion() ? [] : [{ label: 'オープニング', value: '見る', on: true, onClick: () => setOpening('play'), title: '始まりの映像をもう一度流します' }]),
  ];

  return (
    // data-fit-height: 1画面に収める設計の画面という印。縦が足りない端末では App.jsx の自動フィットが縮めて収める
    <div data-fit-height className="title-stage">
      <Zones />
      {playing && <Opening heading={headingRef} onReveal={() => setOpening('open')} onEnd={() => { setOpening('done'); onOpeningEnd?.(); }} />}

      {/* key: 開いたところで、入ってくる動きを頭から始める（題字はオープニングが同じ場所に置いていく） */}
      <div key={opening === 'play' ? 'wait' : 'show'} className={`title-cols${opening ? ' is-handed' : ''}${opening === 'open' ? ' is-landing' : ''}`}>
        <i className="title-paper" aria-hidden="true" />
        <SpinBall still={calmMotion()} />
        <header className="title-name">
          <h1 ref={headingRef}>NEXT STAGE</h1>
          <div className="title-bars" aria-hidden="true"><i /><i /><i /></div>
          <p><span>野球シミュレーター</span>{PUBLIC_EDITION && <small>Ver. {PUBLIC_VERSION}</small>}</p>
        </header>

        <div className="title-menu">
          {waiting && <p className="title-wait" role="status">ゲームを読み込んでいます…</p>}
          {/* 緊急バックアップ復旧（前回クラッシュ時に自動保存されたデータ） */}
          {emergencyInfo && !showSlotSelect && !showEditSlotSelect && !showNews && (
            <EmergencyBackupNotice
              info={emergencyInfo}
              saveSlots={saveSlots}
              onRestore={handleRestoreEmergency}
              onDiscard={() => { clearEmergencySave(); setEmergencyInfo(null); }}
              className="w-full mb-3"
            />
          )}
          {showSlotSelect ? (
            <>
              <h2>つづきから</h2>
              {saveSlots.map((slot, index) => slotRow(slot, index, onContinue))}
              {hasAutosave && (
                <>
                  {autosaveInfo && autosaveRow('オートセーブから続ける', autosaveInfo, () => onContinueAutosave())}
                  {prevAutosave && autosaveRow('前のゲームのオートセーブ', prevAutosave, () => onContinueAutosave({ previous: true }))}
                </>
              )}
              <button type="button" onClick={() => setShowSlotSelect(false)} className="pick-back">← 戻る</button>
            </>
          ) : showEditSlotSelect ? (
            <>
              <h2>エディット</h2>
              <button type="button" onClick={onEditNames} className="title-slot">
                <b>チーム名・大会名・高校名</b>
                <span>{PUBLIC_EDITION ? '名前と強さを変える・社会人チームを足す・ファイルでまとめて替える' : '実名とオリジナル名を切り替える・名前と強さを変える・社会人チームを足す'}</span>
              </button>
              <button type="button" onClick={onEditLogos} className="title-slot">
                <b>ロゴ</b>
                <span>球団のロゴを作る（作らない球団は頭文字のまま）</span>
              </button>
              {/* 選手の能力を直す画面は開発用（devTools.js） */}
              {isDevToolsEnabled() && saveSlots.map((slot, index) => slotRow(slot, index, onEdit))}
              <button type="button" onClick={() => setShowEditSlotSelect(false)} className="pick-back">← 戻る</button>
            </>
          ) : showNews ? (
            <>
              <h2>更新のお知らせ</h2>
              <div className="title-news" tabIndex={0} role="region" aria-label="更新のお知らせ">
                {RELEASES.map((r) => (
                  <section key={r.version}>
                    <h3>Ver. {r.version}<small>{r.date}</small></h3>
                    <ul>{r.items.map((t) => <li key={t}>{t}</li>)}</ul>
                  </section>
                ))}
              </div>
              <button type="button" onClick={() => setShowNews(false)} className="pick-back">← 戻る</button>
            </>
          ) : (
            <>
              {item('つづきから', handleContinue, { main: canContinue, disabled: !canContinue })}
              {item('はじめから', onNewGame, { main: !canContinue })}
              {!PUBLIC_EDITION && window.location.protocol.startsWith('http') && <a href="/online" className="title-item"><span>オンラインペナント</span></a>}
              {item('箱庭モード', onSandbox)}
              {item('エディット', () => setShowEditSlotSelect(true))}
              {item('マニュアル', onManual)}
              <div className="title-options">
                {options.map((o) => (
                  <button key={o.label} type="button" onClick={o.onClick} title={o.title}>{o.label}<b className={o.on ? 'is-on' : undefined}>{o.value}</b></button>
                ))}
              </div>
              {PUBLIC_EDITION && (
                <div className="title-voice">
                  <button type="button" onClick={() => { markReleaseSeen(); setUnseen(false); setShowNews(true); }}>更新のお知らせ{unseen && <b>NEW</b>}</button>
                  <a href={FEEDBACK_URL} target="_blank" rel="noopener" title="問い合わせフォームが別の画面で開きます">意見・不具合を送る</a>
                </div>
              )}
              {PUBLIC_EDITION && <p className="title-legal"><a href="#about">このゲームについて・よくある質問</a></p>}
              <LegalLinks className="title-legal" />
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default StartScreen;
