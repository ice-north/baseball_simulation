// アプリの共通部（Kotlin の SlotLines.kt・StandingsTrend.kt・GameCharts.kt・Tryout.kt の自由契約）に写した、オンラインの記録の見せ方が Web 版と同じ答えを出すかの
// 検査用に、期待値を書き出す（先方 Issue #29）。
//   node mobile/tools/expect-records.mjs > mobile/shared/src/jvmTest/resources/records-expected.json
// CI は `--check`（Web 版だけ直したときに気づく）。答え合わせは `RecordsWebTest`。
import { emitExpected } from './expected.mjs';
import fs from 'node:fs';
import { freeAgentBlock, freeAgentOrder } from '../../src/online/tryoutPlan.js';
import { slotLinesOf, SLOT_NOTE } from '../../src/online/playerInfo.js';
import { trendLines, dayRows, dayText, pickedDay, gapText } from '../../src/online/standingsGap.js';
import { plateGrid, hasPlateGrid, battedBalls, placeOf, ballsOf, SPRAY_REACH, PLAY_TEXT } from '../../src/online/gamePlays.js';

// 打順・守備位置ごとの試合数（選手の期間の `slots`）: 多い順・同じ数の並び・0 や範囲外の打順・指名打者・片方だけ・無い
const slotCases = [
  { order: { 1: 3, 2: 1 }, pos: { third: 3 } },
  { order: { 3: 2, 1: 2, 9: 5 }, pos: { right: 2, catcher: 2, dh: 4, first: 2 } },
  { order: { 0: 4, 10: 1, 4: 0, 5: 1 }, pos: { short: 0, center: 1 } },
  { order: { 7: 2 } },
  { pos: { dh: 1, left: 1 } },
  { order: {}, pos: {} },
  {},
  null,
];
const slots = slotCases.map((s) => ({ slots: s, lines: slotLinesOf(s) }));

// 順位の推移（ビューの `standingsTrend[部]`）: 線の点（画面の大きさは Web の StandingsTrend.jsx と同じ 320×190）・
// その日の順位とゲーム差・日の書き方・選んだ日（年が変わった・範囲の外・選んでいない）
const series = {
  days: [403, 404, 405, 410, 411, 418],
  teams: {
    佐世保: { r: [1, 2, 2, 1, 1, 3], w: [1, 1, 2, 3, 4, 4], l: [0, 1, 1, 1, 1, 3] },
    瀬戸内: { r: [2, 1, 1, 2, 3, 1], w: [0, 1, 2, 2, 2, 5], l: [1, 0, 0, 1, 2, 2] },
    安芸: { r: [3, 3, 3, 3, 2, 2], w: [0, 0, 1, 2, 3, 4], l: [1, 1, 1, 2, 2, 2] },
    八戸: { r: [3, 3, 4, 4, 4, 4], w: [0, 0, 0, 1, 1, 2], l: [1, 1, 2, 2, 3, 3] },
  },
};
const single = { days: [1012], teams: { 佐世保: { r: [1], w: [10], l: [2] } } };
const PAD = { left: 8, right: 8, top: 10, bottom: 10 };
const round = (v) => Math.round(v * 1000) / 1000;
const linesOf = (s) => {
  const l = trendLines(s, 320, 190, PAD);
  return l && { days: l.days, teams: l.teams.map((t) => ({ team: t.team, points: t.points.map((p) => [round(p.x), round(p.y), p.rank, p.wins, p.losses]) })) };
};
const trend = {
  series,
  single,
  lines: [linesOf(series), linesOf(single), linesOf({ days: [], teams: {} }), linesOf(null)],
  rows: series.days.map((_, i) => dayRows(series, i).map((r) => [r.team, r.rank, r.wins, r.losses, gapText(r.gap)])),
  dayText: [403, 1012, 930, 1101].map(dayText),
  picked: [
    [null, 2026],
    [{ year: 2026, i: 2 }, 2026],
    [{ year: 2025, i: 2 }, 2026],
    [{ year: 2026, i: 9 }, 2026],
    [{ year: 2026, i: -1 }, 2026],
    [{ year: 2026, i: 0 }, 2026],
  ].map(([pick, year]) => ({ pick, year, at: pickedDay(pick, series.days, year) })),
};

