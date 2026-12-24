// 日程画面の「ニュース＆状況」（スポーツ新聞への入口。右の切り替えの中）と「気になる所」（暦の下）。
// DateProgressScreen.jsx から切り出した。中身を作るのは newsFeed.js。

const NewsPanels = ({ seasonData, newsFeed, setShowNewspaper }) => {
  if (newsFeed.length === 0 && !seasonData.results?.length) {
    return <div className="home-blank"><b>まだニュースはありません</b><p>試合が始まると、チームの状況やリーグの話題が並びます。</p></div>;
  }
  return (
    <>
      {/* スポーツ新聞ボタン（ニュースが無い時のフォールバック） */}
      {newsFeed.length === 0 && (seasonData.results?.length || 0) > 0 && (
        <div className="mt-3 text-center">
          <button onClick={() => setShowNewspaper(true)} className="btn-warn text-xs px-4 py-1.5 rounded-lg border transition-colors">
            スポーツ新聞を読む
          </button>
        </div>
      )}

      {/* ニュース＆状況（チーム状況レポート＋スカウト＋リーグトピックを重要度順に統合） */}
      {newsFeed.length > 0 && (
        <div className="bg-gradient-to-b from-gray-800 to-gray-900 rounded-2xl p-3 shadow-xl border border-gray-700/30 mt-3">
          <h2 className="text-sm font-bold text-white mb-2 flex items-center gap-1.5">
            ニュース＆状況
            <button onClick={() => setShowNewspaper(true)} className="btn-warn ml-auto text-xs px-2 py-0.5 rounded-lg border transition-colors">
              スポーツ新聞
            </button>
          </h2>
          <div className="space-y-1">
            {newsFeed.map((n, i) => (
              <div key={i} className={`flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 border ${
                n.src === 'report' ? 'bg-blue-950/30 border-blue-800/20'
                  : n.src === 'scout' ? 'bg-cyan-900/30 border-cyan-700/30'
                  : 'bg-gray-800/60 border-transparent'
              }`}>
                <span className="text-sm shrink-0">{n.icon}</span>
                <span className={`text-xs ${n.color}`}>{n.text}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
};

/** 気になる所（次の試合の前に手を打てること）。無ければ出さない */
export const AttentionNotes = ({ notes, onOpenRoster, onOpen }) => {
  if (notes.length === 0) return null;
  return (
    <div className="bg-gradient-to-b from-gray-800 to-gray-900 rounded-2xl p-3 shadow-xl border border-amber-700/30 mb-3" data-testid="attention-notes">
      <h2 className="text-sm font-bold text-white mb-2 flex items-center gap-1.5">
        気になる所
        {onOpenRoster && notes.some((n) => !n.go) && (
          <button type="button" onClick={onOpenRoster} className="btn-secondary ml-auto text-xs px-2 py-0.5 rounded-lg">編成へ</button>
        )}
      </h2>
      <ul className="space-y-1">
        {notes.map((n, i) => (
          <li key={i} className={`flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-xs border ${
            n.level === 'danger' ? 'bg-red-950/40 border-red-800/40 text-red-200'
              : n.level === 'warning' ? 'bg-amber-950/40 border-amber-800/40 text-amber-200'
              : 'bg-gray-800/60 border-gray-700/40 text-gray-200'
          }`}>
            <span className="shrink-0">{n.level === 'danger' ? '⚠️' : n.level === 'warning' ? '💤' : 'ℹ️'}</span>
            <span>{n.text}</span>
            {n.go && onOpen && <button type="button" onClick={() => onOpen(n.go.view)} className="btn-secondary ml-auto shrink-0 text-xs px-2 rounded">{n.go.label}</button>}
          </li>
        ))}
      </ul>
    </div>
  );
};

export default NewsPanels;
