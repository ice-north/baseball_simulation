import React, { useState } from 'react';
import TeamCrest from './TeamCrest.jsx';
import { ask, tell } from '../shell/ask.js';
import { teamTone } from '../../season/teamTone.js';
import { shippedNames } from '../../names/nameBook.js';
import { corporateTeamsWith, isNameTaken, saveCorporateTeam } from '../../names/nameEdit.js';
import { REGIONS, CORPORATE_TEAMS, getAllMasterTeamsEffective, addCustomTeam, updateCustomTeam, findTeamNameClash, deleteTeam, restoreTeam, getDeletedTeams } from '../../corporate/corporateTeamsData.js';
import originalFile from '../../names/original-names.json';

// エディットの「チーム名」の「社会人」（TeamNamesScreen.jsx の中）: 名前・都市・地区・種別・強さを変える、足す、消す。
// 前は「社会人チーム設定」という別の画面で、名前と強さをどちらでも変えられた（2026-12-29 に1つにした）。
// 名前はほかの球界と同じ帳面へ、ほかの項目は番号ごとの上書きへ書く（`saveCorporateTeam`）。見た目は teamNames.css の「社会人のチーム」
const TYPES = [['corporate', '企業'], ['club', 'クラブ']];
const RANKS = ['S', 'A', 'B', 'C', 'D'];
const DELETED = 'deleted';
const regionName = (id) => REGIONS.find((r) => r.id === id)?.name || '';
const isCorp = (t) => t.type === 'corporate';

const Choice = ({ label, items, value, onPick }) => (
  <div className="corp-field">
    <small>{label}</small>
    <div role="group" aria-label={label}>
      {items.map(([id, text]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onPick(id)}>{text}</button>)}
    </div>
  </div>
);

/** 1チームの欄。足すときと直すときで同じもの */
function TeamForm({ first, names = [], yes, onSave, onCancel, children }) {
  const [form, setForm] = useState(first);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const text = (key) => ({ type: 'text', value: form[key], onChange: (e) => set(key)(e.target.value) });
  return (
    <form className="corp-form" onSubmit={(e) => { e.preventDefault(); onSave({ ...form, name: form.name.trim(), city: form.city.trim() }); }}
      onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); }}>
      <label className="corp-field is-name"><small>チーム名</small><input {...text('name')} placeholder="例: 札幌ベアーズ" autoFocus /></label>
      {names.length > 1 && <div className="corp-names" role="group" aria-label="実名とオリジナル名">{names.map((n) => <button key={n} type="button" aria-pressed={form.name === n} onClick={() => set('name')(n)}>{n}</button>)}</div>}
      <label className="corp-field"><small>都市</small><input {...text('city')} placeholder="例: 札幌" /></label>
      <label className="corp-field"><small>地区</small>
        <select aria-label="地区" value={form.region} onChange={(e) => set('region')(e.target.value)}>{REGIONS.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
      </label>
      <Choice label="種別" items={TYPES} value={form.type} onPick={set('type')} />
      <Choice label="強さ" items={RANKS.map((r) => [r, r])} value={form.rank} onPick={set('rank')} />
      <div className="corp-acts"><button type="submit" className="is-main">{yes}</button><button type="button" onClick={onCancel}>やめる</button>{children}</div>
    </form>
  );
}

