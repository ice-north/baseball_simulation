import React, { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import SelectShell from '../select/SelectShell.jsx';
import TeamCrest from './TeamCrest.jsx';
import { ask, tell } from '../shell/ask.js';
import { downloadJson } from '../../game/saveSystem.js';
import { teamTone, toneVars } from '../../season/teamTone.js';
import { isTeamKey } from '../../names/nameBook.js';
import { nameSections, namesInUse } from '../../names/nameEdit.js';
import { getAllMasterTeamsEffective } from '../../corporate/corporateTeamsData.js';
import { AUTO, allLogos, logoFileText, logoLabels, logoOf, onLogos, readLogoFile, saveLogos, soloLook } from '../../names/teamLogos.js';
import { LogoEditor } from '../../online/look/LogoEditor.jsx';
import { useMobile } from '../../online/useMobile.js';
import '../../online/online.css';
import './teamNames.css';

// エディット: ロゴ（2026-12-25）。付けない球団は頭文字のまま。作る小窓はオンラインと同じ `LogoEditor`。
// 変えるとすぐ、いま遊んでいるゲームにも出る（セーブには入れない）

/** 球界 → 地区 → `{ key, name }`（自分で足した社会人チームも入れる） */
function logoSections() {
  const names = namesInUse();
  const custom = getAllMasterTeamsEffective().filter((t) => t.isCustom);
  return nameSections().filter((s) => s.id !== 'pro').map((s) => ({
    id: s.id, label: s.label,
    parts: s.parts.map((p) => ({
      id: p.id, name: p.title ? names[p.title] : p.name,
      teams: [...p.rows.filter((r) => isTeamKey(r.key)).map((r) => ({ key: r.key, name: names[r.key] })),
        ...(s.id === 'corporate' ? custom.filter((t) => t.region === p.id).map((t) => ({ key: `name.${t.name}`, name: t.name })) : [])],
    })),
  }));
}

const TeamLogosScreen = ({ onBack }) => {
  const sections = useMemo(logoSections, []);
  const logos = useSyncExternalStore(onLogos, allLogos, allLogos);
  const mobile = useMobile();
  const [sectionId, setSectionId] = useState('university');
  const [partId, setPartId] = useState(sections[0].parts[0].id);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null);
  const fileRef = useRef(null);

  const section = sections.find((s) => s.id === sectionId);
  const part = section.parts.find((p) => p.id === partId) || section.parts[0];
  const word = query.trim();
  const every = sections.flatMap((s) => s.parts.flatMap((p) => p.teams));
  const teams = word ? every.filter((t) => t.name.includes(word)).slice(0, 60) : part.teams;
  const made = every.filter((t) => logos[t.key] && logos[t.key] !== AUTO).length;
  const auto = every.filter((t) => logos[t.key] === AUTO).length;

  const apply = (changes) => { const r = saveLogos(changes); if (!r.ok) tell('保存できませんでした', r.error); };
  // 自分で作ったロゴは、おまかせでは上書きしない
  const fill = (list) => apply(Object.fromEntries(list.filter((t) => !logos[t.key]).map((t) => [t.key, AUTO])));
  const clear = async (list, title) => {
    const own = list.filter((t) => logos[t.key] && logos[t.key] !== AUTO).length;
    if (own && !await ask({ title, detail: `自分で作ったロゴ ${own}個も消えます。`, yes: '戻す', danger: true })) return;
    apply(Object.fromEntries(list.map((t) => [t.key, null])));
  };
  const readFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const read = readLogoFile(await file.text());
    if (!read.ok) { tell('読めませんでした', read.error); return; }
    const count = Object.keys(read.logos).length;
    if (!await ask({ title: `ロゴ ${count}個を読み込みますか？`, detail: '同じ球団のロゴは、ファイルのロゴに替わります。', yes: '読み込む' })) return;
    apply(read.logos);
  };

  return (
    <SelectShell title="ロゴ" sub="頭文字の代わりに出ます。いま遊んでいるゲームにも、すぐ出ます" onBack={onBack} backLabel="タイトル" fitHeight={false} mode={sectionId}>
      <div className="names">
        <section className="names-now">
          <div>
            <small>ロゴのある球団</small>
            <strong data-testid="logos-now">{made + auto}<small> / {every.length}</small></strong>
          </div>
          <div className="names-mix">
            <div aria-hidden="true">{[['own', made], ['made', auto], ['none', every.length - made - auto]].map(([k, n]) => <i key={k} className={`is-${k}`} style={{ flexGrow: n }} />)}</div>
            <p><span className="is-own">自分で作った<b>{made}</b></span><span className="is-made">おまかせ<b>{auto}</b></span><span className="is-none-yet">頭文字<b>{every.length - made - auto}</b></span></p>
          </div>
          <div className="names-all">
            <button type="button" disabled={made + auto === every.length} onClick={() => fill(every)}>すべておまかせで付ける</button>
            <button type="button" disabled={made + auto === 0} onClick={() => clear(every, 'すべて頭文字に戻しますか？')}>すべて頭文字に戻す</button>
          </div>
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
                  <button type="button" onClick={() => clear(part.teams, 'ここを頭文字に戻しますか？')}>ここを頭文字に戻す</button>
                </div>
              )}
            </header>
            <ul className="logo-tiles">
              {teams.map((t, i) => (
                <li key={t.key} style={{ '--i': Math.min(i, 14), ...toneVars(teamTone(t.name)) }}>
                  <button type="button" onClick={() => setEditing(t)} title={`${t.name}のロゴを作る`}>
                    <i aria-hidden="true"><TeamCrest key={logos[t.key] ? 'logo' : 'letter'} name={t.name}>{t.name.trim()[0]}</TeamCrest></i>
                    <span>{t.name}</span>
                  </button>
                </li>
              ))}
              {teams.length === 0 && <li className="is-none">見つかりませんでした</li>}
            </ul>
          </div>
        </div>

        <section className="names-file">
          <p><b>ロゴのファイル</b>作ったロゴをファイルに残して、別の端末で読めます。</p>
          <button type="button" disabled={made + auto === 0} onClick={() => downloadJson(new Blob([logoFileText()], { type: 'application/json' }), 'team-logos.json')}>ファイルに書き出す</button>
          <button type="button" onClick={() => fileRef.current?.click()}>ファイルから読む</button>
          <input ref={fileRef} type="file" accept=".json,application/json" onChange={readFile} hidden data-testid="logos-file" />
        </section>
        {/* ⚠ 作者の表示は消さない（絵の素材の利用条件） */}
        <p className="names-foot">絵の素材: game-icons.net（Lorc、Delapouite ほか。CC BY 3.0）</p>
      </div>
      {editing && (
        <div className={`online ${mobile ? 'online-mobile' : 'online-desktop'} online-embed logo-paper`}>
          <LogoEditor
            view={{ teamName: editing.name, teamLabels: { [editing.name]: { ...logoLabels(editing.name), logo: logoOf(editing.name) || undefined } } }}
            look={soloLook(editing.name)}
            title={`${editing.name}のロゴ`}
            resetLabel="頭文字に戻す"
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
