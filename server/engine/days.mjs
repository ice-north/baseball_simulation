// 1日を進める（試合・大会・裏の世界・ドラフト・おるすばん）。入口は `server/leagueEngine.mjs`。
import '../engine-bootstrap.mjs';
import { numberLeagueTeams } from '../teamFace.mjs';
import { PLAYOFF_REPLAY, schedulePlayoffReplay } from '../playoffReplay.mjs';
import { selectHonors } from '../seasonAwards.mjs';
import { recordMilestones, recordKoshien, recordGrandChampionship } from '../chronicle.mjs';
import { TEAMS_DATA } from '../../src/teams-data.js';
import { updateAllTeamReputations } from '../../src/corporate/corporateInit.js';
import { SEASON_PHASES, getPlayoffChampion, getNPBDraftDay } from '../../src/season/seasonManager.js';
import { getScheduleByDate } from '../../src/season/scheduleGenerator.js';
import { progressDate, handlePhaseTransition } from '../../src/season/dateProgression.js';
import { processSeasonEnd, snapshotRankings, cleanupPlayerReferences } from '../../src/season/yearProgressionSystem.js';
import { simulateKoshien } from '../../src/season/koshien.js';
import {
  simulateParallelWorldDate,
  generateGrandChampionship,
  autoPlayGrandChampionship,
} from '../../src/corporate/parallelWorldManager.js';
import { withoutCupBox } from '../../src/game/cupBox.js';
import { advanceBackgroundTournaments, generateBackgroundTournaments } from '../../src/game/backgroundProgression.js';
import { withFielderRecoveryScale, withFielderGameFatigue } from '../../src/game/autoSimulation.js';
import { prepareDailyLineup } from '../dailyLineup.mjs';
import { initializeCondition } from '../../src/game/condition.js';
import { simulateScheduledGamesOnDate } from '../../src/game/daySimulation.js';
import { tradeJudgeForLeague } from '../tradeJudge.mjs';
import { captureWorld } from '../worldSnapshot.mjs';
import { resolveFreeAgents, refreshFreeAgentList, freeAgentWindowOpen } from '../freeAgents.mjs';
import { refreshStaffReports } from '../staffReport.mjs';
import { createRecorder, freezeComparison } from '../recordedStats.mjs';
import { chooseProDraft, applyProDraft } from '../proDraft.mjs';
import { markAway, keepAwayPlan, teamLabelIn, pushInbox, pruneTrades } from '../social.mjs';
import {
  lockStarters,
  lockedStarterFor,
  pickFor,
  starterAvoidedText,
  clearPlayedPicks,
} from '../starterPicks.mjs';
import {
  requireOnline,
  nextProgressionAt,
  onlineFielderRecoveryScale,
  onlineFielderFatigueFor,
} from '../../src/online/shared.js';
import { topTierTeamNames } from '../../src/online/pyramidLeague.js';
import { effectiveStaffModes, applyStaffTactics } from '../coachEngine.mjs';
import { openPhase, resolvePhase } from './phases.mjs';
import {
  refreshTeamPlan,
  applyPendingPacks,
  recordCoachReliefOrder,
  alignReliefOrder,
} from './roster.mjs';
import {
  loadLeagueWorld,
  seasonNotStarted,
  seasonFinished,
  seeded,
  hasPendingPack,
  quiet,
} from './shared.mjs';
import { cpuDecisionFor, runCpuTrades } from './trades.mjs';

/**
 * 保存する試合結果から、両球団の丸ごとの写し（`homeTeam` / `awayTeam`）を外す。
 *
 * ⚠ **1試合で約100KBあり、しかも2か所に入っていた**（`season.results` と
 *    `season.schedule[].result`）。1シーズンで保存が約190MB（圧縮後24MB）まで
 *    膨らみ、Supabase の無料枠を数年で食い潰す大きさだった。
 * ⚠ 外してよい理由：個人成績と試合の詳細は試合の直後に記録（`createRecorder`）が
 *    取り終えている。保存後にこの写しを読むのは、記録が無い古いリーグ向けの
 *    `storedGame` の予備経路だけで、そこは写しが無ければ要約を返す。
 *    点数・勝敗投手・継投（`pitcherChanges`）は残す。
 * ⚠ 保存の**項目を減らすのではなく、中身を軽くするだけ**。古いコードが読んでも
 *    同じ予備経路に入るだけなので、`ONLINE_SCHEMA` は上げない。
 */
