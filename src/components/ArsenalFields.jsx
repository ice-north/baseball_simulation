import { BALL_EFFECTS } from '../utils/constants.js';
import { BREAKING_TYPES, breakingSlots, editBreaking } from '../game/arsenalEdit.js';
import NumberInput from './NumberInput.jsx';

/** 選手を直す画面（箱庭・セーブ編集）の変化球の欄。球種の「なし」で外す */
export default function ArsenalFields({ arsenal, onChange }) {
  const slots = breakingSlots(arsenal);
  const used = slots.map(b => b?.type);
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
      {slots.map((ball, i) => (
        <div key={i} className="flex gap-2 items-center bg-gray-600 p-2 rounded">
          <select aria-label={`変化球${i + 1}の球種`} value={ball?.type || ''}
            onChange={(e) => onChange(editBreaking(arsenal, i, { type: e.target.value, level: ball?.level ?? 30 }))}
            className="flex-1 min-w-0 bg-gray-700 text-white px-1 py-1 rounded text-xs">
            <option value="">なし</option>
            {BREAKING_TYPES.filter(t => t === ball?.type || !used.includes(t)).map(t => <option key={t} value={t}>{BALL_EFFECTS[t].name}</option>)}
          </select>
          {ball && (
            <NumberInput aria-label={`変化球${i + 1}の変化量`} min={0} max={100} value={ball.level || 0}
              onChange={(level) => onChange(editBreaking(arsenal, i, { type: ball.type, level }))}
              className="w-14 bg-gray-700 text-white px-1 py-1 rounded text-xs text-center" />
          )}
        </div>
      ))}
    </div>
  );
}
