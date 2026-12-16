// 手続き（オフの各段）を開く・提出・解決して次へ進める。入口は `server/leagueEngine.mjs`。
import '../engine-bootstrap.mjs';
import { captainsOfYear, numberLeagueTeams } from '../teamFace.mjs';
import { PLAYOFF_REPLAY } from '../playoffReplay.mjs';
import { careerSummaryOf, annotateHistory, recordRetirements } from '../chronicle.mjs';
import { TEAMS_DATA, releasedPlayersPool } from '../../src/teams-data.js';
import { WORLD_DATA } from '../../src/corporate/worldData.js';
import { getLeagueRankFromTeams } from '../../src/corporate/corporateInit.js';
import { openingDayFields, getPlayoffChampion } from '../../src/season/seasonManager.js';
import { generateTryoutCandidates } from '../../src/season/tryoutSystem.js';
import {
  cleanupPlayerReferences,
  generateAprilHighSchoolClass,
  advanceToNextYear,
} from '../../src/season/yearProgressionSystem.js';
import { generateBackgroundTournaments } from '../../src/game/backgroundProgression.js';
import { generatePitchingRotation } from '../../src/game/lineupGenerator.js';
import { initializeAllPlayersCondition } from '../../src/game/condition.js';
import { withSeededRandom, hashSeed } from '../../src/game/rng.js';
import { assignTeamControllers, humanTeamNames } from '../../src/game/teamControl.js';
import { getAIReleaseCandidates } from '../../src/game/contractRules.js';
import { calcSecondAffinity } from '../../src/season/campTraining.js';
import { captureWorld } from '../worldSnapshot.mjs';
import { applySelfTraining } from '../freeAgents.mjs';
import { keyFor, freezeComparison } from '../recordedStats.mjs';
import { recordTransaction, moveOf, pruneTrades, forgetLastYearPlans, pushInbox } from '../social.mjs';
import { ROLE_LABELS } from '../../src/online/coaches.js';
import { clearOpenChallenges } from '../exhibition.mjs';
import {
  phaseDeadlineAt,
  CAMP_ROUNDS,
  seasonStartAt,
  nextProgressionAt,
  requireOnline,
  stoveStepKind,
  stoveContractId,
} from '../../src/online/shared.js';
import { applyPyramidMovements } from '../../src/online/pyramidLeague.js';
import { generateRosterPacks } from '../../src/online/rosterPack.js';
import { abilitySnapshot, abilityGains } from '../../src/online/campGains.js';
import {
  phaseDelegated,
  releaseBiasFor,
  hirePlayerAsCoach,
  validateStaffMoves,
  reserveStaffMoves,
  fillVacancies,
  campPlanFor,
  coachSeasonRows,
  coachOffseason,
  effectiveStaffModes,
  waitsFor,
} from '../coachEngine.mjs';
import { campFallbackPlan, runCampRound, recordCampRound } from './camp.mjs';
import { defaultPhasePlan, validatePhasePlan } from './phasePlan.mjs';
import {
  applyPendingPacks,
  refreshTeamPlan,
  releasePlayers,
  fillMissingCatchers,
  refillOwnRotations,
} from './roster.mjs';
import {
  seasonFinished,
  seasonNotStarted,
  clone,
  createSchedule,
  seeded,
  loadLeagueWorld,
} from './shared.mjs';
import { resolvePackSelect, resolveTryout } from './tryout.mjs';
import { applyContract, confirmStoveContract, settleStoveContracts } from './stove.mjs';

/**
 * トライアウトの CPU 球団の狙い（見込み。`phase.cpuLists`）を作る。開いた時と、ストーブリーグで受験者が
 * 加わった時（`confirmStoveContract`）
 */
export function refreshCpuLists(league) {
  const phase = league.phase;
  const human = new Set((league.members || []).map((m) => m.teamName));
  phase.cpuLists = Object.fromEntries(
    league.season.settings.teamNames
      .filter((n) => !human.has(n) && TEAMS_DATA[n])
      .map((n) => [n, defaultPhasePlan(league, n).rankedIds || []])
      .filter(([, ids]) => ids.length),
  );
}

