// 球団史の「入団記録」タブ。入口は `src/components/HallOfFameScreen.jsx`。
import { Blank } from '../motion/BookStage.jsx';
import { teamTone } from '../../season/teamTone.js';

export default function RosterTab({ draftHistoryByYear, draftHistoryYear, draftYears, getPositionName, isCorporate, setDraftHistoryYear }) {
  if (draftYears.length === 0) return <Blank title="まだ入団記録がありません">トライアウトで指名した選手の記録がここに表示されます</Blank>;
  // 選ぶまでは、いちばん新しい年を出す（1年ぶんしか無いのに「選択してください」だけが出ていた）
  const shownYear = draftHistoryYear ?? draftYears.reduce((a, b) => Math.max(a, Number(b)), 0);
  const yearRecords = draftHistoryByYear[shownYear] || [];
  const teamMap = {};
  yearRecords.forEach(r => { (teamMap[r.teamName] ||= []).push(r); });
  Object.values(teamMap).forEach(list => list.sort((a, b) => a.draftRound - b.draftRound));
  const teamNames = Object.keys(teamMap).sort();
  return (
    <>
      <div className="bg-surface-2 p-3 flex items-center gap-x-6 gap-y-2 flex-wrap">
        <div className="book-pick">
          {draftYears.map(year => (
            <button key={year} onClick={() => setDraftHistoryYear(year)} className={String(shownYear) === String(year) ? 'seg-on' : 'seg'}>{year}年目</button>
          ))}
        </div>
        <p className="font-bold">{shownYear}年目の入団 <span className="year-tag">{yearRecords.length}</span>名（{teamNames.length}チーム）</p>
      </div>
      <div className="picks" key={shownYear}>
        {teamNames.map((tn, ti) => {
          const tone = teamTone(tn);
          return (
            <section key={tn} style={{ '--i': ti, '--c': tone.solid, '--ct': tone.on }}>
              <header><span>{tn}</span><b>{teamMap[tn].length}</b></header>
              <ul>
                {teamMap[tn].map((p, pi) => (
                  <li key={pi}>
                    <span>{p.draftRound}</span><b>{p.name}</b><span>{getPositionName(p.position)}</span><span>{p.draftAge}歳</span>
                    <span title={isCorporate ? p.source : undefined}>{isCorporate ? p.source : ''}</span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
