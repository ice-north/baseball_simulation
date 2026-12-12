// 名簿と起用の後始末（解雇・おすすめの編成・救援の並び・ローテと捕手の穴埋め・途中参加のセット）。入口は `server/leagueEngine.mjs`。
import '../engine-bootstrap.mjs';
import { TEAMS_DATA, releasedPlayersPool } from '../../src/teams-data.js';
import { finalizePlayerSeason, cleanupPlayerReferences } from '../../src/season/yearProgressionSystem.js';
import { generatePitchingRotation } from '../../src/game/lineupGenerator.js';
import { isPitcher, isStaffableFielder, reliefOrderOf } from '../../src/online/pitchingEdit.js';
import { setRecommendedLineup } from '../../src/game/autoSimulation.js';
import { ensureCompleteLineup } from '../../src/game/lineup.js';
import { benchTwoWayStarter } from '../dailyLineup.mjs';
import { CONDITION_LEVELS } from '../../src/game/condition.js';
import { addToReleasedPool } from '../../src/state/pools.js';
import { renumberClashingIds } from '../../src/state/playerIds.js';
import { catcherScore, signPooledPlayer } from '../freeAgents.mjs';
import { pushInbox } from '../social.mjs';
import { pruneDepartedPicks } from '../starterPicks.mjs';
import { ROSTER_LIMIT } from '../../src/online/shared.js';
import { packsForMember } from '../../src/online/rosterPack.js';
import { effectiveStaffModes } from '../coachEngine.mjs';
import { clone, hasPendingPack } from './shared.mjs';

/**
 * 途中参加した人が選んだセットを、名簿に入れる。**今季の試合が無いときだけ**呼ぶ
 * （ストーブリーグの手続きを開くとき `openPhase`・開幕前の進行 `advanceLeagueDay`・キャンプの終わり）。
 *
 * ⚠ シーズン途中で入れ替えないこと。順位表と選手成績が合わなくなる。
 * ⚠ 前は**キャンプの終わりだけ**だった。2年目の開幕前（キャンプの後）に参加した人は、その年を
 *    引き継いだ CPU の選手で戦い、その年のストーブリーグ（契約更改・トライアウト・キャンプ）も CPU が決めて、
 *    手続きの画面が出なかった（いしだ 2026-12-12）。いまはシーズンが終わればすぐ入れ、
 *    開幕前に参加した人は最初の試合の前に入れる。ストーブリーグとキャンプは自分の24人で決める
 * ⚠ 選ばなかった人（締め切りまでに決めなかった人）には**標準で1つ目**を渡す。
 *    空のまま開幕させない。
 * ⚠ 入れ替えで消える24人は、引き継いだCPU球団の選手。プールへは戻さない
 *    （戻すと翌年のトライアウトに同じ顔ぶれが並ぶ）。
 */
export function applyPendingPacks(league) {
  const applied = [];
  for (const member of league.members || []) {
    if (!member.packSeed) continue;
    // 名簿には複製を入れる（`clone`）ので、使い回しの値を読むだけでよい
    const packs = packsForMember(member);
    const pack =
      packs.find((p) => p.id === member.pendingPackId) || packs[0];
    const team = TEAMS_DATA[member.teamName];
    if (!team) continue;
    team.players = clone(pack.players);
    for (const player of team.players)
      player.careerHistory = [
        ...(player.careerHistory || []),
        { type: 'independent', year: league.season.year, label: member.teamName },
      ];
    // ⚠ セットの id が世界のほかの選手と重なったら付け替える（`resolvePackSelect` と同じ）
    renumberClashingIds([member.teamName]);
    refreshTeamPlan(league, member.teamName);
    delete member.packSeed;
    delete member.packStyle;
    delete member.pendingPackId;
    applied.push(member.teamName);
  }
  return applied;
}

export function releasePlayers(teamName, ids, year) {
  const team = TEAMS_DATA[teamName];
  for (const player of team.players.filter((p) => ids.includes(p.id))) {
    if ((player.age || 20) < 33) {
      const saved = clone(finalizePlayerSeason(player, year));
      addToReleasedPool({
        ...saved,
        isStarter: false,
        battingOrder: 0,
        releasedYear: year,
        previousTeam: teamName,
        attemptsInPool: 0,
        seasonFinalizedYear: year,
      });
    }
    cleanupPlayerReferences(team, player.id);
  }
  team.players = team.players.filter((p) => !ids.includes(p.id));
}