export function openPhase(league, kind, now, { stove = false } = {}) {
  // ⚠ 途中参加した人のセットは、ストーブリーグの手続きを開く前に名簿へ入れる（`applyPendingPacks`）。
  //    契約更改・トライアウト・キャンプを自分の24人で決められるように。開幕前のセット選び（`pack_select`）は別
  if (kind !== 'pack_select' && (seasonFinished(league) || seasonNotStarted(league))) applyPendingPacks(league);
  // ⚠ **締め切りを持たせること**。待ち続ける設計だと、1人が決めないだけで
  //    全員の週が止まる。締め切りが曜日合わせも兼ねている
  //    （土曜＝ストーブリーグ／日曜＝キャンプ／月曜＝開幕）。
  const phase = {
    id: `${league.season.year}:${kind}`,
    kind,
    deadline: now ? phaseDeadlineAt(kind, now) : null,
    submissions: {},
  };
  if (kind === 'pack_select') {
    // ⚠ **セットはこのときだけ作る**。20セット×24人＝480人なので、
    //    手続きが終わったら `league.phase` ごと消えて保存から落ちる
    league.packs = generateRosterPacks(league.seed + 7).map((pack) => ({
      ...pack,
      takenBy: null,
    }));
    phase.packIds = league.packs.map((p) => p.id);
  }
  if (kind === 'tryout' && stove) {
    // ⚠ **ストーブリーグ（契約更改とトライアウトを1つに。`stove.mjs`）**。CPU 球団と、解雇を指導者に
    //    任せた人（おるすばん中を含む）の契約更改は**受験者を作る前に**ここで済ませる（今までと同じく、
    //    その年に解雇された選手も受験者の池に入ってから引く）。人は画面で確定する（`submitPhase`）
    phase.stove = true;
    phase.contracts = {};
    phase.contractDrafts = {};
    for (const name of league.season.settings.teamNames) {
      const member = (league.members || []).find((m) => m.teamName === name);
      if (member && effectiveStaffModes(league, member).release !== 'delegate') continue;
      applyContract(league, name, null, now);
      phase.contracts[name] = now;
    }
    // ⚠ **ストーブリーグの間はトレードしない**（いしだ 2026-12-12）。届いている提案も取り下げる
    pruneTrades(league, TEAMS_DATA, now, {
      all: true,
      reason: 'ストーブリーグに入ったため、取り下げられました',
    });
  }
  if (kind === 'tryout') {
    const names = league.season.settings.teamNames;
    const rank = getLeagueRankFromTeams(names) || 'B';
    const reputation =
      names.reduce(
        (n, name) => n + (TEAMS_DATA[name].developmentReputation || 0),
        0,
      ) / names.length;
    phase.candidates = generateTryoutCandidates(
      league.season.year,
      // ⚠ **球団数を渡すこと**。以前は 4 が直に書かれており、
      //    42球団にすると候補が足りず名簿を埋められない
      names.length,
      // ⚠ 第3引数は「初回か」。初回の名簿は**初期メンバーセット**で配るので
      //    オンラインに初回トライアウトは無い。常に実在プールから引く
      false,
      rank,
      reputation,
    );
  }
  if (kind === 'camp') {
    // ⚠ 緩急の補完（`secondAffinity`、◆）はキャンプの頭で決める。一人用は
    //    `CampScreen` を開いたときに付けるが、オンラインには付ける所が無く、
    //    ◆が出ない・新球種の習得ボーナス（+0.08）も入らなかった（監査 2026-11-13）。
    //    一度決めたら習得のたびに `executeCampTraining` が更新する
    for (const name of league.season.settings.teamNames) {
      for (const p of TEAMS_DATA[name]?.players || []) {
        if (p.position === 'pitcher' && p.pitching && p.pitching.secondAffinity === undefined)
          p.pitching.secondAffinity = calcSecondAffinity(p.pitching.arsenal || []);
      }
    }
  }
  league.phase = phase;
  if (kind === 'tryout') {
    // ⚠ **CPU球団の狙い（見込み）**。トライアウトの候補に「どの球団がリストに入れているか」の札を出す
    //    （先方要望 2026-11-21「欲しい選手を全部リストに入れても予定人数取れない事があった。どの球団が
    //    リストに加えているかバッジがあれば、より上位にしたり諦めたり選択肢が増える」）。
    //    中身は標準案（`defaultPhasePlan`。CPU が取るときと同じ `selectPlayerForAI` で空き枠ぶん並べたもの）。
    //    CPU は実際には指名の番ごとに選び直すので**見込み**（画面もそう書く）。開いた時に1回だけ作って残す
    //    （名簿は契約更改のあとで決まっていて、手続きの間は動かない）。手続きが終われば `phase` ごと消える。
    refreshCpuLists(league);
  }
  league.status = 'waiting';
  league.nextAdvanceAt = null;
  league.season.pendingPhaseEvent = kind;
}

