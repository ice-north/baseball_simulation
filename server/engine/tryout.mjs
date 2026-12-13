// 初期メンバーのセット選びとトライアウトの解決。入口は `server/leagueEngine.mjs`。
import '../engine-bootstrap.mjs';
import { TEAMS_DATA } from '../../src/teams-data.js';
import {
  selectPlayerForAI,
  updateReleasedPoolAfterTryout,
  removeDraftedFromClubTeams,
} from '../../src/season/tryoutSystem.js';
import { removeDraftedFromGraduatePools } from '../../src/season/universityPool.js';
import { renumberClashingIds } from '../../src/state/playerIds.js';
import { teamLabelIn, recordTransaction, moveOf } from '../social.mjs';
import { requireOnline, ROSTER_LIMIT, ONLINE_ROSTER_TARGETS, ownReleaseOf } from '../../src/online/shared.js';
import { tryoutPickOrder, signTotal, nextFromPlan, fillsAutomatically } from '../../src/online/tryoutPlan.js';
import { tryoutContextFor } from '../coachEngine.mjs';
import { refreshTeamPlan } from './roster.mjs';
import { clone, hasPendingPack, autoRosterTarget } from './shared.mjs';

/**
 * 初期メンバー選択を解決する。
 *
 * ⚠ **同じセットは1球団だけ**。選手のidと名前が重複すると、記録が
 *    どちらの選手のものか分からなくなる。
 * ⚠ 取り合いになったら**球団名の順で決める**。乱数で決めると、同じ
 *    やり直しで違う結果になって再現しなくなる。
 * ⚠ 選ばなかった球団（CPU・未提出の人）には、残りから順に配る。
 */
export function resolvePackSelect(league, plans) {
  const names = league.season.settings.teamNames;
  const packs = league.packs || [];
  const byId = new Map(packs.map((p) => [p.id, p]));
  const assigned = {};
  // 1) 選んだ球団から。球団名の順に見て、空いていれば渡す
  for (const name of [...names].sort()) {
    const wanted = plans[name]?.packId;
    const pack = wanted ? byId.get(wanted) : null;
    if (pack && !pack.takenBy) {
      pack.takenBy = name;
      assigned[name] = pack;
    }
  }
  // 2) 残りを順に配る
  const free = packs.filter((p) => !p.takenBy);
  for (const name of names) {
    if (assigned[name]) continue;
    const pack = free.shift();
    requireOnline(pack, `${teamLabelIn(league, name)}に渡す初期メンバーが足りません`, 409);
    pack.takenBy = name;
    assigned[name] = pack;
  }
  for (const name of names) {
    const team = TEAMS_DATA[name];
    // ⚠ 複製を入れること。`league.packs` は手続きが終わると消えるが、
    //    参照のまま渡すと保存の形が絡まる
    team.players = clone(assigned[name].players);
    for (const player of team.players) {
      player.careerHistory = [
        ...(player.careerHistory || []),
        { type: 'independent', year: league.season.year, label: name },
      ];
    }
  }
  // ⚠ セットの選手の id は種から振るので、企業・クラブなど世界のほかの選手と重なることがある。
  //    重なった人は付け替える（打順・投手起用を作る前に）
  renumberClashingIds(names);
  // ⚠ **打順と投手起用を作ること**。渡した名簿だけでは試合が組めない。
  //    付け忘れると、打順が空のまま開幕して画面も壊れる（実測で
  //    `battingOrder` に2番が無く、打順の入れ替えが例外になった）。
  for (const name of names) refreshTeamPlan(league, name);
  // ⚠ 配り終えたら捨てる。480人ぶんを抱えたままにしない
  delete league.packs;
}

