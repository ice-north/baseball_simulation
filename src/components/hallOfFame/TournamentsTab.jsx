// 球団史の「大会」タブ。入口は `src/components/HallOfFameScreen.jsx`。


export default function TournamentsTab({ seasonData }) {
  const history = seasonData?.tournamentHistory || [];
  const currentYear = seasonData?.year;
  const isCorporate = seasonData?.settings?.corporateMode;
  const isUniversity = seasonData?.settings?.universityMode;
  const allRecords = [...history];

  // 今シーズンの進行中データを追加
  const rt = seasonData?.regionalTournament;
  const td = seasonData?.toshitaikou;
  const ns = seasonData?.nihonSenshuken;
  const cs = seasonData?.clubSenshuken;
  const uc = seasonData?.universityChampionship;
  const mj = seasonData?.meijiJingu;
  const fa = seasonData?.frozenAwards;

  const hasCorporateCurrent = isCorporate && (rt?.generated || td?.generated || ns?.generated || cs?.generated);
  const hasUniversityCurrent = isUniversity && (uc?.phase || mj?.phase);
  const hasIndependentCurrent = !isCorporate && !isUniversity && fa?.champion;

  if (hasCorporateCurrent || hasUniversityCurrent || hasIndependentCurrent) {
    const cur = { year: currentYear, calendarYear: seasonData?.currentDate?.year, isCurrent: true };
    if (hasCorporateCurrent) {
      if (rt?.phase === 'done' && rt.brackets) {
        cur.regional = {};
        Object.entries(rt.brackets).forEach(([rid, region]) => {
          cur.regional[rid] = { regionName: region.regionName, champion: region.champion };
        });
      }
      if (td?.generated) cur.toshitaikou = { champion: td.champion, runnerUp: td.runnerUp };
      if (ns?.generated) cur.senshuken = { champion: ns.champion, runnerUp: ns.runnerUp };
      if (cs?.generated) cur.club = { champion: cs.champion, runnerUp: cs.runnerUp };
    }
    if (hasUniversityCurrent) {
      if (uc?.phase) cur.universityChampionship = { champion: uc.champion, runnerUp: uc.runnerUp };
      if (mj?.phase) cur.meijiJingu = { champion: mj.champion, runnerUp: mj.runnerUp };
    }
    if (hasIndependentCurrent) {
      cur.leagueChampion = fa.champion;
    }
    allRecords.push(cur);
  }

  const sorted = [...allRecords].sort((a, b) => (b.year || 0) - (a.year || 0));
  return (
    <div>
      {sorted.length === 0 ? (
        <div className="bg-surface-2 rounded-lg p-6 text-center">
          <p className="text-gray-300">まだ大会記録がありません</p>
          <p className="text-gray-400 text-sm mt-1">シーズン終了後に大会結果がここに記録されます</p>
        </div>
      ) : (
        <div className="space-y-3">
          {sorted.map((rec, ri) => (
            <div key={ri} className="bg-surface-2 rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 border-b border-gray-700 flex items-center gap-3">
                <span className="text-lg font-bold text-white">{rec.year}年目</span>
                {rec.calendarYear && <span className="text-gray-400 text-sm">({rec.calendarYear}年)</span>}
                {rec.isCurrent && <span className="text-xs bg-blue-600 text-white px-2 py-0.5 rounded font-bold">今季</span>}
              </div>
              <div className="p-3 space-y-2">
                {/* 独立リーグ: リーグ優勝 */}
                {rec.leagueChampion && (
                  <div className="flex items-center gap-3 bg-blue-900/20 border border-blue-700/30 rounded-lg px-3 py-2">
                    <span className="text-blue-400 font-bold text-sm w-28 shrink-0">リーグ優勝</span>
                    <span className="text-yellow-400 font-bold">{rec.leagueChampion}</span>
                  </div>
                )}
                {/* 独立リーグ: プレーオフ優勝 */}
                {rec.playoffChampion && (
                  <div className="flex items-center gap-3 bg-yellow-900/20 border border-yellow-700/30 rounded-lg px-3 py-2">
                    <span className="text-yellow-300 font-bold text-sm w-28 shrink-0">プレーオフ優勝</span>
                    <span className="text-yellow-400 font-bold">{rec.playoffChampion}</span>
                  </div>
                )}
                {/* 大学: 全日本大学選手権 */}
                {rec.universityChampionship && (
                  <div className="flex items-center gap-3 bg-blue-900/20 border border-blue-700/30 rounded-lg px-3 py-2">
                    <span className="text-blue-400 font-bold text-sm w-36 shrink-0">全日本大学選手権</span>
                    {rec.universityChampionship.champion ? (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-yellow-400 font-bold">優勝: {rec.universityChampionship.champion}</span>
                        {rec.universityChampionship.runnerUp && <span className="text-gray-300 text-xs">準優勝: {rec.universityChampionship.runnerUp}</span>}
                      </div>
                    ) : <span className="text-gray-400 text-sm">開催中...</span>}
                  </div>
                )}
                {/* 大学: 明治神宮大会 */}
                {rec.meijiJingu && (
                  <div className="flex items-center gap-3 bg-purple-900/20 border border-purple-700/30 rounded-lg px-3 py-2">
                    <span className="text-purple-400 font-bold text-sm w-36 shrink-0">明治神宮大会</span>
                    {rec.meijiJingu.champion ? (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-yellow-400 font-bold">優勝: {rec.meijiJingu.champion}</span>
                        {rec.meijiJingu.runnerUp && <span className="text-gray-300 text-xs">準優勝: {rec.meijiJingu.runnerUp}</span>}
                      </div>
                    ) : <span className="text-gray-400 text-sm">開催中...</span>}
                  </div>
                )}
                {/* 社会人: 都市対抗 */}
                {rec.toshitaikou && (
                  <div className="flex items-center gap-3 bg-blue-900/20 border border-blue-700/30 rounded-lg px-3 py-2">
                    <span className="text-blue-400 font-bold text-sm w-24 shrink-0">都市対抗</span>
                    {rec.toshitaikou.champion ? (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-yellow-400 font-bold">優勝: {rec.toshitaikou.champion}</span>
                        {rec.toshitaikou.runnerUp && <span className="text-gray-300 text-xs">準優勝: {rec.toshitaikou.runnerUp}</span>}
                      </div>
                    ) : <span className="text-gray-400 text-sm">開催中...</span>}
                  </div>
                )}
                {/* 社会人: 日本選手権 */}
                {rec.senshuken && (
                  <div className="flex items-center gap-3 bg-red-900/20 border border-red-700/30 rounded-lg px-3 py-2">
                    <span className="text-red-400 font-bold text-sm w-24 shrink-0">日本選手権</span>
                    {rec.senshuken.champion ? (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-yellow-400 font-bold">優勝: {rec.senshuken.champion}</span>
                        {rec.senshuken.runnerUp && <span className="text-gray-300 text-xs">準優勝: {rec.senshuken.runnerUp}</span>}
                      </div>
                    ) : <span className="text-gray-400 text-sm">開催中...</span>}
                  </div>
                )}
                {/* 社会人: クラブ選手権 */}
                {rec.club && (
                  <div className="flex items-center gap-3 bg-purple-900/20 border border-purple-700/30 rounded-lg px-3 py-2">
                    <span className="text-purple-400 font-bold text-sm w-24 shrink-0">クラブ選手権</span>
                    {rec.club.champion ? (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-yellow-400 font-bold">優勝: {rec.club.champion}</span>
                        {rec.club.runnerUp && <span className="text-gray-300 text-xs">準優勝: {rec.club.runnerUp}</span>}
                      </div>
                    ) : <span className="text-gray-400 text-sm">開催中...</span>}
                  </div>
                )}
                {/* 社会人: 地域トーナメント */}
                {rec.regional && (
                  <div className="bg-green-900/20 border border-green-700/30 rounded-lg px-3 py-2">
                    <div className="text-green-400 font-bold text-sm mb-1">地域トーナメント</div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      {Object.values(rec.regional).map((r, i) => (
                        <span key={i} className="text-xs">
                          <span className="text-gray-300">{r.regionName}:</span>
                          <span className="text-white font-bold ml-1">{r.champion || '未決定'}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {/* 社会人: 都市対抗予選 */}
                {rec.toshitaikouQualifiers && (
                  <details className="group">
                    <summary className="cursor-pointer text-xs text-gray-300 hover:text-gray-200 transition px-1">
                      都市対抗 地区予選結果 ▼
                    </summary>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 px-1">
                      {Object.values(rec.toshitaikouQualifiers).map((q, i) => (
                        <span key={i} className="text-xs">
                          <span className="text-gray-300">{q.regionName}:</span>
                          <span className="text-blue-300 ml-1">{q.qualifiedTeams?.join(', ') || '-'}</span>
                        </span>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