/**
 * 参加者の球団の、選手ごとの能力の写し（年度更新の前後を比べるため）。
 * ⚠ 途中参加でセットを待っている球団は取らない（名簿がキャンプで入れ替わる）
 */
function snapshotMemberTeams(league) {
  const out = {};
  for (const member of league.members || []) {
    if (member.packSeed) continue;
    const team = TEAMS_DATA[member.teamName];
    if (!team?.players) continue;
    out[member.userId] = team.players.map((p) => ({
      id: p.id,
      name: p.name,
      age: p.age,
      position: p.position,
      abilities: abilitySnapshot(p),
    }));
  }
  return out;
}

/**
 * 年度更新の結果（参加者ごと）。伸び・衰えは `campResults` と同じ形の `gains`、
 * 名簿から居なくなった選手（引退）は `departed` に名前で残す。
 * ⚠ 画面はこれだけを読む。差を画面で作ると、別の端末で見たときに前が無い
 */
function offseasonChanges(league, before, year) {
  const out = {};
  for (const [userId, players] of Object.entries(before)) {
    const member = league.members.find((m) => m.userId === userId);
    const team = member && TEAMS_DATA[member.teamName];
    if (!team?.players) continue;
    const now = new Map(team.players.map((p) => [p.id, p]));
    const gains = {};
    const departed = [];
    for (const old of players) {
      const player = now.get(old.id);
      if (!player) {
        departed.push({ id: old.id, name: old.name, age: old.age, position: old.position });
        continue;
      }
      const diff = abilityGains(old.abilities, abilitySnapshot(player));
      if (Object.keys(diff).length) gains[old.id] = diff;
    }
    out[userId] = { year, gains, departed };
  }
  return out;
}

