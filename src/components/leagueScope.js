// 「自リーグ」に入るチームと、規定打席・規定投球回（選手成績・能力ランキング・日程画面の個人成績で共用）。
import { TEAMS_DATA } from '../teams-data.js';
import { qualifiedPA, qualifiedOuts, plateAppearances } from '../season/seasonManager.js';
import { shownSeason } from '../season/shownStats.js';

/**
 * 自リーグのチーム名の集まり。順位表に載っているチーム（`settings.teamNames` は社会人／大学では自チームしか
 * 持たないので使えない）。リーグ戦の無い社会人は、同じ地区の同じ種別（企業／クラブ）のチーム。
 * 空の集まりは「絞らない」と読む
 */
export function leagueTeamsOf(seasonData, userTeamName) {
  const names = new Set([...(seasonData?.standings || []), ...(seasonData?.springStandings || [])].map(s => s.team));
  const mine = TEAMS_DATA[userTeamName]?.corporateData;
  if (names.size === 0 && mine?.region) {
    for (const [name, team] of Object.entries(TEAMS_DATA)) {
      if (team.corporateData?.region === mine.region && team.corporateData.type === mine.type) names.add(name);
    }
  }
  return names;
}

/** 「自リーグ」の札（社会人はリーグが無いので「同じ地区」） */
export const leagueScopeLabel = (seasonData) => (seasonData?.settings?.corporateMode ? '同じ地区' : '自リーグ');

/**
 * 規定に届いたか。リーグ戦のあるモードは順位表の試合数、社会人はそのチームがここまでに戦った試合数
 * （いちばん多く出た選手の試合数）で決める。
 * @returns {{ note: string, bat: (p, teamKey) => boolean, pit: (p, teamKey) => boolean }}
 */
export function qualifierOf(seasonData) {
  const reachBat = (p, min) => plateAppearances(shownSeason(p)?.batting) >= min;
  const reachPit = (p, min) => (shownSeason(p)?.pitching?.inningsPitched || 0) >= min;
  if (seasonData?.settings?.corporateMode && !seasonData?.standings?.length) {
    const games = {};
    const gamesOf = (key) => (games[key] ??= Math.max(1, ...(TEAMS_DATA[key]?.players || [])
      .map(p => Math.max(shownSeason(p)?.batting?.games || 0, shownSeason(p)?.pitching?.games || 0))));
    return {
      note: '規定はチームの試合数 × 打席3.1・投球1回',
      bat: (p, key) => reachBat(p, qualifiedPA(gamesOf(key))),
      pit: (p, key) => reachPit(p, qualifiedOuts(gamesOf(key))),
    };
  }
  const total = seasonData?.settings?.gamesPerSeason || 60;
  const played = Math.max(...(seasonData?.standings || []).map(s => s.gamesPlayed || 0), 1);
  const progress = Math.min(played / total, 1);
  const pa = qualifiedPA(total, progress), outs = qualifiedOuts(total, progress);
  return {
    note: `規定打席${pa} / 規定投球${Math.floor(outs / 3)}回`,
    bat: (p) => reachBat(p, pa),
    pit: (p) => reachPit(p, outs),
  };
}