/**
 * 保存する打順を組む（`setRecommendedLineup`）。**組む間だけ疲労と調子を平らにする**。
 * ⚠ 保存した打順は次に組み直すまで毎試合使う。CPU球団は名簿が変わった日（CPU同士のトレード・
 *    プロ指名など）に組み直すので、その日の疲れ・調子で選ぶと、疲れていたレギュラーが外れて
 *    控えの打順のまま何十試合も固まっていた（2026-11-25 の計測で、実際の打順の持ち場の力が
 *    名簿の最良より平均で約20点、ひどい球団で約90点低かった。人の球団の2年目 .534 の一因）。
 * ⚠ その日の疲れは**毎日の休養**（`restTiredFielders`）がその日だけ控えと入れ替える。
 *    保存する打順は「疲れていないときの一番の組」にしておく。
 */
function recommendedLineupForSave(team, name) {
  const saved = team.players.map((p) => [p, p.fatigue, p.condition]);
  for (const p of team.players) {
    p.fatigue = 0;
    p.condition = CONDITION_LEVELS.NORMAL;
  }
  try {
    return setRecommendedLineup(team, name);
  } finally {
    for (const [p, fatigue, condition] of saved) {
      if (fatigue === undefined) delete p.fatigue;
      else p.fatigue = fatigue;
      if (condition === undefined) delete p.condition;
      else p.condition = condition;
    }
  }
}

/**
 * 手続きの後の先発ローテと打順。CPUは作り直す。
 * ⚠ **人の球団は、保存した編成がまだ成り立つならそのまま残す**。以前は全球団を
 *    作り直していたため、キャンプの間に決めた打順・ローテが開幕の時点で
 *    おすすめに戻っていた（手続き中も編成画面は開けて保存できる）。
 *    ローテの投手が名簿から消えた・打順が埋まらないときだけ作り直す。
 */
export function refreshTeamPlan(league, name, { force = false } = {}) {
  const team = TEAMS_DATA[name];
  // 名簿に居なくなった投手（トレード・退団）の予告先発を消す
  pruneDepartedPicks(league, name, team);
  const member = league.members.find((m) => m.teamName === name);
  const human = !!member;
  // ⚠ 人の球団でも、スタメン・投手起用を**指導者に任せた**分野はCPUと同じく作り直す
  //    （任せていない分野は、成り立つ限り人の編成を残す）
  const modes = human ? effectiveStaffModes(league, member) : null;
  const ownLineup = human && modes.lineup !== 'delegate';
  const ownPitching = human && modes.pitching !== 'delegate';
  // ⚠ 任せている間は**指導者が考えて並べた順**（能力の順）を `pitcherOrder` に写して、
  //    画面の順も同じにする（`recordCoachReliefOrder`。いしだ 2026-11-20 判断4「おすすめで」）
  const delegated = human && !ownPitching;
  if (human && !force && ownLineup !== ownPitching) {
    if (!ownPitching) {
      generatePitchingRotation(name);
      recordCoachReliefOrder(team);
      alignReliefOrder(team);
    }
    if (!ownLineup) {
      const registered = new Map(team.players.map((p) => [p.id, p.position]));
      recommendedLineupForSave(team, name);
      for (const player of team.players)
        if (registered.has(player.id)) player.position = registered.get(player.id);
    }
  }
  // ⚠ `force` は**守備位置の登録を変えたとき**に使う。残した編成はそのままだと
  //    「野手になった選手が登板順に残る」「投手になった選手が守備に就く」まま
  //    保たれてしまう（`ensureCompleteLineup` は登録の変更までは見ない）
  if (human && !force && (ownLineup || ownPitching)) {
    const ids = new Set(team.players.map((p) => p.id));
    const starters = team.pitchingRotation?.starters || [];
    // ⚠ 次の先発が野手の打順にも入っている（二刀流）とき、そのまま
    //    `ensureCompleteLineup` に渡すと野手の枠から外したまま保存される。
    //    控えに一時的に任せて確かめ、すぐ戻す（試合の日と同じ扱い）
    const undoTwoWay =
      starters.length > 0 && starters.every((id) => ids.has(id))
        ? benchTwoWayStarter(team)
        : null;
    const complete = undoTwoWay ? ensureCompleteLineup(team, false) : false;
    undoTwoWay?.();
    if (complete) {
      syncRelievers(team);
      alignReliefOrder(team);
      return;
    }
  }
  generatePitchingRotation(name);
  if (delegated) recordCoachReliefOrder(team);
  if (human) alignReliefOrder(team);
  // ⚠ **守備位置の登録を書き換えさせない**。CPUの打順作り（`generateAILineup`）は
  //    スタメンに入れた選手の登録をその日の守備位置に書き換える（一人用の試合の
  //    写しでの作り）。保存する名簿に当てると、二刀流の投手が「右翼手」になって
  //    ローテに残る・一塁手が三塁手に変わる、が黙って起きていた。守備位置は
  //    打順の側（`lineupSettings`）にあるので、登録は元に戻してよい
  const registered = new Map(team.players.map((p) => [p.id, p.position]));
  recommendedLineupForSave(team, name);
  for (const player of team.players)
    if (registered.has(player.id)) player.position = registered.get(player.id);
}