export function slimStoredResults(season) {
  // ⚠ 試合中の記録（`decisionLog`・`pitcherAppearances`。1試合で約1KB）も外す
  //    （監査 2026-11-20。1年目8月の芯で圧縮後 456KB → 276KB）。勝敗投手は試合の直後に
  //    `decisions` へ確定していて（`autoSimulation.js` の `decisionsFromResult`）、
  //    保存後に読むところは無い（オンラインの画面・アプリ・サーバーとも）
  const DROP = ['homeTeam', 'awayTeam', 'decisionLog', 'pitcherAppearances'];
  const slim = (result) => {
    if (!result || !DROP.some((key) => key in result)) return result;
    const rest = { ...result };
    for (const key of DROP) delete rest[key];
    return rest;
  };
  for (const game of season.results || []) game.result = slim(game.result);
  for (const game of season.schedule || []) game.result = slim(game.result);
  // ⚠ 年齢による能力の変化の一覧（世界の全選手・約1.6万人ぶん）は一人用のキャンプ画面だけが
  //    読む。オンラインは `offseasonChanges` で別に作るので要らない。2年目の芯 9.4MB のうち
  //    6.2MB がこれだった（監査 2026-11-20）。年度更新でも消すが、もう保存に入っている
  //    リーグのぶんもここ（毎日の進行）で消える。中身を軽くするだけなので版は上げない
  delete season.ageReports;
}

/**
 * 1回の定期進行で、試合の無い日をまとめて進める上限。
 * ⚠ 1日ずつ進める処理を繰り返すだけで、日付を飛ばしはしない
 *    （間の日の大会・ドラフト・手続きの判定を落とさないため）。
 * ⚠ 上限は**日数で決める**（時間で打ち切らない）。時間で切ると、同じ保存から
 *    やり直したときに区切りが変わって結果が変わる。実測で1日あたり約0.1秒。
 */
export const IDLE_DAYS_PER_TICK = 60;

/** その日に消化する試合が無く、レギュラーシーズンも終わっているか */
function idleDay(league) {
  const season = league.season;
  if (league.status !== 'running' || league.phase) return false;
  if (
    season.schedule.some(
      (g) => g.phase === SEASON_PHASES.REGULAR_SEASON && !g.result,
    )
  )
    return false;
  return !getScheduleByDate(season.schedule, season.currentDate).some(
    (g) => !g.result,
  );
}

/**
 * 定期進行1回ぶん。
 *
 * ⚠ **シーズン後の試合の無い日はまとめて進める**。1ターン＝1日のままだと、
 *    レギュラーシーズン（120日・7月末まで）の後、プレーオフ（10月）と
 *    ドラフト・契約更改（11月）までの空の日を1時間に1日ずつ進めることになり、
 *    1年に約240時間かかっていた。週の割り当て（月〜金＝シーズン、
 *    土＝ストーブリーグ、日＝キャンプ）が成り立たない。
 * ⚠ **レギュラーシーズン中は1日ずつ**。休養日（試合の無い日）も1ターンとして
 *    数える設計なので、そこまでまとめると週の長さが変わる。
 */
