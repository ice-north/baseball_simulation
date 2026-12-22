// 球団史の「通算成績」タブ（項目ごとのランキング）。入口は `src/components/HallOfFameScreen.jsx`。


export default function StatsTab({ battingCategories, currentCategory, getPositionName, openModal, pitchingCategories, rankings, setStatCategory, statCategory, statusColor }) {
  return (
    <div>
            <div className="bg-surface-2 rounded-lg p-2 mb-2">
              <div className="flex items-center gap-1 mb-1">
                <span className="text-gray-400 text-xs mr-1 w-8">打撃</span>
                {battingCategories.map(cat => (
                  <button
                    key={cat.key}
                    onClick={() => setStatCategory(cat.key)}
                    className={`px-2 py-0.5 text-xs rounded transition ${
                      statCategory === cat.key
                        ? 'seg-on' : 'seg'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <span className="text-gray-400 text-xs mr-1 w-8">投手</span>
                {pitchingCategories.map(cat => (
                  <button
                    key={cat.key}
                    onClick={() => setStatCategory(cat.key)}
                    className={`px-2 py-0.5 text-xs rounded transition ${
                      statCategory === cat.key
                        ? 'seg-on' : 'seg'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {rankings.length === 0 ? (
              <div className="bg-surface-2 rounded-lg p-6 text-center">
                <p className="text-gray-400">データがありません</p>
              </div>
            ) : (
              <div className="bg-surface-2 rounded-lg overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-gray-700/80 text-gray-300 text-xs">
                      <th className="py-1.5 px-2 text-center w-8">#</th>
                      <th className="py-1.5 px-2 text-left">選手名</th>
                      <th className="py-1.5 px-1 text-center">位</th>
                      <th className="py-1.5 px-2 text-left">チーム</th>
                      <th className="py-1.5 px-1 text-center">状態</th>
                      <th className="py-1.5 px-2 text-right font-bold">{currentCategory.label}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rankings.map((player, idx) => {
                      const val = currentCategory.getValue(player.careerStats);
                      const isP = player.position === 'pitcher';
                      // 能力の記録が無い引退選手は開かない（全部0の詳細が出ていた）
                      const known = !!(player.source?.batting || player.source?.draftStats?.batting);
                      return (
                        <tr key={idx} className={`border-b border-gray-700/50 hover:bg-gray-700/30 ${known ? 'cursor-pointer' : ''}`} title={known ? undefined : '能力の記録がありません'} onClick={known ? () => openModal(player.source) : undefined}>
                          <td className="py-1.5 px-2 text-center">
                            <span className={`font-bold ${idx === 0 ? 'text-yellow-400' : idx === 1 ? 'text-gray-300' : idx === 2 ? 'text-orange-400' : 'text-gray-400'}`}>
                              {idx + 1}
                            </span>
                          </td>
                          <td className="py-1.5 px-2">
                            <span className={`font-bold ${isP ? 'text-red-400' : 'text-blue-300'}`}>{player.name}</span>
                          </td>
                          <td className="py-1.5 px-1 text-center text-gray-400">{getPositionName(player.position)}</td>
                          <td className="py-1.5 px-2 text-gray-300">{player.teamName}</td>
                          <td className={`py-1.5 px-1 text-center text-xs font-bold ${statusColor(player.status)}`}>
                            {player.status}
                          </td>
                          <td className="py-1.5 px-2 text-right font-bold text-white text-sm">
                            {currentCategory.format(val)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
  );
}