/**
 * 残した投手起用の**救援の欄**を名簿に合わせる。
 *
 * ⚠ 先発ローテが揃っていれば編成はそのまま残すが、救援（中継ぎ・セットアッパー・
 *    守護神）は見ていなかった。トレード・トライアウト・退団で
 *    - 出した救援投手が欄に残る（守護神が居ない球団になる）
 *    - 入ってきた投手がどの欄にも入らず、**試合で1度も投げない**
 *      （画面の投手起用には「おまかせ」の救援として出るので、気づけない）
 *    ことになっていた。居ない投手を外し、どこにも居ない投手を中継ぎに足す。
 *    役割（`pitcherRoles`）が無い投手は「おまかせ」として扱われる（`roleFor`）。
 */
function syncRelievers(team) {
  const rotation = team.pitchingRotation;
  if (!rotation) return;
  const active = team.players.filter((p) => p.isActive !== false);
  // ⚠ 投手起用に加えた野手（二刀流）は欄に残す。足すのは投手登録の選手だけ
  //    （野手を全員「おまかせ」の救援にしない）
  const staff = new Set([
    ...(rotation.starters || []),
    ...(rotation.setupMen || []),
    ...(rotation.middleRelievers || []),
    ...(rotation.closer != null ? [rotation.closer] : []),
    ...Object.keys(rotation.pitcherRoles || {}).map(Number),
  ]);
  const pitchers = active
    .filter((p) => p.position === 'pitcher' || (p.pitching && staff.has(p.id)))
    .map((p) => p.id);
  const present = new Set(pitchers);
  const starters = new Set(rotation.starters || []);
  rotation.setupMen = (rotation.setupMen || []).filter((id) => present.has(id));
  if (rotation.closer != null && !present.has(rotation.closer))
    rotation.closer = null;
  const assigned = new Set([
    ...rotation.setupMen,
    ...(rotation.closer != null ? [rotation.closer] : []),
  ]);
  const middle = (rotation.middleRelievers || []).filter(
    (id) => present.has(id) && !starters.has(id) && !assigned.has(id),
  );
  for (const id of pitchers)
    if (!starters.has(id) && !assigned.has(id) && !middle.includes(id))
      middle.push(id);
  rotation.middleRelievers = middle;
  rotation.relievers = pitchers.filter((id) => !starters.has(id));
  if (rotation.pitcherRoles)
    for (const id of Object.keys(rotation.pitcherRoles))
      if (!present.has(Number(id))) delete rotation.pitcherRoles[id];
}

/** 投手起用の画面に出る投手陣（`pitchingFromLineup` と同じ。投手登録＋加えた野手） */
function reliefStaffOf(team) {
  const rotation = team.pitchingRotation || {};
  const starters = rotation.starters || [];
  return team.players.filter(
    (p) =>
      isPitcher(p) ||
      (isStaffableFielder(p) &&
        (starters.includes(p.id) ||
          Object.hasOwn(rotation.pitcherRoles || {}, String(p.id)))),
  );
}

