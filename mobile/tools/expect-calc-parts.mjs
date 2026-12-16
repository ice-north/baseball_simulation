// expect-calc.mjs の後ろ半分: 編成の編集（打順・投手起用）・キャンプの対象・契約更改の表・
// トライアウトの評価・トレードの探し方。場面の作り方は expect-calc.mjs の頭の注と同じ
// （入力もここが書き出し、アプリの検査 `CalcWebTest` は同じ入力を読む）。
import {
  orderFromLineup, swapOrder, swapPositions, replaceStarter, candidatesFor, playablePositions, orderProblems, positionFitness,
} from '../../src/online/lineupEdit.js';
import {
  pitchingFromLineup, swapStarters, setRole, swapPitchers, addToStaff, removeFromStaff, staffCandidates,
  pitchingProblems, reliefGroups, roleLabel,
} from '../../src/online/pitchingEdit.js';
import { campTargetKind, currentBats, CAMP_MENUS, CAMP_SUB_MENUS, ROSTER_LIMIT } from '../../src/online/shared.js';
import { menusFor, subMenusFor, clampMenu, clampSub } from '../../src/online/campMenus.js';
import { LAZY_VIEW_PARTS, STABLE_VIEW_PARTS, viewPartPath, viewPartOf } from '../../src/online/viewParts.js';
import { PHASE_STAFF_AREA } from '../../src/online/coaches.js';
import { battingStanceOf } from '../../src/game/batterZone.js';
import { contractColumns, sortContractRoster } from '../../src/online/contractTable.js';
import { seasonLine } from '../../src/online/statsView.js';
import { rosterShortfall, rostersAfterTrade } from '../../src/online/trades.js';
import { rosterGroup, rosterCounts } from '../../src/utils/constants.js';
import {
  wishLimit, fillsAutomatically, normalizedVelocity, normalizedStamina, overallScore, sanitizeWeights, abilityValue,
  weightedScore, passesAbilityFilters, teamFitRank, DEFAULT_WEIGHTS, WEIGHT_FIELDS, SORT_KEYS, ABILITY_FILTERS,
} from '../../src/online/tryoutPlan.js';
import {
  TRADE_SLOTS, TRADE_FILTERS, battingPower, slotStrength, teamUsage, rosterSlotScores, ownSlotScores, reinforcePoints,
  tradeCandidates, bestSlot, rosterTops, surplusPlayers, playingTimeShare, setTradeValues, cpuTradeRule, tradeOdds,
  tradeRatio, tradeOddsBounds, valueTiers,
} from '../../src/online/tradeSearch.js';

const FIELD = ['catcher', 'first', 'second', 'third', 'short', 'left', 'center', 'right'];

