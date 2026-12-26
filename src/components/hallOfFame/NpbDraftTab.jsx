import ClubFlag from '../names/ClubFlag.jsx';
// 球団史の「NPBドラフト」タブ（年度ごとの12球団の指名表）。入口は `src/components/HallOfFameScreen.jsx`。
import { sourceKey, SOURCE_LABELS, NPB_TEAMS_GRID, ROUND_ORDER } from './hallOfFameData.js';
import { exportDraftedPlayers } from '../../game/saveSystem.js';
import { Blank } from '../motion/BookStage.jsx';

const HAND = { left: '左', switch: '両' };
const hands = (p) => `${HAND[p.throws] || '右'}${HAND[p.bats] || '右'}`;
const roundOrder = (r) => { const i = ROUND_ORDER.indexOf(r); return i < 0 ? ROUND_ORDER.length : i; };
const SOURCES = [['highschool', '高校'], ['university', '大学'], ['corporate', '社会人'], ['independent', '独立']];

const roundLabel = (rd) => {
  if (!rd.includes('育成')) return rd.replace('ドラフト', '');
  const num = rd.match(/(\d+)/);
  return num ? `育${num[1]}` : '育成';
};

const mainStat = (player) => {
  const { batting = {}, pitching = {} } = player.careerStats || {};
  if (player.position === 'pitcher') return `${pitching.wins || 0}勝 ${pitching.saves || 0}S ${pitching.strikeouts || 0}奪三振`;
  const ab = batting.atBats || 0;
  return `${ab > 0 ? (batting.hits / ab).toFixed(3) : '.000'} ${batting.homeruns || 0}本 ${batting.hits || 0}安打`;
};

export default function NpbDraftTab({ getPositionName, npbDraftGridData, npbDraftYear, npbDraftYears, openModal, setNpbDraftYear }) {
  if (npbDraftYears.length === 0) return <Blank title="まだプロ野球ドラフト記録がありません">10月のプロ野球ドラフト会議で指名された選手がここに記録されます</Blank>;
  const data = npbDraftGridData;
  const count = (k) => data.yearPlayers.filter(p => sourceKey(p.source) === k).length;
  return (
    <>
      <div className="bg-surface-2 p-3 flex items-center gap-x-6 gap-y-2 flex-wrap">
        <div className="book-pick">
          {npbDraftYears.map(year => (
            <button key={year} onClick={() => setNpbDraftYear(year)} className={npbDraftYear === year ? 'seg-on' : 'seg'}>{year}年目</button>
          ))}
        </div>
        {data && (
          <>
            <p className="font-bold">指名 <span className="year-tag">{data.total}</span>名</p>
            <p className="text-sm font-bold">{SOURCES.filter(([k]) => count(k) > 0).map(([k, label]) => `${label} ${count(k)}名`).join('　')}</p>
            <button onClick={() => exportDraftedPlayers(data.yearPlayers)} className="btn-secondary px-3 py-1.5 text-xs ml-auto">{npbDraftYear}年目のドラフトをエクスポート</button>
          </>
        )}
      </div>

      {data && (
        <>
          {/* 球団別の札 */}
          <div className="picks" key={npbDraftYear}>
            {NPB_TEAMS_GRID.map((team, ti) => {
              const picks = data.byTeam[team.name] || [];
              return (
                <section key={team.name} style={{ '--i': ti, '--c': team.color, '--ct': team.ink || '#fff' }}>
                  <header><ClubFlag team={team} /><span>{team.short}</span><b>{picks.length}</b></header>
                  {picks.length === 0 && <p className="is-blank">指名なし</p>}
                  {picks.map((entry, pi) => {
                    const rd = entry.draftRound || '';
                    return (
                      <button key={pi} type="button" onClick={() => openModal(entry)} className={rd === 'ドラフト1位' ? 'is-first' : rd.includes('育成') ? 'is-train' : undefined}>
                        <span>{roundLabel(rd)}</span><b>{entry.name}</b><span>{getPositionName(entry.position)}</span>
                        <span title="投・打">{hands(entry)}</span><span>{entry.age}歳</span><span title={entry.teamName}>{entry.teamName}</span>
                      </button>
                    );
                  })}
                </section>
              );
            })}
          </div>

          {/* 詳細テーブル（折りたたみ） */}
          <details className="bg-surface-2">
            <summary>指名選手の一覧表（{data.total}名）</summary>
            <div className="book-scroll">
              <table className="w-full text-sm whitespace-nowrap">
                <thead>
                  <tr>
                    <th className="py-2 px-3 text-left">順位</th>
                    <th className="py-2 px-3 text-left">選手名</th>
                    <th className="py-2 px-2 text-center">守備</th>
                    <th className="py-2 px-2 text-center">投打</th>
                    <th className="py-2 px-2 text-center">齢</th>
                    <th className="py-2 px-3 text-left">所属</th>
                    <th className="py-2 px-3 text-left">指名球団</th>
                    <th className="py-2 px-3 text-right">成績</th>
                  </tr>
                </thead>
                <tbody>
                  {[...data.yearPlayers].sort((a, b) => roundOrder(a.draftRound) - roundOrder(b.draftRound)).map((player, idx) => (
                    <tr key={idx} className="border-b border-gray-700/50 cursor-pointer" onClick={() => openModal(player)}>
                      <td className="py-1.5 px-3 font-bold">{player.draftRound}</td>
                      <td className="py-1.5 px-3"><b>{player.name}</b>{SOURCE_LABELS[sourceKey(player.source)] && <span className="ml-2 text-xs">{SOURCE_LABELS[sourceKey(player.source)]}</span>}{player.hallOfFame && <span className="ml-2 text-xs font-bold">殿堂</span>}</td>
                      <td className="py-1.5 px-2 text-center">{getPositionName(player.position)}</td>
                      <td className="py-1.5 px-2 text-center">{hands(player)}</td>
                      <td className="py-1.5 px-2 text-center">{player.age}</td>
                      <td className="py-1.5 px-3">{player.teamName}</td>
                      <td className="py-1.5 px-3 font-bold">{player.npbTeam}</td>
                      <td className="py-1.5 px-3 text-right tabular-nums">{mainStat(player)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </>
  );
}
