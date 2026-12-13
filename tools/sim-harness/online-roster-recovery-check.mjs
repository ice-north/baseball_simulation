import assert from 'node:assert/strict';
import { ROSTER_STANDARD } from '../../src/online/shared.js';
import {
  createLeague,
  defaultPhasePlan,
  submitPhase,
  advanceLeagueDay,
} from '../../server/leagueEngine.mjs';
import { submitDefaults, stepKindOf, stepPhaseId } from './lib/leagueDays.mjs';
const now = '2026-10-28T00:00:00.000Z';
const league = createLeague({
  members: [{ userId: 'a' }, { userId: 'b' }],
  now,
});
// ⚠ ストーブリーグ（契約更改とトライアウトを1つに）は段ごとに出す（`submitDefaults`）
const resolveDefaults = () => submitDefaults(league, now);
resolveDefaults();
resolveDefaults();
// ドラフトで人数が減った状態のfixture。日付を飛ばす通年受入ではない。
const member = league.members[0];
const roster = league.game.teams[member.teamName];
roster.players = roster.players
  .filter((p) => p.position !== 'pitcher')
  .slice(0, 4);
league.season.currentDate = { year: 2024, month: 11, day: 8 };
league.season.phase = 'off_season';
advanceLeagueDay(league, 'recovery:contract', now);
// 11/9 にストーブリーグ（契約更改とトライアウトを1つに）が開き、人の球団は契約更改の段から
assert.ok(league.phase?.stove, '試合のない日は編成不足でもストーブリーグまで進める');
assert.equal(stepKindOf(league, member.teamName), 'contract');
assert.throws(
  () =>
    submitPhase(
      league,
      'a',
      {
        phaseId: stepPhaseId(league, member.teamName),
        plan: { releaseIds: [roster.players[0].id] },
        ready: true,
      },
      now,
    ),
  /新たな退団/,
);
submitPhase(
  league,
  'a',
  { phaseId: stepPhaseId(league, member.teamName), plan: { releaseIds: [] }, ready: true },
  now,
);
submitPhase(
  league,
  'b',
  {
    phaseId: stepPhaseId(league, league.members[1].teamName),
    plan: defaultPhasePlan(league, league.members[1].teamName),
    ready: true,
  },
  now,
);
// 契約更改を確定したら、同じ手続きのままトライアウトの段へ
assert.equal(stepKindOf(league, member.teamName), 'tryout');
resolveDefaults();
assert.equal(league.phase, null, 'ストーブリーグが締め切れない');
const recovered = league.game.teams[member.teamName];
// ⚠ 人の球団が人数を決めなければ標準の人数（`ROSTER_STANDARD`）まで埋まる（上限 `ROSTER_LIMIT` ではない）。
//    直に書くと枠を変えたときに取り残される
assert.equal(recovered.players.length, ROSTER_STANDARD);
assert.ok(recovered.players.some((p) => p.position === 'pitcher'));
assert.ok(recovered.players.some((p) => p.position === 'catcher'));
console.log(
  'online-roster-recovery-check PASS（ドラフト後4人・投手不在→契約確認→補強で標準の人数まで）',
);
