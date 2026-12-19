// キャンプ（1クールずつ回す・方針・クールの確かめ）。入口は `server/leagueEngine.mjs`。
import '../engine-bootstrap.mjs';
import { TEAMS_DATA } from '../../src/teams-data.js';
import {
  menuFitsPlayer,
  executeTeamCampTraining,
  campSubKey,
  SUB_TRAINING_MENUS,
  executeSubTraining,
  applyMotivationEffect,
  applyBatteryMentalEffect,
  canonicalSubMenu,
  subMenuFitsPlayer,
} from '../../src/season/campTraining.js';
import { CAMP_POLICY_MODES, playerPolicy, resolveTraining, moodMultiplier, policyForMenu } from '../../src/season/trainingPolicy.js';
import { getTeamStaffBonus } from '../../src/corporate/staffData.js';
import {
  CAMP_DIRECTIONS,
  CAMP_PHASES,
  requireOnline,
  campTargetKind,
  CAMP_SUB_MENUS,
  CONVERT_POSITIONS,
  CAMP_FORMS,
  CAMP_STANCES,
  CAMP_BATS,
  CAMP_PITCH_TYPES,
  CAMP_MENUS,
} from '../../src/online/shared.js';
import { abilitySnapshot, abilityGains, addCampGains } from '../../src/online/campGains.js';
import { setStaffModes } from '../coachEngine.mjs';

/**
 * 育成方針（やる気に効く）。⚠ 受け取れない値は標準へ倒す。
 *    画面の値をそのまま信じると、知らない方針で `moodMultiplier` が
 *    「全部不一致」になり、全員のやる気が下がる。
 */
export function normalizeCampPolicy(policy) {
  const direction = CAMP_DIRECTIONS.includes(policy?.direction)
    ? policy.direction
    : 'balanced';
  const phase = CAMP_PHASES.includes(policy?.phase) ? policy.phase : 'skill';
  // ⚠ 決め方（おすすめ・希望どおり・全員同じ）。**無ければ全員同じ**として
  //    扱う（前の版の画面・保存した指示・CPU球団はこれまでどおり）
  const mode = CAMP_POLICY_MODES.includes(policy?.mode) ? policy.mode : 'team';
  return { mode, direction, phase };
}

/**
 * 自分で回していない球団に締め切りで当てるキャンプの指示（提出した案、無ければ既定）。
 * ⚠ **何も実行・提出しなかった人は「おすすめ」**（画面の既定と同じ）。
 *    既定を全員同じ方針のままにすると、画面ではおすすめと出ているのに
 *    締め切りで「全体を伸ばす×技術」が回り、希望の違う選手の身が入らない。
 *    CPU球団（`member` なし）はこれまでどおり（決め方なし＝全員同じ方針）
 */
export function campFallbackPlan(member, plan) {
  return {
    policy: plan?.policy || (member ? { mode: 'recommended' } : undefined),
    players: plan?.players,
    main: plan?.assignments,
    sub: plan?.subAssignments,
    // 指導者の育成の的（`coaches.js` の `campAim`）。回したら選手に覚えさせる
    aims: plan?.aims,
  };
}

/**
 * 選手ごとの方針の上書き（{ [id]: { direction, phase } }）。
 * ⚠ 自分の名簿の選手だけ・受け取れる方針だけ。
 */
export function campPlayerPolicies(roster, source) {
  const ids = new Set(roster.map((p) => p.id));
  const out = {};
  for (const [id, own] of Object.entries(source || {})) {
    const playerId = Number(id);
    if (!ids.has(playerId)) continue;
    requireOnline(
      CAMP_DIRECTIONS.includes(own?.direction) &&
        CAMP_PHASES.includes(own?.phase),
      '育成方針が不正です',
    );
    out[playerId] = { direction: own.direction, phase: own.phase };
  }
  return out;
}

/**
 * サブ練習の「対象」を `executeSubTraining` が読む形にする。
 * ⚠ 対象を取らないメニューには何も渡さない（知らない鍵を増やさない）。
 */
function campTargetOptions(key, value, player) {
  if (!value) return {};
  const kind = campTargetKind(key, player);
  if (kind === 'pitch' || kind === 'ownPitch') return { targetPitch: value };
  if (kind === 'position') return { targetPosition: value };
  if (kind === 'form') return { targetForm: value };
  // 野手のフォーム改造＝打撃フォーム（オープン/スクエア/クローズ）
  if (kind === 'stance') return { targetStance: value };
  if (kind === 'bats') return { targetBats: value };
  return {};
}

