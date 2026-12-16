// アプリの共通部（Kotlin）に Web 版から写した計算のうち、ほかの expect-*.mjs が比べていないものを、
// Web 版の答えと比べるための期待値を書き出す（2026-12-16。12/1 の洗い出しで「共通部の検査40本のうち
// Web の答えと比べるのは8本だけ」だった残り）。
//   node mobile/tools/expect-calc.mjs > mobile/shared/src/jvmTest/resources/calc-expected.json
// CI は `--check`（Web 版だけ直したときに気づく）。答え合わせは `CalcWebTest`。
//
// ⚠ 場面（入力）もこのファイルが書き出し、アプリの検査は同じ入力を読んで比べる（入力を2か所に書かない）。
// ⚠ ここに足すのは「Web 版に同じ名前・同じ役目の関数があり、node から読める（.js / .mjs）」ものだけ。
//    JSX の中にしか無い式（`TeamAnalysis.jsx` の部の平均など）は読めないので、比べるなら先に .js へ出す。
import { emitExpected } from './expected.mjs';
import fs from 'node:fs';
import {
  campGainLabel, campGainRows, campGainTotals, formatGain, relevantGains, campGainTable, sortCampGainRows,
} from '../../src/online/campGains.js';
import {
  pendingProcedure, waitingTradeCount, noticeCounts, packWaiting, packLateText, delegationSettles, staffModesDoneText,
} from '../../src/online/notices.js';
import { yearDiff, periodForYear, playerYearTable } from '../../src/online/playerYears.js';
import { scoreBoard } from '../../src/online/scoreBoard.js';
import { ageGridRows, ageGridGroup, AGE_GRID_GROUPS, AGE_GRID_TOP, AGE_GRID_BOTTOM } from '../../src/online/ageOutlook.js';
import { turnOfDate, turnLabel, formatTurn, isYearSummaryTime, SEASON_START_MONTH } from '../../src/online/shared.js';
import { abilityBarPercent } from '../../src/online/playerInfo.js';
import { normalizeAbility, getAbilityRank } from '../../src/utils/constants.js';
import { defenseRange, defenseGrade, DEFENSE_GRADES } from '../../src/utils/defenseRange.js';
import { positionFitness } from '../../src/online/lineupEdit.js';
import { slotOf, currentSeasonRow } from '../../src/online/teamHistory.js';
import { setTeamLabels, teamLabelText, formatRate } from '../../src/online/gameText.js';
import { withoutPlaceholderHighSchool } from '../../src/utils/careerHistory.js';
import { raceText, draftRankText, milestoneText, worldText } from '../../src/online/chronicleText.js';
import { part2 } from './expect-calc-parts.mjs';

const read = (name) => JSON.parse(fs.readFileSync(new URL(`../shared/src/jvmTest/resources/${name}`, import.meta.url)));
const view = read('view-running.json');
const roster = view.roster;
const ids = roster.map((p) => p.id);

