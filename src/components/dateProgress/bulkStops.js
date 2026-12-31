// 「1週間」「1か月」が、大事な日の**前の日**に止まるための判定と、上の帯に出す言葉。
// ⚠ 当日に止まるのはここでは決めない（`handleProgressDate` が窓を出して引き止める。それが唯一の正本）。
//    ここは、準備のできる前の日に一度止まるための追加だけ。
import { advanceDate, compareDates } from '../../season/seasonManager.js';
import { getModeCapabilities } from '../../game/modeCapabilities.js';
import { PHASE_EVENT_INFO, isSummerCampDay, phaseEventOn } from '../../season/phaseEvents.js';
import { cupShort } from '../../season/cupNames.js';
import { cupDebutOn } from './nextFixture.js';

/** 明日が大事な日なら `{ title, text }`。`nextUserGame` は次の自分の日程表の試合 */
export function stopBefore(seasonData, userTeamName, nextUserGame) {
  const tomorrow = advanceDate(seasonData.currentDate, 1);
  const { university, corporate } = getModeCapabilities(seasonData.settings);
  if (university && isSummerCampDay(seasonData, tomorrow)) {
    return { title: '明日から夏季合宿', text: 'クールごとに練習を選んで、秋へ向けて選手を伸ばします。' };
  }
  const event = phaseEventOn(tomorrow, { university, corporate, club: !!seasonData.settings?.clubMode });
  if (event) return { title: `明日は${PHASE_EVENT_INFO[event].label}`, text: PHASE_EVENT_INFO[event].desc };
  const debut = cupDebutOn(seasonData, tomorrow, userTeamName);
  if (debut) {
    return { title: `明日から${debut.cup}`, text: `初戦の相手は${debut.opponent || '、別の組の勝者'}です。打順と投手起用を確かめておけます。` };
  }
  // 9月の大会は、組み合わせができる9月1日にもう試合があるので、組み合わせを待たずに止まる
  const autumn = seasonData.settings?.clubMode ? 'club' : 'nihon';
  if (corporate && tomorrow.month === 9 && tomorrow.day === 1) {
    return { title: `明日から${cupShort(autumn)} 地区予選`, text: '組み合わせは明日決まります。打順と投手起用を確かめておけます。' };
  }
  if (nextUserGame?.playoffRound && compareDates(nextUserGame.date, tomorrow) === 0
    && !(seasonData.schedule || []).some((g) => g.seriesId === nextUserGame.seriesId && g.playoffRound && g.result)) {
    const rival = nextUserGame.home === userTeamName ? nextUserGame.away : nextUserGame.home;
    return { title: `明日からプレーオフ ${nextUserGame.playoffRound === 'semi' ? '準決勝' : '決勝'}`, text: `相手は${rival}です。打順と投手起用を確かめておけます。` };
  }
  return null;
}
