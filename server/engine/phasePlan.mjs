// 手続きの標準案と、送られた案の確かめ。入口は `server/leagueEngine.mjs`。
import '../engine-bootstrap.mjs';
import { TEAMS_DATA } from '../../src/teams-data.js';
import { selectPlayerForAI } from '../../src/season/tryoutSystem.js';
import { getAIReleaseCandidates } from '../../src/game/contractRules.js';
import { menuFitsPlayer, canonicalSubMenu, subMenuFitsPlayer } from '../../src/season/campTraining.js';
import {
  ONLINE_ROSTER_TARGETS,
  requireOnline,
  stoveStepKind,
  ownReleaseOf,
  CAMP_MENUS,
  CAMP_SUB_MENUS,
  ROSTER_LIMIT,
} from '../../src/online/shared.js';
import { wishLimit, TRYOUT_WISH_MAX } from '../../src/online/tryoutPlan.js';
import { releaseBiasFor, campPlanFor, tryoutContextFor, validateStaffMoves } from '../coachEngine.mjs';
import { aimShapeOk } from '../../src/online/coaches.js';
import { normalizeCampPolicy, campPlayerPolicies } from './camp.mjs';
import { hasPendingPack, seeded, clone, autoRosterTarget } from './shared.mjs';

export function defaultPhasePlan(league, teamName) {
  const team = league.game.teams[teamName];
  // ⚠ ストーブリーグはその球団の段（契約更改を確定するまでは契約更改。`stoveStepKind`）
  const kind = stoveStepKind(league.phase, teamName);
  if (kind === 'pack_select') {
    // ⚠ 決めなかった人にも渡す。空いているセットから、球団名で決まる位置を取る
    //    （乱数だと、やり直しで違うセットになって再現しない）
    // ⚠ **ほかの人が選んだセットは避けること**。標準案も解決のときは
    //    「選んだもの」と同じ扱い（球団名の順）になるので、決めなかった人の
    //    標準案が、ほかの人が自分で選んだセットを先に取っていた
    const member = league.members.find((m) => m.teamName === teamName);
    const wanted = new Set(
      Object.entries(league.phase.submissions || {})
        .filter(([userId]) => userId !== member?.userId)
        .map(([, s]) => s?.plan?.packId)
        .filter(Boolean),
    );
    const free = (league.packs || []).filter((p) => !p.takenBy && !wanted.has(p.id));
    const index =
      [...league.season.settings.teamNames].sort().indexOf(teamName) % Math.max(1, free.length);
    return { packId: free[index]?.id || league.packs?.[0]?.id || null };
  }
  if (kind === 'contract')
    return {
      // ⚠ 監督の時間軸（育成ならベテランを早めに出す）。人の球団で「自分で」なら従来どおり
      releaseIds: getAIReleaseCandidates(
        team.players,
        releaseBiasFor(league, teamName),
      ),
    };
  if (kind === 'camp') {
    // ⚠ 人の球団で「意見を聞く」「任せる」なら、コーチの方針（投手は投手コーチ、
    //    野手は野手コーチ）を選手ごとに。「自分で」・席が空いていれば従来の既定
    const coached = campPlanFor(league, teamName, team.players);
    if (coached) return { menu: 'standard', assignments: {}, ...coached };
    // ⚠ 既定は全体の方針だけ。選手ごとの割り当ては画面で決める
    // ⚠ **人の球団は「おすすめ」を書いておく**（画面の既定と同じ）。方針の無い案は
    //    締め切りの自動実行（`autoResolvePhase` → `submitPhase`）の正規化で
    //    「全員同じ（全体×技術）」に埋まり、`campFallbackPlan` のおすすめに届かなかった
    const human = league.members.some((m) => m.teamName === teamName);
    return human
      ? { menu: 'standard', assignments: {}, policy: { mode: 'recommended' } }
      : { menu: 'standard', assignments: {} };
  }
  if (kind === 'offseason') return {};
  // ⚠ **途中参加でセットを待っている球団は、トライアウトで取らない**。
  //    名簿は次のキャンプでセットに丸ごと入れ替わるので、取った選手は
  //    どこにも残らず消える（プールからは抜けているので世界から居なくなる）
  if (kind === 'tryout' && hasPendingPack(league, teamName))
    return { rankedIds: [], count: 0, total: 0 };
  // ⚠ 監督の考え（育成か勝負か・好む選手）。人の球団で「自分で」なら null（従来どおり）
  const context = tryoutContextFor(league, teamName);
  return seeded(league, `default:${league.phase.id}:${teamName}`, () => {
    // ⚠ 自分がその年に解雇した選手は取り直せない（`ownReleaseOf`）
    const pool = clone(league.phase.candidates).filter((c) => !ownReleaseOf(c, teamName, league.season.year));
    const roster = clone(team.players);
    const rankedIds = [];
    // ⚠ **空き枠ぶんまで**（交渉できる人数 `TRYOUT_WISH_MAX` が上限）。以前は候補360人を
    //    全員並べていたが、いまの希望リストは上限があり、それを超えると提出が弾かれる。
    //    標準案は人数を決めない（`total` 無し）ので、尽きたぶんは自動で埋まる
    // ⚠ 並べるのは**自動で埋める人数まで**（標準26人、CPUは26〜27人。`autoRosterTarget`）。
    //    上限（28人）まで並べると、CPUも標準案の人の球団も28人まで取ってしまう
    const room = Math.max(0, autoRosterTarget(league, teamName) - team.players.length);
    const limit = Math.min(room, wishLimit(room));
    while (pool.length && rankedIds.length < limit) {
      // ⚠ オンラインの目標構成（26人）を渡す。既定は一人用の24人で、解決側
      //    （`resolveTryout`）と区分の数がずれていた（監査 2026-11-13）
      const player =
        selectPlayerForAI(pool, roster, context, ONLINE_ROSTER_TARGETS) || pool[0];
      rankedIds.push(player.id);
      roster.push(player);
      pool.splice(
        pool.findIndex((p) => p.id === player.id),
        1,
      );
    }
    return { rankedIds, count: rankedIds.length };
  });
}