// ---- キャンプで伸びた能力のまとめ（campGains.js → CampGains.kt） ----
// 小数の伸び・下がった項目・変化球・守備適性・名簿に居ない選手・出来事だけの選手・伸びが同じ2人（id の文字の順）
const gains = {
  [ids[0]]: { 'batting.meet': 2, 'batting.power': 0.5, 'physical.speed': -1, 'positionFitness.first': 3 },
  [ids[1]]: { 'pitching.velocity': 1.2, 'pitching.control': 0.3, 'pitch.slider': 4, 'pitch.unknownBall': 1 },
  [ids[2]]: { 'batting.meet': 1.5, 'fielding.defense': 1 },
  [ids[10]]: { 'batting.meet': 1.5, 'fielding.defense': 1 },
  [ids[9]]: { 'batting.eye': 0.1, 'physical.muscle': 0.1, 'personality.mental': 0.1 },
  [ids[4]]: { 'catching.lead': -0.4, 'batting.bunt': 0.4 },
  [ids[5]]: { 'batting.steal': 0.05, 'physical.arm': -0.05 },
  999999: { 'batting.meet': 9 },
};
const events = { [ids[3]]: ['打撃フォームを改造した'], [ids[0]]: ['左打ちに挑戦'], 888888: ['居ない選手'] };
const rowShape = (r) => ({ id: r.player.id, items: r.items.map((i) => [i.key, i.label, i.diff]), sum: r.sum, events: r.events });
const gainTable = campGainTable(gains, roster, events);
const gainSortKeys = [['sum', 'desc'], ['sum', 'asc'], ['batting.meet', 'desc'], ['batting.meet', 'asc'], ['pitch.slider', 'desc'], ['fielding.defense', 'asc']];
const gainFormats = [2, -1, 0.5, 1.25, 0.96, -0.3, 0, 10, 0.05, -2.5, 3.0000001, 12.34];
const campGains = {
  gains,
  events,
  rows: campGainRows(gains, roster, events).map(rowShape),
  rowsNoEvents: campGainRows(gains, roster).map(rowShape),
  totals: campGainTotals(gains).map((i) => [i.key, i.label, i.diff]),
  columns: gainTable.columns.map((c) => [c.key, c.label]),
  sorted: gainSortKeys.map(([key, dir]) => ({ key, dir, ids: sortCampGainRows(gainTable.rows, key, dir).map((r) => r.player.id) })),
  formats: gainFormats.map((v) => [v, formatGain(v)]),
  relevant: [ids[0], ids[1], ids[4]].map((id) => {
    const player = roster.find((p) => p.id === id);
    const changes = { 'batting.meet': 1, 'pitching.control': 2, 'pitch.slider': 3, 'physical.speed': 1, 'fielding.defense': 1, 'positionFitness.first': 2 };
    return { id, changes, keys: Object.keys(relevantGains(player, changes)) };
  }),
  labels: ['batting.meet', 'pitching.spinRate', 'pitch.fork', 'pitch.nazo', 'positionFitness.short', 'positionFitness.nazo', 'physical.recovery', 'nazo.key'].map((k) => [k, campGainLabel(k)]),
};

