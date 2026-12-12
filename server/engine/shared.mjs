// オンラインのリーグエンジンの共通の小道具（乱数の固定・世界の読み書き・参加者の球団・日程）。
// 入口は `server/leagueEngine.mjs`（ほかのファイルはそこから読む）。
import '../engine-bootstrap.mjs';
import { TEAMS_DATA } from '../../src/teams-data.js';
import { initializeStandings } from '../../src/season/seasonManager.js';
import { withSeededRandom, hashSeed } from '../../src/game/rng.js';
import { assignTeamControllers } from '../../src/game/teamControl.js';
import { captureWorld, restoreWorld } from '../worldSnapshot.mjs';
import { teamLabelIn } from '../social.mjs';
import { ROSTER_STANDARD, requireOnline, assertLeagueVersion } from '../../src/online/shared.js';
import { pyramidSeasonSchedule, SEASON_TURNS, gamesPerTeam } from '../../src/online/pyramidLeague.js';
import { packsForMember } from '../../src/online/rosterPack.js';

export const clone = (value) => JSON.parse(JSON.stringify(value));

export const quiet = (fn) => {
  const log = console.log;
  console.log = () => {};
  try {
    return fn();
  } finally {
    console.log = log;
  }
};

export const seeded = (league, key, fn) =>
  quiet(() =>
    withSeededRandom(
      hashSeed(`${league.seed}:${league.season.year}:${key}`),
      fn,
    ),
  );

/**
 * トライアウトで自動で埋める人数（名簿の合計）。人の球団は標準の26人、CPU球団は26か27人。
 *
 * ⚠ 先方要望（2026-11-16）: 枠は28人まで（複数人のトレードのため）、CPUは26〜27人を基本。
 *    CPUの27人目はリーグの種×年×球団のハッシュで決める（乱数を引かない＝同じ年度をやり直せば同じ）。
 * ⚠ 人の球団は**獲得する人数を自分で決めたときだけ**27・28人まで取れる（`signTotal`）
 */
export function autoRosterTarget(league, teamName) {
  if (league.members.some((m) => m.teamName === teamName)) return ROSTER_STANDARD;
  return ROSTER_STANDARD + (hashSeed(`${league.seed}:${league.season.year}:roster:${teamName}`) % 2);
}

// ⚠ **`generateFullSeasonSchedule` は使えない**。`leagueFormat` が
//    `'single'` か `'two'` の2通りしか対応しておらず、7リーグを組めない
//    （実装を読んで確認した）。階層リーグの日程は `pyramidSeasonSchedule`
//    （1ターン＝1日＝全球団が1試合）で組む。
// ⚠ 順位表は**平たい配列のまま**でよい。更新は球団名で行われるので、
//    リーグ分けは表示と昇降格のときだけ見ればよい。
export function createSchedule(season, teams) {
  // ⚠ **渡し忘れを黙って通さない**。以前は undefined が渡ると
  //    `pyramidSchedule` の中で「undefined の filter」で落ち、
  //    どこの呼び出しが悪いのか分からなかった。
  requireOnline(
    Array.isArray(teams) && teams.length > 0,
    '日程を組むには球団表が必要です',
  );
  season.schedule = pyramidSeasonSchedule(teams, {
    year: season.currentDate.year,
  });
  season.standings = initializeStandings(season.settings.teamNames);
  // ⚠ **ターン数と試合数は、日程を組んだときに書き留めること**。進行中の
  //    シーズンは組んだ日程のまま終わるので、`SEASON_TURNS` を変えた直後に
  //    画面が「第121ターン / 160」のような、日程に無い数を出してしまう。
  //    書き留めておけば、古いリーグは120のまま最後まで、次の年から160になる。
  season.settings.seasonTurns = SEASON_TURNS;
  season.settings.gamesPerSeason = gamesPerTeam();
}

/**
 * 途中参加した人に見せるセットのid。**検査用ではなく命令の検証に使う**。
 * ⚠ セットは保存していない（種から作り直す）ので、選択が正しいかは
 *    ここで作り直して確かめるしかない。
 */
export function packIdsFor(member) {
  return packsForMember(member).map((p) => p.id);
}

/**
 * 途中参加して、まだセットが名簿に入っていない人か。
 * その球団は次のキャンプまでCPUが動かし、名簿はキャンプでセットに入れ替わる。
 */
export const hasPendingPack = (league, teamName) =>
  (league.members || []).some((m) => m.teamName === teamName && m.packSeed);

/** 今季の試合がまだ1つも無いか（開幕前。年度更新で `season.results` は空になる） */
export const seasonNotStarted = (league) => !(league.season?.results || []).length;

/** 今季の試合が済んだか（最後の日程の後。ストーブリーグの間） */
export const seasonFinished = (league) => !!league.season?._draftDone;

// ============================================================
// トレード
// ============================================================

/** その人の球団。⚠ 参加者でなければ止める（CPU球団は交渉しない） */
export function memberTeam(league, userId) {
  const member = (league.members || []).find((m) => m.userId === userId);
  requireOnline(member, '参加者ではありません', 403);
  const team = TEAMS_DATA[member.teamName];
  requireOnline(team, '球団が見つかりません', 409);
  return { member, team };
}

/**
 * ⚠ **初期メンバーの入れ替えを待っている球団とはトレードしない**。
 *    途中参加した人の名簿は、次のキャンプの後に選んだセットで丸ごと
 *    置き換わる（`applyPendingPacks`）。その前にトレードすると、受け取った
 *    選手は置き換えで消え、出した選手だけが相手に残る（選手が1人ずつ
 *    リーグから消えていく）。
 */
export function assertNoPendingPack(league, teamNames) {
  for (const name of teamNames)
    requireOnline(
      !hasPendingPack(league, name),
      `${teamLabelIn(league, name)}は開幕前に初期メンバーへ入れ替わるため、それまではトレードできません`,
      409,
    );
}

/**
 * リーグ1つぶんの世界の種を、作った時刻から作る。
 *
 * ⚠ **`createLeague` の既定値は変えない**。既定の種（20261028）の世界で
 *    キャンプの成長量や覚醒率を合わせてあり（`online-camp-check`）、
 *    既定を動かすとその数値の検査がまとめて動く。本物のリーグはこの関数の種で
 *    作るので、`online-camp-check` は別の種の世界でも効きと伸びの大きさを見張る。
 * ⚠ 呼ぶ側が時刻を固定していれば同じ世界になる（検査のリーグは時計を
 *    固定しているので再現する）。本番は作るたびに別の顔ぶれになる。
 */
export const worldSeedFromTime = (now) => hashSeed(`world:${now}`);

// `take`: 写しを複製せずに渡す（`restoreWorld` の説明を参照）。最後に
// `league.game = captureWorld()` で差し替える呼び出しだけが使ってよい。
/**
 * 世界を保存の形へ書き戻す。⚠ `TEAMS_DATA` を触ったら必ず呼ぶこと
 *    （触っただけでは保存に載らない）。
 */
export function captureLeagueWorld() {
  return captureWorld();
}

export function loadLeagueWorld(league, { take = false } = {}) {
  assertLeagueVersion(league);
  restoreWorld(league.game, { take });
  assignTeamControllers(
    TEAMS_DATA,
    league.members.map((m) => m.teamName),
  );
}
