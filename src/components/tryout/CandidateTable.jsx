// トライアウト（一人用）の候補の一覧。1人1行で、総合・能力・伸びしろ・「うちで何番手か」までを1目で比べる。
import { POSITION_NAMES, getMentalGrade, getRankColor } from '../../utils/constants.js';
import { affiliationOf, overallOf, promiseOf, sourceOf, standingOf, talentOf } from '../../season/tryoutEval.js';
import { Grade, OverallPlate, TRYOUT_ABILITIES, abilityKeysOf } from './abilities.jsx';

const BATS = { left: '左打', switch: '両打' };
export const handsOf = (p) => `${p.physical?.throws === 'left' ? '左投' : '右投'}${BATS[p.batting?.bats] || '右打'}`;

export function ScoutTags({ comment }) {
  return [promiseOf(comment), talentOf(comment)].map((t) => t && <i key={t.label} className={`scout-tag is-${t.key}`}>{t.label}</i>);
}
export function SourceTag({ player }) {
  const s = sourceOf(player);
  return s && <i className={`source-tag is-${s.key}`} title={s.title}>{s.label}</i>;
}

export default function CandidateTable({ candidates, group, squad, pendingId, lookId, canPick, onRow, onDetail, sortKey, sortDir, onSort }) {
  // 全選手は投手と野手が混ざるので、能力の名前は行の中にも出し、見出しは列ごとに野手と投手の2段にする
  const mixed = group === 'all';
  const keys = abilityKeysOf(group);
  const label = (key, text) => `${text}${sortKey === key ? (sortDir === 'desc' ? ' ▼' : ' ▲') : ''}`;
  const sortButton = (key, text) => <button key={key} type="button" aria-pressed={sortKey === key} onClick={() => onSort(key)}>{label(key, text)}</button>;
  const head = (key, text, className) => (
    <th key={key || text} className={`${className || ''}${key && sortKey === key ? ' is-sorted' : ''}`} aria-sort={key && sortKey === key ? (sortDir === 'desc' ? 'descending' : 'ascending') : undefined}>
      {key ? <button type="button" onClick={() => onSort(key)}>{label(key, text)}</button> : text}
    </th>
  );
  return (
    <table className="cand-table">
      <thead>
        <tr>
          {head('overall', '総合')}
          <th className={`cand-who-head${['position', 'age', 'name'].includes(sortKey) ? ' is-sorted' : ''}`}>
            {[['name', '名前'], ['position', '守備'], ['age', '年齢']].map(([k, text]) => sortButton(k, text))}
          </th>
          {mixed ? abilityKeysOf('all').map((k, i) => {
            const pair = [k, abilityKeysOf('pitcher')[i]];
            return <th key={k} className={`cand-pair${pair.includes(sortKey) ? ' is-sorted' : ''}`}>{pair.map((one) => sortButton(one, TRYOUT_ABILITIES[one].label))}</th>;
          }) : keys.map((k) => head(k, TRYOUT_ABILITIES[k].label))}
          {head('mental', '精神')}
          {head(null, 'スカウトの評価', 'cand-say')}
          {head('rank', 'うちで', 'cand-rank')}
        </tr>
      </thead>
      <tbody>
        {candidates.map((p) => {
          const own = standingOf(p, squad), mental = getMentalGrade(p);
          return (
            <tr key={p.id} data-flip={p.id} onClick={(e) => onRow(p, e.currentTarget)}
              className={`${canPick ? 'cursor-pointer' : 'is-waiting'}${pendingId === p.id ? ' is-picked' : lookId === p.id ? ' is-look' : ''}`}>
              <td><OverallPlate value={overallOf(p)} /></td>
              <td className="cand-who">
                <div>
                  <span className="cand-pos">{POSITION_NAMES[p.position] || p.position}</span>
                  <p><b>{p.name}</b><SourceTag player={p} /></p>
                  <small>{p.age}歳 {handsOf(p)}<span title={affiliationOf(p)}>{affiliationOf(p)}</span></small>
                  <button type="button" title="詳細を表示" aria-label={`${p.name}の詳細`} onClick={(e) => { e.stopPropagation(); onDetail(p); }}>ⓘ</button>
                </div>
              </td>
              {abilityKeysOf(mixed ? p.position : group).map((k) => (
                <td key={k} className="cand-num">{mixed && <small>{TRYOUT_ABILITIES[k].label}</small>}<Grade ability={TRYOUT_ABILITIES[k]} player={p} /></td>
              ))}
              <td className="cand-num" title="プロ意識・度胸をまとめた大雑把な評価。成長を最も左右するが、正確には見抜けない"><b className={`grade ${getRankColor(mental)}`}>{mental}</b></td>
              <td className="cand-say"><div data-testid="tryout-scout-comment"><ScoutTags comment={p.scoutComment} /><span>{p.scoutComment?.text}</span></div></td>
              <td className="cand-rank">{own.of > 1 ? <><b>{own.rank}</b>番手</> : '初の1人'}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
