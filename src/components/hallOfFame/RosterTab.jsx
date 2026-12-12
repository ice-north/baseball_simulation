// 球団史の「入団記録」タブ。入口は `src/components/HallOfFameScreen.jsx`。


export default function RosterTab({ draftHistoryByYear, draftHistoryYear, draftYears, getPositionName, isCorporate, setDraftHistoryYear }) {
  return (
    <div>
            {draftYears.length === 0 ? (
              <div className="bg-surface-2 rounded-lg p-6 text-center">
                <p className="text-gray-300">まだ入団記録がありません</p>
                <p className="text-gray-400 text-sm mt-1">トライアウトで指名した選手の記録がここに表示されます</p>
              </div>
            ) : (
              <div>
                <div className="flex gap-1 mb-3 flex-wrap">
                  {draftYears.map(year => (
                    <button key={year}
                      onClick={() => setDraftHistoryYear(draftHistoryYear === year ? null : year)}
                      className={`px-3 py-1 rounded text-xs font-bold transition ${
                        draftHistoryYear === year
                          ? 'seg-on' : 'seg'
                      }`}
                    >
                      {year}年目
                    </button>
                  ))}
                </div>
                {draftHistoryYear && draftHistoryByYear[draftHistoryYear] && (() => {
                  const yearRecords = draftHistoryByYear[draftHistoryYear];
                  const teamMap = {};
                  yearRecords.forEach(r => {
                    if (!teamMap[r.teamName]) teamMap[r.teamName] = [];
                    teamMap[r.teamName].push(r);
                  });
                  Object.values(teamMap).forEach(list => list.sort((a, b) => a.draftRound - b.draftRound));
                  const teamNames = Object.keys(teamMap).sort();
                  return (
                    <div>
                      <div className="bg-surface-2 rounded-lg p-3 mb-3 flex items-center gap-4 flex-wrap">
                        <span className="text-white font-bold">{draftHistoryYear}年目 入団</span>
                        <span className="text-gray-300 text-sm">{yearRecords.length}名 / {teamNames.length}チーム</span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {teamNames.map(tn => {
                          const picks = teamMap[tn];
                          return (
                            <div key={tn} className="rounded-lg overflow-hidden bg-surface-2">
                              <div className="px-2.5 py-1.5 bg-purple-900/40 border-b border-purple-700/30 flex items-center justify-between">
                                <span className="text-white font-bold text-xs truncate">{tn}</span>
                                <span className="text-purple-400 text-xs font-bold">{picks.length}名</span>
                              </div>
                              <div className="p-2 space-y-1.5">
                                {picks.map((p, pi) => (
                                  <div key={pi} className={pi > 0 ? 'pt-1.5 border-t border-gray-700/40' : ''}>
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-purple-400 text-xs font-bold w-4 text-right">{p.draftRound}</span>
                                      <span className={`font-bold text-sm ${p.isPitcher ? 'text-red-400' : 'text-blue-300'}`}>{p.name}</span>
                                    </div>
                                    <div className="flex items-center gap-1.5 ml-5 mt-0.5">
                                      <span className="text-blue-400 text-xs">{getPositionName(p.position)}</span>
                                      <span className="text-gray-400 text-xs">{p.draftAge}歳</span>
                                      {isCorporate && p.source && (
                                        <span className="text-cyan-400 text-xs">{p.source}</span>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
                {!draftHistoryYear && (
                  <div className="bg-surface-2 rounded-lg p-6 text-center">
                    <p className="text-gray-400 text-sm">年度を選択してください</p>
                  </div>
                )}
              </div>
            )}
          </div>
  );
}