export function advanceLeagueDay(league, operationId, now) {
  requireOnline(league.status === 'running', '現在は進行を停止しています', 409);
  // 最後に captureWorld() で差し替えるので、写しの複製は要らない
  loadLeagueWorld(league, { take: true });
  // ⚠ **おるすばん**（しばらく来ていない人の球団）。指導者に任せた扱いにして、編成をその場で
  //    作り直す（任せたスタメン・投手起用は、手続きか任せ方の変更でしか作り直されないので、
  //    ここで作らないと放っておかれた球団は新しく取った選手が控えのまま走り続ける）
  // ⚠ 作り直す前に、その人の編成を控える（戻ってきたら戻す。`keepAwayPlan`）
  for (const member of markAway(league, now)) {
    keepAwayPlan(member, TEAMS_DATA[member.teamName]);
    refreshTeamPlan(league, member.teamName);
  }
  // 途中参加した人のセット。開幕前（今季の試合がまだ無い）なら、最初の試合の前に名簿へ入れる（`applyPendingPacks`）
  if (seasonNotStarted(league) || seasonFinished(league)) {
    for (const name of applyPendingPacks(league))
      for (const player of TEAMS_DATA[name]?.players || []) initializeCondition(player);
  }
  // 自由契約の選手（シーズン中の獲得。先方要望 #18）。申し込みと CPU の補充をその日の試合の前に決める
  resolveFreeAgents(league, now, { onSigned: (name) => refreshTeamPlan(league, name) });
  advanceOneDay(league, `day:${operationId}`, now);
  for (let n = 1; n <= IDLE_DAYS_PER_TICK && idleDay(league); n++)
    advanceOneDay(league, `day:${operationId}:${n}`, now);
  if (league.status === 'running')
    league.nextAdvanceAt = nextProgressionAt(now);
  league.notices = league.notices.slice(0, 20);
  // 背番号（足りない人・重なった人だけ。トレード・トライアウトで来た人もここで付く）
  numberLeagueTeams(league.season.settings.teamNames, TEAMS_DATA);
  // 画面と申し込みの確かめに使う一覧（芯に置く。期間の外は消す）
  refreshFreeAgentList(league);
  // 編成会議（もしもの作戦・トレード調査。`staffReport.mjs`）。人の球団ごとに数試合に1回。
  // ⚠ 写しで戦わせ、乱数も包むので、本物の試合・成績・順位には何も残さない
  {
    let judge = null;
    refreshStaffReports(league, now, {
      open: freeAgentWindowOpen(league),
      decide: (from, to, offerIds, wantIds) =>
        cpuDecisionFor(league, from, to, offerIds, wantIds, (judge ||= tradeJudgeForLeague(league))),
    });
  }
  // 戻すときも持ち主ごと渡した（`take`）ので、写しも複製せずに作る（`captureWorld` の注）
  league.game = captureWorld({ take: true });
}

