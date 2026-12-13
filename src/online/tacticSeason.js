// ============================================================
// 今季の采配の成績（先方 Issue #30 の B）。編成会議に、自球団の代打と継投の結果を CPU 球団の平均と並べて出す。
//
// - 代打 … 選手の今季の記録の「代打の打席」（`splits.batting.pinch`。試合の観測の代打の印で数えた本物の代打）。
//   ⚠ 記録は選手ごとで球団に分かれていないので、今季に球団を移った選手は数えない（どちらの球団の代打か分からない）
// - 継投 … 打席の記録（`plays`）から、試合の途中の投手交代ごとに「代えた回の、代えた後の失点」
//   （回の頭の交代も回の途中の交代も、引き継いだ走者の得点も同じに数える。CPU 球団も同じ数え方）。
//   交代は `liveBoard` が打席の投手の並びから見つける（`playByPlay.js` の `pitcherOrder`）。打席の記録の無い古い試合は数えない
// - 守備固めは数えない（代打は選手の今季の記録の「代打の打席」。試合の記録にも 2026-12-13 から代打の印 `ph` がある）
//
// 編成会議を作り直すとき（`server/staffReport.mjs` の `refreshStaffReports`。世界も今季の試合も読んである）に
// 数えて調べの中に残し、画面は文を並べるだけ。決まり・試合の計算は何も変えない
// ⚠ 継投の失点は**試合を記録するときに1回だけ**数えて試合の記録に置く（`box.relief`。`reliefOf`。
//    `server/recordedStats.mjs`）。2026-12-11 毎晩チェック: 調べの番が来るたびに今季の全試合の打席を
//    場面に組み直していた（1年で約1.7秒、シーズンの終盤ほど重い）。`relief` の無い試合（この直しより前に
//    記録した今季の試合）だけ、その場で数える（同じ関数なので答えは変わらない）
// ============================================================
import { liveScenes } from './look/playByPlay.js';
import { liveBoard } from './look/liveBoard.js';

const emptyTotals = () => ({ pinch: { pa: 0, ab: 0, h: 0 }, relief: { n: 0, runs: 0, sq: 0 } });

/**
 * 球団ごとの代打・継投の積み上げ `{ [球団]: { pinch: { pa, ab, h }, relief: { n, runs, sq } } }`。
 * `season` はその年の記録（`players` と `games`）、`teamNames` は数える球団
 */
export function tacticTotals(season, teamNames) {
  const out = Object.fromEntries(teamNames.map((name) => [name, emptyTotals()]));
  for (const record of Object.values(season?.players || {})) {
    const pinch = record?.splits?.batting?.pinch;
    if (!pinch || record.teams?.length !== 1 || !out[record.teams[0]]) continue;
    const t = out[record.teams[0]].pinch;
    t.pa += pinch.pa || 0;
    t.ab += pinch.atBats || 0;
    t.h += pinch.hits || 0;
  }
  for (const game of Object.values(season?.games || {})) {
    if (!game?.plays || !(out[game.home] || out[game.away])) continue;
    const relief = game.relief || reliefOf(game);
    for (const side of ['home', 'away']) {
      const r = out[game[side]]?.relief;
      if (!r) continue;
      for (const runs of relief?.[side] || []) {
        r.n += 1;
        r.runs += runs;
        r.sq += runs * runs;
      }
    }
  }
  return out;
}

/**
 * 1試合の継投: 試合の途中の投手交代ごとの「代えた回の、代えた後の失点」を、代えた側（守っていた側）ごとに
 * `{ home: [失点…], away: [失点…] }`（交代の無い側は書かない）。打席の記録（`plays`）が無い試合は null。
 * 試合を記録するとき（`server/recordedStats.mjs`）に呼んで `box.relief` に置く
 */
export function reliefOf(game) {
  if (!game?.plays) return null;
  const scenes = liveScenes(game);
  const board = liveBoard(scenes);
  const out = {};
  scenes.forEach((s, i) => {
    if (board[i]?.change?.kind !== 'pitcher') return;
    const side = s.offense === 'home' ? 'away' : 'home';
    let runs = 0;
    for (let j = i; j < scenes.length && scenes[j].inning === s.inning && scenes[j].half === s.half; j++) runs += scenes[j].runs || 0;
    (out[side] ||= []).push(runs);
  });
  return out;
}

