// 球団史の「OB名鑑」タブ（プロへ送り出した教え子）。入口は `src/components/HallOfFameScreen.jsx`。
import { POSITION_NAMES } from '../../utils/constants.js';
import { summarizeNpbCareer } from '../../game/npbCareer.js';

export default function AlumniTab({ alumniByYear, alumniTotal, setModalPlayer }) {
  return (
    <div>
            {alumniTotal === 0 ? (
              <div className="text-center py-12 text-ink-sub text-sm">
                まだプロへ送り出した選手はいません。<br />
                <span>ドラフトで指名された所属選手がここに記録されます。</span>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="text-sm text-ink-sub">
                  プロへ送り出した教え子 <span className="text-ink-accent font-bold tabular-nums">{alumniTotal}</span> 名
                  <span className="ml-2">（指名時の能力を保存。サンドボックスモードで再登場させられます）</span>
                  <div className="text-xs mt-1">
                    プロでの成績は毎年オフに更新されます。<b className="text-ink">操作はできません</b>——送り出した後の姿を見届ける階層です。
                  </div>
                </div>
                {alumniByYear.map(({ year, players }) => (
                  <div key={year} className="bg-surface-2 rounded-lg border border-gray-700/50 overflow-hidden">
                    <div className="px-3 py-2 bg-gray-900/60 border-b border-gray-700/50 flex items-center gap-2">
                      <span className="text-cyan-300 font-bold text-sm">{year}年目ドラフト</span>
                      <span className="text-xs text-gray-300">{players.length}名</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs whitespace-nowrap">
                        <thead>
                          <tr className="text-gray-300 border-b border-gray-700/50">
                            <th className="text-left py-1.5 px-2 font-medium">選手</th>
                            <th className="text-center py-1.5 px-1 font-medium">守備</th>
                            <th className="text-center py-1.5 px-1 font-medium">齢</th>
                            <th className="text-left py-1.5 px-2 font-medium">在籍</th>
                            <th className="text-left py-1.5 px-2 font-medium">指名球団</th>
                            <th className="text-left py-1.5 px-2 font-medium">順位</th>
                            <th className="text-left py-1.5 px-2 font-medium">指名時の能力</th>
                            <th className="text-center py-1.5 px-2 font-medium">評価</th>
                            <th className="text-center py-1.5 px-2 font-medium">現況</th>
                            <th className="text-left py-1.5 px-2 font-medium">プロ通算</th>
                          </tr>
                        </thead>
                        <tbody>
                          {players.map((a, i) => {
                            const isP = a.position === 'pitcher';
                            const abil = isP
                              ? `速${a.pitching?.velocity ?? '-'} 制${a.pitching?.control ?? '-'} スタ${a.pitching?.stamina ?? '-'}`
                              : `ミ${a.batting?.meet ?? '-'} パ${a.batting?.power ?? '-'} 走${a.physical?.speed ?? '-'} 守${a.fielding?.defense ?? '-'}`;
                            return (
                              <tr
                                key={`${a.playerId}-${i}`}
                                className="border-b border-gray-700/30 hover:bg-gray-700/30 cursor-pointer"
                                onClick={() => setModalPlayer(a)}
                                title="クリックで詳細能力を表示"
                              >
                                <td className="py-1.5 px-2 text-white font-bold">{a.name}</td>
                                <td className="py-1.5 px-1 text-center text-gray-300">{POSITION_NAMES[a.position] || '-'}</td>
                                <td className="py-1.5 px-1 text-center text-gray-300 tabular-nums">{a.age}</td>
                                <td className="py-1.5 px-2 text-gray-300">{a.fromTeam}</td>
                                <td className="py-1.5 px-2 text-amber-300">{a.npbTeam}</td>
                                <td className="py-1.5 px-2 text-gray-300">{a.draftRound}</td>
                                <td className="py-1.5 px-2 text-gray-200 font-mono tabular-nums">{abil}</td>
                                <td className="py-1.5 px-2 text-center text-cyan-300 font-bold tabular-nums">{a.draftScore}</td>
                                {(() => {
                                  const seasons = a.npbSeasons || [];
                                  const last = seasons[seasons.length - 1];
                                  const status = a.retired ? `引退(${a.retiredYear}年)`
                                    : last ? `${last.level} ${a.age}歳` : '入団直後';
                                  const color = a.retired ? 'text-gray-300'
                                    : last?.level === '一軍' ? 'text-emerald-300' : 'text-gray-300';
                                  return (
                                    <>
                                      <td className={`py-1.5 px-2 text-center ${color} font-medium`}>{status}</td>
                                      <td className="py-1.5 px-2 text-gray-200 tabular-nums">
                                        {seasons.length ? summarizeNpbCareer(a).line : '—'}
                                      </td>
                                    </>
                                  );
                                })()}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
  );
}
