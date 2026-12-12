// 球団史の「年鑑」タブ（歴代タイトル・記録）。入口は `src/components/HallOfFameScreen.jsx`。
import { SECOND_CAREER_META } from '../../season/secondCareer.js';
import SoloHonors from '../SoloHonors.jsx';

export default function AlmanacTab({ TITLE_DEFS, almanac, seasonData }) {
  return (
    (almanac.years.length === 0 && almanac.secondCareers.length === 0) ? (
            <div className="bg-surface-2 rounded-lg p-6 text-center">
              <p className="text-gray-300">まだ年鑑データがありません</p>
              <p className="text-gray-400 text-sm mt-1">シーズンを終えるごとに、その年のタイトルホルダーが記録されていきます</p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* 歴代シーズン記録（各タイトルの最高値） */}
              <div>
                <h2 className="text-sm font-bold text-ink mb-2">歴代シーズン記録</h2>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {TITLE_DEFS.map(def => {
                    const b = almanac.bestSeason[def.key];
                    return (
                      <div key={def.key} className="bg-surface-2 border border-gray-700/60 rounded-lg p-2.5">
                        <div className={`text-xs font-bold ${def.color} mb-1`}>{def.label}</div>
                        {b ? (
                          <>
                            <div className="text-lg font-bold text-white tabular-nums leading-tight">{b.display}</div>
                            <div className="text-xs text-gray-300 truncate">{b.name}</div>
                            <div className="text-xs text-gray-400">{b.team}・{b.year}年目</div>
                          </>
                        ) : <div className="text-gray-400 text-sm">-</div>}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 通算タイトル数ランキング */}
              <div>
                <h2 className="text-sm font-bold text-ink mb-2">通算タイトル数</h2>
                {almanac.titleRanking.length === 0 ? (
                  <div className="bg-surface-2 rounded-lg p-4 text-center text-gray-400 text-sm">記録なし</div>
                ) : (
                  <div className="bg-surface-2 rounded-lg overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-gray-300 text-xs border-b border-gray-700">
                          <th className="py-1.5 px-2 text-center w-8">#</th>
                          <th className="py-1.5 px-2 text-left">選手</th>
                          <th className="py-1.5 px-2 text-center w-16">タイトル</th>
                          <th className="py-1.5 px-2 text-left">内訳</th>
                        </tr>
                      </thead>
                      <tbody>
                        {almanac.titleRanking.map((p, i) => (
                          <tr key={p.name + i} className="border-b border-gray-700/40">
                            <td className="py-1.5 px-2 text-center font-bold text-gray-300">{i + 1}</td>
                            <td className="py-1.5 px-2 font-bold text-white whitespace-nowrap">
                              {p.name}<span className="text-gray-400 font-normal text-xs ml-1">{p.team}</span>
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              <span className="text-amber-300 font-bold text-base tabular-nums">{p.total}</span>
                              <span className="text-gray-400 text-xs">冠</span>
                            </td>
                            <td className="py-1.5 px-2">
                              <div className="flex flex-wrap gap-1">
                                {TITLE_DEFS.filter(d => p.byKey[d.key]).map(d => (
                                  <span key={d.key} className={`text-xs ${d.color}`}>
                                    {d.label}{p.byKey[d.key] > 1 ? `×${p.byKey[d.key]}` : ''}
                                  </span>
                                ))}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* 球団別リーグ優勝回数 */}
              {almanac.champRanking.length > 0 && (
                <div>
                  <h2 className="text-sm font-bold text-ink mb-2">球団別リーグ優勝回数</h2>
                  <div className="flex flex-wrap gap-2">
                    {almanac.champRanking.map(c => (
                      <div key={c.team} className="bg-surface-2 border border-gray-700/60 rounded-lg px-3 py-1.5 flex items-center gap-2">
                        <span className="text-yellow-400">🏆</span>
                        <span className="text-white font-bold text-sm">{c.team}</span>
                        <span className="text-yellow-300 font-bold tabular-nums">{c.n}</span>
                        <span className="text-gray-400 text-xs">回</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 引退者のセカンドキャリア（監督・コーチ・スカウト） */}
              {almanac.secondCareers.length > 0 && (
                <div>
                  <h2 className="text-sm font-bold text-ink mb-2">セカンドキャリア（引退後の指導者）</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {almanac.secondCareers.map((sc, i) => {
                      const meta = SECOND_CAREER_META[sc.role] || SECOND_CAREER_META.coach;
                      return (
                        <div key={sc.name + i} className="bg-surface-2 border border-gray-700/60 rounded-lg px-3 py-2 flex items-center gap-2">
                          <span className="text-lg">{meta.icon}</span>
                          <span className="text-white font-bold text-sm">{sc.name}</span>
                          <span className={`text-xs font-bold ${meta.color}`}>{sc.title}</span>
                          <span className="text-gray-400 text-xs ml-auto whitespace-nowrap">{sc.team}・{sc.year}年目〜</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 歴代の年間表彰・節目の記録（E1。足す前の年は無い） */}
              {almanac.years.some(h => h.awards?.honors || h.awards?.milestones) && (
                <div>
                  <h2 className="text-sm font-bold text-ink mb-2">歴代の年間表彰</h2>
                  <div className="space-y-2">
                    {almanac.years.filter(h => h.awards?.honors || h.awards?.milestones).map(h => (
                      <div key={h.year}>
                        <div className="text-xs font-bold text-ink-sub mb-1">{h.year}年目</div>
                        <SoloHonors awards={h.awards} userTeamName={seasonData?.settings?.teamNames?.[0] || null} compact />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 歴代タイトルホルダー（年度別） */}
              <div>
                <h2 className="text-sm font-bold text-ink mb-2">歴代タイトルホルダー</h2>
                <div className="bg-surface-2 rounded-lg overflow-x-auto">
                  <table className="w-full text-xs whitespace-nowrap">
                    <thead>
                      <tr className="text-gray-300 border-b border-gray-700">
                        <th className="py-2 px-2 text-center sticky left-0 bg-surface-2">年</th>
                        <th className="py-2 px-2 text-left">優勝</th>
                        {TITLE_DEFS.map(d => <th key={d.key} className="py-2 px-2 text-left">{d.label}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {almanac.years.map(h => (
                        <tr key={h.year} className="border-b border-gray-700/40">
                          <td className="py-1.5 px-2 text-center font-bold text-white sticky left-0 bg-surface-2">{h.year}</td>
                          <td className="py-1.5 px-2 text-yellow-300 font-bold">
                            {h.leagueChampion || h.standings?.[0]?.team || '-'}
                          </td>
                          {TITLE_DEFS.map(d => {
                            const a = h.awards?.[d.key];
                            return (
                              <td key={d.key} className="py-1.5 px-2">
                                {a && a.name ? (
                                  <>
                                    <span className="text-white">{a.name}</span>
                                    <span className={`ml-1 ${d.color}`}>{d.fmt(a[d.stat])}</span>
                                  </>
                                ) : <span className="text-gray-400">-</span>}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )
  );
}
