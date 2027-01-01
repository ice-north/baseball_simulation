// キャンプ画面（一人用）: キャンプのまとめ（全クールの伸び）。入口は `src/components/CampScreen.jsx`。
import DataStage from '../motion/DataStage.jsx';
import '../motion/year.css';
import { POSITION_ORDER, POSITION_NAMES } from '../../utils/constants.js';
import { GrowthSpotlight } from '../motion/GrowthSpotlight.jsx';
import { Tally } from '../motion/YearBoard.jsx';
import { growthPicks, growthTotals } from '../../season/growthPicks.js';
import { getPitchTypeName } from '../../season/yearProgressionSystem.js';

export default function CampSummaryView({ campTitle, completeLabel, isPitcher, onComplete, preCampStats, seasonData, userTeam, userTeamName }) {
  const currentPlayers = [...(userTeam?.players || [])].sort((a, b) => {
    const posA = POSITION_ORDER.indexOf(a.position);
    const posB = POSITION_ORDER.indexOf(b.position);
    if (posA !== posB) return posA - posB;
    return (b.age || 20) - (a.age || 20);
  });
  const STAT_DEFS = [
    { key: 'batting.meet', stat: 'meet', full: 'ミート', get: (s) => s.batting?.meet || 0 },
    { key: 'batting.power', stat: 'power', full: 'パワー', get: (s) => s.batting?.power || 0 },
    { key: 'batting.eye', stat: 'eye', full: '選球眼', get: (s) => s.batting?.eye || 0 },
    { key: 'physical.speed', stat: 'speed', full: '走力', get: (s) => s.physical?.speed || 0 },
    { key: 'physical.arm', stat: 'arm', full: '肩力', get: (s) => s.physical?.arm || 0 },
    { key: 'fielding.defense', stat: 'defense', full: '守備', get: (s) => s.fielding?.defense || 0 },
    { key: 'catching.lead', stat: 'lead', full: 'リード', get: (s) => s.catching?.lead || 0 },
    { key: 'pitching.velocity', stat: 'velocity', full: '球速', get: (s) => s.pitching?.velocity || 0, isVelocity: true },
    { key: 'pitching.control', stat: 'control', full: '制球', get: (s) => s.pitching?.control || 0 },
    { key: 'pitching.spinRate', stat: 'spinRate', full: '伸び', get: (s) => s.pitching?.spinRate || 0 },
    { key: 'pitching.stamina', stat: 'stamina', full: 'スタミナ', get: (s) => s.pitching?.stamina || 0, isStamina: true },
    { key: 'physical.bodyStamina', stat: 'bodyStamina', full: '体力', get: (s) => s.physical?.bodyStamina || 50 },
    { key: 'physical.recovery', stat: 'recovery', full: '回復', get: (s) => s.physical?.recovery || 50 },
    { key: 'physical.muscle', stat: 'muscle', full: '体幹', get: (s) => s.physical?.muscle ?? 50 },
  ];
  const ageReports = seasonData?.ageReports || [];
  const ageReportMap = {};
  ageReports.filter(r => r.team === userTeamName).forEach(r => {
    const changeMap = {};
    r.changes.forEach(c => { changeMap[c.stat] = c.change; });
    ageReportMap[r.name] = changeMap;
  });
  // 目玉は全クールを通した伸び（スタミナは値の幅がほかと違うので、伸びの大きさ比べに入れない）
  const entries = currentPlayers.filter((p) => preCampStats[p.id]).map((p) => ({
    player: p,
    growths: STAT_DEFS.filter((sd) => !sd.isStamina).map((sd) => {
      const before = sd.get(preCampStats[p.id]), after = sd.get(p);
      return { stat: sd.stat, statName: sd.full, before, after, growth: after - before };
    }).concat((p.pitching?.arsenal || [])
      .filter((a) => !(preCampStats[p.id].pitching?.arsenal || []).some((b) => b.type === a.type))
      .map((a) => ({ stat: 'newpitch', statName: getPitchTypeName(a.type), before: 0, after: a.level || 1, growth: a.level || 1 }))),
  }));
  const sum = growthTotals(entries);
  return (
    <>
      <div className="screen-head flex items-center justify-between mb-2">
        <h1 className="text-xl font-bold text-ink">{campTitle}成長レポート<span className="max-md:hidden"> - {userTeamName}</span></h1>
      </div>
      <DataStage>
      <Tally items={[
        { label: '伸びた選手', value: sum.people, unit: '人' },
        { label: '伸びの合計', value: sum.total, note: 'スタミナを除く' },
        { label: '新しい球種', value: sum.pitches, unit: '個' },
      ]} />
      <GrowthSpotlight title={`${campTitle}で目立った選手`} picks={growthPicks(entries)} />
      {/* ⚠ 凡例はカードの中に置く。意味色（green/cyan/red-400）は暗いカード用で、
          地色（明るい紙）の上に直に置くと 1.3〜1.6:1 で読めなかった */}
      <div className="bg-surface-2 rounded-lg overflow-hidden overflow-x-auto mb-3">
        <div className="flex flex-wrap gap-x-4 whitespace-nowrap text-xs px-2 py-1.5 border-b border-gray-700/50">
          <span>上の数字 今の値</span>
          <span className="text-green-400">■ 伸びた量</span>
          <span className="text-cyan-400">( ) うち年齢による変化</span>
          <span className="text-red-400">■ 下がった量</span>
        </div>
        {/* 投手と野手で表を分け、誰も変わらなかった能力の列は出さない（1枚だと、スマホでは投手の行が「-」しか見えなかった） */}
        {[['投手', currentPlayers.filter(isPitcher)], ['野手', currentPlayers.filter((x) => !isPitcher(x))]].filter(([, players]) => players.length > 0).map(([label, players]) => {
          const defs = STAT_DEFS.filter((sd) => players.some((x) => preCampStats[x.id] && sd.get(x) !== sd.get(preCampStats[x.id])));
          return (
        <table key={label} className="grow-table w-full text-xs">
          <thead>
            <tr className="bg-gray-700/80 text-gray-300 text-xs">
              <th className="py-1.5 px-2 text-left w-20">{label}</th>
              <th className="py-1.5 px-1 text-center w-9">ポジ</th>
              {defs.map(sd => (
                <th key={sd.key} className="py-1.5 px-1 text-center whitespace-nowrap">{sd.full}</th>
              ))}
              <th className="py-1.5 px-2 text-left">新球種</th>
              <th className="py-1.5 px-1 text-center w-12">合計</th>
            </tr>
          </thead>
          <tbody>
            {players.map((player, row) => {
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
                  {diffs.filter((d) => defs.some((x) => x.key === d.key)).map(d => {
                    // 伸びた分だけ棒が立つ（10 で満杯。スタミナ・体力は 25）
                    const wide = d.isStamina || d.stat === 'bodyStamina';
                    const h = Math.min(1, Math.max(0, d.diff) / (wide ? 25 : 10));
                    // スタミナ・体力は毎年誰でも大きく伸びるので、目立たせるのはほかの能力だけ
                    const big = !wide && d.diff >= 5;
                    return (
                      <td key={d.key} style={{ '--h': h, '--row': Math.min(row, 25) }} className={`grow-cell py-1 px-1 text-center font-mono text-xs${big ? ' is-big' : ''}${d.diff < -2 ? ' bg-red-900/20' : ''}`}>
                        {h > 0 && <i aria-hidden="true" />}
                        {d.diff !== 0 ? (
                          // ⚠ 今の値と伸びは段を分ける。横に「+2 45」と並べると、245上がったように読める
                          <span title={`${d.full} ${d.before}→${d.after}`}>
                            <b>{d.after}</b>
                            <small>
                              <span className={d.diff > 0 ? 'text-green-400' : 'text-red-400'}>{d.diff > 0 ? `+${d.diff}` : d.diff}</span>
                              {d.naturalDiff !== 0 && (
                                <span className={d.naturalDiff > 0 ? 'text-cyan-400' : 'text-red-300'}> ({d.naturalDiff > 0 ? `+${d.naturalDiff}` : d.naturalDiff})</span>
                              )}
                            </small>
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
          );
        })}
      </div>
      </DataStage>
      <div className="next-bar">
        <button
          onClick={onComplete}
          className="btn-primary"
        >
          {completeLabel}
        </button>
      </div>
    </>
  );
}
