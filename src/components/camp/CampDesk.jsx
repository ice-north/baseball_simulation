// キャンプ（一人用）の机: 選んだ選手の能力と、練習の札。札には「何が伸びるか」「本人がどう受け止めるか」を先に出す。
import { useState } from 'react';
import { TRAINING_MENUS, SUB_TRAINING_MENUS } from '../../season/yearProgressionSystem.js';
import { DIRECTIONS, PHASES, playerWish } from '../../season/trainingPolicy.js';
import { subMenuFitsPlayer } from '../../season/campTraining.js';
import { pitchTargets, subTargets } from '../../season/campTargets.js';
import { POSITION_NAMES, normalizeAbility } from '../../utils/constants.js';
import { AbilityValue } from '../AbilityValue.jsx';
import { ABILITIES, DESK_KEYS, trainsMain, trainsSub, trainsText } from './campAbilities.js';
import { handsOf } from './CampCards.jsx';

const BUILD = { large: '大柄', small: '小柄' };
const MAIN = Object.entries(TRAINING_MENUS);

function Targets({ title, value, options, onPick }) {
  return (
    <div className="desk-targets" role="group" aria-label={title}>
      <p>{title}</p>
      {options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onPick(o.value)}>{o.label}</button>)}
    </div>
  );
}

export default function CampDesk({ player, group, main, sub, moodOf, slot, setSlot, open, onClose, place, onMove, setMain, setSub, targets, newPitches, renderArsenal, renderLast, renderGrowth, renderDispatch }) {
  const pitcher = player.position === 'pitcher';
  // 投手に打撃の練習をさせるときは「打撃・守備」へ切り替える（能力も練習も替わる）
  const [side, setSide] = useState(group === 'pitcher' ? 'pitch' : 'bat');
  const wish = playerWish(player), mood = moodOf(player, main);
  const up = new Set([...trainsMain(TRAINING_MENUS[main]), ...trainsSub(sub)]);
  const fits = (m) => m.category === 'fielding' || (m.category === 'pitching') === (side === 'pitch');
  const mains = MAIN.filter(([k, m]) => fits(m) && (k !== 'newpitch' || pitcher));
  const subs = Object.entries(SUB_TRAINING_MENUS).filter(([k]) => k === sub || subMenuFitsPlayer(k, player)
    || (k === 'clead_study' && (player.positionFitness?.catcher ?? 0) >= 50));
  const plate = (key, menu, on, pick, gains, feel) => (
    <li key={key}>
      <button type="button" aria-pressed={on} title={menu.description} onClick={() => pick(key)}>
        <b>{menu.name}</b>{feel && <em className={`is-${feel.tone}`}>{feel.label}</em>}
        <small>{gains || menu.description}</small>
      </button>
    </li>
  );
  const mainPlate = ([key, menu]) => plate(key, menu, key === main, setMain, trainsText(trainsMain(menu)), moodOf(player, key));
  const pitches = main === 'newpitch' ? pitchTargets(player, newPitches(player)) : [];
  const sel = subTargets(player, sub);
  return (
    <aside className={`camp-desk${open ? ' is-open' : ''}`} data-testid="camp-desk" aria-label={`${player.name}の練習`}>
      <header>
        <button type="button" aria-label="前の選手" onClick={() => onMove(-1)}>◀</button>
        <div><small>{POSITION_NAMES[player.position]} {player.age || 20}歳 {BUILD[player.physical?.build] || '中肉'} {handsOf(player)}</small><h3>{player.name}</h3></div>
        <span>{place}</span>
        <button type="button" aria-label="次の選手" onClick={() => onMove(1)}>▶</button>
        <button type="button" className="desk-close" aria-label="閉じる" onClick={onClose}>✕</button>
      </header>
      <div className="desk-wish">
        <p>本人の希望 <b>{DIRECTIONS[wish.direction].name} × {PHASES[wish.phase].name}</b></p>
        <em key={mood.label} className={`camp-mood is-${mood.tone}`}>{mood.label}</em>
      </div>
      <dl className="desk-nums">
        {DESK_KEYS[side].filter((k) => k !== 'clead' || player.position === 'catcher').map((k) => {
          const a = ABILITIES[k], v = a.get(player) ?? 50;
          return (
            <div key={k} className={up.has(k) ? 'is-up' : undefined}>
              <dt>{a.label}</dt><dd><AbilityValue value={v} isVel={a.vel} isSta={a.sta} /></dd>
              <i style={{ '--to': `${Math.max(3, Math.min(100, normalizeAbility(v, a.vel, a.sta)))}%` }} />
            </div>
          );
        })}
      </dl>
      <p className="desk-line"><span>成長 {renderGrowth(player)}</span><span>プロ意識 <b>{player.personality?.discipline ?? 50}</b></span><span>精神 <b>{player.personality?.mental ?? 50}</b></span></p>
      {side === 'pitch' && <p className="desk-line">変化球 {renderArsenal(player)}</p>}
      <p className="desk-line">前年 {renderLast(player)}</p>
      <div className="desk-slots" role="group" aria-label="決める練習">
        <button type="button" aria-pressed={slot === 'main'} onClick={() => setSlot('main')}><small>メイン</small>{TRAINING_MENUS[main].name}</button>
        <button type="button" aria-pressed={slot === 'sub'} onClick={() => setSlot('sub')}><small>サブ</small>{SUB_TRAINING_MENUS[sub].name}</button>
      </div>
      {slot === 'main' ? (
        <div className="menu-pick" key="main">
          <ul>{mains.filter(([, m]) => !m.intensive).map(mainPlate)}</ul>
          {pitches.length > 0 && <Targets title="覚える球種" value={targets.newPitch.of(player) || pitches[0].value} options={pitches} onPick={(v) => targets.newPitch.set(player, v)} />}
          <p>集中コース <small>1つを大きく伸ばし、伸びた分の4割をほかから引く</small></p>
          <ul>{mains.filter(([, m]) => m.intensive).map(mainPlate)}</ul>
        </div>
      ) : (
        <div className="menu-pick" key="sub">
          {sel && <Targets title={sel.title} value={targets[sel.store].of(player) || ''} options={sel.options} onPick={(v) => targets[sel.store].set(player, v)} />}
          <ul>{subs.map(([key, menu]) => plate(key, menu, key === sub, setSub))}</ul>
        </div>
      )}
      <footer>
        {(pitcher || player.isTwoWay || group === 'pitcher') && <button type="button" onClick={() => setSide(side === 'pitch' ? 'bat' : 'pitch')}>{side === 'pitch' ? '打撃・守備の練習を見る' : '投球の練習を見る'}</button>}
        {renderDispatch?.(player)}
      </footer>
    </aside>
  );
}
