// トライアウトの一覧・板・名簿に出す能力。評価は S〜F の字で見せる（細かい数字は詳細の窓）
import { getAbilityRank, getRankColor } from '../../utils/constants.js';

const bat = (key) => (p) => p.batting?.[key] || 0;
const pit = (key) => (p) => p.pitching?.[key] || 0;
export const TRYOUT_ABILITIES = {
  meet: { label: 'ミート', get: bat('meet') }, power: { label: 'パワー', get: bat('power') },
  speed: { label: '走力', get: (p) => p.physical?.speed || 0 }, arm: { label: '肩', get: (p) => p.physical?.arm || 0 },
  defense: { label: '守備', get: (p) => p.fielding?.defense || 0 }, eye: { label: '選球眼', get: bat('eye') },
  velocity: { label: '球速', get: pit('velocity'), vel: true }, control: { label: '制球', get: pit('control') },
  stamina: { label: 'スタミナ', get: pit('stamina'), sta: true }, spinRate: { label: '回転', get: (p) => p.pitching?.spinRate ?? 50 },
};
const FIELDER = ['meet', 'power', 'speed', 'arm', 'defense'];
const PITCHER = ['velocity', 'control', 'stamina', 'spinRate', 'arm'];
export const abilityKeysOf = (position) => (position === 'pitcher' ? PITCHER : FIELDER);

export function Grade({ ability, player }) {
  const rank = getAbilityRank(ability.get(player), ability.vel, ability.sta);
  return <b className={`grade ${getRankColor(rank)}`}>{rank}</b>;
}
/** 総合の札。S〜F で濃さが変わる */
export function OverallPlate({ value }) {
  const rank = getAbilityRank(value);
  return <span className={`overall-plate is-${rank}`}>{rank}</span>;
}
