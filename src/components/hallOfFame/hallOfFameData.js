// 球団史（`HallOfFameScreen.jsx`）の表の決まり（NPB 12球団の並び・指名の巡目・出どころの名前・通算防御率の規定）。

import { npbRow } from '../../season/npbTeams.js';

const NPB_TEAMS_CE = [
  npbRow({ color: '#FF6600', ink: '#0e2438', flag: 'giants' }),
  npbRow({ color: '#FFD700', ink: '#0e2438', flag: 'tigers' }),
  npbRow({ color: '#003DA5', flag: 'baystars' }),
  npbRow({ color: '#CC0000', flag: 'carp' }),
  npbRow({ color: '#003DA5', flag: 'dragons' }),
  npbRow({ color: '#006633', flag: 'swallows' }),
];

const NPB_TEAMS_PA = [
  npbRow({ color: '#DAA520', ink: '#0e2438', flag: 'hawks' }),
  npbRow({ color: '#002D62', flag: 'buffaloes' }),
  npbRow({ color: '#003366', flag: 'lions' }),
  npbRow({ color: '#8B0000', flag: 'eagles' }),
  npbRow({ color: '#5f6368', flag: 'marines' }),
  npbRow({ color: '#004080', flag: 'fighters' }),
];

export const NPB_TEAMS_GRID = [
  NPB_TEAMS_CE[0], NPB_TEAMS_CE[1], NPB_TEAMS_PA[0], NPB_TEAMS_PA[1],
  NPB_TEAMS_CE[2], NPB_TEAMS_CE[3], NPB_TEAMS_PA[2], NPB_TEAMS_PA[3],
  NPB_TEAMS_CE[4], NPB_TEAMS_CE[5], NPB_TEAMS_PA[4], NPB_TEAMS_PA[5],
];

export const ROUND_ORDER = ['ドラフト1位', 'ドラフト2位', 'ドラフト3位', 'ドラフト4位', 'ドラフト5位', 'ドラフト6位', '育成指名'];

export const SOURCE_LABELS = { highschool: '高校', university: '大学', corporate: '社会人', independent: '独立' };

// ドラフトの記録の出どころ。大学のチームに所属していた選手は 'university_team'
// で入る（src/season/npbDraft.js）ので、表示と集計では「大学」に寄せる。
export const sourceKey = (source) => (source === 'university_team' ? 'university' : source);

// 通算防御率の規定（アウト数。10回）
export const MIN_ERA_OUTS = 30;