// ---- 「自分が何かしないといけないこと」（notices.js → Notices.kt・Staff.kt） ----
const members = (mine, others) => [
  { teamName: 'A', ...mine },
  ...others.map((o, i) => ({ teamName: `B${i}`, ...o })),
];
const packs = [{ id: 'p1', name: '打のセット', feature: '打線が強い' }, { id: 'p2', name: '守のセット' }];
const noticeViews = [
  null,
  {},
  { pendingPack: { packs } },
  { pendingPack: { packs, chosen: 'p1', joinsAt: '2026-12-20T03:00:00.000Z', joinsInCamp: true } },
  { pendingPack: { packs, chosen: 'p2', seasonEnd: true } },
  { pendingPack: { packs, chosen: 'p9', afterStove: true, joinsAt: '2026-12-21T03:00:00.000Z' } },
  { pendingPack: { packs, chosen: 'p1', afterCamp: true, afterStove: false } },
  { pendingPack: { packs, afterStove: true, afterCamp: true }, phase: { id: 'x', kind: 'camp' } },
  { phase: { id: 'c1', kind: 'camp', deadline: '2026-12-20T12:00:00.000Z', camp: { rounds: 0, total: 4 } } },
  { phase: { id: 'c1', kind: 'camp', deadline: '2026-12-20T12:00:00.000Z', camp: { rounds: 2, total: 4 } } },
  { phase: { id: 'c1', kind: 'camp', deadline: '2026-12-20T12:00:00.000Z', camp: { rounds: 4, total: 4 } } },
  { phase: { id: 'c1', kind: 'camp', deadline: '2026-12-20T12:00:00.000Z', camp: { rounds: 1 } } },
  { phase: { id: 'c1', kind: 'camp', deadline: '2026-12-20T12:00:00.000Z' } },
  { phase: { id: 'c1', kind: 'camp', deadline: '2026-12-20T12:00:00.000Z', delegated: true, camp: { rounds: 1, total: 4 } } },
  { phase: { id: 't1', kind: 'tryout', deadline: '2026-12-22T12:00:00.000Z', submission: { ready: false } } },
  { phase: { id: 't1', kind: 'tryout', deadline: '2026-12-22T12:00:00.000Z', submission: { ready: true } } },
  { phase: { id: 't1:contract', kind: 'contract', deadline: '2026-12-22T12:00:00.000Z', stove: true } },
  { phase: { id: 'o1', kind: 'offseason', deadline: '2026-12-22T12:00:00.000Z', submission: null } },
  { phase: { id: 'n1', kind: 'nazo', label: '新しい手続き', deadline: '2026-12-22T12:00:00.000Z' } },
  { phase: { id: 'n2', kind: 'nazo', deadline: '2026-12-22T12:00:00.000Z' } },
  { phase: { id: 't1', kind: 'tryout', deadline: '2026-12-22T12:00:00.000Z' }, trades: [{ id: 1, myTurn: true }, { id: 2, myTurn: false }, { id: 3, myTurn: true }] },
  { trades: [{ id: 1, myTurn: true }, { id: 2 }], exhibitions: [{ status: 'offered', mine: false }] },
];
const notices = noticeViews.map((v) => {
  const w = packWaiting(v);
  return {
    view: v,
    pending: pendingProcedure(v),
    trades: waitingTradeCount(v),
    total: noticeCounts(v).total,
    waiting: w,
    late: packLateText(v?.pendingPack),
  };
});
// 任せ方の保存で手続きがその場で決まるか・保存のあとの知らせ
const settleViews = [
  { teamName: 'A', phase: { id: 't1', kind: 'tryout' }, members: members({}, [{ ready: true }, { cpu: true }]) },
  { teamName: 'A', phase: { id: 't1', kind: 'tryout' }, members: members({}, [{ ready: true }, {}]) },
  { teamName: 'A', phase: { id: 't1', kind: 'tryout' }, members: members({ ready: true }, [{ ready: true }]) },
  { teamName: 'A', phase: { id: 't1', kind: 'tryout' }, members: members({ cpu: true }, [{ ready: true }]) },
  { teamName: 'A', phase: { id: 't1', kind: 'tryout', delegated: true }, members: members({}, [{ ready: true }]) },
  { teamName: 'A', phase: { id: 'c1', kind: 'camp' }, members: members({}, []) },
  { teamName: 'A', phase: { id: 'k1', kind: 'contract' }, members: members({}, [{ ready: true, delegated: true }]) },
  { teamName: 'A', phase: { id: 's1:contract', kind: 'contract', stove: true }, members: members({}, [{}, {}]) },
  { teamName: 'A', phase: { id: 's1', kind: 'tryout', stove: true }, members: members({}, [{ ready: true }]) },
  { teamName: 'A', phase: { id: 'o1', kind: 'offseason' }, members: members({}, [{ ready: true }]) },
  { teamName: 'Z', phase: { id: 't1', kind: 'tryout' }, members: members({}, [{ ready: true }]) },
  { teamName: 'A', members: members({}, []) },
];
const settleChanges = [{ tryout: 'delegate' }, { release: 'delegate' }, { camp: 'delegate' }, { tryout: 'self', camp: 'advice' }, {}];
const settles = [];
for (const v of settleViews)
  for (const changes of settleChanges) settles.push({ view: v, changes, name: delegationSettles(v, changes) });
