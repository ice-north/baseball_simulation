// トライアウトの候補の見方（一人用）: 総合・所属・伸びしろの札・うちの選手の中での順番。乱数は引かない
import { getPositionSortIndex, mentalScore } from '../utils/constants.js';

export const groupOf = (position) => {
  if (position === 'pitcher' || position === 'catcher') return position;
  if (['first', 'second', 'third', 'short'].includes(position)) return 'infielder';
  return ['left', 'center', 'right'].includes(position) ? 'outfielder' : 'all';
};

export const fielderOverall = (p) => Math.round(((p.batting?.meet || 0) + (p.batting?.power || 0) + (p.physical?.speed || 0) + (p.physical?.arm || 0) + (p.fielding?.defense || 0)) / 5);
export const pitcherOverall = (p) => Math.round((((p.pitching?.velocity || 130) - 115) * 2.5 + (p.pitching?.control || 50) + (p.pitching?.stamina || 100) / 2) / 3);
export const overallOf = (p) => (p.position === 'pitcher' ? pitcherOverall(p) : fielderOverall(p));

/** 所属（出身・前所属） */
export function affiliationOf(p) {
  if (p._tryoutSource === 'club') return p._previousClub || 'クラブ';
  if (p._tryoutSource === 'university') return p.universityTeamName || p.universityName || '大学';
  if (p._tryoutSource === 'highschool') return p.highSchool?.name || '高校';
  if (p.isReleasedCandidate) return p.previousTeam || '自由契約';
  if (p.highSchool?.name) return p.highSchool.name;
  return p.careerHistory?.length ? p.careerHistory[p.careerHistory.length - 1].label : '—';
}

/** どこから来た選手か（札） */
export function sourceOf(p) {
  if (p._tryoutSource === 'club') return { key: 'club', label: 'クラブ', title: `クラブチーム${p._previousClub ? `（${p._previousClub}）` : ''}` };
  if (p._tryoutSource === 'university') return { key: 'university', label: '大卒', title: '大学4年生（卒業予定）' };
  if (p._tryoutSource === 'highschool') return { key: 'highschool', label: '高卒', title: '高校卒業予定' };
  if (p.isReleasedCandidate) return { key: 'free', label: 'FA', title: `前所属: ${p.previousTeam || '不明'} / 解雇 ${p.releasedYear || '?'}年目` };
  return p.isNewcomer ? { key: 'new', label: '新人', title: '新規候補' } : null;
}

/** スカウトの言葉から、伸びしろの札。スカウトが何も言わなかった選手には出さない（言わなかったことが答えになる） */
export function promiseOf(comment) {
  if (!comment?.potentialHint) return null;
  const n = comment.potentialLevel;
  if (n >= 5) return { key: 'star', label: '大器' };
  if (n >= 4) return { key: 'up', label: '伸びしろ' };
  if (n <= 1) return { key: 'top', label: '天井近い' };
  return n <= 2 ? { key: 'now', label: '即戦力型' } : null;
}

/** 同じ組（投手・捕手・内野手・外野手）のうちの選手に混ぜたときの順番 `{ rank, of, rows }`（rows は総合の高い順） */
export function standingOf(candidate, players) {
  const group = groupOf(candidate.position);
  const mates = players.filter((p) => p.id !== candidate.id && groupOf(p.position) === group);
  const rows = [candidate, ...mates].map((p) => ({ player: p, value: overallOf(p) })).sort((a, b) => b.value - a.value);
  return { rank: rows.findIndex((r) => r.player === candidate) + 1, of: rows.length, rows };
}

const VALUES = {
  name: (p) => p.name, age: (p) => p.age || 20, position: (p) => getPositionSortIndex(p.position),
  meet: (p) => p.batting?.meet || 0, power: (p) => p.batting?.power || 0, speed: (p) => p.physical?.speed || 0, arm: (p) => p.physical?.arm || 0, defense: (p) => p.fielding?.defense || 0,
  velocity: (p) => p.pitching?.velocity || 0, control: (p) => p.pitching?.control || 0, stamina: (p) => p.pitching?.stamina || 0, spinRate: (p) => p.pitching?.spinRate ?? 50,
  mental: mentalScore, fielderOverall, pitcherOverall, overall: overallOf,
};
// 投手だけ・野手だけに出す能力。混ざった一覧をこれで並べ替えたら、その能力を出していない選手は向きによらず後ろ
const ONLY = { velocity: true, control: true, stamina: true, spinRate: true, meet: false, power: false, speed: false, defense: false };
/** 候補の並べ替え。`squad` は「うちで何番手か」（rank）のときだけ使う */
export function sortCandidates(list, key, dir, squad = []) {
  const ranks = key === 'rank' ? new Map(list.map((p) => [p, standingOf(p, squad).rank])) : null;
  const value = ranks ? (p) => ranks.get(p) : VALUES[key] || overallOf, sign = dir === 'desc' ? -1 : 1;
  const missing = (p) => (key in ONLY && ONLY[key] !== (p.position === 'pitcher') ? 1 : 0);
  return [...list].sort((a, b) => {
    if (missing(a) !== missing(b)) return missing(a) - missing(b);
    const x = value(a), y = value(b);
    return sign * (typeof x === 'string' ? x.localeCompare(y) : x - y) || overallOf(b) - overallOf(a);
  });
}

/** 体つき・器用さの札（スカウトの言葉から） */
export function talentOf(comment) {
  const t = comment?.talentHint || '';
  if (!t) return null;
  if (t.includes('線が細')) return { key: 'weak', label: '線が細い' };
  if (t.includes('不器用')) return { key: 'weak', label: '不器用' };
  if (t.includes('兼ね備え')) return { key: 'good', label: '体格と器用さ' };
  return { key: 'good', label: t.includes('器用') || t.includes('センス') ? '器用' : '体格' };
}
