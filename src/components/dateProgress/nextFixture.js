// 自チームの次の試合（リーグ戦と大会のうち早い方）。日程画面の一番上の帯と「次の試合まで」が使う。読むだけ。
import { advanceDate, compareDates } from '../../season/seasonManager.js';
import { getRoundName } from '../../corporate/toshitaikou.js';
import { cupShort } from '../../season/cupNames.js';
import { findTodaysTournamentMatches } from './todaysTournamentMatches.js';

const LOOK_AHEAD = 45;

// 自チームが残っているかもしれない組み合わせ表と、その呼び名
function openBrackets(sd) {
  const list = [];
  const add = (bracket, label) => { if (bracket?.rounds) list.push({ bracket, label }); };
  const td = sd.toshitaikou;
  if (td?.generated && !td.qualifiersDone) {
    for (const q of Object.values(td.qualifiers || {})) { add(q.mainBracket, `${cupShort('toshi')} 地区予選`); add(q.losersBracket, `${cupShort('toshi')} 地区予選 敗者復活`); }
  }
  if (td?.mainTournament && td.phase !== 'done') add(td.mainTournament.bracket, `${cupShort('toshi')} 本戦`);
  const rt = sd.regionalTournament;
  const region = rt?.generated && rt.phase !== 'done' ? rt.brackets?.[rt.userRegionId] : null;
  if (region && region.phase !== 'done') add(region.bracket, `地域トーナメント ${region.regionName}`);
  for (const [cup, name] of [[sd.nihonSenshuken, cupShort('nihon')], [sd.clubSenshuken, cupShort('club')]]) {
    if (!cup?.generated || cup.phase === 'done') continue;
    const q = cup.phase !== 'main' ? cup.qualifiers?.[cup.userRegionId] : null;
    if (q && q.phase !== 'done') { add(q.mainBracket, `${name} 地区予選`); add(q.losersBracket, `${name} 地区予選 敗者復活`); }
    if (cup.phase === 'main' && cup.mainTournament?.phase !== 'done') add(cup.mainTournament?.bracket, `${name} 本戦`);
  }
  for (const [cup, name] of [[sd.universityChampionship, cupShort('uniSpring')], [sd.meijiJingu, cupShort('uniAutumn')]]) {
    if (cup?.generated && cup.phase !== 'done') add(cup.bracket, name);
  }
  return list;
}

/**
 * その日にある自チームの大会の試合。**相手がまだ決まっていない試合（別の組の勝者待ち）も返す**（`opponent` は null）。
 * ⚠ 以前は相手の決まった試合だけを数え、シードの社会人チームは開幕の日の帯が「この先に決まっている試合はありません」、
 *    「次の試合まで」も押せなかった。大学の全国大会は数えてもいなかった（監査 2026-12-28）
 */
function cupMatchOn(brackets, date, userTeamName) {
  for (const { bracket, label } of brackets) {
    for (let r = 0; r < bracket.rounds.length; r++) {
      for (let m = 0; m < bracket.rounds[r].length; m++) {
        const match = bracket.rounds[r][m];
        if (match.winner || match.isBye || (match.team1 !== userTeamName && match.team2 !== userTeamName)) continue;
        const on = bracket.matchDates?.[r]?.[m] || bracket.roundDates?.[r];
        if (!on || compareDates(on, date) !== 0) continue;
        return { opponent: (match.team1 === userTeamName ? match.team2 : match.team1) || null, label: `${label} ${getRoundName(bracket, r)}`, match, bracket, cup: label };
      }
    }
  }
  return null;
}

/**
 * その日が、自チームのその大会（地区予選・本戦はそれぞれ別）の初戦なら `{ cup, opponent }`。違えば null。
 * 敗者復活は、負けてすぐ続く試合なので初戦とみなさない
 */
export function cupDebutOn(seasonData, date, userTeamName) {
  const hit = cupMatchOn(openBrackets(seasonData).filter((b) => !b.label.endsWith('敗者復活')), date, userTeamName);
  if (!hit) return null;
  const begun = hit.bracket.rounds.flat().some((m) => m.winner && !m.isBye && (m.team1 === userTeamName || m.team2 === userTeamName));
  return begun ? null : { cup: hit.cup, opponent: hit.opponent };
}

/** `away` は相手が決まっていないとき null。@returns {{ days: number, date: object, away: string|null, home: string, label: string, cup: object|null } | null} */
export function nextFixtureOf(seasonData, userTeamName, nextUserGame) {
  let date = seasonData?.currentDate;
  if (!date) return null;
  const brackets = openBrackets(seasonData);
  for (let days = 0; days <= LOOK_AHEAD; days++) {
    const cup = findTodaysTournamentMatches({ ...seasonData, currentDate: date }, userTeamName)[0]
      || cupMatchOn(brackets, date, userTeamName);
    if (cup) return { days, date, away: cup.opponent, home: userTeamName, label: cup.label, cup };
    if (nextUserGame && compareDates(date, nextUserGame.date) === 0) {
      return { days, date, away: nextUserGame.away, home: nextUserGame.home, cup: null,
        label: nextUserGame.playoffRound ? (nextUserGame.playoffRound === 'semi' ? 'プレーオフ 準決勝' : 'プレーオフ 決勝') : 'リーグ戦' };
    }
    date = advanceDate(date, 1);
  }
  return null;
}