function advanceOneDay(league, key, now) {
  // ⚠ 野手の1試合の疲労はオンラインの式（`onlineFielderFatigueFor`）。一人用の式は変えない
  // ⚠ 休んだ日の回復も、疲労が溜まるほど遅い（`onlineFielderRecoveryScale`。いしだ 2026-12-03）
  seeded(league, key, () => withFielderRecoveryScale(onlineFielderRecoveryScale, () => withFielderGameFatigue(onlineFielderFatigueFor, () => {
    const oldDate = league.season.currentDate;
    const todays = getScheduleByDate(league.season.schedule, oldDate).filter(
      (game) => !game.result,
    );
    const playingTeams = new Set(todays.flatMap((game) => [game.home, game.away]));
    // 予告先発（人が指名した先発。`starterPicks.mjs`）。使えなかった指名は後で知らせる
    // ⚠ 人の球団は**確定したときに控えた先発**で投げる（`lockStarters`。相手に見えた先発と同じにする）。
    //    控えが無い試合（この作りの前に確定した試合）だけ、今の指名を見る
    lockStarters(league, TEAMS_DATA);
    // ⚠ 人の球団の救援の欄を画面の順に揃える（`alignReliefOrder`。2026-11-20 監査）。
    //    手続きの作り直しは揃えるが、この直しより前に作り直した保存は能力の順のまま
    //    残っているので、試合の前にも揃える（揃っていれば何も変わらない）
    // ⚠ 投手起用を任せた球団は、欄（指導者の能力の順）を正本にして `pitcherOrder` へ写す
    //    （判断4。この直しより前に任せた保存は、古い順や名簿の並びのまま残っている）
    for (const member of league.members || []) {
      const team = TEAMS_DATA[member.teamName];
      if (!playingTeams.has(member.teamName) || !team) continue;
      if (effectiveStaffModes(league, member).pitching === 'delegate')
        recordCoachReliefOrder(team);
      alignReliefOrder(team);
    }
    const pickReports = [];
    const restoreRotations = league.season.settings.teamNames
      .filter((name) => playingTeams.has(name))
      .map((name) => {
        const game = todays.find((g) => g.home === name || g.away === name);
        const lock = game ? lockedStarterFor(league, name, game.id) : null;
        const pick = lock ? lock.id : game ? pickFor(league, name, game.id) : null;
        const report = {};
        // ⚠ 知らせるのは指名したときだけ（ローテの順の投手が疲れて回るのは今までどおり黙って）
        if (pick != null && (!lock || lock.picked))
          pickReports.push({ name, game, pick, report, shownName: lock?.name });
        return prepareDailyLineup(TEAMS_DATA[name], name, { pick, report, outside: !!lock, label: teamLabelIn(league, name) });
      });
    // その日の采配（指導者の考え方）。⚠ 保存した設定は書き換えず、試合の後に戻す
    for (const name of league.season.settings.teamNames)
      if (playingTeams.has(name))
        restoreRotations.push(applyStaffTactics(league, name, TEAMS_DATA[name]));
    let season, played;
    try {
      ({ data: season, results: played } = simulateScheduledGamesOnDate(
        league.season,
        // ⚠ 観戦記録は既定で残さない（容量）。`ONLINE_RECORD_REPLAY=1` で有効
        createRecorder(league, TEAMS_DATA, {
          replay: process.env.ONLINE_RECORD_REPLAY === '1',
        }),
        PLAYOFF_REPLAY,
      ));
    } finally {
      for (const restore of restoreRotations) restore();
    }
    // 節目の記録（通算100安打など）。記録（`league.records`）は試合の中で書かれている
    recordMilestones(league, played || [], oldDate);
    for (const { name, game, pick, report, shownName } of pickReports) {
      if (report.pick !== 'avoided') continue;
      const member = league.members.find((m) => m.teamName === name);
      // ⚠ 名前は確定したときの控え、無ければほかの球団からも探す（トレードで出た投手は自球団の名簿に居ない）
      const pitcher = Object.values(TEAMS_DATA)
        .map((t) => t?.players?.find((p) => p.id === pick))
        .find(Boolean) || (shownName ? { name: shownName } : null);
      const foe = teamLabelIn(league, game.home === name ? game.away : game.home);
      pushInbox(
        league,
        member?.userId,
        {
          type: 'starterAvoided',
          // ⚠ 理由を分ける（以前は移籍・抹消・ローテから外れたときも「疲れが残っていた」と出ていた）
          text: starterAvoidedText(report.reason, pitcher?.name || '投手', foe),
        },
        now,
      );
    }
    slimStoredResults(season);
    season = progressDate(season, 1);
    simulateParallelWorldDate(oldDate);
    withoutCupBox(() => advanceBackgroundTournaments(oldDate));
    if (
      oldDate.month !== season.currentDate.month &&
      [6, 8, 10].includes(season.currentDate.month)
    )
      updateAllTeamReputations(season);
    if (league.season.phase !== season.phase) {
      // ⚠ **プレーオフは1部の球団だけで組む**。順位表は全12球団を通した並びなので、
      //    そのままだと2部の首位がプレーオフに出て優勝できてしまう（実測で起きた）。
      //    出場できる球団は**その場で渡すだけ**にして保存には残さない。
      //    保存の形を変えずに済み、昇降格のたびに書き直す必要もない。
      const settings = season.settings;
      season = handlePhaseTransition(
        {
          ...season,
          settings: { ...settings, playoffTeamNames: topTierTeamNames(league.teams) },
        },
        season.phase,
      );
      season.settings = settings;
    }
    schedulePlayoffReplay(season);
    league.season = season;
    clearPlayedPicks(league);
    // 日付が進んで確定の時刻を過ぎた試合の先発を控える（次の進行までにローテを並べ替えても変わらない）
    lockStarters(league, TEAMS_DATA);
    const { month, day, year } = season.currentDate;
    withoutCupBox(() => generateBackgroundTournaments(season.currentDate));
    // CPU球団が自分から動くトレード（CPU同士・人の球団への提案）。⚠ 乱数は引かない（`cpuTrades.mjs`）
    runCpuTrades(league, now);
    if (month === 8 && day >= 15 && !season._koshienDone) {
      recordKoshien(league, simulateKoshien(season.year), season.currentDate);
      season._koshienDone = true;
    }
    if (month === 10 && day >= 21 && !season.grandChampionship?.generated) {
      const champion = getPlayoffChampion(season.schedule, PLAYOFF_REPLAY);
      if (champion) {
        const gc = generateGrandChampionship(
          'shikoku',
          season.standings,
          season.settings,
          season.year,
          champion,
        );
        if (gc) {
          autoPlayGrandChampionship(gc);
          recordGrandChampionship(league, gc, champion, season.currentDate);
          if (league.records?.seasons?.[season.year])
            league.records.seasons[season.year].grandChampionshipExcluded =
              true;
          season.grandChampionship = gc;
        }
      }
    }
    // その年の成績を確定する（比較値・タイトル・最終順位）。
    //
    // ⚠ **NPBドラフトは一人用の処理を回さない**。一人用の `processNPBDraft` は各球団から
    //    2〜3人ずつ抜くので、長く続ける対人リーグでは育てた選手が手元から消えすぎる。
    //    代わりにリーグ全体で年0〜5人だけ指名し、抜かれた球団にご褒美を渡す
    //    （`proDraft.mjs`。先方要望 2026-11-16 で解禁）。
    // ⚠ **確定の処理は残すこと**。同じ日に動いていたので一緒に消しやすいが、
    //    これが無いとタイトルも最終順位も年度の記録に残らない。
    // ⚠ 日付はNPBのドラフト日のまま（一人用と同じ暦で動かすため）。
    //    印の名前（`_draftDone`）も**保存の形を変えないため旧名のまま**。
    //    いまの意味は「その年の成績を確定したか」。
    if (month === 10 && day === getNPBDraftDay(year) && !season._draftDone) {
      freezeComparison(league);
      season.frozenAwards = processSeasonEnd(season, TEAMS_DATA);
      // 年間表彰（MVP・新人王・ベストナイン・最優秀バッテリー。部ごと。`seasonAwards.mjs`）
      season.frozenAwards.honors = selectHonors(league, TEAMS_DATA);
      season.finalRankings = snapshotRankings(
        TEAMS_DATA,
        season.settings.teamNames,
      );
      // プロ野球への道（成績を確定した**後**。タイトルと最終順位は指名された選手を含めて残す）
      runProDraft(league, now);
      season._draftDone = true;
    }
    // ⚠ **ストーブリーグ（契約更改とトライアウトを1つに。土 0:00〜24:00。`stove.mjs`）**。いしだ 2026-12-12:
    //    契約更改 12時間・トライアウト 9時間が忙しなく、昼から仕事の人がトライアウトを逃した。
    //    11/10 のトライアウトは、ストーブリーグの前に開いた契約更改（前からある保存）の後だけ開く
    if (month === 11 && day === 9) openPhase(league, 'tryout', now, { stove: true });
    else if (month === 11 && day === 10 && !season._stoveDone) openPhase(league, 'tryout', now);
    // ⚠ **年度更新は決めることが無いので、開いたその場で済ませる**
    //    （いしだ指摘: 押す意味の無い「決定」が「何をすればいいか分からない」を
    //    生んでいた）。以前は土曜21時〜24時の4時間を手続きとして待っていた。
    //    済ませると続けてキャンプが開く（`resolvePhase`）ので、キャンプが長くなる。
    // ⚠ 手続きとして開いてから解決する（`resolvePhase` の流れを1本に保つ）。
    //    古い保存で年度更新が開いたままのリーグは、従来どおり決定か締め切りで進む
    else if (month === 11 && day === 30) {
      openPhase(league, 'offseason', now);
      resolvePhase(league, now);
    }
  })));
}

