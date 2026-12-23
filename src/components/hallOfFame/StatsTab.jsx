// 球団史の「通算成績」タブ（項目ごとのランキング）。入口は `src/components/HallOfFameScreen.jsx`。
import { Place } from './Place.jsx';

export default function StatsTab({ battingCategories, currentCategory, getPositionName, openModal, pitchingCategories, rankings, setStatCategory, statCategory, statusColor }) {
  const picks = (label, categories) => (
    <div className="book-pick">
      <span>{label}</span>
      {categories.map(cat => (
        <button key={cat.key} onClick={() => setStatCategory(cat.key)} className={statCategory === cat.key ? 'seg-on' : 'seg'}>{cat.label}</button>
      ))}
    </div>
  );
  return (
    <>
      <div className="bg-surface-2 p-3 space-y-1.5">
        {picks('打撃', battingCategories)}
        {picks('投手', pitchingCategories)}
      </div>
      <div className="bg-surface-2 book-scroll">
        {rankings.length === 0 ? <p className="p-10 text-center font-bold">この項目の記録はまだありません</p> : (
          <table className="w-full text-sm whitespace-nowrap">
            <thead>
              <tr>
                <th className="py-2 px-3 text-center w-14">順位</th>
                <th className="py-2 px-3 text-left">選手名</th>
                <th className="py-2 px-2 text-center">守備</th>
                <th className="py-2 px-3 text-left">チーム</th>
                <th className="py-2 px-2 text-center">状態</th>
                <th className="py-2 px-4 text-right is-sorted">{currentCategory.label}</th>
              </tr>
            </thead>
            <tbody>
              {rankings.map((player, idx) => {
                const val = currentCategory.getValue(player.careerStats);
                // 能力の記録が無い引退選手は開かない（全部0の詳細が出ていた）
                const known = !!(player.source?.batting || player.source?.draftStats?.batting);
                return (
                  <tr key={idx} className={`border-b border-gray-700/50 ${known ? 'cursor-pointer' : ''}`} title={known ? undefined : '能力の記録がありません'} onClick={known ? () => openModal(player.source) : undefined}>
                    <td className="py-1.5 px-3 text-center"><Place n={idx + 1} /></td>
                    <td className="py-1.5 px-3 font-bold">{player.name}</td>
                    <td className="py-1.5 px-2 text-center">{getPositionName(player.position)}</td>
                    <td className="py-1.5 px-3">{player.teamName}</td>
                    <td className={`py-1.5 px-2 text-center text-xs font-bold ${statusColor(player.status)}`}>{player.status}</td>
                    <td className="py-1.5 px-4 text-right"><span className="place-n">{currentCategory.format(val)}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