// 試合結果の図（打席ごとのマス目・打球図）: 行の形は [打者の番号, 記号, 点, アウト, 塁, 守備位置, 向き, 飛距離, 角度, カウント]。
// 延長の回の並び・打者の居ない行（走・刺）・途中で退いた選手（打順 0）と代打・古い3要素の行・打球の記録の無い行・
// 本塁打（フェンスの外）・フェンスを越えるアウト・おかしな鍵を混ぜる
const chartGame = {
  away: '佐世保',
  home: '瀬戸内',
  teams: {
    佐世保: [
      { name: '一番', battingOrder: 1 }, { name: '二番', battingOrder: 2 }, { name: '三番', battingOrder: 3 },
      { name: '四番', battingOrder: 0 }, { name: '代打', battingOrder: 0 },
    ],
    瀬戸内: [{ name: '先頭', battingOrder: 1 }, { name: '二人目', battingOrder: 2 }],
  },
  plays: {
    '10t': [[0, '本', 1, 0, 0, 8, 3.2, 131, 31, '1-1']],
    '1t': [
      [0, '安', 0, 0, 1, 7, -28.5, 61.2, 12, '2-1'],
      [1, '振', 0, 1, 1],
      [null, '走', 1, 0],
      [2, '凡', 0, 1, 0, 6, -12, 38, -8, '0-0'],
      [3, '失', 0, 0, 1, 5, -40, 25, 5, '1-2'],
      [4, '飛', 0, 1, 1, 9, 30, 140, 40, '3-2'],
    ],
    '1b': [[0, '四', 0, 0, 1], [1, '併', 0, 2, 0, 4, 10, 30, -5, '1-0']],
    '2t': [[3, '二', 2, 0, 2, 9, 41, 105, 22, '0-1'], [4, '死', 0, 0, 1], [0, '犠', 0, 1, 2], 'x'],
    '2b': [[0, '三', 1, 0, 3, 8, 0, 118, 25, '2-2'], [7, '安', 0, 0, 1, 3, 44, 20, 10, '0-0']],
    x1: [[0, '安', 0, 0, 1]],
  },
};
const balls = battedBalls(chartGame);
const charts = {
  game: chartGame,
  grid: plateGrid(chartGame),
  hasGrid: [hasPlateGrid(chartGame), hasPlateGrid({ ...chartGame, plays: {} }), hasPlateGrid({ ...chartGame, plays: null })],
  balls,
  places: balls.map((b) => placeOf(b).map((v) => Math.round(v * 1000) / 1000)),
  counts: ['all', '佐世保', '瀬戸内'].map((t) => ballsOf(balls, t).length),
  reach: SPRAY_REACH,
  playText: PLAY_TEXT,
};

// 自由契約の選手（手続きの「自由契約の選手」）: 一覧の並び（標準の重みの評価の高い順）と、押せない理由の順番。
// 選手は見本のビューの名簿から（評価が同じ人が並ぶように1人を写して id だけ変える）
const viewRoster = JSON.parse(fs.readFileSync(new URL('../shared/src/jvmTest/resources/view-running.json', import.meta.url))).roster;
const faPlayers = [...viewRoster.slice(0, 10), { ...viewRoster[3], id: 9001 }];
const faCases = [{}, { blocked: true, weekUsed: true }, { weekUsed: true, rosterFull: true }, { rosterFull: true }];
const freeAgents = {
  order: freeAgentOrder(faPlayers).map(({ p, s }) => [p.id, Math.round(s * 1e6) / 1e6]),
  blocks: faCases.flatMap((fa) => [null, {}, { ownRelease: true }].map((player) => ({ fa, player, block: freeAgentBlock(fa, player) }))),
};

emitExpected(JSON.stringify({ slots, slotNote: SLOT_NOTE, trend, charts, freeAgents }), {
  script: 'expect-records.mjs',
  file: 'records-expected.json',
  also: 'アプリの共通部（SlotLines.kt・StandingsTrend.kt・GameCharts.kt・Tryout.kt の自由契約）も揃えること',
});