/**
 * その年のプロ指名（リーグ全体で0〜5人）を決めて当てる。`proDraft.mjs` の注を参照。
 * ⚠ 初期メンバーを待っている球団は外す（名簿は次のキャンプで丸ごと入れ替わる）
 */
function runProDraft(league, now) {
  const names = league.season.settings.teamNames;
  const teams = Object.fromEntries(names.filter((n) => TEAMS_DATA[n]).map((n) => [n, TEAMS_DATA[n]]));
  const skip = new Set(names.filter((n) => hasPendingPack(league, n)));
  const picks = quiet(() => chooseProDraft(league, teams, skip));
  if (!picks.length) return;
  const touched = new Set();
  const rows = applyProDraft(league, teams, picks, {
    gamesPerSeason: league.season.settings.gamesPerSeason || 120,
    remove: (teamName, player) => {
      const team = TEAMS_DATA[teamName];
      cleanupPlayerReferences(team, player.id);
      team.players = team.players.filter((p) => p.id !== player.id);
      touched.add(teamName);
    },
  });
  // 抜けた選手の入った提案は取り下げ、打順・ローテを組み直す（成り立つなら人の編成は残る）
  pruneTrades(league, TEAMS_DATA, now);
  for (const name of touched) refreshTeamPlan(league, name);
  return rows;
}