/** 自球団と CPU 球団（`cpuNames`）の合計を、調べに残す小さな形にする */
export function tacticSummary(totals, teamName, cpuNames) {
  const own = totals[teamName];
  if (!own) return null;
  const cpu = emptyTotals();
  for (const name of cpuNames) {
    const t = totals[name];
    if (!t) continue;
    cpu.pinch.ab += t.pinch.ab;
    cpu.pinch.h += t.pinch.h;
    cpu.relief.n += t.relief.n;
    cpu.relief.runs += t.relief.runs;
  }
  return {
    pinch: { ...own.pinch, cpuAb: cpu.pinch.ab, cpuH: cpu.pinch.h },
    relief: { ...own.relief, cpuN: cpu.relief.n, cpuRuns: cpu.relief.runs },
  };
}

/** これより少ない打数・回数では、平均との上下を言わない */
export const PINCH_MIN_AB = 10;
export const RELIEF_MIN = 10;

const rate3 = (v) => (v >= 1 ? v.toFixed(3) : v.toFixed(3).replace(/^0/, ''));

/**
 * 画面の行 `[{ key, text }]`（PC・スマホWeb・アプリは並べるだけ）。
 * ⚠ 差は「ぶれ」（自球団の数から見た標準誤差の2倍）を超えたときだけ「上・下」と言う（もしもの作戦と同じ考え方）
 */
export function tacticRows(summary) {
  if (!summary) return [];
  const rows = [];
  const p = summary.pinch;
  if (!p || p.ab <= 0) rows.push({ key: 'pinch', text: '代打: まだ代打の打数がありません。' });
  else {
    const avg = p.h / p.ab;
    const cpu = p.cpuAb > 0 ? p.cpuH / p.cpuAb : null;
    let tail = '';
    if (cpu != null) {
      // ぶれは自球団と CPU を合わせた打率から（CPU の打率が 0 でも幅が 0 にならないように）
      const pool = (p.h + p.cpuH) / (p.ab + p.cpuAb);
      const margin = 2 * Math.sqrt((pool * (1 - pool)) / p.ab);
      if (p.ab < PINCH_MIN_AB) tail = 'まだ打数が少なく、平均との差ははっきりしません。';
      else if (margin === 0) tail = '平均と同じです。';
      else if (avg - cpu > margin) tail = '平均より打っています。';
      else if (cpu - avg > margin) tail = '平均より打てていません。';
      else tail = `平均との差は、ぶれ（±${rate3(margin)}）の中です。`;
    }
    rows.push({
      key: 'pinch',
      text: `代打: ${p.pa}打席・${p.ab}打数${p.h}安打で打率${rate3(avg)}${cpu != null ? `（CPU球団の平均 ${rate3(cpu)}）` : ''}。${tail}`,
    });
  }
  const r = summary.relief;
  if (!r || r.n <= 0) rows.push({ key: 'relief', text: '継投: まだ試合の途中の投手交代がありません。' });
  else {
    const mean = r.runs / r.n;
    const cpu = r.cpuN > 0 ? r.cpuRuns / r.cpuN : null;
    let tail = '';
    if (cpu != null) {
      // ⚠ 自球団の失点が全部同じ（例: 12回とも0点）だと分散が0になり、幅が0のまま「ぶれの中」と書いてしまう。
      //    1回の失点はおおよそ回数の分布（分散≒平均）なので、CPU の平均を分散の下限にする
      const variance = Math.max(r.sq / r.n - mean * mean, cpu);
      const margin = 2 * Math.sqrt(variance / r.n);
      if (r.n < RELIEF_MIN) tail = 'まだ回数が少なく、平均との差ははっきりしません。';
      else if (margin === 0) tail = '平均と同じです。';
      else if (cpu - mean > margin) tail = '平均より抑えています。';
      else if (mean - cpu > margin) tail = '平均より点を取られています。';
      else tail = `平均との差は、ぶれ（±${margin.toFixed(2)}点）の中です。`;
    }
    rows.push({
      key: 'relief',
      text: `継投: ${r.n}回。代えた回の、代えた後の失点は平均${mean.toFixed(2)}点${cpu != null ? `（CPU球団の平均 ${cpu.toFixed(2)}点）` : ''}。${tail}`,
    });
  }
  return rows;
}