export function resolvePhase(league, now) {
  const kind = league.phase.kind;
  // ⚠ 途中参加でセットを待っている人は提出しないことがある（`submitPhase`）。
  //    その球団はCPUが動かしているので、標準案で決める
  // ⚠ **指導者に任せた手続きは、提出があっても指導者の案で決める**（提出は「確認した」の印だけ）。
  //    自分で決めたいときは画面で任せ方を「意見を聞く」に戻してから出す。
  //    だからその人の決定は待たない（`waitsFor`）
  // ⚠ **おるすばん（`member.away`）で任せた扱いになった人でも、自分で出した案があればそれを使う**。
  //    留守の印は「決めていない分を指導者が埋める」ためのもので、出した決定を上書きしない
  const plans = Object.fromEntries(
    league.members.map((m) => [
      m.teamName,
      (phaseDelegated(league, { ...m, away: false })
        ? null
        : league.phase.submissions[m.userId]?.plan) ||
        defaultPhasePlan(league, m.teamName),
    ]),
  );
  if (kind === 'pack_select') resolvePackSelect(league, plans);
  if (kind === 'tryout') {
    resolveTryout(league, plans, now);
    // ストーブリーグが済んだ（11/10 のトライアウトは開かない。`days.mjs`）
    if (league.phase.stove) league.season._stoveDone = true;
  }
  if (kind === 'contract') {
    // 前からある保存（契約更改だけの手続きが開いたまま）。新しいリーグはストーブリーグ（`stove.mjs`）
    for (const name of league.season.settings.teamNames) applyContract(league, name, plans[name], now);
  }
  if (kind === 'camp') {
    // ⚠ **自分で回したクールは数えること**。人の球団は画面で1クールずつ
    //    実行する（`runCampRound`）。締め切りで残りだけを回す。
    //    数えないと、自分で4回やった球団がもう4回やって8クールぶん成長する。
    const done = (league.phase.camp ||= {});
    // ⚠ **CPU球団の空いた席はキャンプの終わりに埋める**（人の球団がキャンプの間に
    //    市場から先に選べるように）。練習より前に埋めて、新しいコーチの方針で練習する
    // ⚠ 人の球団も、**任せている席**（おるすばん中は3席とも）が空いていれば呼ぶ（`entrustedSeat`）。お知らせを残す
    if (league.coaches)
      fillVacancies(league, {
        onEntrustedHire: ({ team, role, coach }) => {
          const member = league.members.find((m) => m.teamName === team);
          if (member)
            pushInbox(
              league,
              member.userId,
              {
                type: 'staffHired',
                text: `空いていた${ROLE_LABELS[role]}の席に、${coach.name}（${coach.age}歳）を迎えました（任せている分野の受け持ちです。替えるときは次のキャンプで）`,
              },
              now,
            );
        },
      });
    const leagueTeams = new Set(league.season.settings.teamNames);
    for (const [name, team] of Object.entries(TEAMS_DATA)) {
      if (!team.players?.length) continue;
      const member = league.members.find((m) => m.teamName === name);
      const state = member ? (done[member.userId] ||= { rounds: 0 }) : null;
      const already = state?.rounds || 0;
      // ⚠ 自分で回したときの指示があればそれを使う（残りのクールも同じ方針で）。
      //    無ければ提出した案、それも無ければ標準
      // ⚠ **いまキャンプを任せている人は、自分で回したときの指示を使わない**（指導者の方針で回す）。
      //    自分で回すと任せ方は「意見を聞く」に戻る（`takeBackCamp`）ので、ここで任せているのは
      //    回したあとに任せ直した人。画面の文（`coachView.mjs` の `phasePlanBy`「残りのクールは
      //    指導者の方針で回ります」）と、ほかの任せた手続き（提出があっても指導者の案）に揃える。
      //    以前は任せ直しても、最後に自分で実行した指示で残りが回っていた（再監査 A3）
      // ⚠ おるすばんで任せた扱いになっただけなら、自分で回したときの指示を使う（`plans` と同じ）
      const saved =
        member && !phaseDelegated(league, { ...member, away: false })
          ? done[member.userId]?.plan
          : null;
      // ⚠ CPU球団（このリーグの）はコーチの方針。世界のほかの球団は従来どおり
      const plan =
        plans[name] ||
        (!member && leagueTeams.has(name)
          ? campPlanFor(league, name, team.players)
          : undefined);
      const rest = saved || campFallbackPlan(member, plan);
      // ⚠ **乱数は球団ごとに引き直す**（リーグの種×年×球団）。手続き全体の1本の乱数を
      //    回すと、ほかの球団のメニュー（集中練習の代償・新球種の抽選）で引く回数が変わる
      //    だけで、自分の球団の伸びが入れ替わっていた（2026-11-16、キャンプの確率を
      //    変えたら別の球団の検査値が倍・半分に振れた）
      withSeededRandom(hashSeed(`${league.seed}:${league.season.year}:camp:${name}`), () => {
        for (let round = already; round < CAMP_ROUNDS; round += 1) {
          const result = runCampRound(league, name, rest, {
            lastRound: round === CAMP_ROUNDS - 1,
          });
          if (state) recordCampRound(state, result);
        }
      });
    }
    // 最終クールの応答では phase が消えるため、完了結果を別に残す。
    // 初期名簿へ入れ替わる球団には、入れ替え前のCPU選手の成果を見せない。
    // ⚠ 記録の無い人を飛ばすこと。版を上げる前に自分で4クール済ませた人は
    //    `last` を持たず（`clone(undefined)` は例外）、名簿の無い球団は
    //    `done` に入らない。ここで投げると締め切りが進まず、リーグが止まる
    league.campResults = Object.fromEntries(
      league.members
        .filter((m) => !m.packSeed && done[m.userId])
        .map((m) => {
          const state = done[m.userId];
          return [
            m.userId,
            {
              year: league.season.year,
              rounds: state.rounds || 0,
              last: state.last ? clone(state.last) : null,
              byRound: clone(state.byRound || []),
              gains: clone(state.gains || {}),
              events: clone(state.events || {}),
            },
          ];
        }),
    );
    // ⚠ **キャンプの練習より後に入れ替えること**。先に入れ替えると、
    //    選んだばかりの24人がキャンプで成長してしまい、セットの釣り合いが崩れる
    applyPendingPacks(league);
    // ⚠ CPU球団はキャンプで守備位置を適性に合わせるので、最後の捕手が一塁手などに移ることがある
    //    （10年の長期シミュで、年度更新で補った後のキャンプで捕手0人の球団が出た）
    fillMissingCatchers(league, now);
    // 自分で組んだ先発ローテの、引退・退団などで空いた枠を埋める（開幕の前に1回）
    refillOwnRotations(league, now);
    initializeAllPlayersCondition();
    for (const name of league.season.settings.teamNames)
      refreshTeamPlan(league, name);
    // 開幕の日とフェーズは一人用と同じ（`seasonManager.js` の `openingDayFields`）
    Object.assign(league.season, openingDayFields(league.season.year));
    generateAprilHighSchoolClass(league.season.year);
    league.season._highSchoolGenerated = true;
    generateBackgroundTournaments(league.season.currentDate);
  }
  if (kind === 'offseason') {
    // ⚠ **年度更新の伸び・衰えを残す**（いしだ指摘: 成長がいつ・どれだけ
    //    起きたか分からない）。能力が変わるのはキャンプとここだけで、
    //    ここは画面に何も出ていなかった。キャンプと同じく前後の差で作る
    const offseasonBefore = snapshotMemberTeams(league);
    freezeComparison(league);
    league.history.push({
      year: league.season.year,
      standings: clone(league.season.standings),
      awards: clone(league.season.frozenAwards || {}),
      playoffChampion: getPlayoffChampion(league.season.schedule, PLAYOFF_REPLAY),
    });
    // その年の部分け（昇降格の前）。球団史の「1部2位」に使う
    annotateHistory(league.history.at(-1), league.teams, null);
    // その年の主将（球団の顔。年度更新の前の名簿で。`teamFace.mjs`）
    {
      const captains = captainsOfYear(league.season.settings.teamNames, TEAMS_DATA);
      if (Object.keys(captains).length) league.history.at(-1).captains = captains;
    }
    // 引退した人の記録の鍵（年度更新で名簿から消えるので、先に引いておく）
    const retireKeys = new Map();
    const retireNumbers = new Map();
    for (const name of league.season.settings.teamNames)
      for (const p of TEAMS_DATA[name]?.players || []) {
        if (p.onlinePlayerId) retireKeys.set(`${name}:${p.name}`, p.onlinePlayerId);
        // 背番号（永久欠番にするときに使う）
        if (Number.isInteger(p.number)) retireNumbers.set(`${name}:${p.name}`, p.number);
      }
    const retireYear = league.season.year;
    const retireTeams = [...league.season.settings.teamNames];
    // 指導者の通算に残す、終わった年の球団の成績（日程が残っている今のうちに）
    const coachRows = league.coaches ? coachSeasonRows(league) : {};
    // 引退した選手の現役時代の姿（指導者になる人の考え方を寄せる）
    const retireLooks = new Map();
    for (const name of retireTeams)
      for (const p of TEAMS_DATA[name]?.players || [])
        retireLooks.set(`${name}:${p.name}`, {
          position: p.position,
          pitching: p.pitching ? { velocity: p.pitching.velocity, control: p.pitching.control, stamina: p.pitching.stamina } : null,
          batting: p.batting ? { meet: p.batting.meet, power: p.batting.power, eye: p.batting.eye, bunt: p.batting.bunt } : null,
          physical: p.physical ? { speed: p.physical.speed } : null,
          // ⚠ 守備の名手は「打たせて守る」に寄せる（`coaches.js` の `leanFromPlayer`）
          fielding: p.fielding ? { defense: p.fielding.defense } : null,
        });
    const result = advanceToNextYear(league.season, TEAMS_DATA, {
      playedTeamNames: league.season.settings.teamNames,
      // 対人リーグの球団は自然成長の式を分ける（フィジカル・精神が中心、若いほど。先方指摘 2026-11-16）
      onlineTeamNames: league.season.settings.teamNames,
    });
    const retiredList = recordRetirements(league, result.retirements, {
      year: retireYear,
      teamNames: retireTeams,
      keys: retireKeys,
      numbers: retireNumbers,
    });
    for (const key of Object.keys(TEAMS_DATA)) delete TEAMS_DATA[key];
    Object.assign(TEAMS_DATA, result.updatedTeams);
    league.season = result.newSeasonData;
    // 引退で捕手が居なくなった球団に1人補う（`fillMissingCatchers`）
    fillMissingCatchers(league, now);
    // 自由契約の選手の年度替わりの自主トレ（オンラインだけ。先方要望 #18。`freeAgents.mjs`）
    applySelfTraining(releasedPlayersPool, league.season.year);
    // 前の年に自由契約で獲った印は外す（トレードの価値が戻る。`tradeJudge.mjs` は年が違えば見ないが、残すと保存が太る）
    for (const name of league.season.settings.teamNames)
      for (const p of TEAMS_DATA[name]?.players || []) delete p.freeSignedYear;
    delete league.freeAgentClaims;
    delete league.freeAgentSigned;
    // 年齢の変化の一覧は一人用のキャンプ画面向け（オンラインは使わない。6MB ある）
    delete league.season.ageReports;
    WORLD_DATA.year = league.season.year;
    assignTeamControllers(
      TEAMS_DATA,
      league.members.map((m) => m.teamName),
    );
    // ⚠ **昇降格は日程を作り直す前に適用すること**。所属が変わってから
    //    日程を組まないと、昇格した球団が元のリーグの相手と戦い続ける。
    const movements = applyPyramidMovements(
      league.teams,
      league.history.at(-1)?.standings || [],
    );
    annotateHistory(league.history.at(-1), league.teams, movements);
    // 指導者の年度更新（成績を残す・勇退・CPU監督の進退・引退選手が指導者へ）。
    // ⚠ 昇降格を当てたあと（降格した球団の監督の進退に使う）
    if (league.coaches) {
      const ours = new Set(retireTeams);
      const lines = new Map((retiredList || []).map((r) => [`${r.team}:${r.name}`, r]));
      const retirees = (result.retirements || [])
        .filter((r) => ours.has(r.team))
        .map((r) => ({
          ...r,
          seasons: lines.get(`${r.team}:${r.name}`)?.seasons || 0,
          line: lines.get(`${r.team}:${r.name}`)?.line || null,
          player: retireLooks.get(`${r.team}:${r.name}`) || null,
        }));
      coachOffseason(league, {
        rows: coachRows,
        retirees,
        // 球団の状況（戦力・主力の年齢）は年度更新の後の名簿で見る（年を取り、引退した後）
        rosterOf: (name) => TEAMS_DATA[name]?.players,
      });
      // 指導者の道へ進んだ人は、引退の記録の「引退後」もそれに合わせる
      // ⚠ **肩書きの形（「〇〇の打撃コーチ」と同じ名詞）で書く**。アプリは
      //    「今後は${secondCareer}として球界に残る。」と組むので、「指導者の道へ」だと文が崩れる
      const turned = new Set(
        retirees
          .filter((r) => ['manager', 'coach'].includes(r.secondCareer?.role))
          .map((r) => `${r.team}:${r.name}`),
      );
      for (const entry of league.chronicle?.retired || [])
        if (entry.year === retireYear && turned.has(`${entry.team}:${entry.name}`))
          entry.secondCareer = '指導者';
    }
    if (movements.length)
      league.notices.unshift({
        type: 'promotion',
        year: league.history.at(-1)?.year,
        moves: movements,
      });
    // ⚠ **球団表を渡すこと**。翌シーズンの日程もリーグ分けが要る。
    //    渡し忘れると `pyramidSchedule` が undefined を filter して落ちる
    //    （通年検査が年度更新で踏んだ）。
    createSchedule(league.season, league.teams);
    // 一人用と同じく年度末にCPUローテを再構築。人間の編成は有効な範囲で保持する。
    // ⚠ 投手起用を指導者に任せた人の球団も作り直す（CPUと同じ）
    const humans = new Set(
      humanTeamNames(TEAMS_DATA).filter((name) => {
        const member = league.members.find((m) => m.teamName === name);
        return !member || effectiveStaffModes(league, member).pitching !== 'delegate';
      }),
    );
    for (const name of Object.keys(TEAMS_DATA))
      if (!humans.has(name)) generatePitchingRotation(name);
    league.offseasonResults = offseasonChanges(
      league,
      offseasonBefore,
      league.history.at(-1)?.year,
    );
  }
  // ⚠ **選手が動いた手続きの後は、成り立たなくなったトレードの提案を取り下げる**（退団・入団・
  //    引退・初期メンバーの入れ替え）。年度更新では全部取り下げる（能力も年齢も変わった後に
  //    古い条件で成立させない）。予告先発と申し込み中の練習試合も年度とともに消す
  //    （日程を作り直すので、試合の番号が新しい年の別の試合を指してしまう）。留守の前の編成の
  //    控えも消す（年をまたいで戻すと、キャンプの後の編成が前の年の形に巻き戻る）
  if (kind === 'offseason') {
    pruneTrades(league, TEAMS_DATA, now, {
      all: true,
      reason: '年度が替わったため、取り下げられました',
    });
    forgetLastYearPlans(league);
    clearOpenChallenges(league, now, '年度が替わったため、練習試合の申し込みは取り下げられました');
  } else pruneTrades(league, TEAMS_DATA, now);
  league.phase = null;
  delete league.season.pendingPhaseEvent;
  if (kind === 'pack_select' || kind === 'offseason')
    openPhase(league, 'camp', now);
  else {
    league.status = 'running';
    // キャンプの後は開幕。月曜0時に揃える（`seasonStartAt` の説明を参照）
    league.nextAdvanceAt =
      kind === 'camp' ? seasonStartAt(now) : nextProgressionAt(now);
  }
}

