// ============================================================
// 順位の推移（先方 Issue #26 の5）。オンラインのビューに載せる（部ごと）。
// 計算は一人用と共通の `src/season/standingsTrend.js`（#32 の3 で移した。答えは前と同じ）。
// ここは部の並び（`PYRAMID_LEAGUES`）と、部の順位表の並べ方（`compareLeagueStanding`）を渡すだけ。
// ============================================================
import { PYRAMID_LEAGUES, compareLeagueStanding } from '../src/online/pyramidLeague.js';
import { standingsTrendOf as trendOf } from '../src/season/standingsTrend.js';

/**
 * @param schedule `league.season.schedule`
 * @param teamLeagues `{ 球団: 部の鍵 }`
 * @returns `{ [部の鍵]: { days, teams: { 球団: { r, w, l } } } }`（`src/season/standingsTrend.js`）
 */
export const standingsTrendOf = (schedule = [], teamLeagues = {}) =>
  trendOf(schedule, teamLeagues, { groups: PYRAMID_LEAGUES.map((l) => l.id), compare: compareLeagueStanding });

const cache = new WeakMap();
/** リーグが変わるまで覚えておく（日ごとに全試合をなめ直すので、参加者の人数ぶん作らない） */
export function standingsTrendFor(l) {
  const d = l.season?.currentDate;
  const key = `${l.revision}:${d?.month}:${d?.day}`;
  const hit = cache.get(l);
  if (hit?.key === key) return hit.value;
  const teamLeagues = Object.fromEntries((l.teams || []).map((t) => [t.name, t.league]));
  const value = standingsTrendOf(l.season?.schedule, teamLeagues);
  cache.set(l, { key, value });
  return value;
}