/**
 * 投手起用を**指導者に任せた**人の球団: 指導者が並べた救援の順（`generatePitchingRotation` の
 * 能力の順の欄。守護神・セットアッパー・中継ぎの順）を `pitcherOrder` に写す。
 *
 * ⚠ いしだ 2026-11-20 判断4「おすすめで」。`alignReliefOrder` だけだと、任せた球団も
 *    同じ役割の中を名簿の並び（または任せる前に人が並べた古い順）で起用していた。
 *    任せている間は指導者の考えた順で投げ、画面にもその順で出す。
 *    自分で起用している球団（`pitcherOrder` は人の▲▼の順）には呼ばない。
 *    任せる→自分で、に切り替えたときは、ここで書いた順がそのまま初めの順になる。
 * ⚠ 形は保存（`lineupTactics` の `reliefOrderOf`）と同じにする（画面に出る投手陣だけ・
 *    欄に無い投手は名簿の並びで後ろ）。違う形だと、任せたまま打順だけ保存したときに
 *    順番が「変わった」に数えられ、投手起用が「意見を聞く」に戻ってしまう（`saveLineup`）。
 *    同じ順なら書き直しても形は変わらない（画面の編集が 409 で弾かれない）。
 */
export function recordCoachReliefOrder(team) {
  const rotation = team.pitchingRotation;
  if (!rotation) return;
  const coachOrder = [
    ...(rotation.closer != null ? [rotation.closer] : []),
    ...(rotation.setupMen || []),
    ...(rotation.middleRelievers || []),
  ];
  const order = reliefOrderOf(coachOrder, reliefStaffOf(team));
  const before = rotation.pitcherOrder || [];
  if (order.length === before.length && order.every((id, i) => id === before[i])) return;
  rotation.pitcherOrder = order;
}

/**
 * 人の球団の救援の欄（`setupMen` / `middleRelievers` / `relievers`）を、投手起用の画面に
 * 出る「同じ役割の中の順」に並べ直す。
 *
 * ⚠ 2026-11-20 監査。画面（`pitchingFromLineup` → `reliefOrderOf`）は保存した
 *    `pitcherOrder`、無ければ名簿の並びで役割の中を並べ、試合（`autoSimulation`）は
 *    `middleRelievers` / `setupMen` の並びの先頭から使う。保存（`lineupTactics`）は
 *    その順で欄を作るが、**作り直す経路**（投手起用を任せた球団・守備位置の変更の
 *    `force`・一度も保存していない球団）は `generatePitchingRotation` の**能力の順**の
 *    欄のままで、画面の▲▼の順と別の投手が先に出ていた。
 *    役割は変えない。並びの決め方は画面と同じ関数（`reliefOrderOf`）を使う。
 * ⚠ `pitcherOrder` は書き足さない（並べ替えたことのない球団の画面へ返す形を変えない。
 *    `lineupTactics.mjs` の注）。ただし投手起用を任せた球団は、先に `recordCoachReliefOrder`
 *    で指導者の順を書いてから呼ぶ（判断4）。
 */
export function alignReliefOrder(team) {
  const rotation = team.pitchingRotation;
  if (!rotation) return;
  const starters = rotation.starters || [];
  const staff = reliefStaffOf(team);
  const order = reliefOrderOf(rotation.pitcherOrder, staff);
  const rank = (id) => {
    const at = order.indexOf(id);
    return at === -1 ? Number.MAX_SAFE_INTEGER : at;
  };
  const byOrder = (ids) => [...ids].sort((a, b) => rank(a) - rank(b));
  rotation.setupMen = byOrder(rotation.setupMen || []);
  rotation.middleRelievers = byOrder(rotation.middleRelievers || []);
  rotation.relievers = byOrder(
    staff.map((p) => p.id).filter((id) => !starters.includes(id)),
  );
}

/**
 * 投手起用を**自分で**組んでいる人の先発ローテに、引退・退団・トレードで空いた枠があれば
 * 指導者の案（`generatePitchingRotation` と同じ選び方）で埋め、お知らせで伝える。キャンプの終わり
 * （開幕の前）に1回だけ呼ぶ。
 * ⚠ 人の編成は成り立つ限り残す（`refreshTeamPlan`）ので、ローテの投手が引退すると
 *    その分だけ短いローテのまま翌年を迎えていた。何もいじらない人の球団は数年で
 *    ローテが1〜2人になり、先頭が年220回を投げていた（10年の長期シミュ）。
 *    埋めるのは**人が保存したときの人数まで**（`plannedStarters`。4人で回すと決めた人に
 *    5人目を足さない）。一度も保存していなければ指導者の案と同じ5人まで。
 *    守護神・セットアッパーに置いた投手は動かさない。
 * @returns 埋めた `{ team, ids }` の一覧
 */