/** 手続きがまだ誰かの決定を待っているか（待機中の手続きが無ければ false） */
export function anyoneWaited(league) {
  return (
    league.status === 'waiting' &&
    !!league.phase &&
    league.members.some((m) => waitsFor(league, m))
  );
}

/**
 * 待つ人が居なくなった手続きを、その場で解決する。世界は読み込んであること。
 * ⚠ **乱数は締め切りのときと同じ種**（`phase:${id}`）。どの経路で進んでも結果が同じになる
 */
export function resolveSettledPhase(league, now) {
  if (league.status !== 'waiting' || !league.phase || anyoneWaited(league)) return false;
  // ⚠ **ストーブリーグは締め切りまで閉じない**（全員が出し終えても）。リストは締め切りまで何度でも
  //    直せ、最後に契約更改を確定した人の解雇選手が加わってから、ほかの人が見直せるように
  if (league.phase.stove && !(league.phase.deadline && league.phase.deadline <= now)) return false;
  // ⚠ **締め切りを過ぎたストーブリーグは、確定していない球団の契約更改を先に済ませる**（`settleStoveContracts`）。
  //    定期処理（`autoResolvePhase`）より先に、誰かの提出・任せ方の変更・CPU に戻す操作でここへ来ることがある。
  //    済ませないと、確定していない人の案が契約更改の段のまま（`rankedIds` が無い）で `resolveTryout` が落ちた（監査26）
  if (league.phase.stove) settleStoveContracts(league, now);
  seeded(league, `phase:${league.phase.id}`, () => resolvePhase(league, now));
  return true;
}

