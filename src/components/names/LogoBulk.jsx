import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LogoFrame, useBlobUrl } from './LogoWindow.jsx';
import { prepareLogo, teamMatcher } from '../../names/logoImport.js';

function Row({ row, bad, onName }) {
  const url = useBlobUrl(row.blob);
  return (
    <li className={bad ? 'is-bad' : ''}>
      <i>{url && <img src={url} alt="" />}</i>
      <div>
        <small>{row.file.name}</small>
        {row.error ? <b>{row.error}</b>
          : <input list="logo-teams" value={row.name} onChange={(e) => onName(e.target.value)} placeholder="球団の名前" aria-label={`${row.file.name}の球団`} />}
        {bad && !row.error && <em>{bad}</em>}
      </div>
    </li>
  );
}

/**
 * たくさんの画像をまとめて入れる窓。ファイル名から球団を当て、当たらないものだけ選んでもらう。
 * @param teams `[{ key, name, names }]`（`names` はファイル名に使える呼び名）
 */
export default function LogoBulk({ files, teams, onSave, close }) {
  const [clear, setClear] = useState(true);
  const [rows, setRows] = useState([]);
  const [saving, setSaving] = useState(false);
  const named = useRef(new Map()); // 自分で選んだ球団（背景の切り替えで作り直しても残す）
  const byName = useMemo(() => new Map(teams.map((t) => [t.name, t])), [teams]);

  useEffect(() => {
    let live = true;
    const match = teamMatcher(teams);
    const byKey = new Map(teams.map((t) => [t.key, t]));
    setRows([]);
    (async () => {
      const done = [];
      for (const file of files) {
        const team = byKey.get(match(file.name));
        const club = !!team?.key.startsWith('pro.');
        const made = await prepareLogo(file, { clear: clear && !club ? 'white' : false, trim: !club });
        if (!live) return;
        done.push({ file, blob: made.blob, error: made.error, name: named.current.get(file) ?? team?.name ?? '' });
        // 数百枚でも画面が止まらないように、まとめて出す
        if (done.length % 12 === 0 || done.length === files.length) setRows([...done]);
      }
    })();
    return () => { live = false; };
  }, [files, teams, clear]);

  const ready = rows.length === files.length;
  const count = new Map();
  for (const r of rows) if (!r.error && byName.has(r.name)) count.set(r.name, (count.get(r.name) || 0) + 1);
  const badOf = (r) => (r.error ? 'error' : !byName.has(r.name) ? '球団を選んでください' : count.get(r.name) > 1 ? '同じ球団に2枚あります' : '');
  const good = rows.filter((r) => !badOf(r));
  // 直すものを上に。並びは読み終わったときに決め、選んでいる最中は動かさない
  const order = useMemo(() => (ready ? [...rows.keys()].sort((a, b) => !!rows[b].firstBad - !!rows[a].firstBad) : [...rows.keys()]), [ready, rows]);
  useEffect(() => { if (ready && rows.some((r) => r.firstBad === undefined)) setRows(rows.map((r) => ({ ...r, firstBad: !!badOf(r) }))); });
  const rename = (i, name) => { named.current.set(rows[i].file, name); setRows(rows.map((r, k) => (k === i ? { ...r, name } : r))); };
  const save = async () => {
    setSaving(true);
    if (await onSave(new Map(good.map((r) => [byName.get(r.name).key, r.blob])))) close(); else setSaving(false);
  };

  return (
    <LogoFrame title="画像をまとめて入れる" close={close} wide>
      <div className="logo-bulk-now">
        <p role="status">{ready ? <><b>{good.length}</b>球団に入ります{good.length < rows.length && <em>残り{rows.length - good.length}枚は入りません</em>}</> : <><b>{rows.length}</b> / {files.length}枚を読んでいます</>}</p>
        <label className="logo-check"><input type="checkbox" checked={clear} disabled={!ready} onChange={(e) => setClear(e.target.checked)} />白い背景を透明にする</label>
      </div>
      <datalist id="logo-teams">{teams.map((t) => <option key={t.key} value={t.name} />)}</datalist>
      <ul className="logo-bulk">{order.map((i) => <Row key={i} row={rows[i]} bad={badOf(rows[i])} onName={(name) => rename(i, name)} />)}</ul>
      <div className="logo-acts">
        <button type="button" className="is-main" disabled={!ready || saving || good.length === 0} onClick={save}>{good.length}球団に入れる</button>
        <button type="button" onClick={close}>やめる</button>
      </div>
    </LogoFrame>
  );
}
