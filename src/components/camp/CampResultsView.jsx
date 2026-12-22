// キャンプ画面（一人用）: クールの結果（伸びた能力の表）。入口は `src/components/CampScreen.jsx`。
import { POSITION_ORDER } from '../../utils/constants.js';
import { getCampCoachComment } from './campScreenData.js';
import { GrowthSpotlight } from '../motion/GrowthSpotlight.jsx';
import { growthPicks } from '../../season/growthPicks.js';
import { TRAINING_MENUS, SUB_TRAINING_MENUS } from '../../season/yearProgressionSystem.js';

export default function CampResultsView({ MAX_CAMP_ROUNDS, currentRound, handleNextRound, isPitcher, roundResults, setShowCampReview }) {
  return (
    <>
            {/* 練習結果。先に目玉の3人を動きで見せ、全員分は下の表 */}
            <GrowthSpotlight key={currentRound} picks={growthPicks((roundResults || []).map((r) => ({
              player: r.player, growths: [...r.growthReport, ...(r.subGrowthReport || [])],
            })))} />
            <div className="bg-surface-2 rounded-lg overflow-hidden mb-3">
              <div className="px-3 py-2 bg-gray-700/80 border-b border-gray-600">
                <h2 className="text-sm font-bold text-white">第{currentRound}クール 練習結果</h2>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-gray-700/50 text-gray-300 text-xs">
                    <th className="py-1 px-2 text-left whitespace-nowrap">氏名</th>
                    {/* ⚠ メニュー名は折り返さない。w-20(80px) では「🎯 投げ込み」
                        「🏃 基礎体力」が2行になっていた */}
                    <th className="py-1 px-2 text-left whitespace-nowrap">メイン</th>
                    {/* ⚠ 余白は**最後の列に吸わせる**（`w-full`）。`table w-full` は
                        余った横幅を各列へ配分するので、途中の列に w-px を付けても縮まない。
                        これが無いとメイン結果が伸びきってサブ列が右端へ飛び、行が読めなかった */}
                    <th className="py-1 px-2 text-left whitespace-nowrap">メイン結果</th>
                    <th className="py-1 px-2 text-left whitespace-nowrap">サブ</th>
                    <th className="py-1 px-2 text-left w-full">サブ結果</th>
                  </tr>
                </thead>
                <tbody>
                  {roundResults?.slice().sort((a, b) => {
                    const posA = POSITION_ORDER.indexOf(a.player.position);
                    const posB = POSITION_ORDER.indexOf(b.player.position);
                    if (posA !== posB) return posA - posB;
                    return (b.player.age || 20) - (a.player.age || 20);
                  }).map((result, idx) => {
                    const coachComment = getCampCoachComment(result.player, currentRound);
                    return (
                    <tr key={idx} style={{ '--row': Math.min(idx, 20) }} className="border-b border-gray-700/50">
                      {/* ⚠ 氏名も折り返さない。最後の列に w-full を付けると他の列が
                          最小幅まで押し込まれ、`w-20` では名前が1文字ずつ縦に割れる */}
                      <td className="py-1 px-2 align-top whitespace-nowrap">
                        <span className={`font-bold ${isPitcher(result.player) ? 'text-red-400' : 'text-blue-300'}`}>
                          {result.player.name}
                        </span>
                        {coachComment && (
                          <div className={`text-xs ${coachComment.color}`}>📋{coachComment.text}</div>
                        )}
                      </td>
                      <td className="py-1 px-2 text-gray-300 text-xs whitespace-nowrap align-top">
                        {TRAINING_MENUS[result.trainingType]?.icon} {TRAINING_MENUS[result.trainingType]?.name}
                      </td>
                      <td className="py-1 px-2 align-top">
                        <div className="flex gap-0.5 whitespace-nowrap">
                          {result.growthReport.map((growth, gIdx) => (
                            <span
                              key={gIdx}
                              className={`${growth.growth > 0 ? 'camp-gain ' : ''}${growth.isAwakening ? 'is-awake ' : ''}px-1.5 py-0 rounded text-xs leading-relaxed ${
                                growth.isPenalty
                                  ? 'bg-red-700/80 text-red-100'
                                  : growth.isAwakening
                                  ? 'bg-yellow-500 text-black font-bold'
                                  : growth.growth > 0
                                    ? 'seg-on' : 'seg'
                              }`}
                            >
                              {growth.statName}: {growth.before}→{growth.after}
                              {growth.growth > 0 && ` +${growth.growth}`}
                              {growth.growth < 0 && ` ${growth.growth}`}
                              {growth.isAwakening && ' 覚醒!'}
                              {growth.isPenalty && ' 代償'}
                            </span>
                          ))}
                          {result.growthReport.length === 0 && (
                            <span className="text-gray-400 text-xs">変化なし</span>
                          )}
                        </div>
                      </td>
                      <td className="py-1 px-2 text-gray-300 text-xs whitespace-nowrap align-top">
                        {result.subTrainingType && SUB_TRAINING_MENUS[result.subTrainingType] && (
                          <>{SUB_TRAINING_MENUS[result.subTrainingType].icon} {SUB_TRAINING_MENUS[result.subTrainingType].name}</>
                        )}
                      </td>
                      <td className="py-1 px-2 align-top">
                        <div className="flex gap-0.5 whitespace-nowrap">
                          {(result.subGrowthReport || []).map((growth, gIdx) => (
                            <span
                              key={gIdx}
                              className={`${growth.growth > 0 ? 'camp-gain ' : ''}${growth.isAwakening ? 'is-awake ' : ''}px-1.5 py-0 rounded text-xs leading-relaxed ${
                                growth.isAwakening
                                  ? 'bg-yellow-500 text-black font-bold'
                                  : growth.growth > 0
                                    ? 'bg-teal-700/80 text-teal-100'
                                    : growth.growth < 0
                                      ? 'seg-on' : 'seg'
                              }`}
                            >
                              {growth.statName}: {growth.before}→{growth.after}
                              {growth.growth > 0 && ` +${growth.growth}`}
                              {growth.growth < 0 && ` ${growth.growth}`}
                              {growth.isAwakening && ' 覚醒!'}
                            </span>
                          ))}
                          {(!result.subGrowthReport || result.subGrowthReport.length === 0) && (
                            <span className="text-gray-400 text-xs">変化なし</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                  })}
                </tbody>
              </table>
            </div>

            <div className="text-center">
              {currentRound < MAX_CAMP_ROUNDS ? (
                <button
                  onClick={handleNextRound}
                  className="btn-primary px-10 py-2.5 rounded-lg text-base transition shadow"
                >
                  次のクールへ（第{currentRound + 1}クール）
                </button>
              ) : (
                <button
                  onClick={() => setShowCampReview(true)}
                  className="btn-primary px-10 py-2.5 rounded-lg text-base transition shadow"
                >
                  キャンプ終了 → 成長確認
                </button>
              )}
            </div>
          </>
  );
}
