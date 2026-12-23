// 自チームの次の試合（リーグ戦と大会のうち早い方）。日程画面の一番上の帯と「次の試合まで」が使う。読むだけ。
import { advanceDate, compareDates } from '../../season/seasonManager.js';
import { findTodaysTournamentMatches } from './todaysTournamentMatches.js';

const LOOK_AHEAD = 45;

/** @returns {{ days: number, date: object, away: string, home: string, label: string, cup: object|null } | null} */
export function nextFixtureOf(seasonData, userTeamName, nextUserGame) {
  let date = seasonData?.currentDate;
  if (!date) return null;
  for (let days = 0; days <= LOOK_AHEAD; days++) {
    const cup = findTodaysTournamentMatches({ ...seasonData, currentDate: date }, userTeamName)[0];
    if (cup) return { days, date, away: cup.opponent, home: userTeamName, label: cup.label, cup };
    if (nextUserGame && compareDates(date, nextUserGame.date) === 0) {
      return { days, date, away: nextUserGame.away, home: nextUserGame.home, cup: null,
        label: nextUserGame.playoffRound ? (nextUserGame.playoffRound === 'semi' ? 'プレーオフ 準決勝' : 'プレーオフ 決勝') : 'リーグ戦' };
    }
    date = advanceDate(date, 1);
  }
  return null;
}
