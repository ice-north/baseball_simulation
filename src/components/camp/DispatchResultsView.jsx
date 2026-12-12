// キャンプ画面（一人用）: 派遣の結果。入口は `src/components/CampScreen.jsx`。


export default function DispatchResultsView({ dispatchResults, setViewMode }) {
  return (
    <>
            <div className="bg-surface-2 rounded-lg overflow-hidden mb-3">
              <div className="px-3 py-2 bg-orange-700/80 border-b border-orange-600">
                <h2 className="text-sm font-bold text-white">派遣結果報告</h2>
              </div>
              <div className="p-3 space-y-3">
                {dispatchResults.map((result, idx) => {
                  const outcomeLabel = result.outcome === 'great_success' ? '飛躍'
                    : result.outcome === 'minor' ? '微成長'
                    : '成長';
                  const outcomeColor = result.outcome === 'great_success' ? 'bg-yellow-500 text-black'
                    : result.outcome === 'minor' ? 'bg-gray-500 text-white'
                    : 'bg-green-600 text-white';
                  return (
                    <div key={idx} className="bg-gray-700/50 rounded-lg p-3">
                      <div className="flex items-center gap-2 mb-2">
                        <span className={`font-bold text-sm ${result.player.position === 'pitcher' ? 'text-red-400' : 'text-blue-300'}`}>{result.player.name}</span>
                        <span className="text-gray-300 text-xs">{result.destination}</span>
                        <span className={`px-2 py-0.5 rounded text-xs font-bold ${outcomeColor}`}>{outcomeLabel}</span>
                      </div>
                      {result.growthReport.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {result.growthReport.map((g, gIdx) => (
                            <span key={gIdx} className={`px-1.5 py-0.5 rounded text-xs font-bold ${
                              g.isAwakening ? 'bg-yellow-500 text-black' : 'bg-green-700 text-green-100'
                            }`}>
                              {g.statName}: {g.before}→{g.after} +{g.growth}{g.isAwakening && ' 覚醒!'}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-gray-400 text-xs">成長なし... 派遣の成果は得られませんでした</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="text-center">
              <button
                onClick={() => setViewMode('summary')}
                className="btn-primary px-10 py-2.5 rounded-lg text-base transition shadow"
              >
                成長確認へ
              </button>
            </div>
          </>
  );
}