/** `place` は開いている地区（または「削除したチーム」）、`word` は探す字（あれば一覧だけを出す）、`tools` は見出しの右に足すボタン */
const CorporateTeams = ({ place: wanted, onPlace, word = '', onChange, tools }) => {
  const [editing, setEditing] = useState(null); // 直しているチームの id。足しているときは 'new'

  const all = getAllMasterTeamsEffective();
  const gone = getDeletedTeams();
  // 最後の1つを戻したら、消したチームの欄ごと無くなる
  const place = (wanted === DELETED && gone.length) || REGIONS.some((r) => r.id === wanted) ? wanted : REGIONS[0].id;
  const showGone = !word && place === DELETED;
  const teams = word ? corporateTeamsWith(word) : all.filter((t) => t.region === place);
  const isChanged = (t) => t.hasOverrides || (!t.isCustom && t.name !== shippedNames()[`corp.${t.id}`]);

  const done = () => { setEditing(null); onChange(); };
  const go = (id) => { setEditing(null); onPlace(id); };

  // ⚠ 名前はチームの鍵（TEAMS_DATA のキー）になる。同じ名前にすると2球団が1つに重なり、片方の選手と成績が消える
  const isFree = (name) => {
    if (!isNameTaken(name)) return true;
    tell(`「${name}」はほかで使っている名前です`, '別の名前にしてください。');
    return false;
  };
  const isFilled = (form) => {
    if (form.name && form.city) return true;
    tell('チーム名と都市を入力してください');
    return false;
  };

  const add = (form) => {
    if (!isFilled(form) || !isFree(form.name)) return;
    addCustomTeam(form);
    onPlace(form.region);
    done();
  };
  const write = (team, form) => {
    if (team.isCustom) {
      if (form.name !== team.name && !isFree(form.name)) return;
      updateCustomTeam(team.id, form);
    } else {
      const result = saveCorporateTeam(team.id, form);
      if (!result.ok) { tell('変えられませんでした', result.error); return; }
    }
    if (!word) onPlace(form.region);
    done();
  };
  const save = (team, form) => { if (isFilled(form)) write(team, form); };
  const reset = (team) => {
    const { city, region, type, rank } = CORPORATE_TEAMS.find((t) => t.id === team.id);
    write(team, { name: shippedNames()[`corp.${team.id}`], city, region, type, rank });
  };
  const remove = async (team) => {
    if (!await ask({ title: `「${team.name}」を削除しますか？`, detail: team.isCustom ? '自分で足したチームなので、元に戻せません。' : 'あとで「削除したチーム」から戻せます。', yes: '削除する', danger: true })) return;
    deleteTeam(team.id);
    done();
  };
  const restore = (team) => {
    if (findTeamNameClash(team.name, team.id, { masterOnly: true })) { tell(`「${team.name}」はほかのチームが使っています`, 'そのチームの名前を変えると、戻せます。'); return; }
    restoreTeam(team.id);
    done();
  };

  const face = (t) => (
    <>
      <b className="corp-rank">{t.rank}</b>
      <i aria-hidden="true"><TeamCrest name={t.name} size={30}>{t.name.trim()[0]}</TeamCrest></i>
      <strong>{t.name}</strong>
      <span>{t.city}{word && `（${regionName(t.region)}）`}</span>
      <em className={isCorp(t) ? 'is-corp' : undefined}>{isCorp(t) ? '企業' : 'クラブ'}</em>
    </>
  );
  const row = (t, i) => {
    const tone = teamTone(t.name);
    const style = { '--i': Math.min(i, 14), '--c': tone.solid, '--ct': tone.on };
    if (editing === t.id) {
      return (
        <li key={t.id} style={style} className="is-open">
          <TeamForm first={{ name: t.name, city: t.city, region: t.region, type: t.type, rank: t.rank }} names={t.isCustom ? [] : [...new Set([shippedNames()[`corp.${t.id}`], originalFile.names[`corp.${t.id}`]])]} yes="保存" onSave={(form) => save(t, form)} onCancel={() => setEditing(null)}>
            {isChanged(t) && !t.isCustom && <button type="button" onClick={() => reset(t)}>最初の内容に戻す</button>}
            <button type="button" className="is-danger" onClick={() => remove(t)}>削除</button>
          </TeamForm>
        </li>
      );
    }
    return (
      <li key={t.id} style={style}>
        <button type="button" className="corp-line" onClick={() => setEditing(t.id)}>
          {face(t)}<small>{t.isCustom ? '追加' : isChanged(t) ? '変更済み' : ''}</small><u>直す</u>
        </button>
      </li>
    );
  };

  if (word) return <ul className="corp-list">{teams.map(row)}</ul>;
  return (
    <div className="names-body">
      <nav aria-label="地区の一覧">
        {REGIONS.map((r) => {
          const list = all.filter((t) => t.region === r.id);
          return (
            <button key={r.id} type="button" className="corp-region" aria-current={r.id === place ? 'page' : undefined} onClick={() => go(r.id)}>
              <span>{r.name}</span><b>{list.length}</b>
              <i aria-hidden="true" style={{ '--n': list.filter((t) => isChanged(t) || t.isCustom).length / Math.max(1, list.length) }} />
            </button>
          );
        })}
        {gone.length > 0 && <button type="button" className="corp-region is-gone" aria-current={showGone ? 'page' : undefined} onClick={() => go(DELETED)}><span>削除したチーム</span><b>{gone.length}</b></button>}
      </nav>
      <div className="names-list" key={place}>
        <header>
          <h2>{showGone ? '削除したチーム' : regionName(place)}</h2>
          {!showGone && <div>{tools}{editing !== 'new' && <button type="button" className="is-main" onClick={() => setEditing('new')}>この地区にチームを追加</button>}</div>}
        </header>
        {editing === 'new' && <div className="corp-new"><TeamForm first={{ name: '', city: '', region: place, type: 'club', rank: 'C' }} yes="追加する" onSave={add} onCancel={() => setEditing(null)} /></div>}
        <ul className="corp-list">
          {showGone ? gone.map((t, i) => (
            <li key={t.id} style={{ '--i': Math.min(i, 14), '--c': '#8b9299', '--ct': '#0e2438' }}><div className="corp-line">{face(t)}<button type="button" onClick={() => restore(t)}>戻す</button></div></li>
          )) : teams.map(row)}
          {!showGone && teams.length === 0 && <li className="is-none">この地区にチームはありません</li>}
        </ul>
      </div>
    </div>
  );
};

export default CorporateTeams;
