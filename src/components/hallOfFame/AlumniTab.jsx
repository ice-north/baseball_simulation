// 球団史の「OB名鑑」タブ（プロへ送り出した教え子）。入口は `src/components/HallOfFameScreen.jsx`。
import { POSITION_NAMES } from '../../utils/constants.js';
import { summarizeNpbCareer } from '../../game/npbCareer.js';
import { Blank } from '../motion/BookStage.jsx';

export default function AlumniTab({ alumniByYear, alumniTotal, setModalPlayer }) {
  if (alumniTotal === 0) return <Blank title="まだプロへ送り出した選手はいません">ドラフトで指名された所属選手がここに記録されます。</Blank>;
  return (
    <>
      <div className="bg-surface-2 p-4">
        <h2>プロへ送り出した教え子 <span className="year-tag">{alumniTotal}</span> 名</h2>
        <p className="book-note">
          プロでの成績は毎年オフに更新されます。操作はできません。送り出した後の姿を見届ける名簿です。
          指名時の能力を保存しているので、箱庭モードで再登場させられます。
        </p>
      </div>
      {alumniByYear.map(({ year, players }) => (
        <section key={year} className="bg-surface-2">
          <h2 className="mx-4 mt-3"><span className="year-tag">{year}<small>年目</small></span> のドラフト（{players.length}名）</h2>
          <div className="book-scroll">
            <table className="w-full text-sm whitespace-nowrap">
              <thead>
                <tr>
                  <th className="text-left py-2 px-3">選手</th>
                  <th className="text-center py-2 px-1">守備</th>
                  <th className="text-center py-2 px-1">齢</th>
                  <th className="text-left py-2 px-3">在籍</th>
                  <th className="text-left py-2 px-3">指名球団</th>
                  <th className="text-left py-2 px-3">順位</th>
                  <th className="text-left py-2 px-3">指名時の能力</th>
                  <th className="text-center py-2 px-2">評価</th>
                  <th className="text-center py-2 px-2">現況</th>
                  <th className="text-left py-2 px-3">プロ通算</th>
                </tr>
              </thead>
              <tbody>
                {players.map((a, i) => {
                  const abil = a.position === 'pitcher'
                    ? `速${a.pitching?.velocity ?? '-'} 制${a.pitching?.control ?? '-'} スタ${a.pitching?.stamina ?? '-'}`
                    : `ミ${a.batting?.meet ?? '-'} パ${a.batting?.power ?? '-'} 走${a.physical?.speed ?? '-'} 守${a.fielding?.defense ?? '-'}`;
                  const seasons = a.npbSeasons || [];
                  const last = seasons[seasons.length - 1];
                  const status = a.retired ? `引退(${a.retiredYear}年)` : last ? `${last.level} ${a.age}歳` : '入団直後';
                  return (
                    <tr key={`${a.playerId}-${i}`} className="border-b border-gray-700/30 cursor-pointer" onClick={() => setModalPlayer(a)} title="クリックで詳細能力を表示">
                      <td className="py-1.5 px-3 font-bold">{a.name}</td>
                      <td className="py-1.5 px-1 text-center">{POSITION_NAMES[a.position] || '-'}</td>
                      <td className="py-1.5 px-1 text-center tabular-nums">{a.age}</td>
                      <td className="py-1.5 px-3">{a.fromTeam}</td>
                      <td className="py-1.5 px-3 font-bold">{a.npbTeam}</td>
                      <td className="py-1.5 px-3">{a.draftRound}</td>
                      <td className="py-1.5 px-3 tabular-nums">{abil}</td>
                      <td className="py-1.5 px-2 text-center"><span className="place-n">{a.draftScore}</span></td>
                      <td className={`py-1.5 px-2 text-center font-bold ${!a.retired && last?.level === '一軍' ? 'text-emerald-300' : 'text-gray-300'}`}>{status}</td>
                      <td className="py-1.5 px-3 tabular-nums">{seasons.length ? summarizeNpbCareer(a).line : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );
}
