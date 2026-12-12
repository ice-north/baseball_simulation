// リーグを作る（42球団の世界と最初の手続き）。入口は `server/leagueEngine.mjs`。
import '../engine-bootstrap.mjs';
import { numberLeagueTeams } from '../teamFace.mjs';
import { initializeTeamsForCount, LEAGUE_SETTINGS, TEAMS_DATA } from '../../src/teams-data.js';
import {
  initializeParallelWorldForIndependent,
  ensureUserIndependentLeagueTagged,
  applyIndependentRank,
} from '../../src/corporate/corporateInit.js';
import { createSeasonData } from '../../src/season/seasonManager.js';
import { generateAprilHighSchoolClass } from '../../src/season/yearProgressionSystem.js';
import { assignTeamControllers } from '../../src/game/teamControl.js';
import { setStaffIdCounter, setStaffNameHistory } from '../../src/corporate/staffData.js';
import { setPlayerIdCounter } from '../../src/state/playerIds.js';
import { captureWorld } from '../worldSnapshot.mjs';
import { ONLINE_SCHEMA, ONLINE_ENGINE_VERSION as ENGINE_VERSION } from '../../src/online/shared.js';
import { generatePyramidTeams, PYRAMID_TEAM_COUNT } from '../../src/online/pyramidLeague.js';
import { assertMemberCount, assignmentOrder } from '../../src/online/membership.js';
import { ensureCoaches } from '../coachEngine.mjs';
import { openPhase } from './phases.mjs';
import { seeded, createSchedule } from './shared.mjs';

export function createLeague({
  seed = 20261028,
  members,
  now = new Date().toISOString(),
}) {
  // ⚠ 人数は1〜42。0人は拒む（誰も居ないと停止も再開もできない）
  assertMemberCount(members);
  // ⚠ 42球団は seed から生成する。同じ seed なら必ず同じ世界になる
  const defs = generatePyramidTeams(seed);
  const names = defs.map((t) => t.name);
  // ⚠ 参加者は**下の階層から**割り当てる
  const order = assignmentOrder(defs);
  const league = {
    schema: ONLINE_SCHEMA,
    engineVersion: ENGINE_VERSION,
    id: 'pennant',
    seed,
    revision: 1,
    status: 'waiting',
    createdAt: now,
    updatedAt: now,
    nextAdvanceAt: null,
    // ⚠ 検証モード。ONの間だけ管理者が手で進められる。**既定はOFF**
    //    （管理者が好きな時に進められるのは多人数の対戦として公平ではない）
    testMode: false,
    // 階層リーグの球団表。参加者の割り当てと昇降格でこれを見る
    teams: defs,
    members: members.map((m, i) => ({
      userId: m.userId,
      label: m.label || `プレイヤー${i + 1}`,
      teamName: order[i].name,
      // ⚠ 来た時刻を入れる（無いと来なくなってもおるすばんにならない。`isAwayAt`）
      lastSeenAt: now,
    })),
    history: [],
    notices: [],
    // ⚠ トレードの置き場。無いと `league.trades.push` で落ちる
    trades: [],
    tradeSeq: 0,
  };
  const season = createSeasonData(1);
  season.settings = {
    ...season.settings,
    teamNames: names,
    teamsCount: PYRAMID_TEAM_COUNT,
    preset: 'pyramid',
    // ⚠ 試合数とターン数は `createSchedule` が入れる（日程と同じ場所で決める）。
    //    休養日のぶん試合数はターン数より少ない（規定打席などの基準になる）
    leagueFormat: 'single',
    playoffFormat: 'short',
    useDH: false,
  };
  league.season = season;
  seeded(league, 'create', () => {
    setPlayerIdCounter(0);
    setStaffIdCounter(5000);
    setStaffNameHistory([]);
    initializeTeamsForCount(
      PYRAMID_TEAM_COUNT,
      names,
      defs.map((t) => t.abbreviation),
    );
    LEAGUE_SETTINGS.useDH = false;
    LEAGUE_SETTINGS.maxExtraInnings = 12;
    initializeParallelWorldForIndependent('shikoku', names);
    ensureUserIndependentLeagueTagged(names, 'shikoku');
    // ⚠ **生成した球団の格付けを当て直すこと**。上の関数はプリセット定義と
    //    名前で照合するので、その場で作った球団名は全部 'D'（最弱）になる。
    //    初期トライアウトの候補の質はこの格付けで決まるため、リーグ全体の
    //    選手が弱くなっていた（実測でミート43.9→36.8、制球44.5→36.6）。
    for (const def of defs)
      applyIndependentRank(def.name, def.rank, 'pyramid');
    assignTeamControllers(
      TEAMS_DATA,
      league.members.map((m) => m.teamName),
    );
    generateAprilHighSchoolClass(1);
    season._highSchoolGenerated = true;
    createSchedule(season, defs);
    // ⚠ 開幕前は「どのセットを選ぶか」だけ。希望リストはシーズン後の
    //    トライアウトで使う（初期編成は置き換えた）
    openPhase(league, 'pack_select', now);
  });
  // 背番号（リーグの球団だけ。`teamFace.mjs`）
  numberLeagueTeams(league.season.settings.teamNames, TEAMS_DATA);
  league.game = captureWorld();
  // 指導者（監督・コーチ）。⚠ 世界とは別の保存（`league.coaches`）。種から決まる
  ensureCoaches(league);
  return league;
}
