// 球団史の「球団の歩み」タブ。入口は `src/components/HallOfFameScreen.jsx`。


export default function TeamHistoryTab({ expandedYear, selectedTeamForHistory, selectedTeamHistory, setExpandedYear, setSelectedTeamForHistory, teamHistory, teamNames, yearSummaries }) {
  return (
    <div>
            {teamHistory.length === 0 ? (
              <div className="bg-surface-2 rounded-lg p-6 text-center">
                <p className="text-gray-300">まだチーム成績データがありません</p>
                <p className="text-gray-400 text-sm mt-1">シーズン終了後にチーム成績が記録されます</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="bg-surface-2 rounded-lg p-3">
                  <div className="text-xs text-gray-300 mb-2">チームを選択して年度別成績を表示</div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => { setSelectedTeamForHistory(null); setExpandedYear(null); }}
                      className={`px-3 py-1.5 rounded-md text-sm font-bold transition ${
                        !selectedTeamForHistory
                          ? 'seg-on' : 'seg'
                      }`}
                    >
                      全体
                    </button>
                    {teamNames.map(name => (
                      <button
                        key={name}
                        onClick={() => { setSelectedTeamForHistory(name); setExpandedYear(null); }}
                        className={`px-3 py-1.5 rounded-md text-sm font-bold transition ${
                          selectedTeamForHistory === name
                            ? 'seg-on' : 'seg'
                        }`}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                </div>

                {!selectedTeamForHistory && (
                  <div className="space-y-2">
                    {yearSummaries.map((entry) => {
                      const isExpanded = expandedYear === entry.year;
                      const champion = entry.standings?.[0];
                      return (
                        <div key={entry.year} className="bg-surface-2 rounded-lg overflow-hidden">
                          <button
                            onClick={() => setExpandedYear(isExpanded ? null : entry.year)}
                            className="w-full flex items-center justify-between px-4 py-3 hover:bg-gray-700/50 transition"
                          >
                            <div className="flex items-center gap-3">
                              <span className="text-lg font-bold text-white">{entry.year}年目</span>
                              {champion && (
                                <span className="text-yellow-400 font-bold text-sm">
                                  優勝: {champion.team} ({champion.wins}勝{champion.losses}敗{champion.draws > 0 ? ` ${champion.draws}分` : ''})
                                </span>
                              )}
                            </div>
                            <span className="text-gray-400">{isExpanded ? '▲' : '▼'}</span>
                          </button>
                          {isExpanded && entry.standings && (
                            <div className="px-4 pb-3">
                              <table className="w-full text-sm">
                                <thead>
                                  <tr className="text-gray-300 text-xs border-b border-gray-700">
                                    <th className="py-1.5 px-2 text-center w-8">順位</th>
                                    <th className="py-1.5 px-2 text-left">チーム</th>
                                    <th className="py-1.5 px-2 text-center">勝</th>
                                    <th className="py-1.5 px-2 text-center">敗</th>
                                    <th className="py-1.5 px-2 text-center">分</th>
                                    <th className="py-1.5 px-2 text-center">勝率</th>
                                    <th className="py-1.5 px-2 text-left">打撃MVP</th>
                                    <th className="py-1.5 px-2 text-left">投手MVP</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {entry.standings.map((s, si) => (
                                    <tr key={si} className={`border-b border-gray-700/50 ${si === 0 ? 'bg-yellow-900/20' : ''}`}>
                                      <td className="py-2 px-2 text-center">
                                        <span className={`font-bold ${si === 0 ? 'text-yellow-400' : si === 1 ? 'text-gray-300' : si === 2 ? 'text-orange-400' : 'text-gray-400'}`}>
                                          {s.rank}
                                        </span>
                                      </td>
                                      <td className="py-2 px-2 font-bold text-white">{s.team}</td>
                                      <td className="py-2 px-2 text-center text-green-400 font-bold">{s.wins}</td>
                                      <td className="py-2 px-2 text-center text-red-400">{s.losses}</td>
                                      <td className="py-2 px-2 text-center text-gray-300">{s.draws || 0}</td>
                                      <td className="py-2 px-2 text-center text-white font-mono">{(s.winRate || 0).toFixed(3)}</td>
                                      <td className="py-2 px-2 text-xs">
                                        {s.mvpBatter ? (
                                          <span className="text-blue-300">
                                            {s.mvpBatter.name}
                                            <span className="text-gray-400 ml-1">
                                              {s.mvpBatter.avg} {s.mvpBatter.hr}HR {s.mvpBatter.rbi}打点
                                            </span>
                                          </span>
                                        ) : <span className="text-gray-400">-</span>}
                                      </td>
                                      <td className="py-2 px-2 text-xs">
                                        {s.mvpPitcher ? (
                                          <span className="text-red-300">
                                            {s.mvpPitcher.name}
                                            <span className="text-gray-400 ml-1">
                                              {s.mvpPitcher.wins}勝{s.mvpPitcher.losses}敗 {s.mvpPitcher.saves > 0 ? `${s.mvpPitcher.saves}S ` : ''}防{s.mvpPitcher.era}
                                            </span>
                                          </span>
                                        ) : <span className="text-gray-400">-</span>}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {selectedTeamForHistory && (
                  <div>
                    {selectedTeamHistory.length === 0 ? (
                      <div className="bg-surface-2 rounded-lg p-6 text-center">
                        <p className="text-gray-400">{selectedTeamForHistory}の成績データがありません</p>
                      </div>
                    ) : (
                      <div className="bg-surface-2 rounded-lg overflow-hidden">
                        <div className="px-4 py-3 border-b border-gray-700 flex items-center gap-3">
                          <span className="text-lg font-bold text-white">{selectedTeamForHistory}</span>
                          <span className="text-sm text-gray-300">
                            通算 {selectedTeamHistory.reduce((s, r) => s + r.wins, 0)}勝
                            {selectedTeamHistory.reduce((s, r) => s + r.losses, 0)}敗
                            {selectedTeamHistory.reduce((s, r) => s + (r.draws || 0), 0) > 0 && ` ${selectedTeamHistory.reduce((s, r) => s + (r.draws || 0), 0)}分`}
                          </span>
                          <span className="text-yellow-400 text-sm font-bold">
                            優勝 {selectedTeamHistory.filter(r => r.rank === 1).length}回
                          </span>
                        </div>
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="bg-gray-700/60 text-gray-300 text-xs">
                              <th className="py-1.5 px-3 text-left">年度</th>
                              <th className="py-1.5 px-2 text-center">順位</th>
                              <th className="py-1.5 px-2 text-center">勝</th>
                              <th className="py-1.5 px-2 text-center">敗</th>
                              <th className="py-1.5 px-2 text-center">分</th>
                              <th className="py-1.5 px-2 text-center">勝率</th>
                              <th className="py-1.5 px-2 text-left">打撃MVP</th>
                              <th className="py-1.5 px-2 text-left">投手MVP</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedTeamHistory.map((record, ri) => (
                              <tr key={ri} className={`border-b border-gray-700/50 ${record.rank === 1 ? 'bg-yellow-900/20' : ''}`}>
                                <td className="py-2 px-3 font-bold text-white">{record.year}年目</td>
                                <td className="py-2 px-2 text-center">
                                  <span className={`font-bold text-base ${record.rank === 1 ? 'text-yellow-400' : record.rank === 2 ? 'text-gray-300' : record.rank === 3 ? 'text-orange-400' : 'text-gray-400'}`}>
                                    {record.rank}位
                                  </span>
                                </td>
                                <td className="py-2 px-2 text-center text-green-400 font-bold">{record.wins}</td>
                                <td className="py-2 px-2 text-center text-red-400">{record.losses}</td>
                                <td className="py-2 px-2 text-center text-gray-300">{record.draws || 0}</td>
                                <td className="py-2 px-2 text-center text-white font-mono">{(record.winRate || 0).toFixed(3)}</td>
                                <td className="py-2 px-2 text-xs">
                                  {record.mvpBatter ? (
                                    <div>
                                      <span className="text-blue-300 font-bold">{record.mvpBatter.name}</span>
                                      <div className="text-gray-400 text-xs">
                                        {record.mvpBatter.avg} {record.mvpBatter.hr}HR {record.mvpBatter.rbi}打点 {record.mvpBatter.hits}安
                                      </div>
                                    </div>
                                  ) : <span className="text-gray-400">-</span>}
                                </td>
                                <td className="py-2 px-2 text-xs">
                                  {record.mvpPitcher ? (
                                    <div>
                                      <span className="text-red-300 font-bold">{record.mvpPitcher.name}</span>
                                      <div className="text-gray-400 text-xs">
                                        {record.mvpPitcher.wins}勝{record.mvpPitcher.losses}敗 {record.mvpPitcher.saves > 0 ? `${record.mvpPitcher.saves}S ` : ''}防{record.mvpPitcher.era} {record.mvpPitcher.strikeouts}K
                                      </div>
                                    </div>
                                  ) : <span className="text-gray-400">-</span>}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
  );
}