const doneTexts = [];
for (const before of [settleViews[0], settleViews[5], settleViews[6], settleViews[9], settleViews[11], null])
  for (const after of [null, { phase: { id: 'next', kind: 'camp' } }, before, {}])
    for (const changes of [{ tryout: 'delegate' }, { release: 'delegate' }, { camp: 'delegate' }, {}])
      doneTexts.push({ before, after, changes, text: staffModesDoneText({ modes: changes }, before, after) });

// ---- 選手の年ごとの推移（playerYears.js → PlayerYears.kt） ----
const yearsOf = (p) => {
  const base = { ...p.batting, ...p.pitching, ...p.physical, ...p.fielding, lead: p.catching?.lead };
  const at = (k, d) => (Number.isFinite(base[k]) ? Math.round((base[k] - d) * 100) / 100 : undefined);
  const abilities = (d) => Object.fromEntries(['meet', 'power', 'eye', 'speed', 'arm', 'defense', 'lead', 'velocity', 'control', 'stamina'].map((k) => [k, at(k, d)]).filter(([, v]) => v !== undefined));
  return [
    { year: 4, age: p.age, teams: ['A'], abilities: abilities(0) },
    { year: 3, age: p.age - 1, teams: ['B', 'A'], abilities: abilities(0.3) },
    // 丸めて0になる差・項目の抜け
    { year: 2, age: p.age - 2, teams: ['B'], abilities: { ...abilities(0.34), meet: undefined, control: undefined } },
    { year: 1, age: p.age - 3, teams: [], abilities: abilities(2.5) },
  ];
};
const periodsOf = (p) => [
  { id: 'current', seasonStats: p.seasonStats, performance: p.performance },
  { id: 'online:3', seasonStats: p.seasonStats, performance: null },
  { id: 'legacy:3', seasonStats: null, performance: null },
  { id: 'legacy:2', seasonStats: p.seasonStats, performance: p.performance },
];
const yearPlayers = [
  roster.find((p) => p.position === 'pitcher'),
  roster.find((p) => p.position === 'catcher'),
  roster.find((p) => p.position === 'short') || roster.find((p) => p.position !== 'pitcher' && p.position !== 'catcher'),
  { ...roster.find((p) => p.position === 'pitcher'), isTwoWay: true },
  { ...roster.find((p) => p.position === 'left' || p.position === 'center'), isTwoWay: true },
];
const playerYears = {
  diffs: [[50, 49.7], [50, 50.04], [50, 50.05], [49.7, 50], [50, null], [null, 50], [60.25, 60.2], [70, 68.45], [1.15, 1], [0, 0]].map(([a, b]) => [a, b, yearDiff(a, b)]),
  periods: [[4, 4], [3, 4], [2, 4], [1, 4], [4, null], [3, 3]].map(([year, current]) => [year, current, periodForYear(periodsOf(roster[0]), year, current)?.id ?? null]),
  tables: yearPlayers.map((player) => {
    const years = yearsOf(player);
    const periods = periodsOf(player);
    const t = playerYearTable(player, years, periods, 4);
    return {
      player,
      years,
      periods,
      abilities: t.abilities,
      stats: t.stats.map((s) => [s.key, s.label]),
      rows: t.rows.map((r) => ({
        year: r.year,
        age: r.age,
        teams: r.teams,
        abilities: t.abilities.map(([key]) => [r.abilities[key].value, r.abilities[key].diff]),
        stats: t.stats.map((s) => r.stats[s.key] ?? null),
      })),
    };
  }),
};

