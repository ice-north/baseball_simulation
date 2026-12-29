import React, { useMemo, useRef, useState } from 'react';
import SelectShell from '../select/SelectShell.jsx';
import CorporateTeams from './CorporateTeams.jsx';
import { ask, tell } from '../shell/ask.js';
import { downloadJson } from '../../game/saveSystem.js';
import { teamTone } from '../../season/teamTone.js';
import { NAME_MAX, isTeamKey, nameFileText, readNameFile, shippedNames } from '../../names/nameBook.js';
import { corporateTeamsWith, countKinds, keysOfRow, kindOf, nameSections, namesInUse, saveNames } from '../../names/nameEdit.js';
import { changedRanks, chooseRank, chooseRanks, rankChoices, ranksInUse, shippedRanks } from '../../names/teamRanks.js';
import originalFile from '../../names/original-names.json';
import './teamNames.css';

// エディット: チーム名（2026-12-24）。実名・オリジナル名・自分で付けた名前を、1つずつでもまとめてでも選べる。
// 選んだものはすぐ覚え、次に「はじめから」で始めるゲームから使う（セーブは始めたときの名前を持っている）
const ORIGINAL = originalFile.names;
const SHIPPED = shippedNames();
// 公開のときは名簿ごとオリジナル名に書き換える（docs/names.md）。そのあとは配布の名前＝オリジナル名なので、列を1つにする
const TWO = Object.keys(SHIPPED).some((key) => SHIPPED[key] !== ORIGINAL[key]);
const REAL = TWO ? '実名' : '最初の名前';
const WORLD = { university: 'university', corporate: 'corporate', independent: 'independent', pro: 'none', cup: 'none', high: 'none' };

/** 1つの名前。左の2つは押して選び、右の欄は打って付ける */
function NameLine({ rowKey, label, rank, open = false, onRank, name, onPick, small = false }) {
  const kind = kindOf(rowKey, name, ORIGINAL);
  const [text, setText] = useState(null); // 打っている間だけ持つ
  const [error, setError] = useState('');
  const commit = () => {
    if (text === null) return;
    const value = text.trim();
    if (!value || value === name) { setText(null); setError(''); return; }
    const result = onPick(value);
    setError(result.ok ? '' : result.error);
    if (result.ok) setText(null);
  };
  const choice = (id, value) => (
    <button type="button" className={`name-pick${id === 'same' && TWO ? ' is-both' : ''}`} aria-pressed={kind === id} onClick={() => { setText(null); setError(onPick(value).error || ''); }}>{value}</button>
  );
  return (
    <div className={`name-line${small ? ' is-small' : ''}${rank ? ' has-rank' : ''}`}>
      {rank ? <button type="button" className={`name-rank is-${rank}${rank === shippedRanks()[rowKey] ? '' : ' is-moved'}`} title="押してランクを変える" aria-label={`「${name}」のランク ${rank}`} aria-expanded={open} onClick={onRank}>{rank}</button> : <span className="name-label">{label}</span>}
      {TWO && SHIPPED[rowKey] === ORIGINAL[rowKey] ? choice('same', SHIPPED[rowKey]) : choice(TWO ? 'real' : 'same', SHIPPED[rowKey])}
      {TWO && SHIPPED[rowKey] !== ORIGINAL[rowKey] && choice('made', ORIGINAL[rowKey])}
      <input type="text" maxLength={NAME_MAX} aria-label={`「${SHIPPED[rowKey]}」に自分で付ける名前`} placeholder="自分で付ける"
        className={kind === 'own' ? 'is-on' : ''} value={text ?? (kind === 'own' ? name : '')}
        onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); if (e.key === 'Escape') { setText(null); setError(''); } }} />
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

