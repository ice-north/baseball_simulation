// 球団史の「球団の歩み」タブ。入口は `src/components/HallOfFameScreen.jsx`。
import { Blank, TeamPlate } from '../motion/BookStage.jsx';
import { Tally } from '../motion/YearBoard.jsx';
import { toneVars, teamTone } from '../../season/teamTone.js';
import { Place } from './Place.jsx';

const Mvp = ({ who, line }) => (who ? <><b>{who.name}</b><div className="text-xs text-gray-300">{line(who)}</div></> : '-');
const batLine = (m) => `${m.avg} ${m.hr}本 ${m.rbi}打点${m.hits != null ? ` ${m.hits}安打` : ''}`;
const pitLine = (m) => `${m.wins}勝${m.losses}敗 ${m.saves > 0 ? `${m.saves}S ` : ''}防${m.era}${m.strikeouts != null ? ` ${m.strikeouts}奪三振` : ''}`;

// 年度別（1球団）と順位表（1年）は同じ列。先頭の列だけ替える
const ResultTable = ({ rows, first, firstLabel }) => (
  <div className="book-scroll">
    <table className="w-full text-sm whitespace-nowrap">
      <thead>
        <tr>
          <th className="py-2 px-3 text-center w-14">順位</th>
          <th className="py-2 px-3 text-left">{firstLabel}</th>
          <th className="py-2 px-2 text-center">勝</th>
          <th className="py-2 px-2 text-center">敗</th>
          <th className="py-2 px-2 text-center">分</th>
          <th className="py-2 px-2 text-center">勝率</th>
          <th className="py-2 px-3 text-left">打撃MVP</th>
          <th className="py-2 px-3 text-left">投手MVP</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-b border-gray-700/50">
            <td className="py-1.5 px-3 text-center"><Place n={r.rank} /></td>
            <td className="py-1.5 px-3 font-bold">{first(r)}</td>
            <td className="py-1.5 px-2 text-center font-bold">{r.wins}</td>
            <td className="py-1.5 px-2 text-center">{r.losses}</td>
            <td className="py-1.5 px-2 text-center">{r.draws || 0}</td>
            <td className="py-1.5 px-2 text-center"><span className="place-n">{(r.winRate || 0).toFixed(3)}</span></td>
            <td className="py-1.5 px-3"><Mvp who={r.mvpBatter} line={batLine} /></td>
            <td className="py-1.5 px-3"><Mvp who={r.mvpPitcher} line={pitLine} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export default function TeamHistoryTab({ expandedYear, selectedTeamForHistory, selectedTeamHistory, setExpandedYear, setSelectedTeamForHistory, teamHistory, teamNames, yearSummaries }) {
  if (teamHistory.length === 0) return <Blank title="まだチーム成績データがありません">シーズン終了後にチーム成績が記録されます</Blank>;
  const pick = (name) => { setSelectedTeamForHistory(name); setExpandedYear(null); };
  const recorded = teamNames.filter(name => teamHistory.some(h => h.standings?.some(s => s.team === name)));
  const sum = (key) => selectedTeamHistory.reduce((s, r) => s + (r[key] || 0), 0);
  return (
    <>
      <div className="bg-surface-2 p-3 book-pick">
        <span>球団</span>
        <button onClick={() => pick(null)} className={selectedTeamForHistory ? 'seg' : 'seg-on'}>全体</button>
        {/* 記録のある球団だけ。社会人は100を超えるので、多いときは選択欄にする */}
        {recorded.length > 12 ? (
          <select aria-label="球団を選ぶ" value={selectedTeamForHistory || ''} onChange={(e) => pick(e.target.value || null)}>
            <option value="">球団を選ぶ</option>
            {recorded.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        ) : recorded.map(name => (
          <button key={name} onClick={() => pick(name)} className={selectedTeamForHistory === name ? 'seg-on' : 'seg'}>{name}</button>
        ))}
      </div>

      {!selectedTeamForHistory && yearSummaries.map((entry) => {
        const isExpanded = expandedYear === entry.year;
        const champion = entry.standings?.[0];
        return (
          <section key={entry.year} className="bg-surface-2">
            <button className="year-line" aria-expanded={isExpanded} onClick={() => setExpandedYear(isExpanded ? null : entry.year)}>
              <b>{entry.year}<small>年目</small></b>
              <span>{champion && <TeamPlate name={champion.team}><small>優勝 {champion.wins}勝{champion.losses}敗{champion.draws > 0 ? `${champion.draws}分` : ''}</small></TeamPlate>}</span>
              <svg viewBox="0 0 16 10" aria-hidden="true"><path d="M1 1l7 7 7-7" fill="none" stroke="currentColor" strokeWidth="2.5" /></svg>
            </button>
            {isExpanded && entry.standings && <ResultTable rows={entry.standings} firstLabel="チーム" first={(s) => s.team} />}
          </section>
        );
      })}

      {selectedTeamForHistory && (selectedTeamHistory.length === 0
        ? <Blank title={`${selectedTeamForHistory}の成績データがありません`} />
        : (
          <div key={selectedTeamForHistory} style={toneVars(teamTone(selectedTeamForHistory))}>
            <Tally items={[
              { label: '通算勝利', value: sum('wins'), unit: '勝' },
              { label: '通算敗戦', value: sum('losses'), unit: '敗' },
              sum('draws') > 0 && { label: '引き分け', value: sum('draws'), unit: '分' },
              { label: '優勝', value: selectedTeamHistory.filter(r => r.rank === 1).length, unit: '回' },
            ]}><b className="text-lg">{selectedTeamForHistory}</b></Tally>
            <div className="bg-surface-2"><ResultTable rows={selectedTeamHistory} firstLabel="年度" first={(r) => `${r.year}年目`} /></div>
          </div>
        ))}
    </>
  );
}
