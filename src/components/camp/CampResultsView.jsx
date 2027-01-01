// キャンプ画面（一人用）: クールの結果（伸びた能力の表）。入口は `src/components/CampScreen.jsx`。
import DataStage from '../motion/DataStage.jsx';
import '../motion/year.css';
import { POSITION_ORDER } from '../../utils/constants.js';
import { getCampCoachComment } from './campScreenData.js';
import { GrowthSpotlight } from '../motion/GrowthSpotlight.jsx';
import { Tally } from '../motion/YearBoard.jsx';
import { growthPicks, growthTotals } from '../../season/growthPicks.js';
import { TRAINING_MENUS, SUB_TRAINING_MENUS } from '../../season/yearProgressionSystem.js';

// 伸びた能力の札: 名前・今の値・伸びと、その場で伸びる棒。伸びなかった能力は値だけを薄く出す
const FULL = { velocity: 170, stamina: 150, 球速: 170, スタミナ: 150 };
const Gain = ({ g, sub }) => {
  const full = FULL[g.stat] || FULL[g.statName] || 100;
  const pct = (v) => `${Math.max(0, Math.min(100, ((v || 0) / full) * 100))}%`;
  const up = g.growth > 0;
  return (
    <span className={`gain${up ? ' camp-gain is-up' : ''}${sub ? ' is-sub' : ''}${g.isAwakening ? ' is-awake' : ''}${g.isPenalty || g.growth < 0 ? ' is-down' : ''}`}
      title={`${g.statName} ${g.before}→${g.after}`}>
      <span>{g.statName}</span>
      {g.after > 0 && <b>{g.after}</b>}
      {g.growth !== 0 && <em>{up ? `+${g.growth}` : g.growth}</em>}
      {g.isAwakening && <em>覚醒</em>}
      {g.isPenalty && <em>代償</em>}
      <i aria-hidden="true" style={{ '--from': pct(g.before), '--to': pct(g.after), '--split': `${g.after > 0 ? Math.round((g.before / g.after) * 100) : 0}%` }}><s /></i>
    </span>
  );
};

export default function CampResultsView({ MAX_CAMP_ROUNDS, currentRound, handleNextRound, isPitcher, roundResults, setShowCampReview }) {
  const entries = (roundResults || []).map((r) => ({ player: r.player, growths: [...r.growthReport, ...(r.subGrowthReport || [])] }));
  const sum = growthTotals(entries);
  return (
    <>
            <DataStage>
            {/* 練習結果。チーム全体の数 → 目立った選手（なぜ選ばれたかの札つき）→ 全員分の表 */}
            <Tally key={`t${currentRound}`} items={[
              { label: '伸びた選手', value: sum.people, unit: '人' },
              { label: '伸びの合計', value: sum.total },
              { label: '覚醒', value: sum.awake, unit: '回', tone: sum.awake > 0 ? 'warn' : undefined },
              { label: '新しい球種', value: sum.pitches, unit: '個' },
            ]} />
            <GrowthSpotlight key={currentRound} title={`第${currentRound}クールで目立った選手`} picks={growthPicks(entries)} />
            <div className="bg-surface-2 rounded-lg overflow-hidden mb-3">
              <div className="px-3 py-2">
                <h2>第{currentRound}クール 練習結果（全員）</h2>
              </div>
              <table className="camp-gains w-full text-xs">
                <thead>
                  <tr className="bg-gray-700/50 text-gray-300 text-xs">
                    <th className="py-1 px-2 text-left whitespace-nowrap">氏名</th>
                    {/* ⚠ メニュー名は折り返さない。w-20(80px) では2行に割れていた */}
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
                          <div className={`text-xs ${coachComment.color}`}>{coachComment.text}</div>
                        )}
                      </td>
                      <td className="py-1 px-2 text-gray-300 text-xs whitespace-nowrap align-top">
                        {TRAINING_MENUS[result.trainingType]?.name}
                      </td>
                      <td className="py-1 px-2 align-top">
                        <div className="flex gap-1.5 max-md:flex-wrap whitespace-nowrap">
                          {result.growthReport.map((growth, gIdx) => <Gain key={gIdx} g={growth} />)}
                          {result.growthReport.length === 0 && (
                            <span className="text-gray-400 text-xs">変化なし</span>
                          )}
                        </div>
                      </td>
                      <td className="py-1 px-2 text-gray-300 text-xs whitespace-nowrap align-top">
                        {result.subTrainingType && SUB_TRAINING_MENUS[result.subTrainingType] && (
                          SUB_TRAINING_MENUS[result.subTrainingType].name
                        )}
                      </td>
                      <td className="py-1 px-2 align-top">
                        <div className="flex gap-1.5 max-md:flex-wrap whitespace-nowrap">
                          {(result.subGrowthReport || []).map((growth, gIdx) => <Gain key={gIdx} g={growth} sub />)}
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
            </DataStage>

            <div className="next-bar">
              {currentRound < MAX_CAMP_ROUNDS ? (
                <button
                  onClick={handleNextRound}
                  className="btn-primary"
                >
                  次のクールへ（第{currentRound + 1}クール）
                </button>
              ) : (
                <button
                  onClick={() => setShowCampReview(true)}
                  className="btn-primary"
                >
                  キャンプ終了 → 成長確認
                </button>
              )}
            </div>
          </>
  );
}
