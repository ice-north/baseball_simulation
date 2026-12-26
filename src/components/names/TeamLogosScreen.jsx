import React, { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import SelectShell from '../select/SelectShell.jsx';
import TeamCrest from './TeamCrest.jsx';
import ClubFlag from './ClubFlag.jsx';
import LogoWindow, { IMAGE_ACCEPT } from './LogoWindow.jsx';
import LogoBulk from './LogoBulk.jsx';
import { ask, tell } from '../shell/ask.js';
import { downloadJson } from '../../game/saveSystem.js';
import { teamTone, toneVars } from '../../season/teamTone.js';
import { clubHasFlag, isTeamKey, shippedNames } from '../../names/nameBook.js';
import { filesOfDrop, isLogoFile } from '../../names/logoImport.js';
import originalNames from '../../names/original-names.json';
import { nameSections, namesInUse } from '../../names/nameEdit.js';
import { getAllMasterTeamsEffective } from '../../corporate/corporateTeamsData.js';
import { AUTO, allLogos, isClubKey, logoFileBlob, logoLabels, logoOf, onLogos, readLogoFile, saveLogoImages, saveLogos, soloLook } from '../../names/teamLogos.js';
import { LogoEditor } from '../../online/look/LogoEditor.jsx';
import { useMobile } from '../../online/useMobile.js';
import '../../online/online.css';
import './teamNames.css';

// エディット: ロゴ（2026-12-25）。付けない球団は頭文字のまま（プロの12球団は `public/flag` の旗のまま。名前を替えた球団は、おまかせのロゴ）。
// 入れ方は、画像（1球団ずつ `LogoWindow`・まとめて `LogoBulk`）と、部品（オンラインと同じ `LogoEditor`）と、おまかせ。
// 変えるとすぐ、いま遊んでいるゲームにも出る（セーブには入れない）

/** 球界 → 地区 → `{ key, name }`（自分で足した社会人チームも入れる） */
function logoSections() {
  const names = namesInUse();
  const custom = getAllMasterTeamsEffective().filter((t) => t.isCustom);
  // 大会と高校にはロゴが無い
  return nameSections().filter((s) => s.id !== 'cup' && s.id !== 'high').map((s) => ({
    id: s.id, label: s.label,
    parts: s.parts.map((p) => ({
      id: p.id, name: p.title ? names[p.title] : p.name,
      teams: [...p.rows.filter((r) => isTeamKey(r.key) || isClubKey(r.key)).map((r) => ({ key: r.key, name: names[r.key] })),
        ...(s.id === 'corporate' ? custom.filter((t) => t.region === p.id).map((t) => ({ key: `name.${t.name}`, name: t.name })) : [])],
    })),
  }));
}

const CAN_FOLDER = typeof document !== 'undefined' && 'webkitdirectory' in document.createElement('input');
const resetLabelOf = (key) => (!isClubKey(key) ? '頭文字に戻す' : clubHasFlag(key.slice(4)) ? '元の旗に戻す' : 'おまかせに戻す');
const clubRow = (t) => ({ name: t.name, flag: t.key.slice(4) });
/** 部品で作ったロゴ（画像のロゴは部品に直せないので、始めから作る） */
const madeLogo = (name) => { const logo = logoOf(name); return logo?.layers ? logo : undefined; };

/** ファイル名に使える呼び名: いまの名前・配布の名前・オリジナル名と、その略称 */
function fileNamesOf(key) {
  const [kind, id] = [key.slice(0, key.indexOf('.')), key.slice(key.indexOf('.') + 1)];
  const keys = kind === 'team' ? [key, `abbr.${id}`] : kind === 'pro' ? [key, `proShort.${id}`, `proScout.${id}`] : [key];
  return [...[namesInUse(), shippedNames(), originalNames.names].flatMap((book) => keys.map((k) => book[k])), ...(kind === 'pro' ? [id] : [])];
}

const TeamLogosScreen = ({ onBack }) => {
  const sections = useMemo(logoSections, []);
  const logos = useSyncExternalStore(onLogos, allLogos, allLogos);
  const mobile = useMobile();
  const [sectionId, setSectionId] = useState('university');
  const [partId, setPartId] = useState(sections[0].parts[0].id);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(null); // 窓を開いている球団 `{ team, file }`
  const [editing, setEditing] = useState(null);
  const [bulk, setBulk] = useState(null); // まとめて入れる画像
  const fileRef = useRef(null);
  const imagesRef = useRef(null);
  const folderRef = useRef(null);

  const section = sections.find((s) => s.id === sectionId);
  const part = section.parts.find((p) => p.id === partId) || section.parts[0];
  const word = query.trim();
  const every = useMemo(() => sections.flatMap((s) => s.parts.flatMap((p) => p.teams)), [sections]);
  const forFiles = useMemo(() => every.map((t) => ({ ...t, names: [t.name, ...fileNamesOf(t.key)] })), [every]);
  const teams = word ? every.filter((t) => t.name.includes(word)).slice(0, 60) : part.teams;
  const made = every.filter((t) => logos[t.key] && logos[t.key] !== AUTO).length;
  const auto = every.filter((t) => logos[t.key] === AUTO).length;

  const apply = (changes) => { const r = saveLogos(changes); if (!r.ok) tell('保存できませんでした', r.error); return r.ok; };
  const applyImages = async (blobs, others) => { const r = await saveLogoImages(blobs, others); if (!r.ok) tell('保存できませんでした', r.error); return r.ok; };
  // 自分で作ったロゴは、おまかせでは上書きしない
  const fill = (list) => apply(Object.fromEntries(list.filter((t) => !logos[t.key]).map((t) => [t.key, AUTO])));
  const clear = async (list, title) => {
    const own = list.filter((t) => logos[t.key] && logos[t.key] !== AUTO).length;
    if (own && !await ask({ title, detail: `自分で入れた・作ったロゴ ${own}個も消えます。`, yes: '戻す', danger: true })) return;
    apply(Object.fromEntries(list.map((t) => [t.key, null])));
  };
  const readFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const read = readLogoFile(await file.text());
    if (!read.ok) { tell('読めませんでした', read.error); return; }
    const count = Object.keys(read.logos).length + read.images.size;
    if (!await ask({ title: `ロゴ ${count}個を読み込みますか？`, detail: '同じ球団のロゴは、ファイルのロゴに替わります。', yes: '読み込む' })) return;
    if (read.images.size) await applyImages(read.images, read.logos); else apply(read.logos);
  };

  const pickImages = (list) => {
    const files = [...list].filter(isLogoFile);
    if (files.length) setBulk(files); else tell('使える画像がありません', 'PNG・JPEG・WebP の画像を選んでください');
  };
  // 札へ1枚落としたらその球団、ほかの所へ落としたら（何枚でも）ファイル名から当てる
  const drop = async (e, team) => {
    const { files } = e.dataTransfer;
    if (!files.length) return;
    e.preventDefault();
    if (team) { if (files.length === 1 && isLogoFile(files[0])) { e.stopPropagation(); setOpen({ team, file: files[0] }); } return; }
    try { pickImages(await filesOfDrop(e.dataTransfer)); } catch { tell('フォルダを読めませんでした', '「フォルダを選ぶ」か「画像を選ぶ」で入れてください'); }
  };
  const noPicture = every.filter((t) => !isClubKey(t.key) && !logos[t.key]);
  const markOf = (t) => (isClubKey(t.key) ? <ClubFlag team={clubRow(t)} /> : <TeamCrest key={logos[t.key] ? 'logo' : 'letter'} name={t.name}>{t.name.trim()[0]}</TeamCrest>);

  return (
    <SelectShell title="ロゴ" sub="頭文字の代わりに出ます。いま遊んでいるゲームにも、すぐ出ます" onBack={onBack} backLabel="タイトル" fitHeight={false} mode={sectionId === 'pro' ? 'none' : sectionId}>
      <div className="names" onDrop={(e) => drop(e)} onDragOver={(e) => e.preventDefault()}>
        <section className="names-now">
          <div>
            <small>ロゴのある球団</small>
            <strong data-testid="logos-now">{made + auto}<small> / {every.length}</small></strong>
          </div>
          <div className="names-mix">
            <div aria-hidden="true">{[['own', made], ['made', auto], ['none', every.length - made - auto]].map(([k, n]) => <i key={k} className={`is-${k}`} style={{ flexGrow: n }} />)}</div>
            <p><span className="is-own">自分で入れた<b>{made}</b></span><span className="is-made">おまかせ<b>{auto}</b></span><span className="is-none-yet">頭文字・元の旗<b>{every.length - made - auto}</b></span></p>
          </div>
          <div className="names-all">
            <button type="button" disabled={noPicture.length === 0} onClick={() => fill(noPicture)}>頭文字の球団をおまかせで付ける</button>
            <button type="button" disabled={made + auto === 0} onClick={() => clear(every, 'すべて元に戻しますか？')}>すべて元に戻す</button>
          </div>
        </section>

        <section className="logo-many" aria-labelledby="logo-many-title">
          <h2 id="logo-many-title">ロゴを全部まとめて替えるには</h2>
          <ol>
            <li><b>名前を付ける</b><p>ファイル名を球団の名前にします。</p><code>{every[0].name}.png</code></li>
            <li><b>1つのフォルダに入れる</b><p>大学・社会人・プロなどを、中でフォルダに分けてもかまいません。一部の球団だけでも大丈夫です。</p></li>
            <li>
              <b>ここで選ぶ</b><p>{CAN_FOLDER ? 'フォルダを選ぶか、この画面へ落とします。' : '画像を全部選びます。'}一覧を確かめて決めると、一気に替わります。</p>
              <div>
                {CAN_FOLDER && <button type="button" onClick={() => folderRef.current?.click()}>フォルダを選ぶ</button>}
                <button type="button" onClick={() => imagesRef.current?.click()}>画像を選ぶ</button>
              </div>
            </li>
          </ol>
          <p>使える画像は PNG・JPEG・WebP。余白は自動で切り、白い背景は透明にします。名前が当たらなかった画像は、一覧で球団を選べます。1球団だけ替えるときは、下の球団を押します。</p>
          <input ref={folderRef} type="file" webkitdirectory="" multiple hidden data-testid="logo-folder" onChange={(e) => { pickImages(e.target.files); e.target.value = ''; }} />
          <input ref={imagesRef} type="file" accept={IMAGE_ACCEPT} multiple hidden data-testid="logo-images" onChange={(e) => { pickImages(e.target.files); e.target.value = ''; }} />
        </section>

        <div className="names-tabs">
          <div role="group" aria-label="球界">
            {sections.map((s) => <button key={s.id} type="button" aria-pressed={!word && s.id === sectionId} onClick={() => { setQuery(''); setSectionId(s.id); setPartId(s.parts[0].id); }}>{s.label}</button>)}
          </div>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="名前で探す" aria-label="名前で探す" />
        </div>

        <div className={`names-body${word ? ' is-single' : ''}`}>
          {!word && (
            <nav aria-label="リーグ・地区">
              {section.parts.map((p) => (
                <button key={p.id} type="button" aria-current={p.id === part.id ? 'page' : undefined} onClick={() => setPartId(p.id)}>
                  {p.name}<i aria-hidden="true" style={{ '--n': p.teams.filter((t) => logos[t.key]).length / Math.max(1, p.teams.length) }} />
                </button>
              ))}
            </nav>
          )}
          <div className="names-list" key={word ? 'search' : part.id}>
            <header>
              <h2>{word ? `「${word}」を含む球団` : part.name}</h2>
              {!word && (
                <div>
                  <button type="button" onClick={() => fill(part.teams)}>ここをおまかせで付ける</button>
                  <button type="button" onClick={() => clear(part.teams, 'ここを元に戻しますか？')}>ここを元に戻す</button>
                </div>
              )}
            </header>
            <ul className="logo-tiles">
              {teams.map((t, i) => (
                <li key={t.key} className={isClubKey(t.key) ? 'is-club' : undefined} style={{ '--i': Math.min(i, 14), ...toneVars(teamTone(t.name)) }} onDrop={(e) => drop(e, t)}>
                  <button type="button" onClick={() => setOpen({ team: t, file: null })} title={`${t.name}のロゴを変える`}>
                    <i aria-hidden="true">{markOf(t)}</i>
                    <span>{t.name}</span>
                  </button>
                </li>
              ))}
              {teams.length === 0 && <li className="is-none">見つかりませんでした</li>}
            </ul>
          </div>
        </div>

        <section className="names-file">
          <p><b>ロゴのファイル</b>入れた画像と作ったロゴを、全部まとめて1つのファイルに残せます。別の端末や、ほかの人の画面で読むと、同じロゴに一度で替わります。</p>
          <button type="button" disabled={made + auto === 0} onClick={async () => downloadJson(await logoFileBlob(), 'team-logos.json')}>ファイルに書き出す</button>
          <button type="button" onClick={() => fileRef.current?.click()}>ファイルから読む</button>
          <input ref={fileRef} type="file" accept=".json,application/json" onChange={readFile} hidden data-testid="logos-file" />
        </section>
        {/* ⚠ 作者の表示は消さない（絵の素材の利用条件） */}
        <p className="names-foot">絵の素材: game-icons.net（Lorc、Delapouite ほか。CC BY 3.0）</p>
      </div>
      {open && (
        <LogoWindow
          key={open.team.key}
          title={open.team.name}
          look={soloLook(open.team.name)}
          now={markOf(open.team)}
          club={isClubKey(open.team.key)}
          resetLabel={resetLabelOf(open.team.key)}
          has={!!logos[open.team.key]}
          file={open.file}
          onImage={(blob) => applyImages(new Map([[open.team.key, blob]]))}
          onMake={() => { setEditing(open.team); setOpen(null); }}
          onAuto={() => { if (apply({ [open.team.key]: AUTO })) setOpen(null); }}
          onReset={() => { if (apply({ [open.team.key]: null })) setOpen(null); }}
          close={() => setOpen(null)}
        />
      )}
      {bulk && <LogoBulk files={bulk} teams={forFiles} onSave={applyImages} close={() => setBulk(null)} />}
      {editing && (
        <div className={`online ${mobile ? 'online-mobile' : 'online-desktop'} online-embed logo-paper`}>
          <LogoEditor
            view={{ teamName: editing.name, teamLabels: { [editing.name]: { ...logoLabels(editing.name), logo: madeLogo(editing.name) } } }}
            look={soloLook(editing.name)}
            title={`${editing.name}のロゴ`}
            resetLabel={resetLabelOf(editing.key)}
            canReset={!!logos[editing.key]}
            note=""
            run={(fn) => fn()}
            command={async (_, { logo }) => saveLogos({ [editing.key]: logo })}
            close={() => setEditing(null)}
          />
        </div>
      )}
    </SelectShell>
  );
};

export default TeamLogosScreen;
