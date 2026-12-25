// キャンプの札と机に出す能力。`trains`: その能力を伸ばす練習の対象名（TRAINING_MENUS の targets・SUB_TRAINING_MENUS）
const of = (group, key) => (p) => p[group]?.[key];
export const ABILITIES = {
  meet: { label: 'ミート', get: of('batting', 'meet') },
  power: { label: 'パワー', get: of('batting', 'power') },
  eye: { label: '選球眼', get: of('batting', 'eye') },
  bunt: { label: 'バント', get: of('batting', 'bunt') },
  speed: { label: '走力', get: of('physical', 'speed') },
  arm: { label: '肩', get: of('physical', 'arm') },
  defense: { label: '守備', get: of('fielding', 'defense') },
  clead: { label: 'Cリード', get: of('catching', 'lead') },
  velocity: { label: '球速', get: of('pitching', 'velocity'), vel: true },
  control: { label: '制球', get: of('pitching', 'control') },
  spinRate: { label: 'スピン', get: of('pitching', 'spinRate') },
  stamina: { label: 'スタミナ', get: of('pitching', 'stamina'), sta: true },
  bodyStamina: { label: '体力', get: of('physical', 'bodyStamina') },
  recovery: { label: '回復', get: of('physical', 'recovery') },
  muscle: { label: '体幹', get: of('physical', 'muscle') },
  dexterity: { label: '器用さ', get: of('physical', 'dexterity') },
};
/** 一覧の札に出すもの（守備位置の組ごと） */
export const ROW_KEYS = {
  pitcher: ['velocity', 'control', 'stamina', 'spinRate', 'arm', 'bodyStamina'],
  catcher: ['meet', 'power', 'speed', 'arm', 'defense', 'clead'],
  infield: ['meet', 'power', 'eye', 'speed', 'arm', 'defense'],
  outfield: ['meet', 'power', 'eye', 'speed', 'arm', 'defense'],
};
/** 机に出すもの */
export const DESK_KEYS = {
  pitch: ['velocity', 'control', 'stamina', 'spinRate', 'arm', 'defense', 'bodyStamina', 'recovery', 'muscle'],
  bat: ['meet', 'power', 'eye', 'speed', 'arm', 'defense', 'bunt', 'dexterity', 'clead', 'bodyStamina', 'recovery', 'muscle'],
};
const SUB_TRAINS = {
  physique: ['bodyStamina', 'muscle'], weight: ['muscle', 'power', 'arm'], stretch: ['recovery'], clead_study: ['clead'],
  long_throw: ['arm'], eye: ['eye'], spin_analysis: ['spinRate'], subposition: ['defense'],
};
const EXTRA = { steal: '盗塁', newpitch: '新しい変化球' };

/** この練習で伸びる能力の鍵 */
export const trainsMain = (menu) => menu?.targets || [];
export const trainsSub = (key) => SUB_TRAINS[key] || [];
export const trainsText = (keys) => keys.map((k) => ABILITIES[k]?.label || EXTRA[k]).filter(Boolean).join('・');
