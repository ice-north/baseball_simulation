// 球団史の「注目リスト」タブ。入口は `src/components/HallOfFameScreen.jsx`。
import { resolveWatchList, WATCH_STATUS_LABEL, removeFromWatchList } from '../../game/watchList.js';
import { Blank } from '../motion/BookStage.jsx';
import { cupShort } from '../../season/cupNames.js';

export default function WatchTab({ refreshWatch, setRefreshWatch }) {
  const rows = (refreshWatch, resolveWatchList());
  const color = { highschool: 'text-emerald-300', university: 'text-sky-300', team: 'text-cyan-300',
    npb: 'text-amber-300', released: 'text-gray-300', gone: 'text-gray-300' };
  if (rows.length === 0) return <Blank title="注目している選手はいません">{cupShort('high')}の結果やスカウト画面の ☆ から登録すると、進路先まで追えます。</Blank>;
  return (
    <section className="bg-surface-2 p-4">
      <h2>注目中 <span className="year-tag">{rows.length}</span> 名</h2>
      <p className="book-note mb-3">高校・大学・社会人・独立・プロのどこへ進んでも、いまの所属を追いかけます。</p>
      <div className="book-scroll">
        <table className="w-full text-sm whitespace-nowrap">
          <thead>
            <tr>
              <th className="text-left py-2 px-3">選手</th>
              <th className="text-center py-2 px-3">現在地</th>
              <th className="text-left py-2 px-3">所属</th>
              <th className="text-left py-2 px-3">状況</th>
              <th className="text-left py-2 px-3">登録時からの変化</th>
              <th className="text-left py-2 px-3">きっかけ</th>
              <th className="py-2 px-3"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.playerId} data-flip={r.playerId} className="border-b border-gray-700/30">
                <td className="py-2 px-3 font-bold">
                  {r.name}
                  {r.snapshot?.school && <span className="text-gray-300 ml-1.5 font-normal">{r.snapshot.school}</span>}
                </td>
                <td className={`py-2 px-3 text-center font-bold ${color[r.status] || 'text-gray-300'}`}>{WATCH_STATUS_LABEL[r.status]}</td>
                <td className="py-2 px-3">{r.location}</td>
                <td className="py-2 px-3">{r.detail}</td>
                <td className="py-2 px-3 tabular-nums">{r.growth || '—'}</td>
                <td className="py-2 px-3 text-gray-300">{r.addedYear}年目 {r.note}</td>
                <td className="py-2 px-3 text-right">
                  <button onClick={() => { removeFromWatchList(r.playerId); setRefreshWatch(v => v + 1); }}
                    className="btn-secondary px-3 py-1 text-xs" title="注目を外す">外す</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
