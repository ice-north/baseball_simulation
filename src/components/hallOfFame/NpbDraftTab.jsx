// 球団史の「NPBドラフト」タブ（年度ごとの12球団の指名表）。入口は `src/components/HallOfFameScreen.jsx`。
import { sourceKey, SOURCE_LABELS, NPB_TEAMS_GRID } from './hallOfFameData.js';
import { exportDraftedPlayers } from '../../game/saveSystem.js';

export default function NpbDraftTab({ getPositionName, npbDraftGridData, npbDraftYear, npbDraftYears, openModal, setNpbDraftYear }) {
  return (
    <div>
            {npbDraftYears.length === 0 ? (
              <div className="bg-surface-2 rounded-lg p-6 text-center">
                <p className="text-gray-300">まだNPBドラフト記録がありません</p>
                <p className="text-gray-400 text-sm mt-1">10月のNPBドラフト会議で指名された選手がここに記録されます</p>
              </div>
            ) : (
              <>
                {/* 年度選択 */}
                <div className="flex gap-1.5 mb-3 flex-wrap">
                  {npbDraftYears.map(year => (
                    <button key={year}
                      onClick={() => setNpbDraftYear(year)}
                      className={`px-3 py-1.5 rounded-lg text-sm font-bold transition ${
                        npbDraftYear === year
                          ? 'seg-on' : 'seg'
                      }`}
                    >
                      {year}年目
                    </button>
                  ))}
                </div>

                {npbDraftGridData && (
                  <div>
                    {/* サマリー */}
                    <div className="bg-surface-2 rounded-lg p-3 mb-3 flex items-center gap-4 flex-wrap">
                      <span className="text-white font-bold">{npbDraftYear}年目 NPBドラフト会議</span>
                      <span className="text-gray-300 text-sm">指名 {npbDraftGridData.total}名</span>
                      {(() => {
                        const src = { highschool: 0, university: 0, corporate: 0, independent: 0 };
                        npbDraftGridData.yearPlayers.forEach(p => {
                          const k = sourceKey(p.source);
                          if (k && src[k] !== undefined) src[k]++;
                        });
                        const labels = [['highschool', '高校'], ['university', '大学'], ['corporate', '社会人'], ['independent', '独立']];
                        return labels.filter(([k]) => src[k] > 0).map(([k, label]) => (
                          <span key={k} className={`text-xs px-2 py-0.5 rounded border ${SOURCE_LABELS[k].color}`}>
                            {label} {src[k]}名
                          </span>
                        ));
                      })()}
                    </div>

                    {/* 球団別グリッド */}
                    <div className="grid grid-cols-4 gap-2">
                      {NPB_TEAMS_GRID.map(team => {
                        const picks = npbDraftGridData.byTeam[team.name] || [];
                        return (
                          <div key={team.name} className="rounded-lg overflow-hidden">
                            <div
                              className="px-2.5 py-1.5 flex items-center gap-1.5 border-b border-gray-700/50"
                              style={{
                                background: `linear-gradient(135deg, ${team.color}33 0%, #1a1a2e 100%)`,
                                borderTop: `3px solid ${team.color}`,
                              }}
                            >
                              <img src={`/flag/${team.flag}.png`} alt="" className="shrink-0 object-contain" style={{ height: '18px', width: '27px' }} />
                              <span className="text-white font-bold text-xs">{team.short}</span>
                              <span className="text-gray-400 text-xs ml-auto">{picks.length}名</span>
                            </div>
                            <div className="bg-surface-2 p-2" style={{ minHeight: '60px' }}>
                              {picks.length === 0 ? (
                                <div className="flex items-center justify-center h-full text-gray-400 text-sm min-h-[40px]">
                                  指名なし
                                </div>
                              ) : (
                                <table className="w-full text-xs">
                                  <tbody>
                                  {picks.map((entry, pi) => {
                                    const srcInfo = SOURCE_LABELS[sourceKey(entry.source)];
                                    const rd = entry.draftRound || '';
                                    const isIkusei = rd.includes('育成');
                                    let roundLabel;
                                    if (isIkusei) {
                                      const num = rd.match(/(\d+)/);
                                      roundLabel = num ? `育${num[1]}` : '育成';
                                    } else {
                                      roundLabel = rd.replace('ドラフト', '');
                                    }
                                    const throwHand = entry.throws === 'left' ? '左' : '右';
                                    const batHand = entry.bats === 'left' ? '左' : entry.bats === 'switch' ? '両' : '右';
                                    return (
                                      <tr key={pi} className={pi > 0 ? 'border-t border-gray-700/30' : ''}>
                                        <td className="py-1 pr-1" style={{ width: '34px' }}>
                                          <span className={`text-xs font-bold px-1 py-0.5 rounded block text-center whitespace-nowrap ${
                                            rd === 'ドラフト1位' ? 'bg-red-600/70 text-red-100' :
                                            isIkusei ? 'bg-green-700/70 text-green-200' :
                                            'bg-yellow-700/70 text-yellow-200'
                                          }`}>{roundLabel}</span>
                                        </td>
                                        <td className="py-1 pl-1 text-white font-bold text-xs whitespace-nowrap cursor-pointer hover:text-yellow-300 transition" style={{ minWidth: '7em' }} onClick={() => openModal(entry)}>{entry.name}</td>
                                        {/* 出身（学校・企業名）は長いので2行目に置き、入りきらなければ「…」で切って全体は title で読めるようにする。
                                            1行に並べていた頃は 1280幅で「Hond」のように印も無く切れていた。 */}
                                        <td className="py-1 pl-1 w-full max-w-0">
                                          <div className="whitespace-nowrap">
                                            <span className="text-blue-300">{getPositionName(entry.position)}</span>
                                            <span className="inline-block w-2" />
                                            <span className={entry.throws === 'left' ? 'text-green-400' : 'text-white'}>{throwHand}</span>
                                            <span className={entry.bats === 'left' ? 'text-green-400' : entry.bats === 'switch' ? 'text-purple-400' : 'text-white'}>{batHand}</span>
                                            <span className="inline-block w-2" />
                                            <span className="text-white">{entry.age}歳</span>
                                          </div>
                                          <div className="text-gray-300 truncate" title={entry.teamName}>{entry.teamName}</div>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* 詳細テーブル（折りたたみ） */}
                    <details className="mt-4">
                      <summary className="cursor-pointer text-sm text-gray-300 hover:text-gray-200 transition bg-surface-2 rounded-lg px-4 py-2">
                        指名選手一覧（詳細テーブル） — {npbDraftGridData.total}名
                      </summary>
                      <div className="bg-surface-2 rounded-b-lg overflow-hidden mt-px">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-gray-700/80 text-gray-300 text-xs">
                              <th className="py-1.5 px-2 text-left">順位</th>
                              <th className="py-1.5 px-2 text-left">選手名</th>
                              <th className="py-1.5 px-1 text-center">守</th>
                              <th className="py-1.5 px-1 text-center">投/打</th>
                              <th className="py-1.5 px-1 text-center">齢</th>
                              <th className="py-1.5 px-2 text-left">所属</th>
                              <th className="py-1.5 px-2 text-left">指名球団</th>
                              <th className="py-1.5 px-2 text-right">成績</th>
                            </tr>
                          </thead>
                          <tbody>
                            {[...npbDraftGridData.yearPlayers]
                              .sort((a, b) => {
                                const ro = { 'ドラフト1位': 0, 'ドラフト2位': 1, 'ドラフト3位': 2, 'ドラフト4位': 3, 'ドラフト5位': 4, 'ドラフト6位': 5, '育成指名': 6 };
                                return (ro[a.draftRound] ?? 7) - (ro[b.draftRound] ?? 7);
                              })
                              .map((player, idx) => {
                                const isP = player.position === 'pitcher';
                                const stats = player.careerStats || { batting: {}, pitching: {} };
                                let mainStat = '';
                                if (isP) {
                                  mainStat = `${stats.pitching?.wins || 0}勝 ${stats.pitching?.saves || 0}S ${stats.pitching?.strikeouts || 0}K`;
                                } else {
                                  const ab = stats.batting?.atBats || 0;
                                  const avg = ab > 0 ? (stats.batting.hits / ab).toFixed(3) : '.000';
                                  mainStat = `${avg} ${stats.batting?.homeruns || 0}HR ${stats.batting?.hits || 0}安`;
                                }
                                const srcInfo = SOURCE_LABELS[sourceKey(player.source)];
                                return (
                                  <tr key={idx} className={`border-b border-gray-700/50 hover:bg-gray-700/30 cursor-pointer ${player.hallOfFame ? 'bg-yellow-900/20' : ''}`} onClick={() => openModal(player)}>
                                    <td className="py-1.5 px-2">
                                      <span className={`text-xs font-bold px-1.5 py-0.5 rounded ${
                                        player.draftRound === 'ドラフト1位' ? 'bg-red-600/60 text-red-200' :
                                        player.draftRound === 'ドラフト2位' ? 'bg-orange-600/60 text-orange-200' :
                                        player.draftRound === '育成指名' ? 'bg-gray-600/60 text-gray-300' :
                                        'bg-yellow-700/60 text-yellow-200'
                                      }`}>{player.draftRound}</span>
                                    </td>
                                    <td className="py-1.5 px-2">
                                      <span className={`font-bold ${isP ? 'text-red-400' : 'text-blue-300'}`}>
                                        {player.hallOfFame && '🏛️ '}{player.name}
                                      </span>
                                      {srcInfo && (
                                        <span className={`ml-1 text-xs font-bold px-1 py-0.5 rounded border ${srcInfo.color}`}>
                                          {srcInfo.label}
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-1.5 px-1 text-center text-gray-400">{getPositionName(player.position)}</td>
                                    <td className="py-1.5 px-1 text-center text-xs">
                                      <span className={player.throws === 'left' ? 'text-green-400' : 'text-gray-400'}>
                                        {player.throws === 'left' ? '左' : '右'}
                                      </span>
                                      <span className="text-gray-400">/</span>
                                      <span className={player.bats === 'left' ? 'text-green-400' : player.bats === 'switch' ? 'text-purple-400' : 'text-gray-400'}>
                                        {player.bats === 'left' ? '左' : player.bats === 'switch' ? '両' : '右'}
                                      </span>
                                    </td>
                                    <td className="py-1.5 px-1 text-center text-gray-400">{player.age}</td>
                                    <td className="py-1.5 px-2 text-gray-300 text-xs">{player.teamName}</td>
                                    <td className="py-1.5 px-2 text-yellow-400 font-bold text-xs">{player.npbTeam}</td>
                                    <td className="py-1.5 px-2 text-right text-gray-300 font-mono text-xs">{mainStat}</td>
                                  </tr>
                                );
                              })}
                          </tbody>
                        </table>
                      </div>
                    </details>

                    {/* エクスポートボタン */}
                    <div className="mt-3 flex justify-end">
                      <button
                        onClick={() => exportDraftedPlayers(npbDraftGridData.yearPlayers)}
                        className="btn-warn px-3 py-1.5 rounded text-xs transition shadow-sm"
                      >
                        📥 {npbDraftYear}年目のドラフトをエクスポート
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
  );
}