export function validatePhasePlan(league, teamName, plan) {
  requireOnline(
    plan && typeof plan === 'object' && !Array.isArray(plan),
    '提出内容が不正です',
  );
  const team = TEAMS_DATA[teamName];
  switch (stoveStepKind(league.phase, teamName)) {
    case 'contract': {
      requireOnline(
        Array.isArray(plan.releaseIds) &&
          new Set(plan.releaseIds).size === plan.releaseIds.length &&
          plan.releaseIds.every((id) => team.players.some((p) => p.id === id)),
        '退団選手の指定が不正です',
      );
      // コーチ打診（先方要望 2026-11-21。`hirePlayerAsCoach`）。役職ごとに1人まで。**無くてもよい**（古い画面・アプリ）
      const offers = plan.coachOffers ?? {};
      requireOnline(
        offers && typeof offers === 'object' && !Array.isArray(offers) &&
          Object.keys(offers).every((role) => role === 'pitching' || role === 'batting'),
        'コーチ打診の指定が不正です',
      );
      const offerIds = Object.values(offers).filter((id) => id != null);
      requireOnline(
        new Set(offerIds).size === offerIds.length &&
          offerIds.every((id) => team.players.some((p) => p.id === id) && !plan.releaseIds.includes(id)),
        'コーチ打診の選手が不正です（名簿に居ない・解雇と重なる・2つの役職に同じ人）',
      );
      const remaining = team.players.filter(
        (p) => !plan.releaseIds.includes(p.id) && !offerIds.includes(p.id),
      );
      requireOnline(
        remaining.length >= Math.min(9, team.players.length),
        '契約後も最低9人は残してください。既に9人未満の場合は新たな退団はできません',
      );
      const coachOffers = Object.fromEntries(Object.entries(offers).filter(([, id]) => id != null));
      // 指導者の異動（先方要望 2026-11-23。`validateStaffMoves`）。**無くてもよい**（古い画面・アプリ）
      const staffMoves = validateStaffMoves(league, teamName, plan.staffMoves);
      return {
        releaseIds: [...plan.releaseIds],
        ...(Object.keys(coachOffers).length ? { coachOffers } : {}),
        ...(staffMoves ? { staffMoves } : {}),
      };
    }
    case 'camp': {
      requireOnline(
        plan.menu === 'standard' || CAMP_MENUS.includes(plan.menu),
        '練習方針が不正です',
      );
      // ⚠ **選手ごとの割り当て**。一人用のキャンプ画面と同じく、1人ずつ
      //    メイン練習とサブ練習を決められる。
      // ⚠ 自分の名簿の選手だけ。他球団の選手を混ぜられると練習が飛ぶ
      const own = new Map(team.players.map((p) => [p.id, p]));
      const assignments = {};
      for (const [id, key] of Object.entries(plan.assignments || {})) {
        const playerId = Number(id);
        if (!own.has(playerId)) continue;
        requireOnline(CAMP_MENUS.includes(key), '練習メニューが不正です');
        // ⚠ 守備位置に合わないもの（野手に球速練習など）は落とす（全体の方針で埋まる）。
        //    弾くと、保存済みの下書きが締め切りで丸ごと標準案に戻ってしまう
        if (!menuFitsPlayer(key, own.get(playerId))) continue;
        assignments[playerId] = key;
      }
      // ⚠ **サブ練習も守備位置を見る**（`campRound` の入口と同じ規則）。
      //    変化球練習を野手に当てても何も起きず、そのクールが丸ごと無駄になる
      const subAssignments = {};
      for (const [id, rawKey] of Object.entries(plan.subAssignments || {})) {
        const playerId = Number(id);
        const player = team.players.find((p) => p.id === playerId);
        if (!player) continue;
        // ⚠ まとめた古い名前（守備補強 → サブポジ練習）は今の名前で残す
        const key = canonicalSubMenu(rawKey);
        requireOnline(
          CAMP_SUB_MENUS.includes(key) && subMenuFitsPlayer(key, player),
          'サブ練習が不正です',
        );
        subAssignments[playerId] = key;
      }
      // ⚠ **育成の的も通す**（`coaches.js` の `campAim`。指導者の案 `campPlanFor` に入る）。
      //    「意見を聞く」で提出しなかった人は締め切りで指導者の案がここを通って回るので、
      //    落とすとメイン練習は的の練習なのに選手が的を覚えず、毎年選び直しになっていた
      //    （「任せる」は `campFallbackPlan` で的を覚える。監査18）。自分の名簿の選手・形の合うものだけ
      const aims = {};
      for (const [id, aim] of Object.entries(plan.aims || {})) {
        const playerId = Number(id);
        // ⚠ 的の種類と能力の名前も見る（`aimShapeOk`。読む側 `aimStillGood` と同じ線。監査 2026-11-29）
        if (!own.has(playerId) || !aimShapeOk(own.get(playerId), aim)) continue;
        aims[playerId] = { stat: aim.stat, mode: aim.mode, since: aim.since };
      }
      return {
        menu: plan.menu,
        assignments,
        subAssignments,
        ...(Object.keys(aims).length ? { aims } : {}),
        // ⚠ 方針は**やる気**に効く（噛み合うと伸びやすい）。無ければ標準
        policy: normalizeCampPolicy(plan.policy),
        players: campPlayerPolicies(team.players, plan.players),
      };
    }
    case 'pack_select': {
      // ⚠ 居ないセットを受け付けない。解決のときに「足りません」で
      //    手続き全体が止まる（1球団の都合で全員が止まる）
      const ids = new Set((league.packs || []).map((p) => p.id));
      requireOnline(
        typeof plan.packId === 'string' && ids.has(plan.packId),
        '初期メンバーの選択が不正です',
      );
      return { packId: plan.packId };
    }
    case 'tryout': {
      // ⚠ 自分がその年に解雇した選手は取り直せない（`ownReleaseOf`。画面にも出さない）
      const candidates = new Set(
        league.phase.candidates
          .filter((p) => !ownReleaseOf(p, teamName, league.season.year))
          .map((p) => p.id),
      );
      // ⚠ 人数が空き枠を超えていても**拒まず空き枠に切る**。下書きを保存したあとトレードで
      //    名簿が増えると、保存済みの人数が空き枠を超える。拒むと締め切りで下書きが捨てられ、
      //    交渉した選手が誰も取られないまま標準案で決まっていた（監査 2026-11-14）
      const room = Math.max(0, ROSTER_LIMIT - team.players.length);
      requireOnline(
        Number.isInteger(plan.count) && plan.count >= 0,
        '獲得人数が不正です',
      );
      requireOnline(
        Array.isArray(plan.rankedIds) &&
          plan.rankedIds.length <= candidates.size &&
          new Set(plan.rankedIds).size === plan.rankedIds.length &&
          plan.rankedIds.every((id) => candidates.has(id)),
        '希望順位に無効・重複した選手がいます',
      );
      // ⚠ **交渉は `TRYOUT_WISH_MAX` 人まで**（獲得する人数より多く並べて、取られたら繰り上げる）。
      //    画面でも止めているが、正本はここ。超えた提出を通すと、画面に出ていない選手まで取りにいく
      requireOnline(
        plan.rankedIds.length <= TRYOUT_WISH_MAX,
        `交渉できるのは${TRYOUT_WISH_MAX}人までです`,
      );
      requireOnline(
        plan.rankedIds.length >= plan.count,
        '獲得希望人数以上の候補を指定してください',
      );
      // ⚠ 獲得する人数（`signTotal`）。**無くてもよい**（古い画面・アプリの提出は
      //    空き枠いっぱいまで取る、前と同じ動き）
      requireOnline(
        plan.total === undefined ||
          (Number.isInteger(plan.total) && plan.total >= 0),
        '獲得する人数が不正です',
      );
      return {
        count: Math.min(plan.count, room),
        rankedIds: [...plan.rankedIds],
        ...(plan.total === undefined ? {} : { total: Math.min(plan.total, room) }),
      };
    }
    case 'offseason':
      return {};
    default:
      throw new Error('未対応のイベントです');
  }
}
