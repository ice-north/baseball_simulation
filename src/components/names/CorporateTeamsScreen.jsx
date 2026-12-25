import React, { useState } from 'react';
import SelectShell from '../select/SelectShell.jsx';
import TeamCrest from './TeamCrest.jsx';
import { ask, tell } from '../shell/ask.js';
import { teamTone } from '../../season/teamTone.js';
import { REGIONS, CORPORATE_TEAMS, setTeamOverride, resetTeamOverrides, getAllMasterTeamsEffective, findTeamNameClash, addCustomTeam, updateCustomTeam, deleteTeam, restoreTeam, getDeletedTeams } from '../../corporate/corporateTeamsData.js';
import './teamNames.css';

// タイトルの「社会人チーム設定」: 社会人チームの名前・都市・地区・種別・強さを変える、足す、消す（全セーブ共通）。
// 骨組みは「チーム名」「ロゴ」の画面と同じ（`.names`）で、この画面だけの形は teamNames.css の「社会人チーム設定」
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
function TeamForm({ first, yes, onSave, onCancel, children }) {
  const [form, setForm] = useState(first);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const text = (key) => ({ type: 'text', value: form[key], onChange: (e) => set(key)(e.target.value) });
  return (
    <form className="corp-form" onSubmit={(e) => { e.preventDefault(); onSave({ ...form, name: form.name.trim(), city: form.city.trim() }); }}
      onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); }}>
      <label className="corp-field is-name"><small>チーム名</small><input {...text('name')} placeholder="例: 札幌ベアーズ" autoFocus /></label>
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

