// キャンプ画面（一人用）: キャンプのまとめ（全クールの伸び）。入口は `src/components/CampScreen.jsx`。
import { POSITION_ORDER, POSITION_NAMES } from '../../utils/constants.js';
import { GrowthSpotlight } from '../motion/GrowthSpotlight.jsx';
import { growthPicks } from '../../season/growthPicks.js';
import { getPitchTypeName } from '../../season/yearProgressionSystem.js';

export default function CampSummaryView({ campTitle, completeLabel, isPitcher, onComplete, preCampStats, seasonData, userTeam, userTeamName }) {
  const currentPlayers = [...(userTeam?.players || [])].sort((a, b) => {
    const posA = POSITION_ORDER.indexOf(a.position);
    const posB = POSITION_ORDER.indexOf(b.position);
    if (posA !== posB) return posA - posB;
    return (b.age || 20) - (a.age || 20);
  });
  const STAT_DEFS = [
    { key: 'batting.meet', stat: 'meet', name: 'ミ', full: 'ミート', get: (s) => s.batting?.meet || 0 },
    { key: 'batting.power', stat: 'power', name: 'パ', full: 'パワー', get: (s) => s.batting?.power || 0 },
    { key: 'batting.eye', stat: 'eye', name: '眼', full: '選球眼', get: (s) => s.batting?.eye || 0 },
    { key: 'physical.speed', stat: 'speed', name: '走', full: '走力', get: (s) => s.physical?.speed || 0 },
    { key: 'physical.arm', stat: 'arm', name: '肩', full: '肩力', get: (s) => s.physical?.arm || 0 },
    { key: 'fielding.defense', stat: 'defense', name: '守', full: '守備', get: (s) => s.fielding?.defense || 0 },
    { key: 'catching.lead', stat: 'lead', name: 'Cリ', full: 'リード', get: (s) => s.catching?.lead || 0 },
    { key: 'pitching.velocity', stat: 'velocity', name: '速', full: '球速', get: (s) => s.pitching?.velocity || 0, isVelocity: true },
    { key: 'pitching.control', stat: 'control', name: '制', full: '制球', get: (s) => s.pitching?.control || 0 },
    { key: 'pitching.spinRate', stat: 'spinRate', name: '伸', full: '伸び', get: (s) => s.pitching?.spinRate || 0 },
    { key: 'pitching.stamina', stat: 'stamina', name: 'ス', full: 'スタミナ', get: (s) => s.pitching?.stamina || 0, isStamina: true },
    { key: 'physical.bodyStamina', stat: 'bodyStamina', name: '体', full: '体力', get: (s) => s.physical?.bodyStamina || 50 },
    { key: 'physical.recovery', stat: 'recovery', name: '回', full: '回復', get: (s) => s.physical?.recovery || 50 },
    { key: 'physical.muscle', stat: 'muscle', name: '幹', full: '体幹', get: (s) => s.physical?.muscle ?? 50 },
  ];
  const ageReports = seasonData?.ageReports || [];
  const ageReportMap = {};
  ageReports.filter(r => r.team === userTeamName).forEach(r => {
    const changeMap = {};
    r.changes.forEach(c => { changeMap[c.stat] = c.change; });
    ageReportMap[r.name] = changeMap;
  });
  // 目玉は全クールを通した伸び（スタミナは値の幅がほかと違うので、伸びの大きさ比べに入れない）
  const picks = growthPicks(currentPlayers.filter((p) => preCampStats[p.id]).map((p) => ({
    player: p,
    growths: STAT_DEFS.filter((sd) => !sd.isStamina).map((sd) => {
      const before = sd.get(preCampStats[p.id]), after = sd.get(p);
      return { stat: sd.stat, statName: sd.full, before, after, growth: after - before };
    }),
  })));
  return (
    <>
      <div className="screen-head flex items-center justify-between mb-2">
        <h1 className="text-xl font-bold text-ink">{campTitle}成長レポート - {userTeamName}</h1>
      </div>
      <GrowthSpotlight picks={picks} />
      {/* ⚠ 凡例はカードの中に置く。意味色（green/cyan/red-400）は暗いカード用で、
          地色（明るい紙）の上に直に置くと 1.3〜1.6:1 で読めなかった */}
      <div className="bg-surface-2 rounded-lg overflow-hidden overflow-x-auto mb-3">
        <div className="flex gap-4 text-xs px-2 py-1.5 border-b border-gray-700/50">
          <span className="text-green-400">■ 伸びた量</span>
          <span className="text-cyan-400">( ) うち年齢による変化</span>
          <span className="text-red-400">■ 下がった量</span>
        </div>
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-gray-700/80 text-gray-300 text-xs">
              <th className="py-1.5 px-2 text-left w-20">氏名</th>
              <th className="py-1.5 px-1 text-center w-9">ポジ</th>
              {STAT_DEFS.map(sd => (
                <th key={sd.key} className="py-1.5 px-1 text-center w-16">{sd.name}</th>
              ))}
              <th className="py-1.5 px-2 text-left">新球種</th>
              <th className="py-1.5 px-1 text-center w-12">合計</th>
            </tr>
          </thead>
          <tbody>
            {currentPlayers.map(player => {
              const pre = preCampStats[player.id];
              if (!pre) return null;
              let totalGrowth = 0;
              const playerAgeReport = ageReportMap[player.name] || {};
              const diffs = STAT_DEFS.map(sd => {
                const before = sd.get(pre);
                const after = sd.get(player);
                const totalDiff = after - before;
                const naturalDiff = playerAgeReport[sd.stat] || 0;
                const campDiff = totalDiff - naturalDiff;
                if (totalDiff > 0) totalGrowth += totalDiff;
                return { ...sd, before, after, diff: totalDiff, campDiff, naturalDiff };
              });
              // 新球種チェック
              const preArsenal = (pre.pitching?.arsenal || []).map(a => a.type);
              const curArsenal = (player.pitching?.arsenal || []).map(a => a.type);
              const newPitches = curArsenal.filter(t => !preArsenal.includes(t));

              return (
                <tr key={player.id} className="border-b border-gray-700/50 hover:bg-gray-700/30">
                  <td className="py-1 px-2">
                    <span className={`font-bold text-xs ${isPitcher(player) ? 'text-red-400' : 'text-blue-300'}`}>
                      {player.name}
                    </span>
                  </td>
                  <td className="py-1 px-1 text-center">
                    <span className="text-xs text-gray-400">{POSITION_NAMES[player.position] || player.position}</span>
                  </td>
                  {diffs.map(d => {
                    const bgClass = d.diff >= 5 ? 'bg-yellow-400/15' : d.diff >= 3 ? 'bg-green-400/10' : d.diff < -2 ? 'bg-red-400/10' : '';
                    return (
                      <td key={d.key} className={`py-1 px-1 text-center font-mono text-xs ${bgClass}`}>
                        {d.diff !== 0 ? (
                          <span>
                            <span className={`font-bold text-xs ${d.diff > 0 ? 'text-green-400' : 'text-red-400'}`}>
                              {d.diff > 0 ? `+${d.diff}` : d.diff}
                            </span>
                            <span className="text-gray-400 ml-0.5 text-xs">{d.after}</span>
                            {d.naturalDiff !== 0 && (
                              <span className={`ml-0.5 text-xs ${d.naturalDiff > 0 ? 'text-cyan-400' : 'text-red-300'}`}>
                                ({d.naturalDiff > 0 ? `+${d.naturalDiff}` : d.naturalDiff})
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="py-1 px-2 text-xs">
                    {newPitches.length > 0 ? (
                      <span className="text-yellow-400 font-bold">
                        {newPitches.map(t => getPitchTypeName(t)).join(', ')}
                      </span>
                    ) : (
                      <span className="text-gray-400">-</span>
                    )}
                  </td>
                  <td className="py-1 px-1 text-center">
                    <span className={`font-bold text-xs ${totalGrowth >= 10 ? 'text-yellow-400' : totalGrowth >= 5 ? 'text-green-400' : totalGrowth > 0 ? 'text-blue-300' : 'text-gray-400'}`}>
                      {totalGrowth > 0 ? `+${totalGrowth}` : '-'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="text-center">
        <button
          onClick={onComplete}
          className="btn-primary px-10 py-2.5 rounded-lg text-base transition shadow"
        >
          {completeLabel}
        </button>
      </div>
    </>
  );
}
