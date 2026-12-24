// 就任の案内。チームを選んだ後、最初のトライアウト・キャンプ（クラブは開幕）の前に1回だけ入る。
// 「何になったか・まず何をするか」を1行ずつ言い、いま居る選手を守備位置ごとに見せる。押すと選手の画面が開く。
// 一言は `src/season/briefing.js`。
import { useMemo, useState } from 'react';
import SelectShell from './SelectShell.jsx';
import DecideBar from './DecideBar.jsx';
import PlayerDetailModal from '../PlayerDetailModal.jsx';
import { TEAMS_DATA } from '../../teams-data.js';
import { teamTone, toneVars } from '../../season/teamTone.js';
import { POSITION_NAMES } from '../../utils/constants.js';
import { briefingOf } from '../../season/briefing.js';

const figures = (p) => (p.position === 'pitcher'
  ? [['球速', p.pitching?.velocity], ['制球', p.pitching?.control]]
  : [['ミート', p.batting?.meet], ['パワー', p.batting?.power]]);

/** `mode`: 球界（色が決まる）、`next`: 次に始まること（tryout / camp / season）、`drafted`: トライアウトを終えた後か */
export default function Briefing({ teamName, mode, next, drafted = false, onNext }) {
  const [open, setOpen] = useState(null);
  const players = TEAMS_DATA[teamName]?.players;
  const { title, sub, button, groups, stars, count } = useMemo(() => briefingOf({ teamName, players, next, drafted }), [teamName, players, next, drafted]);
  return (
    <>
      <SelectShell mode={mode} title={title} sub={sub} fitHeight={false} decide={<DecideBar id={teamName} name={teamName} note={count ? `所属選手 ${count}人` : null} label={button} onDecide={onNext} />}>
        <div className="briefing" data-testid="briefing" style={toneVars(teamTone(teamName))}>
          {count === 0 && <p className="briefing-empty">まだ選手がいません。ほかの球団と順番に、1人ずつ指名して集めます。</p>}
          {count > 0 && <p className="briefing-note"><em>投</em>この色の印は、チームで力の高い3人です。選手を押すと、くわしい能力が見られます。</p>}
          {count > 0 && groups.map((g) => (
            <section key={g.key}>
              <h2>{g.label}<b>{g.players.length}</b>人</h2>
              <ul>
                {g.players.map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => setOpen(p)} className={stars.has(p.id) ? 'is-star' : undefined} title={stars.has(p.id) ? 'チームで力の高い3人' : undefined}>
                      <i>{POSITION_NAMES[p.position]}</i>
                      <strong>{p.name}</strong>
                      <small>{p.universityYear ? `${p.universityYear}年` : `${p.age}歳`}</small>
                      {figures(p).map(([k, v]) => <span key={k}>{k}<b>{Math.round(v ?? 0)}</b></span>)}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </SelectShell>
      {open && <PlayerDetailModal player={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** 案内を1枚はさんでから、次の画面を出す。画面ごとに `key` を付ける（付けないと、続く案内が済んだことになる） */
export function BriefingFirst({ children, skip = false, ...brief }) {
  const [read, setRead] = useState(skip); // 始めの1回だけ見る（途中で変わっても、下の画面を作り直さない）
  return read ? children : <Briefing {...brief} onNext={() => { setRead(true); window.scrollTo(0, 0); }} />;
}