export function resolveTryout(league, plans, now) {
  const phase = league.phase;
  // ⚠ 指名順は**前年の順位が上の球団から**（いしだ要望:「順位を上げることの
  //    ご褒美」）。同じ選手を複数の球団が希望したら、順位が上の球団が取る。
  //    以前は逆（弱い球団から）で、スネーク（巡ごとに逆順）だった。
  //    ⚠ スネークにしないこと。巡ごとに逆順にすると、2巡目は最下位の球団が
  //       先に取ることになり、「順位が上なら先に取れる」と食い違う。
  //    ⚠ 勝率が同じ球団は球団名で決める（毎回同じ順にするため。`winRate` だけで
  //       並べると、同率の2球団の前後が実行ごとに変わりうる）
  const names = tryoutPickOrder(league.season.standings);
  const remaining = clone(phase.candidates);
  const acquired = Object.fromEntries(names.map((name) => [name, []]));
  const allPicked = [];
  // ⚠ **希望順位は静的だが、ドラフトは動的**。4球団なら自分の番までに
  //    ほとんど取られないが、42球団だと24巡目には約1000人が消えており、
  //    好みの順だけで取ると**捕手が一度も浮上しない**ことがある。
  //    そのまま進むと「投手・捕手・野手が不足」で**フェーズ全体が解決できず、
  //    1球団の都合で全員が止まる**（実際にそうなった）。
  //    残り指名枠が不足ぶんと同じになったら、必要な守備位置を優先する。
  const isPitcher = (p) => p.position === 'pitcher';
  const shortfall = (list) => {
    const fielders = list.filter((p) => !isPitcher(p)).length;
    const needPitcher = !list.some(isPitcher);
    const needCatcher = !list.some((p) => p.position === 'catcher');
    const needFielders = Math.max(8 - fielders, needCatcher ? 1 : 0);
    return { needPitcher, needCatcher, needFielders };
  };
  // ⚠ 巡目は**枠の数**から取る。直に書くと、枠を増やしたときに取り残される
  // ⚠ **毎回同じ順**（スネークではない）。上の `names` の理由と同じ
  const order = Array.from({ length: ROSTER_LIMIT }, (_, round) =>
    names.map((team) => ({ round: round + 1, team })),
  ).flat();
  const picksLeftOf = Object.fromEntries(names.map((name) => [name, 0]));
  for (const pick of order) picksLeftOf[pick.team] += 1;
  // ⚠ **獲得する人数**（`signTotal`）。参加者が決める（空き枠＝上限28人まで）。CPU球団と、決めていない提出は
  //    自動で埋める人数まで（`autoRosterTarget`。人の球団は標準26人、CPUは26〜27人）。
  //    先方指摘「指名選手の人数を決められない」
  // ⚠ **初期メンバーを待っている球団は0人**（提出の中身によらない）。名簿は次のキャンプで
  //    セットに丸ごと入れ替わるので、取った選手は世界から消える（`defaultPhasePlan` の注）。
  //    `total` の無い提出は自動で埋める人数まで取るので、ここで止めないと26人まで取っていた
  const totalOf = Object.fromEntries(
    names.map((name) => [
      name,
      hasPendingPack(league, name)
        ? 0
        : signTotal(
            plans[name],
            ROSTER_LIMIT - TEAMS_DATA[name].players.length,
            // 決めていない案は自動で埋める人数まで（標準26人・CPUは26〜27人）
            autoRosterTarget(league, name) - TEAMS_DATA[name].players.length,
          ),
    ]),
  );
  // 交渉したのに他球団に取られた選手（実際に取りにいった所まで。`tryoutResults` の lost）
  const lostOf = Object.fromEntries(names.map((name) => [name, new Set()]));
  // 交渉の何位で取れたか（画面の「トライアウトの結果」に出す）
  const wishOf = (name, id) => {
    const at = plans[name]?.rankedIds?.indexOf(id) ?? -1;
    return at >= 0 ? at + 1 : null;
  };
  const year = league.season.year;
  for (const pick of order) {
    // この指名を含めて、この球団に残っている指名の回数
    const picksLeft = picksLeftOf[pick.team]--;
    // ⚠ **自分がその年に解雇した選手は取り直せない**（`ownReleaseOf`。CPU も人も）
    const open = remaining.filter((p) => !ownReleaseOf(p, pick.team, year));
    const team = TEAMS_DATA[pick.team];
    const plan = plans[pick.team];
    const roster = [...team.players, ...acquired[pick.team]];
    const { needPitcher, needCatcher, needFielders } = shortfall(roster);
    const slotsLeft = ROSTER_LIMIT - roster.length;
    const mustFill = (needPitcher ? 1 : 0) + needFielders;
    // ⚠ 交渉した人数（`plan.count`）に達したら交渉リストからは取らない（`planFull`）。
    //    その先は獲得する人数（`totalOf`）まで、**`total` の無い案だけ**CPUと同じ判断で埋める
    //    （`fillsAutomatically`。下の注）。`total` を決めた提出は交渉した選手しか取らない。
    //    ⚠ 0人も選べる。打ち切っていた頃は、投手・捕手・野手が足りない球団が
    //       1つあるだけで下の検査に落ち、**全員のトライアウトが解決できずに
    //       止まった**（締め切りの自動解決も同じ所で失敗する）。
    const planFull = !!plan && acquired[pick.team].length >= plan.count;
    if (slotsLeft <= 0) continue;
    // ⚠ 獲得する人数に届いたら、それ以上は取らない。ただし最低限（投手1・捕手1・
    //    野手8）に届かないぶんだけは補う。補わないと下の検査に落ちて、
    //    **全員のトライアウトが解決できずに止まる**
    const reached = acquired[pick.team].length >= totalOf[pick.team];
    if (reached && mustFill <= 0) continue;
    // 足りないものから順に埋める（投手 → 捕手 → 野手）
    const pickForShortfall = () => {
      const want = needPitcher
        ? isPitcher
        : needCatcher
          ? (p) => p.position === 'catcher'
          : (p) => !isPitcher(p);
      const pool = open.filter(want);
      // ⚠ **交渉した選手に足りない位置の人が居れば、その人から**（交渉の上から）。画面は
      //    「その位置の選手と交渉してください」と勧めているのに、補うときだけCPUの判断で
      //    別の選手を入れていた（監査 2026-11-14）
      const wished = (plan?.rankedIds || [])
        .map((id) => pool.find((p) => p.id === id))
        .find(Boolean);
      if (wished) return wished;
      return pool.length
        ? selectPlayerForAI(pool, roster, null, ONLINE_ROSTER_TARGETS) || pool[0]
        : null;
    };
    let forced = null;
    // ⚠ 残りの**指名回数**でも判定する。枠（上限28人）だけで見ていると、希望順位の
    //    候補が全員他球団に取られて指名を見送り続けた球団は、枠が空いたまま
    //    巡目が尽き、最低限の構成に届かずにトライアウト全体が解決できなかった。
    if (reached || slotsLeft <= mustFill || picksLeft <= mustFill)
      forced = pickForShortfall();
    // CPUと同じ判断で選ぶ。
    // ⚠ CPUにも**オンラインの目標構成**を渡す。既定（一人用の24人）だと
    //    CPUだけ24人で止まり、人の球団だけ26人になる
    // ⚠ 監督の考え（育成か勝負か・好む選手）を渡す（`coachEngine.tryoutContextFor`）
    const auto = () =>
      selectPlayerForAI(
        open,
        roster,
        tryoutContextFor(league, pick.team),
        ONLINE_ROSTER_TARGETS,
      );
    // ⚠ 希望順のとおりに取る（飛ばさない）。自分で選ぶ形なので、
    //    1位を飛ばされると何を選んだのか分からなくなる
    const fromPlan =
      plan && !planFull && !reached
        ? nextFromPlan(
            plan.rankedIds
              .map((id) => open.find((p) => p.id === id))
              .filter(Boolean),
          )
        : null;
    // ⚠ 取りにいった希望より上で、もう残っていない（自分以外が取った）選手は「取られた」。
    //    人数で切った位置（`total`）で数えると、繰り上がって取りにいった下位の希望が漏れる
    if (plan && !planFull && !reached && !forced) {
      for (const id of plan.rankedIds) {
        if (fromPlan && id === fromPlan.id) break;
        if (!remaining.some((p) => p.id === id) && !acquired[pick.team].some((p) => p.id === id))
          lostOf[pick.team].add(id);
      }
    }
    // ⚠ **獲得する人数を自分で決めた提出（`total` がある）は、交渉した選手しか取らない**
    //    （先方指摘「希望選手が取れなかった場合、選んでいない選手が入団してしまう」）。
    //    取られたぶんは交渉リストの下が繰り上がり、リストが尽きたらそこで止める
    //    （最低限に届かないぶんだけは下で補う）。だから交渉リストは獲得する人数より
    //    多く持てる（`TRYOUT_WISH_MAX`）。
    // ⚠ 人数を決めていない案（CPU・標準案・指導者の案・古い提出）は従来どおり、
    //    希望が尽きても CPU と同じ判断で枠を埋める。埋めないと名簿が21人などで終わり、
    //    控えの数でそのまま不利になる（実測で自分21人・CPU26人）
    const fills = !plan || fillsAutomatically(plan);
    let player = forced || (reached ? null : fromPlan || (fills ? auto() : null));
    // 希望順位の候補が尽きても、最低限が欠けていれば必要な守備位置から補う
    if (!player && mustFill > 0) player = pickForShortfall();
    if (!player) continue;
    remaining.splice(
      remaining.findIndex((p) => p.id === player.id),
      1,
    );
    acquired[pick.team].push(player);
    allPicked.push({ team: pick.team, player, round: pick.round });
  }
  for (const name of names) {
    const team = TEAMS_DATA[name];
    const combined = [...team.players, ...acquired[name]];
    requireOnline(
      combined.filter((p) => p.position !== 'pitcher').length >= 8 &&
        combined.some((p) => p.position === 'pitcher') &&
        combined.some((p) => p.position === 'catcher'),
      `${teamLabelIn(league, name)}の投手・捕手・野手が不足します。希望順位を見直してください`,
      409,
      'roster',
    );
    team.players = combined;
  }
  // 取引の記録（入団）。球団ごとに1件。前の所属（他球団を退団した選手）も残す
  for (const name of names)
    recordTransaction(
      league,
      {
        kind: 'signing',
        teams: [name],
        moves: allPicked
          .filter((p) => p.team === name)
          .map(({ player }) => moveOf(player, player.previousTeam || null, name)),
      },
      now,
    );
  for (const { team, player, round } of allPicked) {
    // 自主トレ明けの印はプールの間だけ（`freeAgents.mjs` の `applySelfTraining`）
    delete player.selfTrained;
    player.draftInfo = { year: league.season.year, round };
    player.careerHistory = [
      ...(player.careerHistory || []),
      { type: 'independent', year: league.season.year, label: team },
    ];
  }
  // ⚠ **取った選手をプールから消すこと**。残すと翌年のトライアウトに
  //    同じ選手がもう一度出てくる
  {
    const ids = allPicked.map((p) => p.player.id);
    updateReleasedPoolAfterTryout(ids);
    removeDraftedFromGraduatePools(
      ids,
      allPicked.map((p) => p.player),
    );
    removeDraftedFromClubTeams(ids);
  }
  // ⚠ **参加者ごとの結果を残す**（先方指摘「トライアウト後の入団選手の一覧が無く、
  //    誰が入ったか分からない」）。リーグ便りには全球団の指名が混ざって並ぶだけで、
  //    自分の球団に誰が来たか・交渉した人が取られたのかが読めなかった。
  //    `campResults` と同じく次のトライアウトまで残し、ビューの `lastTryout` で出す。
  // ⚠ 交渉した選手を**どこが取ったか**は本人にだけ見せる（交渉の中身はほかの人に見せない）
  const takenBy = new Map(allPicked.map(({ team, player }) => [player.id, team]));
  const candidateById = new Map(phase.candidates.map((p) => [p.id, p]));
  const brief = (player) => ({
    playerId: player.id,
    name: player.name,
    position: player.position,
    age: player.age,
  });
  league.tryoutResults = Object.fromEntries(
    (league.members || [])
      .filter((m) => !m.packSeed && acquired[m.teamName])
      .map((m) => {
        const plan = plans[m.teamName];
        return [
          m.userId,
          {
            year: league.season.year,
            total: totalOf[m.teamName],
            picks: allPicked
              .filter((p) => p.team === m.teamName)
              .map(({ player, round }) => ({
                ...brief(player),
                round,
                wish: wishOf(m.teamName, player.id),
              })),
            lost: (plan?.rankedIds || [])
              .filter(
                (id) =>
                  lostOf[m.teamName].has(id) &&
                  takenBy.has(id) &&
                  takenBy.get(id) !== m.teamName,
              )
              .map((id) => ({
                ...brief(candidateById.get(id) || { id, name: '?' }),
                wish: wishOf(m.teamName, id),
                takenBy: takenBy.get(id),
              })),
          },
        ];
      }),
  );
  league.notices.unshift({
    type: 'tryout',
    year: league.season.year,
    picks: allPicked.map(({ team, player, round }) => ({
      team,
      playerId: player.id,
      name: player.name,
      round,
    })),
  });
  for (const name of names) refreshTeamPlan(league, name);
}
