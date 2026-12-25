// キャンプ（一人用）の選手の一覧。1人1行で、いまの練習で伸びる能力に色が付く。押すと右の机（`CampDesk.jsx`）で練習を選ぶ。
import { useState } from 'react';
import { TRAINING_MENUS, SUB_TRAINING_MENUS } from '../../season/yearProgressionSystem.js';
import { DIRECTIONS, PHASES, playerWish } from '../../season/trainingPolicy.js';
import { POSITION_NAMES } from '../../utils/constants.js';
import { AbilityValue } from '../AbilityValue.jsx';
import { useEscapeToClose } from '../useEscapeToClose.js';
import CampDesk from './CampDesk.jsx';
import { ABILITIES, ROW_KEYS, trainsMain, trainsSub } from './campAbilities.js';
import './campCards.css';

const SHEET = 1000; // この幅までは、机が画面の下から出る（campCards.css と同じ数）
const HANDS = { left: '左', switch: '両' };
export const handsOf = (p) => `${HANDS[p.physical?.throws] || '右'}投${HANDS[p.batting?.bats] || '右'}打`;

export default function CampCards({ players, group, mainOf, subOf, moodOf, sortKey, sortAsc, toggleSort, setMain, setSub, ...desk }) {
  const [picked, setPicked] = useState(null);   // 机に出している選手。まだ押していなければ先頭
  const [slot, setSlot] = useState('main');
  const [open, setOpen] = useState(false);      // 狭い幅では、押したときだけ机が下から出る
  const at = Math.max(0, players.findIndex((p) => p.id === picked));
  const now = players[at];
  const keys = ROW_KEYS[group];
  const choose = (p, which) => { setPicked(p.id); if (which) setSlot(which); setOpen(window.innerWidth <= SHEET); };
  useEscapeToClose(() => setOpen(false), open);
  if (!now) return <p className="camp-empty">この守備位置に、練習できる選手はいません</p>;
  const sortHead = (k, label) => (
    <button key={k} type="button" className={sortKey === k ? 'is-sorted' : undefined} onClick={() => toggleSort(k)}>{label}{sortKey === k ? (sortAsc ? '↑' : '↓') : ''}</button>
  );
  return (
    <div className="camp-floor">
      <div className="camp-list" data-testid="camp-list">
        <header>
          {sortHead('position', '選手')}
          <div>{keys.map((k) => (k === 'spinRate' ? <span key={k}>{ABILITIES[k].label}</span> : sortHead(k, ABILITIES[k].label)))}</div>
          <span>意欲</span><span>メイン練習</span><span>サブ練習</span>
        </header>
        <ul>
          {players.map((p) => {
            const main = mainOf(p), sub = subOf(p), mood = moodOf(p, main), w = playerWish(p);
            const up = new Set([...trainsMain(TRAINING_MENUS[main]), ...trainsSub(sub)]);
            return (
              <li key={p.id} data-flip={p.id} className={`is-${mood.tone}${p.id === now.id ? ' is-on' : ''}`}>
                <button type="button" className="camp-who" aria-pressed={p.id === now.id} onClick={() => choose(p)}>
                  <i>{POSITION_NAMES[p.position]}</i><b>{p.name}</b><small>{p.age || 20}歳 {handsOf(p)}</small>
                </button>
                <div className="camp-nums">
                  {keys.map((k) => {
                    const a = ABILITIES[k];
                    return <span key={k} title={a.label} className={up.has(k) ? 'is-up' : undefined}><AbilityValue value={a.get(p) || 0} isVel={a.vel} isSta={a.sta} /></span>;
                  })}
                </div>
                <em className={`camp-mood is-${mood.tone}`} title={`本人の希望: ${DIRECTIONS[w.direction].name} × ${PHASES[w.phase].name}`}>{mood.label}</em>
                <button type="button" data-pick="main" className="camp-set" aria-label={`${p.name}のメイン練習 ${TRAINING_MENUS[main].name}`} onClick={() => choose(p, 'main')}><span key={main}>{TRAINING_MENUS[main].name}</span></button>
                <button type="button" data-pick="sub" className="camp-set is-sub" aria-label={`${p.name}のサブ練習 ${SUB_TRAINING_MENUS[sub].name}`} onClick={() => choose(p, 'sub')}><span key={sub}>{SUB_TRAINING_MENUS[sub].name}</span></button>
              </li>
            );
          })}
        </ul>
      </div>
      <CampDesk key={now.id} player={now} group={group} main={mainOf(now)} sub={subOf(now)} moodOf={moodOf} slot={slot} setSlot={setSlot}
        open={open} onClose={() => setOpen(false)} place={`${at + 1}/${players.length}`}
        onMove={(d) => setPicked(players[(at + d + players.length) % players.length].id)} setMain={(k) => setMain(now, k)} setSub={(k) => setSub(now, k)} {...desk} />
    </div>
  );
}

/** 組の意欲の内訳（人数の帯） */
export function MoodMeter({ players, mainOf, moodOf }) {
  const n = { good: 0, mid: 0, bad: 0 };
  players.forEach((p) => { n[moodOf(p, mainOf(p)).tone] += 1; });
  return (
    <div className="camp-meter" role="img" aria-label={`意欲的${n.good}人、納得${n.mid}人、身が入らない${n.bad}人`}>
      {[['good', '意欲的'], ['mid', '納得'], ['bad', '身が入らない']].map(([k, label]) => n[k] > 0 && <span key={k} className={`is-${k}`} style={{ flexGrow: n[k] }}>{label} <b>{n[k]}</b></span>)}
    </div>
  );
}
