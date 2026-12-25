// 練習の「何を」: 対象を1人ずつ選ぶ練習（新球種・サブポジ・変化球・フォーム改造・打席変更）の選択肢。
// キャンプの札（`camp/CampDesk.jsx`）と数字の表（`camp/CampSelectView.jsx`）が同じものを使う。
import { FORM_PITCH_AFFINITY, getPitchTypeName } from './yearProgressionSystem.js';
import { BATTING_STANCES, battingStanceOf } from '../game/batterZone.js';
import { FORM_SHORT, POSITION_NAMES } from '../utils/constants.js';

const FIELD = ['catcher', 'first', 'second', 'third', 'short', 'left', 'center', 'right'];
const except = (entries, now) => entries.filter(([k]) => k !== now).map(([value, label]) => ({ value, label }));
const NONE = { value: '', label: '未選択' };

/** 新球種を覚える投手の、覚えられる球種 */
export function pitchTargets(player, available) {
  const p = player.pitching || {};
  return available.map((value) => {
    const form = !!FORM_PITCH_AFFINITY[p.form]?.[value], second = p.secondAffinity === value;
    const tag = form && second ? ' ★◆適性' : form ? ' ★フォーム適性' : second ? ' ◆緩急適性' : '';
    return { value, label: `${getPitchTypeName(value)}${tag}` };
  });
}

/**
 * サブ練習の対象。対象を取らない練習は null
 * @returns `{ store, title, options }`（store は選んだものを覚える所の名前）
 */
export function subTargets(player, sub) {
  const pitcher = player.position === 'pitcher';
  if (sub === 'subposition') return { store: 'position', title: '覚える守備位置（数字は今の適性）', options: [{ value: '', label: '自動' }, ...FIELD.filter((pos) => pos !== player.position).map((value) => ({ value, label: `${POSITION_NAMES[value]} ${player.positionFitness?.[value] ?? 0}` }))] };
  if (sub === 'breaking' && pitcher) return { store: 'pitch', title: '1球種を選ぶと分散させず集中して磨く（伸びが速い）',
    options: [{ value: '', label: '全部（分配）' }, ...(player.pitching?.arsenal || []).filter((a) => a.type !== 'straight' && (a.level ?? 0) < 100).map((a) => ({ value: a.type, label: `${getPitchTypeName(a.type)} ${a.level}` }))] };
  if (sub === 'form_change' && pitcher) return { store: 'form', title: '変えたいフォーム（未選択なら基礎体力）', options: [NONE, ...except(Object.entries(FORM_SHORT), player.pitching?.form)] };
  // ⚠ 野手のフォーム改造＝打撃フォーム（内外角の得手不得手が動く。`src/game/batterZone.js`）
  if (sub === 'form_change') return { store: 'stance', title: '打撃フォーム（オープン=内角が得意 / クローズ=外角が得意。未選択なら基礎体力）', options: [NONE, ...except(Object.entries(BATTING_STANCES).map(([k, v]) => [k, v.label]), battingStanceOf(player))] };
  if (sub === 'switch_hit') return { store: 'bats', title: '変えたい打席（未選択なら基礎体力）',
    options: [NONE, ...except([['right', '右打'], ['left', '左打'], ['switch', '両打']], player.batting?.bats || player.physical?.bats || 'right')] };
  return null;
}
