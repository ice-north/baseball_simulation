// 球団史の「注目リスト」タブ。入口は `src/components/HallOfFameScreen.jsx`。
import { resolveWatchList, WATCH_STATUS_LABEL, removeFromWatchList } from '../../game/watchList.js';

export default function WatchTab({ refreshWatch, setRefreshWatch }) {
  const rows = (refreshWatch, resolveWatchList());
  const color = { highschool: 'text-emerald-300', university: 'text-sky-300', team: 'text-cyan-300',
    npb: 'text-amber-300', released: 'text-gray-300', gone: 'text-gray-300' };
  return (
    <div>
      {rows.length === 0 ? (
        <div className="text-center py-12 text-ink-sub text-sm">
          注目している選手はいません。<br />
          <span>甲子園の結果やスカウト画面の ☆ から登録すると、進路先まで追えます。</span>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="text-sm text-ink-sub">
            注目中 <span className="text-ink-accent font-bold tabular-nums">{rows.length}</span> 名
            <span className="ml-2">（高校・大学・社会人・独立・プロを横断して現在地を追跡します）</span>
          </div>
          <div className="bg-surface-2 rounded-lg border border-gray-700/50 overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead>
                <tr className="text-gray-300 border-b border-gray-700/50">
                  <th className="text-left py-1.5 px-2 font-medium">選手</th>
                  <th className="text-center py-1.5 px-2 font-medium">現在地</th>
                  <th className="text-left py-1.5 px-2 font-medium">所属</th>
                  <th className="text-left py-1.5 px-2 font-medium">状況</th>
                  <th className="text-left py-1.5 px-2 font-medium">登録時からの変化</th>
                  <th className="text-left py-1.5 px-2 font-medium">きっかけ</th>
                  <th className="py-1.5 px-2"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.playerId} className="border-b border-gray-700/30 hover:bg-gray-700/30">
                    <td className="py-1.5 px-2 text-white font-bold">
                      {r.name}
                      {r.snapshot?.school && <span className="text-gray-300 ml-1.5 font-normal">{r.snapshot.school}</span>}
                    </td>
                    <td className={`py-1.5 px-2 text-center font-bold ${color[r.status] || 'text-gray-300'}`}>
                      {WATCH_STATUS_LABEL[r.status]}
                    </td>
                    <td className="py-1.5 px-2 text-gray-200">{r.location}</td>
                    <td className="py-1.5 px-2 text-gray-200">{r.detail}</td>
                    <td className="py-1.5 px-2 text-gray-200 tabular-nums">{r.growth || '—'}</td>
                    <td className="py-1.5 px-2 text-gray-300">{r.addedYear}年目 {r.note}</td>
                    <td className="py-1.5 px-2 text-right">
                      <button onClick={() => { removeFromWatchList(r.playerId); setRefreshWatch(v => v + 1); }}
                        className="text-gray-300 hover:text-red-300 text-sm px-1" title="注目を外す">✕</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
