// キャンプ画面（一人用）: 社会人の大学派遣で、派遣先の大学を選ぶ窓。入口は `src/components/CampScreen.jsx`。
import { DISPATCH_DESTINATIONS, getUniversityDispatchOptions, calcPlayerOverall, DISPATCH_LIMITS } from '../../season/yearProgressionSystem.js';
import { POSITION_NAMES } from '../../utils/constants.js';
import { SPECIALTY_ICONS, SPECIALTY_LABELS } from '../../university/universityTeamsData.js';

export default function DispatchUniversityPicker({ dispatchConfirm, setDispatchConfirm, userTeam }) {
  const player = userTeam?.players?.find(p => p.id === dispatchConfirm.playerId);
  const dest = DISPATCH_DESTINATIONS[dispatchConfirm.destKey];
  if (!player || !dest) return null;
  const uniOptions = getUniversityDispatchOptions(userTeam);
  return (
    <div className="fx-modal fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4">
      <div className="paper paper-soft solo-window bg-surface-2 rounded-xl max-w-lg w-full p-5">
        <h2 className="text-base font-bold text-white mb-3 text-center">派遣先大学を選択</h2>
        <div className="bg-gray-700/60 rounded-lg p-3 mb-3 text-center">
          <div className="text-white font-bold text-lg mb-1">{player.name}</div>
          <div className="text-gray-300 text-xs">{POSITION_NAMES[player.position]} / {player.age}歳 / 総合力: {calcPlayerOverall(player)}</div>
          {(() => {
            const dispatched = (userTeam?.players || []).filter(p => p.dispatchedThisCamp === 'university').length;
            const max = DISPATCH_LIMITS.perTeamUniversity;
            return <div className={`text-xs mt-1 font-bold ${dispatched >= max ? 'text-red-400' : 'text-orange-400'}`}>チーム派遣枠: {dispatched}/{max}人</div>;
          })()}
        </div>
        {uniOptions.length === 0 ? (
          <div className="text-gray-300 text-sm text-center mb-3">OBのいる大学がありません</div>
        ) : (
          <div className="space-y-1.5 max-h-64 overflow-y-auto mb-3">
            {uniOptions.map(uni => {
              const canDispatch = uni.remaining > 0;
              const rankColors = { S: 'text-yellow-400', A: 'text-orange-400', B: 'text-green-400', C: 'text-blue-400', D: 'text-gray-300' };
              return (
                <button
                  key={uni.universityId}
                  disabled={!canDispatch}
                  onClick={() => setDispatchConfirm({ ...dispatchConfirm, universityId: uni.universityId, universityName: uni.universityName })}
                  className={`w-full text-left p-2.5 rounded-lg border transition ${
                    canDispatch
                      ? 'border-orange-500/40 bg-gray-700/60 hover:bg-gray-600/60 cursor-pointer'
                      : 'border-gray-600/40 bg-gray-800/60 cursor-not-allowed opacity-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <span className={`font-bold text-sm ${rankColors[uni.rank] || 'text-gray-300'}`}>{uni.rank}</span>
                      <span className="text-white font-bold text-sm">{uni.universityName}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-gray-300 text-xs">OB {uni.obCount}人</span>
                      <span className={`text-xs font-bold ${canDispatch ? 'text-orange-400' : 'text-gray-400'}`}>
                        残{uni.remaining}/{uni.slots}枠
                      </span>
                    </div>
                  </div>
                  <div className="flex gap-1 flex-wrap">
                    {uni.specialties.map(s => (
                      <span key={s} className="px-1.5 py-0 rounded text-xs bg-gray-600/80 text-gray-300">
                        {SPECIALTY_ICONS?.[s] || ''}{SPECIALTY_LABELS?.[s] || s}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        )}
        <div className="flex gap-2 justify-center">
          <button onClick={() => setDispatchConfirm(null)} className="btn-secondary px-6 py-2 rounded-lg text-sm font-bold transition">
            やめる
          </button>
        </div>
      </div>
    </div>
  );
}
