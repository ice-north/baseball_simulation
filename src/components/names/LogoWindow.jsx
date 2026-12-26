import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEscapeToClose } from '../useEscapeToClose.js';
import { prepareLogo } from '../../names/logoImport.js';
import '../shell/ask.css';

/** 選んだ画像の見本の URL（描くあいだだけ持つ） */
export function useBlobUrl(blob) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!blob) { setUrl(null); return undefined; }
    const made = URL.createObjectURL(blob);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [blob]);
  return url;
}

export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp';

/** エディットのロゴの窓の枠 */
export function LogoFrame({ title, close, wide = false, children }) {
  const box = useRef(null);
  useEscapeToClose(close);
  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus({ preventScroll: true });
    return () => { if (before?.isConnected) before.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(
    <div className="fx-modal logo-back">
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`paper solo-window names logo-window ${wide ? 'is-wide' : ''}`}>
        <header><h2>{title}</h2><button type="button" onClick={close}>閉じる</button></header>
        {children}
      </div>
    </div>, document.body);
}

/**
 * 1球団のロゴの窓。画像を入れる・部品で作る・おまかせ・元に戻す。
 * @param file 札へ落とした画像（あれば、選んだところから始まる）
 * @param now いまのロゴ（描いたもの） / club: プロの12球団か（旗なので、背景も余白もそのまま入れる） / resetLabel: 元に戻すボタンの字
 */
export default function LogoWindow({ title, look, now, club, resetLabel, has, file: first = null, onImage, onMake, onAuto, onReset, close }) {
  const [file, setFile] = useState(first);
  const [clear, setClear] = useState(null); // null は画像に合わせる（白い背景だけ透明にする）
  const [made, setMade] = useState(null);
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  const url = useBlobUrl(made?.blob);

  useEffect(() => {
    if (!file) return undefined;
    let live = true;
    prepareLogo(file, { clear: clear ?? (club ? false : 'white'), trim: !club }).then((r) => { if (live) setMade(r); });
    return () => { live = false; };
  }, [file, clear, club]);

  const take = (f) => { if (f) { setMade(null); setClear(null); setFile(f); } };
  const onPaste = (e) => take([...e.clipboardData.files].find((f) => f.type.startsWith('image/')));
  const onDrop = (e) => { e.preventDefault(); take(e.dataTransfer.files[0]); };
  const save = async () => { setBusy(true); if (await onImage(made.blob)) close(); else setBusy(false); };
  const picture = url ? <img src={url} alt="" /> : now;
  const cleared = clear ?? made?.cleared;

  return (
    <LogoFrame title={title} close={close}>
      <div onPaste={onPaste} onDrop={onDrop} onDragOver={(e) => e.preventDefault()}>
        <div className="logo-look" style={{ '--c': look.c1 }} aria-label="見え方の見本" role="group">
          <i className="is-big">{picture}</i><i className="is-white">{picture}</i><i className="is-small">{picture}<span>{look.name}</span></i>
        </div>
        {made && !made.ok && <p className="logo-error" role="alert">{made.error}</p>}
        {made?.ok ? (
          <>
            {made.plain && <label className="logo-check"><input type="checkbox" checked={!!cleared} onChange={(e) => setClear(e.target.checked)} />背景を透明にする</label>}
            <div className="logo-acts">
              <button type="button" className="is-main" disabled={busy} onClick={save}>このロゴにする</button>
              <button type="button" onClick={() => input.current.click()}>別の画像を選ぶ</button>
            </div>
          </>
        ) : (
          <>
            <div className="logo-acts">
              <button type="button" className="is-main" onClick={() => input.current.click()}>画像を入れる</button>
              <button type="button" onClick={onMake}>部品で作る</button>
              <button type="button" onClick={onAuto}>おまかせ</button>
              {has && <button type="button" onClick={onReset}>{resetLabel}</button>}
            </div>
            <p className="logo-hint">PNG・JPEG・WebP。ここへ落とす・貼り付ける（Ctrl+V）でも入ります。{club ? '横3:縦2の画像がぴったり収まります。' : '余白は自動で切ります。'}</p>
          </>
        )}
        <input ref={input} type="file" accept={IMAGE_ACCEPT} hidden data-testid="logo-image" onChange={(e) => { take(e.target.files[0]); e.target.value = ''; }} />
      </div>
    </LogoFrame>
  );
}