export function submitPhase(league, userId, { phaseId, plan, ready }, now) {
  const member = league.members.find((m) => m.userId === userId);
  // ストーブリーグの契約更改の段（画面には `…:contract` の手続きとして見せる。`stoveContractId`）
  const stoveContract =
    !!league.phase?.stove &&
    !!member &&
    phaseId === stoveContractId(league.phase) &&
    stoveStepKind(league.phase, member.teamName) === 'contract';
  requireOnline(
    league.status === 'waiting' && (league.phase?.id === phaseId || stoveContract),
    'このイベントは終了しています。最新状態を確認してください',
    409,
    'phase',
  );
  requireOnline(member, '参加者ではありません', 403);
  // ⚠ ストーブリーグで契約更改を確定する前に、トライアウトの宛先（`phase.id`）へ出させない
  requireOnline(
    stoveContract || stoveStepKind(league.phase, member.teamName) === league.phase.kind,
    '先に契約更改を確定してください',
    409,
    'phase',
  );
  loadLeagueWorld(league);
  const normalized = validatePhasePlan(league, member.teamName, plan);
  if (stoveContract) {
    // ⚠ **確定（ready）はその場で済ませる**（取り消せない）。下書きは控えて、締め切りで確定していなければ使う
    if (ready === true) {
      delete league.phase.contractDrafts?.[userId];
      confirmStoveContract(league, member, normalized, now);
      refreshCpuLists(league);
    } else league.phase.contractDrafts = { ...(league.phase.contractDrafts || {}), [userId]: normalized };
    numberLeagueTeams(league.season.settings.teamNames, TEAMS_DATA);
    league.game = captureWorld();
    return;
  }
  league.phase.submissions[userId] = {
    plan: normalized,
    ready: ready === true,
  };
  // ⚠ 決定（「この内容で決定」・キャンプの最後のクール）のたびに見る。待つ人が居なければ進む。
  //    ⚠ 全員が任せていても、開いただけでは進まない（`openPhase` は見ない）。誰かが決定するか締め切りで進む
  // ⚠ **下書きの保存・決定の取り消し（`ready: false`）では進めない**。以前は ready を見ておらず、
  //    全員が任せた手続き（1人リーグで任せたときも）では、任せた人が「下書きを保存」を押した
  //    その場でトライアウト・契約更改が処理され、知らせは「下書きを保存しました」だった。
  //    締め切りの自動決定（`autoResolvePhase`）は ready: true で出すので、ここで止まらない
  if (ready === true) resolveSettledPhase(league, now);
  // トライアウトで入った人にも背番号を付ける
  numberLeagueTeams(league.season.settings.teamNames, TEAMS_DATA);
  league.game = captureWorld();
}