const CorporateTeamsScreen = ({ onBack }) => {
  const [part, setPart] = useState(REGIONS[0].id);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null); // 直しているチームの id。足しているときは 'new'
  const [, redraw] = useState(0);

  const all = getAllMasterTeamsEffective();
  const gone = getDeletedTeams();
  const word = query.trim();
  // 最後の1つを戻したら、消したチームの欄ごと無くなる
  const place = part === DELETED && gone.length === 0 ? REGIONS[0].id : part;
  const showGone = !word && place === DELETED;
  const teams = word ? all.filter((t) => [t.name, t.city, t.originalName].some((s) => s?.includes(word))) : all.filter((t) => t.region === place);
  const corp = all.filter(isCorp).length;
  const changed = all.filter((t) => t.hasOverrides || t.isCustom).length;

  const done = () => { setEditing(null); redraw((n) => n + 1); };
  const go = (id) => { setQuery(''); setEditing(null); setPart(id); };

  // ⚠ 名前はチームの鍵（TEAMS_DATA のキー）になる。同じ名前にすると2球団が1つに重なり、片方の選手と成績が消える
  const isFree = (name, id = null) => {
    if (!findTeamNameClash(name, id, { masterOnly: true })) return true;
    tell(`「${name}」はほかのチームが使っています`, '別の名前にしてください。');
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
    setPart(form.region);
    done();
  };
  const save = (team, form) => {
    if (!isFilled(form) || !isFree(form.name, team.id)) return;
    if (CORPORATE_TEAMS.some((t) => t.id === team.id)) for (const [field, value] of Object.entries(form)) setTeamOverride(team.id, field, value);
    else updateCustomTeam(team.id, form);
    setPart(form.region);
    done();
  };
  const reset = (team) => {
    const first = CORPORATE_TEAMS.find((t) => t.id === team.id);
    if (!isFree(first.name, team.id)) return;
    resetTeamOverrides(team.id);
    setPart(first.region);
    done();
  };
  const remove = async (team) => {
    if (!await ask({ title: `「${team.name}」を削除しますか？`, detail: team.isCustom ? '自分で足したチームなので、元に戻せません。' : 'あとで「削除したチーム」から戻せます。', yes: '削除する', danger: true })) return;
    deleteTeam(team.id);
    done();
  };
  const restore = (team) => {
    if (!isFree(team.name, team.id)) return;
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
          <TeamForm first={{ name: t.name, city: t.city, region: t.region, type: t.type, rank: t.rank }} yes="保存" onSave={(form) => save(t, form)} onCancel={() => setEditing(null)}>
            {t.hasOverrides && !t.isCustom && <button type="button" onClick={() => reset(t)}>最初の内容に戻す</button>}
            <button type="button" className="is-danger" onClick={() => remove(t)}>削除</button>
          </TeamForm>
        </li>
      );
    }
    return (
      <li key={t.id} style={style}>
        <button type="button" className="corp-line" onClick={() => setEditing(t.id)}>
          {face(t)}<small>{t.isCustom ? '追加' : t.hasOverrides ? '変更済み' : ''}</small><u>直す</u>
        </button>
      </li>
    );
  };

  return (
    <SelectShell title="社会人チーム設定" sub="チームの編集・追加・削除。どのセーブにも共通です" onBack={onBack} backLabel="タイトル" fitHeight={false} mode="corporate">
      <div className="names">
        <section className="names-now corp-now">
          <div><small>社会人チーム</small><strong>{all.length}<small>チーム</small></strong></div>
          <div className="names-mix">
            <div aria-hidden="true"><i className="is-real" style={{ flexGrow: corp }} /><i className="is-made" style={{ flexGrow: all.length - corp }} /></div>
            <p><span className="is-real">企業<b>{corp}</b></span><span className="is-made">クラブ<b>{all.length - corp}</b></span></p>
          </div>
          <div><small>変更・追加</small><strong>{changed}<small>チーム</small></strong></div>
        </section>

        <div className="names-tabs">
          <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setEditing(null); }} placeholder="チーム名・都市で探す" aria-label="チーム名・都市で探す" />
        </div>

        <div className={`names-body${word ? ' is-single' : ''}`}>
          {!word && (
            <nav aria-label="地区の一覧">
              {REGIONS.map((r) => {
                const list = all.filter((t) => t.region === r.id);
                return (
                  <button key={r.id} type="button" className="corp-region" aria-current={r.id === place ? 'page' : undefined} onClick={() => go(r.id)}>
                    <span>{r.name}</span><b>{list.length}</b>
                    <i aria-hidden="true" style={{ '--n': list.filter((t) => t.hasOverrides || t.isCustom).length / Math.max(1, list.length) }} />
                  </button>
                );
              })}
              {gone.length > 0 && <button type="button" className="corp-region is-gone" aria-current={showGone ? 'page' : undefined} onClick={() => go(DELETED)}><span>削除したチーム</span><b>{gone.length}</b></button>}
            </nav>
          )}
          <div className="names-list" key={word ? 'search' : place}>
            <header>
              <h2>{word ? `「${word}」を含むチーム` : showGone ? '削除したチーム' : regionName(place)}</h2>
              {!word && !showGone && editing !== 'new' && <div><button type="button" className="is-main" onClick={() => setEditing('new')}>この地区にチームを追加</button></div>}
            </header>
            {editing === 'new' && <div className="corp-new"><TeamForm first={{ name: '', city: '', region: place, type: 'club', rank: 'C' }} yes="追加する" onSave={add} onCancel={() => setEditing(null)} /></div>}
            <ul className="corp-list">
              {showGone ? gone.map((t, i) => (
                <li key={t.id} style={{ '--i': Math.min(i, 14), '--c': '#8b9299', '--ct': '#0e2438' }}><div className="corp-line">{face(t)}<button type="button" onClick={() => restore(t)}>戻す</button></div></li>
              )) : teams.map(row)}
              {!showGone && teams.length === 0 && <li className="is-none">見つかりませんでした</li>}
            </ul>
          </div>
        </div>
        <p className="names-foot">遊んでいる途中のセーブでも、これから組む大会の顔ぶれが変わります。</p>
      </div>
    </SelectShell>
  );
};

export default CorporateTeamsScreen;