/**
 * キャンプを**1クールだけ**走らせる。
 *
 * ⚠ 人の球団は画面で1クールずつ実行し、伸びた能力を見てから次を決める
 *    （一人用と同じ）。締め切りで残りを回すぶんもここを通す。
 * ⚠ **やる気は方針との噛み合いで決まる**（`moodMultiplier`）。方針が無ければ
 *    「全体を伸ばす×技術」として扱う。希望どおりが正解ではなく、噛み合いは
 *    効率にだけ効く。
 * ⚠ サブ練習が無い選手は `physique`（基礎体力）。一人用の既定と同じ。
 * ⚠ 世界（`TEAMS_DATA`）を直に書き換える。呼ぶ側が `captureWorld()` すること。
 */
export function runCampRound(
  league,
  teamName,
  { policy, players: overrides, main, sub, subTarget, aims } = {},
  // ⚠ **最後のクールかどうかを渡す**。経験値の消費はキャンプで1回だけで、
  //    クールごとに減らすと覚醒率が1クール目だけのものになる
  //    （`executeCampTraining` の `spendExperience`）。
  //    既定は true（渡さない呼び出しは今までどおり毎回消費する）
  { lastRound = true } = {},
) {
  const team = TEAMS_DATA[teamName];
  if (!team?.players?.length) return { gains: {}, events: {} };
  const humanTeam = (league.members || []).some((m) => m.teamName === teamName);
  // ⚠ 伸びは**練習の前後を比べて**作る（メイン・サブ・スタッフの効果をまとめて）。
  //    練習ごとの報告を足し合わせると、サブ練習やスタッフの効果が漏れる
  const before = new Map(
    team.players.map((player) => [player.id, abilitySnapshot(player)]),
  );
  const staff = team.corporateData?.staff
    ? getTeamStaffBonus(team.corporateData.staff)
    : null;
  // ⚠ 独立リーグの覚醒倍率。一人用の `gameMode === 'independent'` と揃える
  const awakening = 1.5;
  const assignments = {};
  const moods = {};
  // ⚠ 方針は**練習の前に1回だけ**決める。練習で能力が変わると本人の希望も
  //    変わりうるので、サブ練習の既定を後で引き直すとメインと食い違う
  const policies = new Map();
  for (const player of team.players) {
    // ⚠ **守備位置に合わないメニューは標準へ倒す**（投手に打撃練習など）。
    //    倒さないと、伸びるのはその選手が使わない能力だけになる。
    //    画面の選択肢（`CampPlanner` の `menusFor`）と同じ規則。
    // ⚠ **方針は選手ごと**（`playerPolicy`）。やる気もその選手の方針で見る
    const { direction, phase } = playerPolicy(player, policy, overrides);
    policies.set(player.id, { direction, phase });
    const wanted = main?.[player.id] || resolveTraining(player, direction, phase).main;
    assignments[player.id] = menuFitsPlayer(wanted, player)
      ? wanted
      : player.position === 'pitcher'
        ? 'control'
        : 'batting';
    // ⚠ やる気は方針ではなく**実際に当てる練習**で決める（希望どおりの方針にしてから
    //    個別に別の練習へ替えて、意欲だけ残す抜けを塞ぐ。先方要望 #34）
    const felt = policyForMenu(player, assignments[player.id], direction, phase);
    moods[player.id] = moodMultiplier(player, felt.direction, felt.phase);
  }
  const { updatedTeam, allReports } = executeTeamCampTraining(
    team,
    assignments,
    {},
    staff,
    awakening,
    moods,
    { spendExperience: lastRound },
  );
  TEAMS_DATA[teamName] = updatedTeam;
  // ⚠ **育成の的を選手に覚えさせる**（`coaches.js` の `campAim`）。翌年のキャンプもこの的を続ける
  //    （毎年引き直すと積み上がらない。先方要望 #6）。的の練習を実際に当てた選手だけ
  for (const player of updatedTeam.players) {
    const aim = aims?.[player.id];
    if (aim && assignments[player.id] === main?.[player.id])
      player.campAim = { stat: aim.stat, mode: aim.mode, since: aim.since };
  }
  // 数字にならない出来事（フォーム改造・新球種・打席の変更）は文で残す
  // ⚠ 能力の覚醒（大きく伸びた）も `isAwakening` で来る。伸びた数は `gains` に
  //    あるので、ここは「覚醒した」ことだけ書く（「ミート 63」と今の値を並べない）
  const events = {};
  const note = (player, report) => {
    for (const r of report || [])
      // ⚠ フォーム改造は失敗してもフォームが変わる。打席変更の失敗も知らせる（数字に出ない）
      if (r.isAwakening || r.statName === 'フォーム改造' || r.after === '変更失敗')
        (events[player.id] ||= []).push(
          typeof r.before === 'number' && r.stat !== 'newpitch'
            ? `${r.statName}が覚醒`
            : `${r.statName} ${r.after}`.trim(),
        );
  };
  for (const r of allReports || []) note(r.player, r.growthReport);
  for (const player of updatedTeam.players) {
    // ⚠ 守備位置に合うかは**入口で見ている**（`validateCampRound` と
    //    `validatePhasePlan`）。ここで倒すと、どちらの入口が漏れても気づけない
    const own =
      policies.get(player.id) || playerPolicy(player, policy, overrides);
    const chosen = sub?.[player.id];
    const key = campSubKey(
      chosen || resolveTraining(player, own.direction, own.phase).sub,
      player,
      subTarget?.[player.id],
    );
    // ⚠ 方針の「短所を埋める×技術」は、もと守備補強（本職だけを上げ、守備位置は動かさない）。
    //    サブポジ練習にまとめた（2026-11-24）ので、ほかの位置の適性も上がり、後の
    //    `syncPositionToFitness` でCPU球団の遊撃手が二塁へ黙って移ることがある。前と同じく動かさない
    const keepPosition = humanTeam || (!chosen && own.phase === 'skill' && key === 'subposition');
    // ⚠ **選んだ対象を渡すこと**（覚えたい球種・磨きたい球種・守備位置）。
    //    渡さないと中で抽選され、画面で選んだのに違うものを覚える
    if (SUB_TRAINING_MENUS[key]) {
      const position = player.position;
      note(
        player,
        executeSubTraining(
          player,
          key,
          campTargetOptions(key, subTarget?.[player.id], player),
          staff,
        )?.growthReport,
      );
      // ⚠ **人の球団の守備位置は「守備位置を変える」（convert）が正本**。サブポジ練習の
      //    後の適性への合わせ（`syncPositionToFitness`）で黙って元に戻さない
      //    （一塁手を捕手に変えても1クールで一塁に戻り、捕手が0人になることもあった）。
      //    CPU球団は一人用と同じく適性に合わせる
      if (keepPosition) player.position = position;
      // ⚠ CPU球団でも**最後の捕手**は捕手のまま残す。適性への合わせで唯一の捕手が別の位置へ移ると、
      //    その球団は1年ずっと捕手なし（野手がマスクをかぶる）になっていた（毎晩の10年シミュで
      //    年の終わりに「捕手なし」が出ていた。年度更新の後の `fillMissingCatchers` は引退の分しか補わない）
      else if (
        position === 'catcher' &&
        player.position !== 'catcher' &&
        !updatedTeam.players.some((p) => p !== player && p.position === 'catcher')
      )
        player.position = position;
    }
  }
  if (staff) {
    applyMotivationEffect(updatedTeam.players, staff);
    applyBatteryMentalEffect(updatedTeam.players, staff);
  }
  const gains = {};
  for (const player of updatedTeam.players) {
    const diff = abilityGains(
      before.get(player.id) || {},
      abilitySnapshot(player),
    );
    if (Object.keys(diff).length) gains[player.id] = diff;
  }
  // `moods`: 選手ごとのやる気の倍率（検査で、方針が選手ごとに効いたかを見る）
  return { gains, events, moods };
}