// ---- スコアボード（scoreBoard.js → ScoreBoard.kt。回ごとの枠は GamesScreen.kt の画面の中なので R・H・E だけ） ----
const boardGames = [
  { away: 'A', home: 'B', awayScore: 3, homeScore: 4, walkOff: true, lineScore: { away: [0, 1, 0, 2, 0, 0, 0, 0, 0], home: [1, 0, 0, 0, 0, 2, 0, 0, 1] }, teams: { A: [{ batting: { hits: 2, errors: 1 } }, { batting: { hits: 3 } }, { batting: {} }, {}], B: [{ batting: { hits: 5, errors: 0 } }, { batting: { hits: 1, errors: 2 } }] } },
  { away: 'A', home: 'B', lineScore: { away: [0, 0, 5], home: [1, 1] }, teams: { A: [], B: [{ batting: { hits: 4 } }] } },
  { away: 'A', home: 'B', awayScore: 0, homeScore: 0, lineScore: { away: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], home: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } },
  { away: 'A', home: 'B', awayScore: 9, homeScore: 2, lineScore: { away: [9, 0, 0, 0, 0, 0, 0, 0, 0], home: [0, 0, 0, 0, 0, 0, 0, 2] }, teams: { A: [{ batting: { hits: 12, errors: 0 } }] } },
];
const boards = boardGames.map((game) => {
  const b = scoreBoard(game);
  return { game, rows: b.rows.map((r) => [String(r.runs), r.hits == null ? '-' : String(r.hits), r.errors == null ? '-' : String(r.errors)]) };
});

// ---- 年齢 × 守備位置の図（ageOutlook.js の ageGridRows → AgeOutlook.kt） ----
const gridPeople = roster.map((p, i) => ({
  id: p.id, name: p.name, position: p.position, group: ageGridGroup(p.position), age: p.age, later: p.age + 3, core: i % 3 === 0, warn: i % 5 === 0,
}));
const gridCases = [gridPeople, gridPeople.slice(0, 3), [], [...gridPeople.slice(0, 4), { id: 1, name: '若手', position: 'nazo', group: ageGridGroup('nazo'), age: 16, later: 19, core: false, warn: false }]];
const ageGrid = {
  groups: AGE_GRID_GROUPS,
  top: AGE_GRID_TOP,
  bottom: AGE_GRID_BOTTOM,
  cases: gridCases.flatMap((people) => [false, true].map((later) => ({
    people,
    later,
    rows: ageGridRows(people, later).map((r) => [r.label, r.cells.map((c) => c.map((p) => p.id))]),
  }))),
};

// ---- 日付とターン・能力の物差し・打率の書き方（shared.js・playerInfo.js・constants.js・gameText.js → Text.kt） ----
const dates = [];
for (const [month, day] of [[1, 1], [3, 31], [4, 1], [4, 2], [4, 30], [5, 1], [7, 15], [9, 7], [9, 8], [10, 1], [11, 30], [12, 31]])
  for (const year of [1, 2, 2024, 2100]) dates.push({ year, month, day });
