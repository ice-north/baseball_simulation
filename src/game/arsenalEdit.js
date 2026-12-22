// 選手を手で直す画面（箱庭・セーブ編集）の変化球の欄。試合と表示が読む `pitching.arsenal` をそのまま直す
// （前は、どこも読まない `breaking1〜3` に書いていて、直しても試合にも表示にも出なかった）。
import { BALL_EFFECTS } from '../utils/constants.js';

/** 選べる変化球（ストレート以外） */
export const BREAKING_TYPES = Object.keys(BALL_EFFECTS).filter(t => t !== 'straight');
const MIN_SLOTS = 3;

/** 欄に並べる変化球。空いている欄は null（いつも3つ以上） */
export function breakingSlots(arsenal) {
  const balls = (arsenal || []).filter(a => a.type !== 'straight');
  while (balls.length < MIN_SLOTS) balls.push(null);
  return balls;
}

/** `slot` 番目の変化球を替える。`type` が空なら外す。ほかの球とストレートは変えない */
export function editBreaking(arsenal, slot, { type, level }) {
  const list = arsenal || [];
  const old = breakingSlots(list)[slot];
  if (!type) return old ? list.filter(a => a !== old) : list;
  if (old) return list.map(a => (a === old ? { ...a, type, level } : a));
  const id = Math.max(0, ...list.map(a => a.id || 0)) + 1;
  return [...list, { id, type, level }];
}