/** 手動実行と締切時の自動実行で、同じ記録を残す。 */
export function recordCampRound(state, result) {
  state.rounds = (state.rounds || 0) + 1;
  state.last = {
    round: state.rounds,
    gains: result?.gains || {},
    events: result?.events || {},
  };
  // ⚠ **クールごとの伸びも残す**（先方指摘: 表の「+〇」が通算なので、1つのクールで
  //    どれだけ伸びたか分からない）。`last` は直近の1クールしか持たないので、
  //    キャンプ後に「第1〜4クールでそれぞれ何が伸びたか」を出すには並びが要る。
  //    ⚠ 無い記録（版を上げる前に始めたキャンプ）もある。読む側は無ければ `last` だけで出す
  state.byRound = [
    ...(state.byRound || []),
    { round: state.rounds, gains: result?.gains || {} },
  ];
  state.gains = addCampGains(state.gains, result?.gains);
  state.events ||= {};
  for (const [id, events] of Object.entries(result?.events || {}))
    state.events[id] = [...new Set([...(state.events[id] || []), ...events])];
}

/**
 * キャンプ1クールぶんの指示を検証する。
 * ⚠ 自分の名簿の選手だけ・受け取れるメニューだけ。画面の値をそのまま
 *    信じると、知らないメニューで練習が飛ぶ。
 */