export function refillOwnRotations(league, now) {
  const filled = [];
  for (const member of league.members) {
    const name = member.teamName;
    const team = TEAMS_DATA[name];
    const rotation = team?.pitchingRotation;
    if (!rotation?.starters || hasPendingPack(league, name)) continue;
    if (effectiveStaffModes(league, member).pitching === 'delegate') continue;
    const want = rotation.plannedStarters ?? ROTATION_DEFAULT;
    if (rotation.starters.length >= want) continue;
    // 指導者の案（名簿の写しで作る。今の編成には触らない）
    const plan = { players: team.players };
    generatePitchingRotation(name, plan);
    const keep = new Set([rotation.closer, ...(rotation.setupMen || []), ...rotation.starters].filter(Boolean));
    const added = [];
    for (const id of plan.pitchingRotation?.starters || []) {
      if (rotation.starters.length >= want) break;
      if (keep.has(id)) continue;
      rotation.starters.push(id);
      added.push(id);
      if (plan.pitchingRotation.pitcherRoles?.[id])
        (rotation.pitcherRoles ||= {})[id] = plan.pitchingRotation.pitcherRoles[id];
    }
    if (!added.length) continue;
    const moved = new Set(added);
    rotation.middleRelievers = (rotation.middleRelievers || []).filter((id) => !moved.has(id));
    const names = added.map((id) => team.players.find((p) => p.id === id)?.name).filter(Boolean);
    pushInbox(
      league,
      member.userId,
      {
        type: 'rotationFilled',
        text: `先発ローテの空いた枠に、指導者が${names.join('・')}を入れました（投手起用で変えられます）`,
      },
      now,
    );
    filled.push({ team: name, ids: added });
  }
  return filled;
}

/** 一度も投手起用を保存していない人のローテの人数（指導者の案 `generatePitchingRotation` の上限） */
const ROTATION_DEFAULT = 5;

/**
 * 年度更新の後に**捕手が1人も居ない**対人リーグの球団へ、捕手を1人補う。
 * ⚠ トライアウトは年度更新（引退）より前にあるので、捕手1人の球団はその人が引退すると
 *    翌年のトライアウトまで1年ずっと捕手なしになる（10年の長期シミュで起きた。野手がマスクを
 *    かぶるので試合は壊れないが、リードと捕手の守備がずっと野手の値になる）。
 *    放出された選手（`releasedPlayersPool`）の捕手から、居なければ対人リーグの外（大学を除く）で
 *    捕手を3人以上持つ球団の3人目より後ろから、いちばん良い捕手を入れる。入団の履歴に残す。
 * ⚠ 名簿の上限（28人）に届いている球団には足さない（引退の後なので、まず起きない）
 * @returns 補った `{ team, player }` の一覧
 */
export function fillMissingCatchers(league, now) {
  const isCatcher = (p) => p.position === 'catcher';
  // ⚠ 物差しと入れ方はシーズン中の自由契約の補充と同じ（`freeAgents.mjs` の `catcherScore`・`signPooledPlayer`）
  const score = catcherScore;
  const inLeague = new Set(league.season.settings.teamNames);
  const added = [];
  for (const name of league.season.settings.teamNames) {
    const team = TEAMS_DATA[name];
    if (!team || team.players.some(isCatcher)) continue;
    if (team.players.length >= ROSTER_LIMIT) continue;
    // 候補: 放出された捕手 → 外の球団の、2人目より後ろの捕手
    const pooled = releasedPlayersPool.filter(isCatcher).map((p) => ({ p, from: null }));
    const outside = pooled.length
      ? []
      : Object.entries(TEAMS_DATA)
          // ⚠ 大学は在学生の名簿が正本（CLAUDE.md）なので取らない。2人目までの捕手も取らない
          //    （以前は在学中の大学生や、外の球団の正捕手を入れることがあった。2026-11-24 監査）
          .filter(([n, t]) => !inLeague.has(n) && !t.universityData && !t.universityTeamId)
          .flatMap(([n, t]) =>
            (t.players || [])
              .filter(isCatcher)
              .sort((a, b) => score(b) - score(a))
              .slice(2)
              .map((p) => ({ p, from: n })),
          );
    const best = [...pooled, ...outside].sort((a, b) => score(b.p) - score(a.p))[0];
    if (!best) continue;
    const { p, from } = best;
    if (from) {
      cleanupPlayerReferences(TEAMS_DATA[from], p.id);
      TEAMS_DATA[from].players = TEAMS_DATA[from].players.filter((x) => x.id !== p.id);
    }
    const player = signPooledPlayer(league, name, p, now, { from });
    added.push({ team: name, player });
  }
  return added;
}