const turnCounts = [undefined, 120, 160, 30];
const turns = dates.flatMap((date) => turnCounts.map((n) => ({ date, turns: n ?? null, turn: turnOfDate(date, n), label: turnLabel(date, n), head: formatTurn(date, n) })));
const abilityValues = [0, 1, 14, 15, 39, 40, 41, 49, 50, 51, 59, 60, 69, 70, 79, 80, 81, 89, 90, 99, 100, 115, 116, 117, 120, 131, 139, 140, 147, 151, 155, 160, 163, 199, 200, 215];
const abilities = abilityValues.flatMap((v) => [['', false, false], ['球速', true, false], ['スタミナ', false, true]].map(([label, velocity, stamina]) => ({
  value: v, velocity, stamina, normalized: normalizeAbility(v, velocity, stamina), bar: abilityBarPercent(v, label), rank: getAbilityRank(v, velocity, stamina),
})));
const rateValues = [0, 0.3125, 0.2995, 0.2994999, 0.0005, 0.0015, 0.0625, 0.9995, 1, 0.333333, 0.1, 0.4545, 0.2505, 0.0045, null];
const rates = rateValues.map((v) => [v, formatRate(v)]);
// 小数の字（Web はどこも `toFixed`。アプリの `jsFixed` が同じ字を出すか）。成績の率は 安打/打数 の形なので、
// 分母 1〜40 の分数を全部と、掛け算の誤差で半分ちょうどに化けやすい値・負の値・大きい値
const fixedValues = [0.2995, 1.005, 2.675, 0.0005, 0.00049, 1e-7, 0.5, 1.5, 2.5, -0.04, -1.25, 12345.6785, 99.995, 0.045, 8.345, 27 * 7 / 31, 9 * 13 / 7];
for (let d = 1; d <= 40; d += 1) for (let k = 0; k <= d; k += 1) fixedValues.push(k / d);
const fixed = fixedValues.map((v) => [v, [0, 1, 2, 3].map((digits) => v.toFixed(digits))]);
const labels = {
  新潟ブルズ: { label: '越後ドラゴンズ', short: '越後' },
  新潟: { label: '新潟シティ', short: '新市' },
  佐世保マリンズ: { label: '佐世保マリンズ', short: '佐世保' },
  '那覇(仮)': { label: '新潟ブルズ', short: '那覇' },
  八戸: { short: '八' },
};
setTeamLabels(labels);
const labelTexts = ['新潟ブルズ', '新潟ブルズ入団', '新潟ブルズ退団→那覇(仮)入団', '新潟へ移籍', '佐世保マリンズ入団', '八戸入団', '', '関係ない文', '新潟新潟ブルズ新潟'].map((t) => [t, teamLabelText(t)]);
setTeamLabels({});
const careers = [
  [{ type: 'highschool', label: '高校卒' }],
  [{ type: 'highschool', label: '新潟南' }, { type: 'highschool', label: '高校卒' }, { type: 'team', label: '高校卒' }],
  [{ type: 'university', label: '高校卒' }, { type: 'team', label: 'A' }],
  [],
].map((history) => ({ history, kept: withoutPlaceholderHighSchool(history).map((h) => history.indexOf(h)) }));

// ---- 守備範囲・球団の歩み（defenseRange.js・lineupEdit.js の positionFitness・teamHistory.js → TeamAnalysis.kt） ----
const FIELD = ['catcher', 'first', 'second', 'third', 'short', 'left', 'center', 'right'];
const defensePlayers = [
  ...roster,
  { id: 1, position: 'short', fielding: { defense: 0 }, physical: { speed: 0, arm: 0 } },
  { id: 2, position: 'left' },
  { id: 3, position: 'catcher', fielding: { defense: 99 }, physical: { speed: 99, arm: 99 }, positionFitness: { first: 100, left: 0 } },
];
const defense = {
  grades: DEFENSE_GRADES.map((g) => [g.label, Number.isFinite(g.min) ? g.min : null, g.color]),
  gradeAt: [0, 0.29, 0.3, 0.41999, 0.42, 0.55, 0.7, 0.82, 0.9, 1].map((v) => [v, defenseGrade(v).label]),
  players: defensePlayers.map((player) => ({
    player: { id: player.id, position: player.position, fielding: player.fielding, physical: player.physical, positionFitness: player.positionFitness },
    at: [...FIELD, 'dh'].map((pos) => {
      const fit = positionFitness(player, pos);
      return [pos, fit, defenseRange(player, pos, fit)];
    }),
  })),
};
const slotSeasons = [
  { league: '1部', rank: 1 }, { league: '1部', rank: 6 }, { league: '2部', rank: 1 }, { league: '2部', rank: 6 }, { league: '3部', rank: 1 },
  { league: '1部', rank: 0 }, { league: '1部' }, { rank: 2 }, { league: null, rank: 3 },
];
const standingsOf = (rows) => rows.map(([team, wins, losses, draws]) => ({ team, wins, losses, draws, winRate: wins + losses ? wins / (wins + losses) : 0 }));
const historyViews = [
  { year: 3, teamLeagues: { A: 'A', B: 'A', C: 'A', D: 'B', E: 'B' }, standings: standingsOf([['A', 10, 5, 1], ['B', 10, 5, 0], ['C', 12, 3, 0], ['D', 1, 9, 0], ['E', 9, 1, 0]]) },
  { year: 3, teamLeagues: { A: 'B', B: 'B', C: 'A' }, standings: standingsOf([['A', 0, 0, 0], ['B', 0, 0, 0], ['C', 0, 0, 0]]) },
  { year: 3, teamLeagues: { A: 'A', B: 'A' }, standings: standingsOf([['A', 5, 5, 2], ['B', 5, 5, 0]]) },
  { year: 3, teamLeagues: { A: 'Z' }, standings: standingsOf([['A', 5, 5, 0]]) },
  { year: 3, teamLeagues: {}, standings: [] },
];
const history = {
  slots: slotSeasons.map((s) => [s, slotOf(s)]),
  current: historyViews.flatMap((v) => ['A', 'D', 'X'].map((team) => ({ view: v, team, row: currentSeasonRow(v, team) }))),
};