export function part2(view) {
  const roster = view.roster;
  const lineup = view.lineup;
  const saved = lineup.battingOrder;
  const inOrder = new Set(saved.map((e) => e.playerId));
  const bench = roster.filter((p) => !inOrder.has(p.id));
  const benchFielders = bench.filter((p) => p.position !== 'pitcher');

  // ---- 打順・守備の編集（lineupEdit.js → Lineup.kt） ----
  // 保存の形: そのまま・打順の番号が逆・6人・守備位置の重なり・知らない守備位置・選手の無い枠・9人・空
  const savedOrders = [
    saved,
    saved.map((e, i) => ({ ...e, battingOrder: 8 - i })),
    saved.slice(0, 6),
    saved.map((e, i) => (i === 3 ? { ...e, position: saved[0].position } : e)),
    saved.map((e, i) => (i === 5 ? { ...e, position: 'dh' } : i === 6 ? { ...e, position: saved[5].position } : e)),
    saved.map((e, i) => (i === 2 ? { ...e, playerId: null } : e)),
    [...saved, { playerId: bench[0].id, battingOrder: 9, position: 'left' }],
    [],
  ];
  const orderShape = (order) => order.map((e) => [e.playerId ?? null, e.position]);
  const orders = savedOrders.map((battingOrder) => ({ battingOrder, order: orderShape(orderFromLineup({ battingOrder })) }));
  // 続けて操作する（アプリは同じ手を同じ順に打つ）
  const orderMoves = [
    ['swap', 0, 7], ['swap', 3, 3], ['swap', 2, 9], ['positions', 1, 4], ['positions', 6, 6], ['positions', 0, 8],
    ['replace', 2, benchFielders[0].id], ['replace', 2, saved[5].playerId], ['replace', 9, benchFielders[1].id],
    ['replace', 7, benchFielders[1].id], ['swap', 7, 2], ['positions', 2, 7],
  ];
  let order = orderFromLineup(lineup);
  const orderSteps = orderMoves.map(([kind, a, b]) => {
    order = kind === 'swap' ? swapOrder(order, a, b) : kind === 'positions' ? swapPositions(order, a, b) : replaceStarter(order, a, b);
    return { kind, a, b, order: orderShape(order) };
  });
  // 交代の候補（適性の高い順 → 疲労の少ない順）と、守れる位置
  const tired = bench.map((p, i) => ({ ...p, fatigue: (i * 37) % 90 }));
  const lineupEdit = {
    orders,
    orderSteps,
    benchFatigue: tired.map((p) => [p.id, p.fatigue]),
    candidates: FIELD.map((pos) => [pos, candidatesFor(tired, pos).map((p) => p.id)]),
    playable: roster.map((p) => [p.id, playablePositions(p).filter((e) => e.position !== p.position).map((e) => e.position)]),
    // 送る前の確かめ（文は画面ごとに違うので、止めるかどうかだけ比べる）
    problems: [...savedOrders.slice(0, 6), orderSteps.at(-1).order.map(([playerId, position], i) => ({ playerId, position, battingOrder: i + 1 }))].map((battingOrder) => ({
      battingOrder,
      stops: orderProblems(orderFromLineup({ battingOrder }), roster).length > 0,
    })),
  };

  // ---- 投手起用の編集（pitchingEdit.js → Pitching.kt） ----
  const pitchers = roster.filter((p) => p.position === 'pitcher');
  const fielders = roster.filter((p) => p.position !== 'pitcher');
  // 野手にも投球の能力を持たせる（二刀流の候補）。名簿はアプリの検査も同じものを読む
  const staffRoster = roster.map((p, i) =>
    p.position === 'pitcher'
      ? { ...p, isActive: p.id === pitchers[7]?.id ? false : p.isActive }
      : i % 2 === 0
        ? { ...p, pitching: { velocity: 128 + i, control: 30 + i, stamina: 40 + 2 * i } }
        : { ...p, pitching: undefined },
  ).map((p) => ({ id: p.id, name: p.name, position: p.position, isActive: p.isActive, pitching: p.pitching && { velocity: p.pitching.velocity, control: p.pitching.control, stamina: p.pitching.stamina } }));
  const staffFielders = staffRoster.filter((p) => p.position !== 'pitcher' && p.pitching);
  const plainFielder = staffRoster.find((p) => p.position !== 'pitcher' && !p.pitching);
  const stateShape = (s) => ({ starters: s.starters, roles: Object.entries(s.roles).sort(([a], [b]) => Number(a) - Number(b)), order: s.order });
  const savedLineups = [
    lineup,
    { ...lineup, starters: [...lineup.starters, lineup.starters[0], 999] },
    { ...lineup, starters: [staffFielders[0].id, ...lineup.starters.slice(0, 2)], pitcherRoles: { ...lineup.pitcherRoles, [staffFielders[1].id]: 'long', [plainFielder.id]: 'setup', [lineup.starters[1]]: 'closer', 777: 'ace' } },
    { ...lineup, pitcherRoles: {}, pitcherOrder: [pitchers[3].id, 5, pitchers[1].id] },
    { starters: [] },
    {},
  ];
  const states = savedLineups.map((l) => ({ lineup: { starters: l.starters, pitcherRoles: l.pitcherRoles, pitcherOrder: l.pitcherOrder }, state: stateShape(pitchingFromLineup(l, staffRoster)) }));
  const st = lineup.starters;
  const relief = pitchers.map((p) => p.id).filter((id) => !st.includes(id));
  const closer = Number(Object.keys(lineup.pitcherRoles).find((id) => lineup.pitcherRoles[id] === 'closer'));
  const pitchMoves = [
    ['swapStarters', 0, 4], ['swapStarters', 1, 1], ['swapStarters', 0, 9],
    ['setRole', st[0], 'complete', null], ['setRole', st[0], 'complete', null], ['setRole', relief[0], 'closer', null],
    ['setRole', relief[1], 'closer', null], ['setRole', st[1], 'closer', null], ['setRole', relief[2], 'auto_s', null],
    ['setRole', relief[3], 'ace', 1], ['setRole', relief[4], 'opener', 0], ['setRole', relief[5] ?? relief[0], 'quality', null],
    ['setRole', 999, 'long', null], ['setRole', st[2], 'mopup', null], ['setRole', st[3], 'setup', null],
    ['setRole', st[4], 'long', null], ['setRole', closer, 'short', 2],
    ['swap', st[0], st[2]], ['swap', st[0], relief[0]], ['swap', relief[1], relief[2]], ['swap', st[0], st[0]], ['swap', 999, 998], ['swap', relief[0], 999],
    ['add', staffFielders[0].id], ['add', staffFielders[0].id], ['add', plainFielder.id], ['add', pitchers[0].id], ['add', staffFielders[1].id],
    ['setRole', staffFielders[1].id, 'auto_s', null], ['swap', staffFielders[0].id, st[1]],
    ['remove', staffFielders[0].id], ['remove', pitchers[0].id], ['remove', staffFielders[1].id], ['remove', 999],
  ];
  let state = pitchingFromLineup(lineup, staffRoster);
  const byId = new Map(staffRoster.map((p) => [p.id, p]));
  const pitchSteps = pitchMoves.map(([kind, a, b, at]) => {
    state =
      kind === 'swapStarters' ? swapStarters(state, a, b)
      : kind === 'setRole' ? setRole(state, a, b, at)
      : kind === 'swap' ? swapPitchers(state, a, b)
      : kind === 'add' ? addToStaff(state, byId.get(a))
      : removeFromStaff(state, a, staffRoster);
    return {
      kind, a, b: b ?? null, at: at ?? null,
      state: stateShape(state),
      candidates: staffCandidates(state, staffRoster).map((p) => p.id),
      groups: reliefGroups(state, staffRoster).map((g) => [g.role, g.players.map((p) => p.id)]),
      stops: pitchingProblems(state, staffRoster).length > 0,
    };
  });
  // 送る前の確かめだけ（保存に残った形）: 先発なし・先発が多すぎ・名簿に居ない先発・抹消中の先発・クローザー2人
  const problemStates = [
    { ...lineup, starters: [] },
    { ...lineup, starters: pitchers.slice(0, 9).filter((p) => p.id !== pitchers[7]?.id).map((p) => p.id).concat(staffFielders.slice(0, 2).map((p) => p.id)) },
    { ...lineup, starters: [999, ...st] },
    { ...lineup, starters: [pitchers[7].id, ...st.filter((id) => id !== pitchers[7].id)] },
    { ...lineup, pitcherRoles: { ...lineup.pitcherRoles, [relief[0]]: 'closer', [relief[1]]: 'closer' } },
    lineup,
  ].map((l) => {
    const s = pitchingFromLineup(l, staffRoster);
    return { lineup: { starters: l.starters, pitcherRoles: l.pitcherRoles }, stops: pitchingProblems(s, staffRoster).length > 0 };
  });
  const pitchingEdit = {
    roster: staffRoster,
    states,
    steps: pitchSteps,
    problems: problemStates,
    roleLabels: ['ace', 'complete', 'quality', 'short', 'opener', 'auto_s', 'closer', 'setup', 'ace_relief', 'long', 'onepoint', 'behind', 'mopup', 'auto_r', 'nazo'].map((r) => [r, roleLabel(r)]),
  };

  // ---- キャンプのサブ練習の対象（shared.js の campTargetKind・currentBats、batterZone.js の battingStanceOf → Commands.kt） ----
  const stancePlayers = [
    ...roster.map((p) => ({ id: p.id, name: p.name, position: p.position, batting: { bats: p.batting?.bats }, physical: { bats: p.physical?.bats } })),
    { id: 1, name: '山田', position: 'short', battingStance: 'open' },
    { id: 2, name: '山田', position: 'short', battingStance: 'nazo' },
    { id: 3, name: '', position: 'left', physical: { bats: 'left' } },
    { id: 4, name: 'あいう', position: 'pitcher', batting: { bats: 'switch' }, physical: { bats: 'left' } },
  ];
  for (let i = 0; i < 40; i += 1) stancePlayers.push({ id: 20261000000 + i * 7919, name: `選手${i}`, position: i % 3 ? 'center' : 'pitcher' });
  const campTargets = stancePlayers.map((player) => ({
    player,
    bats: currentBats(player),
    stance: battingStanceOf(player),
    kinds: [...CAMP_SUB_MENUS, 'nazo'].map((key) => [key, campTargetKind(key, player) ?? null]),
  }));

  // ---- キャンプで選べる練習（campMenus.js → Camp.kt。方針から決まる練習は expect-logic.mjs） ----
  const menuKeys = [...CAMP_MENUS, 'nazo', null];
  const subKeys = [...CAMP_SUB_MENUS, 'defense_sub', 'nazo', null];
  const campMenus = {
    main: [true, false].map((isPitcher) => [isPitcher, menusFor(isPitcher).map(([key]) => key)]),
    players: FIELD.concat('pitcher').map((position) => {
      const player = { id: 1, position };
      return {
        player,
        sub: subMenusFor(player).map(([key]) => key),
        clampMain: menuKeys.map((key) => [key, clampMenu(key, player)]),
        clampSub: subKeys.map((key) => [key, clampSub(key, player)]),
      };
    }),
  };

  // ---- 開いたときに取りに行く部分・任せ方の分野（viewParts.js・coaches.js → ViewParts.kt・Staff.kt） ----
  const partView = { careerLeaders: { a: 1 }, abilityLeaders: [1, 2], phase: { packs: [{ id: 'p1' }] }, pendingPack: { packs: [] } };
  const viewParts = {
    paths: LAZY_VIEW_PARTS.map((name) => [name, viewPartPath(name)]),
    stable: [...STABLE_VIEW_PARTS],
    view: partView,
    values: [...LAZY_VIEW_PARTS, 'nazo'].map((name) => [name, viewPartOf(partView, name) ?? null]),
    staffAreas: PHASE_STAFF_AREA,
  };

  // ---- 契約更改の表（contractTable.js・statsView.js の seasonLine → Stats.kt） ----
  const contractRoster = [
    ...roster,
    { ...pitchers[0], id: 5, isTwoWay: true },
    { ...fielders[0], id: 6, isTwoWay: true, pitching: { velocity: 141, control: 44, stamina: 61, spinRate: 50, arsenal: [{ type: 'straight', level: 80 }, { type: 'slider', level: 33.5 }, { type: 'fork', level: 12 }] } },
    { ...fielders[1], id: 7, seasonStats: null, performance: null, physical: { ...fielders[1].physical, throws: 'left' }, batting: { ...fielders[1].batting, bats: 'switch' } },
    { ...pitchers[1], id: 8, seasonStats: {}, performance: null, physical: {}, batting: {} },
  ];
  const columns = contractColumns();
  const numeric = columns.filter((c) => !['name', 'position', 'hand'].includes(c.id));
  const hand = columns.find((c) => c.id === 'hand');
  const contract = {
    // 名簿の選手は id だけ（アプリの検査は view-running.json の同じ選手を読む）。足した4人は中身ごと
    roster: contractRoster.map((p) => (p.id > 100 ? p.id : p)),
    labels: numeric.map((c) => c.label),
    values: contractRoster.map((p) => numeric.map((c) => c.get(p) ?? null)),
    sorted: [null, ...numeric].flatMap((c) => ['desc', 'asc'].map((dir) => sortContractRoster(contractRoster, c, dir).map((p) => p.id))),
    hands: contractRoster.map((p) => hand.get(p)),
    seasonLines: contractRoster.map((p) => seasonLine(p)),
  };

  // ---- トライアウトの評価・名簿の確かめ（tryoutPlan.js・trades.js・constants.js → Tryout.kt） ----
  const weightSets = [DEFAULT_WEIGHTS, {}, { meet: 5, power: 0, velocity: 5, youth: 5 }, { meet: 9, power: -3, eye: 2 }, Object.fromEntries(WEIGHT_FIELDS.map((f, i) => [f.key, i % 6]))];
  const filterSets = [
    [],
    [{ key: 'meet', min: 60 }],
    [{ key: 'velocity', min: 145 }, { key: 'control', min: 50 }],
    [{ key: 'nazo', min: 99 }, { key: 'speed', min: 55 }],
    ...ABILITY_FILTERS.map((d) => [{ key: d.key, min: d.key === 'velocity' ? 140 : 50 }]),
  ];
  const odd = roster.filter((_, i) => i % 2 === 1);
  const even = roster.filter((_, i) => i % 2 === 0);
  const idsOf = (list) => list.map((p) => p.id);
  const shortCases = [
    roster, pitchers, fielders, fielders.filter((p) => p.position !== 'catcher'), [...pitchers.slice(0, 2), ...fielders.slice(0, 7)],
    [...roster, ...roster, ...roster].slice(0, ROSTER_LIMIT + 1), [],
  ];
  const tradeMoves = [
    [[], []], [idsOf(odd.slice(0, 2)), idsOf(even.slice(0, 1))], [idsOf(odd), []], [[], idsOf(even)],
    [idsOf(odd.filter((p) => p.position === 'pitcher')), idsOf(even.filter((p) => p.position !== 'pitcher'))], [[999], [998]],
  ];
  const tryout = {
    wishLimits: [-1, 0, 1, 7].map((n) => [n, wishLimit(n)]),
    fills: [null, {}, { total: 3 }, { total: 0 }, { total: null }, { count: 2 }].map((plan) => [plan, fillsAutomatically(plan)]),
    velocity: [null, 0, 115, 131, 150, 162].map((v) => [v, normalizedVelocity(v), normalizedStamina(v)]),
    overall: contractRoster.map((p) => overallScore(p)),
    sortKeys: SORT_KEYS.map((s) => [s.key, s.label, contractRoster.map((p) => s.of(p))]),
    sanitized: [undefined, ...weightSets].map((w) => [w ?? null, sanitizeWeights(w)]),
    abilities: contractRoster.map((p) => [...WEIGHT_FIELDS.map((f) => f.key), 'nazo'].map((key) => abilityValue(p, key))),
    weighted: weightSets.map((w) => ({ weights: sanitizeWeights(w), scores: contractRoster.map((p) => weightedScore(p, sanitizeWeights(w))) })),
    filters: filterSets.map((filters) => ({ filters, pass: contractRoster.map((p) => passesAbilityFilters(p, filters)) })),
    fit: weightSets.slice(0, 3).map((w) => ({ weights: sanitizeWeights(w), ranks: even.map((p) => { const f = teamFitRank(p, odd, sanitizeWeights(w)); return [f.group, f.rank, f.of]; }) })),
    groups: [...FIELD, 'pitcher', 'dh', null].map((pos) => [pos, rosterGroup(pos)]),
    counts: [roster, odd, []].map((list) => [idsOf(list), rosterCounts(list)]),
    shortfalls: shortCases.map((list) => ({ ids: idsOf(list), problems: rosterShortfall(list) })),
    after: tradeMoves.map(([give, get]) => {
      const a = rostersAfterTrade(odd, even, give, get);
      return { give, get, mine: idsOf(a.from), theirs: idsOf(a.to), problems: [...rosterShortfall(a.from), ...rosterShortfall(a.to)] };
    }),
  };

  // ---- トレードの探し方（tradeSearch.js → TradeSearch.kt。値段と穴の倍率は expect-logic.mjs） ----
  // 名簿は要る項目だけに削る（アプリの検査も同じ名簿を読む）。他球団は能力をずらした写し
  const slim = (p, shift = 0, idShift = 0, i = 0) => {
    const add = (v, d) => (Number.isFinite(v) ? Math.max(1, Math.min(99, v + d)) : v);
    const d = shift + ((i * 7) % 11) - 5 * Math.sign(shift);
    return {
      id: p.id + idShift, name: p.name, age: p.age + (shift > 0 ? -3 : shift < 0 ? 4 : 0), position: p.position, isActive: p.isActive,
      batting: { meet: add(p.batting?.meet, d), power: add(p.batting?.power, d), eye: add(p.batting?.eye, d) },
      pitching: p.pitching && { velocity: p.pitching.velocity && p.pitching.velocity + Math.round(d / 2), control: add(p.pitching.control, d), stamina: p.pitching.stamina, spinRate: add(p.pitching.spinRate, d) },
      fielding: { defense: add(p.fielding?.defense, d) },
      physical: { speed: add(p.physical?.speed, d), arm: add(p.physical?.arm, d), throws: i % 4 === 0 ? 'left' : p.physical?.throws },
      positionFitness: p.positionFitness,
      tradeBase: 30 + ((i * 13) % 60),
    };
  };
  const mine = roster.map((p, i) => slim(p, 0, 0, i));
  const others = {
    北: roster.map((p, i) => slim(p, 6, 1000000, i)),
    南: roster.map((p, i) => slim(p, -6, 2000000, i)).map((p, i) => (i % 9 === 0 ? { ...p, isActive: false } : p)),
    西: roster.filter((_, i) => i % 2 === 0).map((p, i) => slim(p, 2, 3000000, i)),
    東: [],
  };
  const everyone = [...mine, ...Object.values(others).flat()];
  const lineups = [
    lineup,
    {},
    { ...lineup, pitcherRoles: {} },
    { ...lineup, starters: [999, ...lineup.starters.slice(0, 2)], battingOrder: saved.slice(0, 5) },
    { ...lineup, starters: [fielders[0].id], battingOrder: [...saved.slice(0, 7), { playerId: pitchers[0].id, position: 'pitcher', battingOrder: 8 }] },
  ].map((l) => ({ battingOrder: l.battingOrder, starters: l.starters, pitcherRoles: l.pitcherRoles }));
  const scoreShape = (scores) => TRADE_SLOTS.map((s) => [s.key, scores[s.key]?.score ?? 0, scores[s.key]?.holder?.id ?? null]);
  const candidateCases = [
    ...TRADE_SLOTS.map((s) => [s.key, null]),
    ...TRADE_FILTERS.flatMap((f) => [['short', f.key], ['sp', f.key]]),
  ];
  const usage0 = teamUsage(lineups[0]);
  const base = (p) => p.tradeBase;
  const valueCases = [
    [others.北.slice(0, 2), []], [others.北.slice(0, 1), mine.slice(0, 1)], [others.北.slice(3, 6), mine.slice(4, 6)],
    [others.北.filter((p) => p.position === 'pitcher').slice(0, 3), mine.filter((p) => p.position !== 'pitcher').slice(0, 2)],
    [others.北.filter((p) => p.position === 'catcher'), mine.filter((p) => p.position === 'catcher')],
  ];
  const rules = [{ margin: 1.05, eyeLimit: 0.1 }, { margin: 1, eyeLimit: 0 }, { margin: 1.2, eyeLimit: 0.25 }];
  const valueLists = [[[50], [50]], [[60, 20], [70]], [[0.5, 30], [40, 0.2]], [[100], [20, 30]], [[10], [80]], [[], [40]], [[40], []], [[52.5], [50]], [[55], [45, 5]]];
  const tierLists = [[], [10, 20], [10, 20, 30], [5, 5, 5, 5], [80, 10, 40, 60, 20, 30, 70, 50], [1, 2, 3, 4, 5, 6, 7]];
  const tradeSearch = {
    mine,
    others,
    lineups,
    slots: TRADE_SLOTS.map((s) => [s.key, s.label, s.pitcher]),
    filters: TRADE_FILTERS.map((f) => [f.key, f.label, f.pitcher, idsOf(everyone.filter((p) => f.test(p)))]),
    strengths: everyone.map((p) => [p.id, battingPower(p), TRADE_SLOTS.map((s) => slotStrength(p, s.key)), bestSlot(p)?.slot.key ?? null]),
    rosterScores: [mine, ...Object.values(others)].map((r) => ({ scores: scoreShape(rosterSlotScores(r)), tops: scoreShape(rosterTops(r)) })),
    own: lineups.map((l) => scoreShape(ownSlotScores(mine, teamUsage(l)))),
    reinforce: lineups.map((l) => reinforcePoints(mine, teamUsage(l), others).map((r) => [r.slot.key, r.holder?.id ?? null, r.score, r.rank, r.teams, r.noBackup])),
    candidates: candidateCases.map(([slot, filter]) => ({
      slot,
      filter,
      rows: tradeCandidates(slot, mine, usage0, others, TRADE_FILTERS.find((f) => f.key === filter) || null).map((c) => [c.team, c.player.id, c.strength, c.diff, c.theirStarter]),
    })),
    surplus: lineups.map((l) => surplusPlayers(mine, teamUsage(l), others).map((s) => [s.player.id, s.slot.key, s.strength, s.wantedBy])),
    playing: mine.map((p) => playingTimeShare(others.西, p)),
    // CPU球団が出す選手の値段（まとめて抜けた穴の倍率を掛けた後。2人以上か、こちらが出す選手がいるとき）
    values: valueCases.map(([getting, giving]) => ({ getting: idsOf(getting), giving: idsOf(giving), values: setTradeValues(others.北, getting, base, giving) })),
    rules: [{ trade: { margin: 1.05, eyeLimit: 0.1, eyeNote: '見る目が厳しい', gapLimit: 3 } }, { trade: { margin: 1.1 } }, { trade: {} }, {}, null].map((team) => [team, cpuTradeRule(team)]),
    odds: rules.flatMap((rule) => valueLists.map(([give, get]) => ({ rule, give, get, odds: tradeOdds(give, get, rule), ratio: tradeRatio(give, get), bounds: tradeOddsBounds(rule) }))),
    tiers: tierLists.map((values) => ({ values, at: [null, 0, 5, 10, 20, 30, 45, 50, 60, 80, 100].map((v) => [v, valueTiers(values)(v)]) })),
  };

  return { lineupEdit, pitchingEdit, campTargets, campMenus, viewParts, contract, tryout, tradeSearch };
}