/**
 * 手続きを**いま**締め切る（検証用）。未提出の人には標準案を当てる。
 * ⚠ 締め切り時刻を `now` に書き換えてから通常の自動決定に渡す。
 *    解決の手順を2本に分けると、片方だけ直したときに食い違う。
 */
export function resolvePhaseNow(league, now) {
  requireOnline(league.phase, '決定待ちの手続きはありません', 409);
  league.phase.deadline = now;
  return autoResolvePhase(league, now);
}

/**
 * 締め切りを過ぎたフェーズを、未提出の人に既定案を当てて解決する。
 *
 * ⚠ **非同期で遊ぶゲームなので、待ち続けてはいけない**。1人が決めないと
 *    全員の週が止まる。既定案（`defaultPhasePlan`）はAIの選び方そのものなので、
 *    放置しても不利になりすぎない。
 * ⚠ 解決すると次のフェーズが開くことがある（契約更改→トライアウト→オフシーズン）。
 *    そちらの締め切りも過ぎていれば、同じティックで続けて解決する。
 */
export function autoResolvePhase(league, now) {
  loadLeagueWorld(league);
  const resolved = [];
  // ⚠ 上限を置く。開く→解決の繰り返しが想定外に続いても回り続けない
  for (let guard = 0; guard < 10; guard++) {
    const phase = league.phase;
    if (!phase?.deadline || phase.deadline > now) break;
    const id = phase.id;
    resolved.push(phase.kind);
    // ⚠ ストーブリーグ: 契約更改を確定していない人は、下書きがあればそれで、無ければ標準案で先に確定する
    //    （解雇された選手が受験者に加わってから、全員のトライアウトを決める）
    //    （`settleStoveContracts`。開いた後に CPU に戻された球団も）
    settleStoveContracts(league, now);
    if (phase.stove) league.game = captureWorld();
    for (const member of league.members) {
      if (league.phase?.id !== id) break;
      const saved = phase.submissions[member.userId];
      if (saved?.ready) continue;
      // ⚠ **保存した下書きがあれば、それで決める**。以前は下書きを捨てて標準案で
      //    決めていたため、契約更改で「誰も解雇しない」と下書きを保存したまま
      //    締め切りを迎えた球団が、標準案どおりに選手を解雇されていた。
      //    下書きが今は通らない（検証で弾かれる）ときだけ標準案に戻す。
      // ⚠ 検証は記録を書き換える前に済むので、弾かれても状態は汚れない。
      if (saved?.plan) {
        try {
          submitPhase(
            league,
            member.userId,
            { phaseId: id, plan: saved.plan, ready: true },
            now,
          );
          continue;
        } catch (error) {
          if (league.phase?.id !== id || league.phase.submissions[member.userId]?.ready)
            throw error;
        }
      }
      submitPhase(
        league,
        member.userId,
        { phaseId: id, plan: defaultPhasePlan(league, member.teamName), ready: true },
        now,
      );
    }
    // ⚠ ストーブリーグは全員が出し終えていても締め切りまで閉じない（`resolveSettledPhase`）。
    //    締め切りで誰も出し直さなかった（全員が出し終えていた）ときは、ここで閉じる
    if (league.phase?.id === id && league.phase.stove) {
      resolveSettledPhase(league, now);
      league.game = captureWorld();
    }
    if (league.phase?.id === id) break; // 誰も居ない等で解決しなかった
  }
  return resolved;
}
