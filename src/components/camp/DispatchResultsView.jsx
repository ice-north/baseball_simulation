// キャンプ画面（一人用）: 派遣の結果。入口は `src/components/CampScreen.jsx`。
import DataStage from '../motion/DataStage.jsx';
import '../motion/year.css';

export default function DispatchResultsView({ dispatchResults, setViewMode }) {
  return (
    <>
            <DataStage>
            <h2 className="mb-2">派遣から戻った選手</h2>
            <ul className="camp-sent">
              {dispatchResults.map((result, idx) => (
                <li key={idx} style={{ '--i': idx }} className={result.outcome === 'great_success' ? 'is-great' : undefined}>
                  <header>
                    <b>{result.player.name}</b><span>{result.destination}</span>
                    <em>{result.outcome === 'great_success' ? '飛躍' : result.outcome === 'minor' ? '微成長' : '成長'}</em>
                  </header>
                  {result.growthReport.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {result.growthReport.map((g, gIdx) => (
                        <span key={gIdx} className={`text-xs font-bold ${g.isAwakening ? 'gain is-awake' : 'gain is-up'}`}>
                          {g.statName}: {g.before}→{g.after}（+{g.growth}）{g.isAwakening && ' 覚醒!'}
                        </span>
                      ))}
                    </div>
                  ) : <p className="text-sm">派遣の成果は得られませんでした</p>}
                </li>
              ))}
            </ul>
            </DataStage>
            <div className="next-bar">
              <button
                onClick={() => setViewMode('summary')}
                className="btn-primary"
              >
                成長確認へ
              </button>
            </div>
          </>
  );
}