/** ランクを選ぶ1行。札を押した行の下に開く */
function RankLine({ rowKey, rank, onRank }) {
  const [error, setError] = useState('');
  const first = shippedRanks()[rowKey];
  return (
    <div className="rank-line" role="group" aria-label="ランクを選ぶ">
      {rankChoices(rowKey).map((r) => <button key={r} type="button" aria-pressed={r === rank} onClick={() => setError(onRank(r).error || '')}>{r}</button>)}
      <span>{rank === first ? '最初のランク' : `最初は ${first}`}</span>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

const TeamNamesScreen = ({ onBack }) => {
  const sections = useMemo(nameSections, []);
  const [names, setNames] = useState(namesInUse);
  const [sectionId, setSectionId] = useState('university');
  const [partId, setPartId] = useState(sections[0].parts[0].id);
  const [ranks, setRanks] = useState(ranksInUse);
  const [rankOpen, setRankOpen] = useState(null); // ランクを選んでいる行
  const [query, setQuery] = useState('');
  const fileRef = useRef(null);

  const section = sections.find((s) => s.id === sectionId);
  const part = section.parts.find((p) => p.id === partId) || section.parts[0];
  const word = query.trim();
  const keys = Object.keys(SHIPPED);
  const corporate = !word && sectionId === 'corporate';
  const found = word ? corporateTeamsWith(word).length : 0;
  const redraw = () => { setNames(namesInUse()); setRanks(ranksInUse()); };
  const count = countKinds(keys, names, ORIGINAL);
  const rows = word
    ? sections.flatMap((s) => s.parts.flatMap((p) => p.rows)).filter((r) => !r.key.startsWith('corp.') && [SHIPPED[r.key], ORIGINAL[r.key], names[r.key]].some((n) => n?.includes(word))).slice(0, 60)
    : part.rows;

  const save = (next) => {
    const result = saveNames(next);
    if (result.ok) setNames(namesInUse());
    return result;
  };
  // 名前を選ぶと、短い名前も同じ組のものに替える（自分で付けた短い名前は残す）
  const pick = (row, key, value) => {
    const next = { ...names, [key]: value };
    const kind = kindOf(key, value, ORIGINAL);
    if (key === row.key && kind !== 'own') {
      for (const s of row.sub) if (kindOf(s.key, names[s.key], ORIGINAL) !== 'own') next[s.key] = (kind === 'made' ? ORIGINAL : SHIPPED)[s.key];
    }
    return save(next);
  };
  const pickRank = (key, rank) => {
    const result = chooseRank(key, rank);
    if (result.ok) setRanks(ranksInUse());
    return result;
  };
  const moved = Object.keys(ranks).filter((key) => ranks[key] !== shippedRanks()[key]).length;
  const resetRanks = async () => {
    if (!await ask({ title: 'ランクをすべて最初に戻しますか？', detail: `変えたランク ${moved}個が戻ります。名前は変わりません。`, yes: '戻す' })) return;
    chooseRanks({});
    setRanks(ranksInUse());
    setRankOpen(null);
  };
  const pickAll = async (list, set, title) => {
    const own = countKinds(list, names, ORIGINAL).own;
    if (own && !await ask({ title, detail: `自分で付けた名前 ${own}個も替わります。`, yes: '替える' })) return;
    const result = save({ ...names, ...Object.fromEntries(list.map((key) => [key, set[key]])) });
    if (!result.ok) tell('替えられませんでした', result.error);
  };
  const readFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text(), read = readNameFile(text);
    if (!read.ok) { tell('読めませんでした', read.error); return; }
    if (count.own && !await ask({ title: `「${read.title}」に替えますか？`, detail: `自分で付けた名前 ${count.own}個も替わります。`, yes: '替える' })) return;
    const result = save({ ...SHIPPED, ...read.names });
    if (!result.ok) { tell('替えられませんでした', result.error); return; }
    // ランクの入っていない名前ファイルでは、ランクはそのまま
    const fileRanks = JSON.parse(text).ranks;
    const ranked = fileRanks && typeof fileRanks === 'object' ? chooseRanks(fileRanks) : { ok: true };
    setRanks(ranksInUse());
    tell('名前を替えました', `${read.title}（${Object.keys(read.names).length}個）${ranked.ok ? '' : `。ランクは替えていません（${ranked.error}）`}`);
  };
  const writeFile = () => downloadJson(new Blob([JSON.stringify({ ...JSON.parse(nameFileText('自分の名前', names)), ranks: changedRanks() }, null, 1)], { type: 'application/json' }), 'team-names.json');

  const partKeys = part.rows.flatMap(keysOfRow);
  const setButtons = (
    <>
      {TWO && <button type="button" onClick={() => pickAll(partKeys, ORIGINAL, 'ここをオリジナル名にしますか？')}>ここをオリジナル名に</button>}
      <button type="button" onClick={() => pickAll(partKeys, SHIPPED, `ここを${REAL}に戻しますか？`)}>ここを{REAL}に</button>
    </>
  );
  const partName = (p) => (p.title ? names[p.title] : p.name);
  // 同じ字の名前（same）はどちらにも数えない
  const allReal = count.made + count.own === 0;
  const allMade = TWO && count.real + count.own === 0;
  const now = allReal ? REAL : allMade ? 'オリジナル名' : '組み合わせ';

  return (
    <SelectShell title="チーム名・大会名・高校名" sub="次に「はじめから」で始めるゲームから、この名前とランクになります" onBack={onBack} backLabel="タイトル" fitHeight={false} mode={WORLD[sectionId]}>
      <div className="names">
        <section className="names-now">
          <div>
            <small>いまの名前</small>
            <strong key={now} data-testid="names-now">{now}</strong>
          </div>
          <div className="names-mix">
            <div aria-hidden="true">{['real', 'made', 'own'].map((k) => <i key={k} className={`is-${k}`} style={{ flexGrow: k === 'real' && !TWO ? count.same : count[k] }} />)}</div>
            <p><span className="is-real">{REAL}<b>{TWO ? count.real : count.same}</b></span>{TWO && <span className="is-made">オリジナル名<b>{count.made}</b></span>}<span className="is-own">自分で付けた<b>{count.own}</b></span></p>
          </div>
          <div className="names-all">
            {TWO && <button type="button" disabled={allMade} onClick={() => pickAll(keys, ORIGINAL, 'すべてオリジナル名にしますか？')}>すべてオリジナル名にする</button>}
            <button type="button" disabled={allReal} onClick={() => pickAll(keys, SHIPPED, `すべて${REAL}に戻しますか？`)}>すべて{REAL}に戻す</button>
          </div>
        </section>

        <div className="names-tabs">
          <div role="group" aria-label="球界">
            {sections.map((s) => <button key={s.id} type="button" aria-pressed={!word && s.id === sectionId} onClick={() => { setQuery(''); setSectionId(s.id); setPartId(s.parts[0].id); }}>{s.label}</button>)}
          </div>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="名前で探す" aria-label="名前で探す" />
        </div>

        {corporate ? <CorporateTeams place={partId} onPlace={setPartId} onChange={redraw} tools={setButtons} /> : <div className={`names-body${word || section.parts.length === 1 ? ' is-single' : ''}`}>
          {!word && section.parts.length > 1 && (
            <nav aria-label="リーグ・地区">
              {section.parts.map((p) => {
                const list = p.rows.flatMap(keysOfRow);
                const n = countKinds(list, names, ORIGINAL);
                return (
                  <button key={p.id} type="button" aria-current={p.id === part.id ? 'page' : undefined} onClick={() => setPartId(p.id)}>
                    {partName(p)}<i aria-hidden="true" style={{ '--n': (n.made + n.own) / Math.max(1, list.length - (TWO ? n.same : 0)) }} />
                  </button>
                );
              })}
            </nav>
          )}
          <div className="names-list" key={word ? 'search' : part.id}>
            <header>
              <h2>{word ? `「${word}」を含む名前` : partName(part)}</h2>
              {!word && section.parts.length > 1 && <div>{setButtons}</div>}
            </header>
            {rows.length > 0 && <div className={`name-line is-head${TWO ? '' : ' is-one'}`} aria-hidden="true"><span>{rows.some((r) => r.rank) && 'ランク'}</span><b>{REAL}</b>{TWO && <b>オリジナル名</b>}<b>自分で付ける</b></div>}
            <ul className={TWO ? undefined : 'is-one'}>
              {rows.map((r, i) => (
                <li key={r.key} style={{ '--i': Math.min(i, 14), '--c': isTeamKey(r.key) ? teamTone(names[r.key]).solid : '#0e2438' }}>
                  <NameLine rowKey={r.key} label={r.label} rank={r.rank && ranks[r.key]} open={rankOpen === r.key} onRank={() => setRankOpen(rankOpen === r.key ? null : r.key)} name={names[r.key]} onPick={(v) => pick(r, r.key, v)} />
                  {rankOpen === r.key && <RankLine rowKey={r.key} rank={ranks[r.key]} onRank={(v) => pickRank(r.key, v)} />}
                  {r.sub.map((s) => <NameLine key={s.key} small rowKey={s.key} label={s.label} name={names[s.key]} onPick={(v) => pick(r, s.key, v)} />)}
                </li>
              ))}
              {rows.length + found === 0 && <li className="is-none">見つかりませんでした</li>}
            </ul>
            {found > 0 && <CorporateTeams word={word} onChange={redraw} />}
          </div>
        </div>}

        {moved > 0 && (
          <section className="names-file">
            <p><b>ランク</b>最初から変えたのは {moved}個です。</p>
            <button type="button" onClick={resetRanks}>ランクをすべて最初に戻す</button>
          </section>
        )}
        <section className="names-file">
          <p><b>名前ファイル</b>いまの名前とランクをファイルに残して、別の端末で読んだり、あとで戻したりできます。</p>
          <button type="button" onClick={writeFile}>ファイルに書き出す</button>
          <button type="button" onClick={() => fileRef.current?.click()}>ファイルから読む</button>
          <input ref={fileRef} type="file" accept=".json,application/json" onChange={readFile} hidden data-testid="names-file" />
        </section>
        <p className="names-foot">いまあるセーブは、始めたときの名前とランクのまま続きます。{sectionId === 'corporate' && '社会人だけは、都市・地区・種別・強さの変更と、チームの追加・削除が、いまあるセーブでこれから組む大会にも出ます。'}</p>
      </div>
    </SelectShell>
  );
};

export default TeamNamesScreen;
