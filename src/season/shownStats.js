// 画面に出す今季成績（一人用）。
// 自分が試合をしない球団の今季成績は、年度更新で1年ぶんをまとめて作る（`yearEnd/parallelWorldStats.js`。引退・成長・
// 通算が読むので、入れる時期と量は変えない）。そのまま出すと4月1日に90試合ぶんの成績が並ぶので、
// 画面では日付の進みに合わせた分だけを見せる（監査 2026-12-22 D3）。
// ⚠ 保存する成績（`player.seasonStats`）は変えない。画面・新聞だけがここを通す。
// ⚠ 本物の試合（都市対抗など）の成績は作り物の上に足されるので、作った分（`seasonStats.made`）だけを割り引く。
//    印の無い成績（自分のリーグ・前からあるセーブのその年）はそのまま出す。

const KEYS = {
  batting: ['games', 'atBats', 'hits', 'homeruns', 'rbis', 'walks', 'strikeouts', 'doubles', 'triples', 'stolenBases', 'caughtStealing', 'sacrificeBunts'],
  pitching: ['games', 'gamesStarted', 'gamesRelieved', 'inningsPitched', 'wins', 'losses', 'saves', 'earnedRuns', 'strikeouts', 'walks', 'hits', 'homeruns', 'battersFaced'],
};

/** 作った成績の量を選手に覚えさせる。`kind`: 'u' 大学（春と秋）・'i' 独立・'c' 社会人とクラブ。全選手に付くので短い形にする */
export function markMade(player, kind) {
  const type = player.position === 'pitcher' ? 'pitching' : 'batting';
  const line = player.seasonStats[type];
  player.seasonStats.made = [kind, ...KEYS[type].map(k => line[k] || 0)];
}

const dayOf = (month, day) => (month - 1) * 30.4 + day;
const ramp = (at, from, to) => Math.min(1, Math.max(0, (at - from) / (to - from)));

/** その日までに、1年ぶんの何割を終えたか（0〜1） */
export function seasonShare(kind, date) {
  if (!date?.month) return 1;
  const at = dayOf(date.month, date.day || 1);
  if (kind === 'u') return ramp(at, dayOf(4, 8), dayOf(5, 31)) / 2 + ramp(at, dayOf(9, 1), dayOf(10, 25)) / 2;
  if (kind === 'i') return ramp(at, dayOf(4, 1), dayOf(9, 25));
  return ramp(at, dayOf(4, 1), dayOf(10, 20));
}

let shownDate = null;
/** いま画面に出している日（App が描くたびに渡す。無ければ割り引かない＝オンライン） */
export const setShownDate = (date) => { shownDate = date || null; };

/** 画面に出す今季成績（`player.seasonStats` と同じ形） */
export function shownSeason(player, date = shownDate) {
  const stats = player?.seasonStats;
  const made = stats?.made;
  if (!made) return stats;
  const share = seasonShare(made[0], date);
  if (share >= 1) return stats;
  const type = player.position === 'pitcher' ? 'pitching' : 'batting';
  const line = { ...stats[type] };
  // 1試合ぶんに届かないうちは、打数だけが先に出ないように全部を0にする
  const none = Math.floor(made[1] * share) === 0;
  KEYS[type].forEach((key, i) => {
    const full = made[i + 1];
    line[key] = (line[key] || 0) - full + (none ? 0 : Math.floor(full * share));
  });
  return { ...stats, [type]: line };
}