// ---- その年のまとめを出す時期（shared.js の isYearSummaryTime → YearSummary.kt） ----
const summaryTimes = [];
for (const summaryYear of [null, 1, 2, 3])
  for (const year of [2, 3])
    for (const month of [null, 1, SEASON_START_MONTH - 1, SEASON_START_MONTH, SEASON_START_MONTH + 1, 11, 12])
      summaryTimes.push([summaryYear, year, month, isYearSummaryTime(summaryYear, year, month == null ? null : { month })]);

// ---- 年代記の文（chronicleText.js → Chronicle.kt。表彰の行とプロのその後は expect-chronicle.mjs） ----
const shortOf = (n) => `[${n}]`;
const labelOf = (n) => `<${n}>`;
const races = [];
for (const kind of ['first', 'promotion', 'survive', 'relegated', 'nazo'])
  for (const clinched of [false, true])
    for (const rival of [null, '瀬戸内'])
      races.push({ kind, clinched, rival, team: '佐世保', leagueName: kind === 'first' ? '1部' : '2部', magic: 3, left: 7 });
races.push({ kind: 'first', team: '', leagueName: '1部' });
const worlds = [
  { kind: 'koshien', champion: '新潟南', championPref: '新潟', runnerUp: '那覇西', star: { school: '新潟南', role: 'エース', name: '山田', stageLabel: '優勝' } },
  { kind: 'koshien', champion: '新潟南' },
  { kind: 'grand', champion: '佐世保', championLeague: '九州', teams: 8, finalScore: '3-2', ours: '瀬戸内', oursResult: 'ベスト4', oursLostTo: '佐世保' },
  { kind: 'grand', champion: '佐世保', teams: 0, ours: '瀬戸内' },
  { kind: 'grand', champion: '佐世保' },
  { kind: 'nazo', champion: 'X' },
];
const chronicleTexts = {
  races: races.map((r) => ({ race: r, text: raceText(r, shortOf) })),
  ranks: [{ round: 4 }, { round: 2, ikusei: true }, { round: 1, ikusei: false }].map((r) => [r, draftRankText(r)]),
  milestones: [{ kind: 'career', label: '通算100安打' }, { kind: 'season', label: 'シーズン30本塁打' }, { label: '10勝' }].map((m) => [m, milestoneText(m)]),
  worlds: worlds.map((w) => ({ world: w, text: worldText(w, shortOf, labelOf) })),
};

const text = JSON.stringify({
  campGains,
  notices,
  settles,
  doneTexts,
  playerYears,
  boards,
  ageGrid,
  turns,
  abilities,
  rates,
  fixed,
  labels,
  labelTexts,
  careers,
  defense,
  history,
  summaryTimes,
  chronicleTexts,
  ...part2(view),
});
emitExpected(text, { script: 'expect-calc.mjs', file: 'calc-expected.json', also: 'アプリの共通部（CalcWebTest が比べる写し）も揃えること' });