export function validateCampRound(league, teamName, payload) {
  // ⚠ **保存された世界（`league.game`）を見ること。`TEAMS_DATA` を見ない**。
  //    呼ぶ側は `loadLeagueWorld` の前に検査するので、メモリ上の世界は
  //    空（起動したての関数）か、前に読んだ古い世界のまま。実際にアプリで
  //    キャンプの1クール目が「球団が見つかりません」で止まった。
  const team = league.game?.teams?.[teamName];
  requireOnline(team, '球団が見つかりません', 409);
  const byId = new Map(team.players.map((p) => [p.id, p]));
  // ⚠ **守備位置に合うかも見る**。合わないものは `runCampRound` が既定へ
  //    倒すが、画面には「選んだのに違う練習をした」と映る。入口で断る。
  const pick = (source, allowed, fits, message) => {
    const out = {};
    for (const [id, rawKey] of Object.entries(source || {})) {
      const playerId = Number(id);
      const player = byId.get(playerId);
      if (!player) continue;
      // ⚠ サブ練習のまとめた古い名前（守備補強）は今の名前で受ける（古いアプリ・下書きから届く）
      const key = allowed === CAMP_SUB_MENUS ? canonicalSubMenu(rawKey) : rawKey;
      requireOnline(allowed.includes(key) && fits(key, player), message);
      out[playerId] = key;
    }
    return out;
  };
  const sub = pick(
    payload?.sub,
    CAMP_SUB_MENUS,
    subMenuFitsPlayer,
    'サブ練習が不正です',
  );
  // ⚠ **対象を取るメニューにだけ付ける**。別の練習に対象が付いていたら、
  //    画面とサーバーの食い違いなので断る（黙って捨てると原因が分からない）
  const subTarget = {};
  for (const [id, value] of Object.entries(payload?.subTarget || {})) {
    const playerId = Number(id);
    const player = byId.get(playerId);
    if (!player || !value) continue;
    const kind = campTargetKind(sub[playerId], player);
    requireOnline(kind, '対象を選べない練習に対象が付いています');
    // ⚠ **磨きたい球種（ownPitch）はその選手の持ち球で照らす**。新球種の表
    //    （`CAMP_PITCH_TYPES`、覚えられる8種）で照らしていたので、スプリット・
    //    ツーシーム・パームを持つ投手に「変化球練習」で選ぶと、そのクールが実行できなかった
    const owned = (player.pitching?.arsenal || [])
      .map((pitch) => pitch?.type)
      .filter((type) => type && type !== 'straight');
    requireOnline(
      kind === 'position'
        ? CONVERT_POSITIONS.includes(value) && value !== 'pitcher'
        : kind === 'form'
          ? CAMP_FORMS.includes(value)
          : kind === 'stance'
            ? CAMP_STANCES.includes(value)
            : kind === 'bats'
              ? CAMP_BATS.includes(value)
            : kind === 'ownPitch'
              ? owned.includes(value)
              : CAMP_PITCH_TYPES.includes(value),
      `練習の対象が不正です（${player.name}）`,
    );
    subTarget[playerId] = value;
  }
  const policy = normalizeCampPolicy(payload?.policy);
  const players = campPlayerPolicies(team.players, payload?.players);
  // ⚠ **方針に従う選手のメイン練習は持たない**（監査27）。
  //    方針の練習は長所・短所で決まり、伸びて順位が入れ替わると次のクールでは別の練習になる。
  //    全員ぶんを持つと、次のクール（締め切りで回すクールも）が前の練習のまま回り、
  //    やる気（`policyForMenu`）が「希望と違う練習」と見て、何もしていないのに意欲が下がっていた。
  //    持たない選手は `runCampRound` がそのクールの能力で方針から引き直す（このクールの練習は同じ）
  const main = pick(payload?.main, CAMP_MENUS, menuFitsPlayer, '練習メニューが不正です');
  // ⚠ 今の画面（Web・アプリ）は**本人が選んだ練習だけ**を送り、`picked: true` を付ける。選んだ練習は
  //    方針の練習と同じでも持つ（一括で選んだ・指導者の案の練習が、伸びて方針の練習が変わっても残るように）。
  //    印の無い前の画面は全員ぶんを送ってくるので、方針どおりのものを外す
  if (payload?.picked !== true) for (const [id, key] of Object.entries(main)) {
    const player = byId.get(Number(id));
    const own = playerPolicy(player, policy, players);
    if (resolveTraining(player, own.direction, own.phase).main === key) delete main[id];
  }
  return { policy, players, main, sub, subTarget };
}

/** キャンプを任せていた人が自分で1クール回したとき、キャンプを「意見を聞く」に戻す */
export function takeBackCamp(league, member) {
  const modes = { ...(member.staffModes || {}) };
  if (modes.camp !== 'delegate') return;
  setStaffModes(league, member.userId, { camp: 'advice' });
}
