// 采配・編成の判断が何勝ぶん効くかを測る（計測だけ。合否なし。先方 Issue #30 の A「測る」）。
//
//   node tools/sim-harness/probe/decision-impact-probe.mjs [--seeds 12] [--games 60] [--season 0] [--json 出力.json]
//
// 1. 試合の中の判断（方針4つ・バント・代打・守備固め・継投）
//    編成会議の「もしもの作戦」（`server/staffReport.mjs`）と同じやり方。リーグを種ごとに作り、人の球団を
//    写しに差し替えて、同じ部の相手・同じ乱数で「標準の設定」と「1つだけ替えた設定」を `--games` 試合ずつ戦わせ、
//    1試合ごとの差（得失点差・勝ち）を対にして積む。種（リーグ）を `--seeds` 個替える。
//    ⚠ 開幕の日の名簿で戦う（疲れの積もりは入らない）。本物の試合・成績・疲労・乱数には何も残さない。
// 2. シーズンを通す判断（疲れた野手を休ませる目安 `restLine`）
//    疲れが積もらないと効かないので、`--season N` を付けたときだけ、種ごとに人の球団の目安だけを替えて
//    1年（公式戦の終わりまで）を回し、勝ち数を比べる。⚠ 1つ替えると後の乱数の流れが全部変わるので、
//    1年の差はぶれが大きい。種を多くしないと「はっきりした差」にはならない。1年およそ2分、目安は標準のほか8値あるので
//    種1つで9年＝約20分（窓を分けるときは `--season-from` で種をずらし、JSON の `seasonRuns` を合わせる）。
//
// 出力: 判断ごとに「標準からの差」（1試合の得失点差・120試合あたりの勝ち数）と誤差の幅（差の標準誤差の2倍）。
//   幅より大きい差を「効く」、幅の中を「はっきりしない」、試合が1つも変わらなかったものを「変わらない」とする。
//   ⚠ 幅は**種（リーグ）ごとの平均差のばらつき**から出す（1つの種の中の試合は同じ名簿どうしで、独立とみなすと幅が狭く出る）。
//   ⚠ 見立ては得失点差で決める。30以上の判断を並べるので、何も効かなくても1〜2行は偶然「効く」に入る。境目の行は種を増やして確かめる。
//   ⚠ 試合の中の「標準」は、指導者の考えを入れない既定の値（自分で決める人の標準）。シーズンの「標準」は人の既定（指導者の意見を聞く）。最後に1行 `RESULT {...}`（--json でファイルにも）。
// 試合の計算・保存・画面は変えない（いしだ 2026-12-02「ルールを変えるのはやめたほうがいい」と同じ線）。
import '../lib/bootstrap.mjs';
import fs from 'node:fs';
import { createLeague, defaultPhasePlan, submitPhase, advanceLeagueDay, loadLeagueWorld } from '../../../server/leagueEngine.mjs';
import { prepareDailyLineup } from '../../../server/dailyLineup.mjs';
import { applyStaffTactics } from '../../../server/coachEngine.mjs';
import { TEAMS_DATA } from '../../../src/teams-data.js';
import { autoSimulateGame } from '../../../src/game/autoSimulation.js';
import { withSeededRandom, hashSeed } from '../../../src/game/rng.js';
import { STRATEGY_FIELDS, STRATEGY_DEFAULTS, TACTIC_FIELDS, TACTIC_DEFAULTS } from '../../../src/online/tactics.js';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const SEEDS = Number(arg('seeds', 12));
const GAMES = Number(arg('games', 60));
const SEASON = Number(arg('season', 0));
/** シーズンの種の始まり（手分けして別の窓で回すとき。結果の JSON の `seasonRuns` を合わせる） */
const SEASON_FROM = Number(arg('season-from', 5000));
const JSON_OUT = arg('json', null);
/** 120試合あたり（オンラインの公式戦の数） */
const PER = 120;

// ---- 測る判断の一覧（標準の値は除く） ----
// ⚠ 休ませる目安は試合の中では効かない（日の打順を作るときに疲れを見る）ので、2 の方だけ
const SEASON_ONLY = new Set(['restLine']);
const IN_GAME = [];
for (const [key, [label, options]] of Object.entries(STRATEGY_FIELDS))
  for (const value of Object.keys(options))
    if (value !== STRATEGY_DEFAULTS[key]) IN_GAME.push({ kind: 'strategy', key, value, group: label, label: options[value], base: options[STRATEGY_DEFAULTS[key]] });
for (const [key, [label, options]] of Object.entries(TACTIC_FIELDS)) {
  if (SEASON_ONLY.has(key)) continue;
  for (const value of Object.keys(options))
    if (String(value) !== String(TACTIC_DEFAULTS[key])) IN_GAME.push({ kind: 'tactic', key, value, group: label, label: options[value], base: options[TACTIC_DEFAULTS[key]] });
}
const SEASON_ROWS = Object.entries(TACTIC_FIELDS.restLine[1])
  .filter(([value]) => value !== TACTIC_DEFAULTS.restLine)
  .map(([value, label]) => ({ kind: 'tactic', key: 'restLine', value, group: TACTIC_FIELDS.restLine[0], label, base: TACTIC_FIELDS.restLine[1][TACTIC_DEFAULTS.restLine] }));

/** 設定を写しに入れる（指導者の作戦を入れた後に上書きする。人が自分で決めたのと同じ） */
const setTo = (team, row) => {
  if (!row) return;
  if (row.kind === 'strategy') team.strategy = { ...STRATEGY_DEFAULTS, ...(team.strategy || {}), [row.key]: row.value };
  else team.onlineTactics = { ...TACTIC_DEFAULTS, ...(team.onlineTactics || {}), [row.key]: row.value };
};
/** 標準の設定（方針・采配とも既定の値） */
const standard = (team) => {
  team.strategy = { ...STRATEGY_DEFAULTS };
  team.onlineTactics = { ...TACTIC_DEFAULTS };
};

const quiet = (fn) => {
  const log = console.log;
  console.log = () => {};
  try {
    return fn();
  } finally {
    console.log = log;
  }
};

const newLeague = (seed) =>
  quiet(() => createLeague({ seed, members: [{ userId: 'a' }, { userId: 'b' }], now: '2026-10-28T00:00:00Z' }));

/**
 * リーグを進める。手続き（キャンプなど）は標準の案で全員が出し、`stop(league)` が真になるか契約更改の手続きで止まる。
 * `each` は手続きの後ごとに呼ぶ（人の球団の設定を入れ直す）
 */
function run(league, stop, each = () => {}) {
  let now = new Date('2026-10-28T00:00:00Z');
  for (let day = 0; day < 1500; day++) {
    if (league.status === 'waiting' && league.phase) {
      const phase = league.phase;
      if (phase.kind === 'contract') return;
      for (const m of league.members) {
        if (!league.phase || league.phase.id !== phase.id) break;
        quiet(() => submitPhase(league, m.userId, { phaseId: phase.id, plan: defaultPhasePlan(league, m.teamName), ready: true }, now.toISOString()));
      }
      each();
      continue;
    }
    if (stop(league)) return;
    now = new Date(now.getTime() + 4 * 3600000);
    quiet(() => advanceLeagueDay(league, `p:${day}`, now.toISOString()));
  }
}
const gamesPlayed = (league) => league.season.standings.reduce((a, s) => a + s.wins + s.losses + (s.draws || 0), 0);

/** 人の球団の写しを差し替えて1試合（`staffReport.mjs` の `shadowGame` と同じ形） */
function shadowGame(league, me, rival, homeMe, seed, row, turn) {
  const home = homeMe ? me : rival;
  const away = homeMe ? rival : me;
  const saved = { [home]: TEAMS_DATA[home], [away]: TEAMS_DATA[away] };
  TEAMS_DATA[home] = structuredClone(saved[home]);
  TEAMS_DATA[away] = structuredClone(saved[away]);
  try {
    return quiet(() => {
      for (const name of [home, away]) {
        // 先発を回す（写しのローテの番は毎回同じなので、そのままだと全試合が同じ先発になる）
        const rotation = TEAMS_DATA[name].pitchingRotation;
        if (rotation) rotation.currentStarterIndex = turn;
        prepareDailyLineup(TEAMS_DATA[name], name, { label: name });
        applyStaffTactics(league, name, TEAMS_DATA[name]);
      }
      standard(TEAMS_DATA[me]);
      setTo(TEAMS_DATA[me], row);
      const r = withSeededRandom(seed, () => autoSimulateGame(home, away, false, null, null));
      const mine = homeMe ? r.homeScore : r.awayScore;
      const theirs = homeMe ? r.awayScore : r.homeScore;
      return { diff: mine - theirs, win: mine > theirs ? 1 : mine < theirs ? 0 : 0.5 };
    });
  } finally {
    TEAMS_DATA[home] = saved[home];
    TEAMS_DATA[away] = saved[away];
  }
}

const sums = () => ({ n: 0, d: 0, dd: 0, w: 0, ww: 0 });
const add = (s, d, w) => {
  s.n++;
  s.d += d;
  s.dd += d * d;
  s.w += w;
  s.ww += w * w;
};
/** 平均と誤差の幅（標準誤差の2倍） */
const meanMargin = (n, sum, sq) => {
  const mean = sum / n;
  const variance = n > 1 ? Math.max(0, (sq - n * mean * mean) / (n - 1)) : 0;
  return [mean, 2 * Math.sqrt(variance / n)];
};

// ---- 1. 試合の中の判断 ----
const inGame = new Map(IN_GAME.map((row) => [row, sums()]));
const started = Date.now();
for (let s = 0; s < SEEDS; s++) {
  const league = newLeague(1000 + s);
  // 開幕の日（公式戦が始まった所）まで進める。キャンプの前は名簿・ローテがそろっていない
  run(league, (l) => gamesPlayed(l) > 0);
  loadLeagueWorld(league);
  const me = league.members[0].teamName;
  const names = league.season.settings.teamNames;
  const tier = league.teams.find((t) => t.name === me)?.league;
  const rivals = names.filter((n) => n !== me && TEAMS_DATA[n] && (!tier || league.teams.find((t) => t.name === n)?.league === tier));
  const seedOf = (i) => hashSeed(`impact:${s}:${i}`);
  const play = (row) =>
    Array.from({ length: GAMES }, (_, i) => shadowGame(league, me, rivals[i % rivals.length], i % 2 === 0, seedOf(i), row, Math.floor(i / rivals.length)));
  const base = play(null);
  for (const row of IN_GAME) {
    const alt = play(row);
    const one = sums();
    let changed = 0;
    alt.forEach((g, i) => {
      add(one, g.diff - base[i].diff, g.win - base[i].win);
      if (g.diff !== base[i].diff || g.win !== base[i].win) changed++;
    });
    // 種ごとの平均差を1つの標本にする
    const acc = inGame.get(row);
    add(acc, one.d / one.n, one.w / one.n);
    acc.changed = (acc.changed || 0) + changed;
    acc.games = (acc.games || 0) + one.n;
  }
  process.stderr.write(`試合の中の判断: 種 ${s + 1}/${SEEDS}（${((Date.now() - started) / 1000).toFixed(0)}秒）\n`);
}

// ---- 2. シーズンを通す判断 ----
/** 1年（公式戦の終わりまで）回して、人の球団の勝ち数と得失点差 */
function seasonOf(seed, row) {
  const league = newLeague(seed);
  const me = league.members[0].teamName;
  const set = () => {
    const team = league.game.teams[me];
    team.onlineTactics = { ...TACTIC_DEFAULTS, ...(team.onlineTactics || {}) };
    if (row) team.onlineTactics[row.key] = row.value;
  };
  set();
  run(league, () => false, set);
  const st = league.season.standings.find((x) => x.team === me);
  let rs = 0;
  let ra = 0;
  for (const g of league.season.results || []) {
    const r = g.result;
    if (!r || !Number.isFinite(r.homeScore)) continue;
    if (g.home === me) (rs += r.homeScore), (ra += r.awayScore);
    if (g.away === me) (rs += r.awayScore), (ra += r.homeScore);
  }
  const games = st.wins + st.losses + (st.draws || 0);
  return { games, win: (st.wins + 0.5 * (st.draws || 0)) / games, diff: (rs - ra) / games };
}
const seasonRows = new Map();
/** 種ごとの1年の結果（標準・替えた値の順。手分けした実行を後で合わせるため） */
const seasonRuns = [];
if (SEASON > 0) {
  const all = [null, ...SEASON_ROWS];
  for (const row of SEASON_ROWS) seasonRows.set(row, sums());
  for (let s = 0; s < SEASON; s++) {
    const results = all.map((row) => seasonOf(SEASON_FROM + s, row));
    seasonRuns.push({ seed: SEASON_FROM + s, results });
    SEASON_ROWS.forEach((row, i) => add(seasonRows.get(row), results[i + 1].diff - results[0].diff, results[i + 1].win - results[0].win));
    process.stderr.write(`シーズンを通す判断: 種 ${s + 1}/${SEASON}（${((Date.now() - started) / 1000).toFixed(0)}秒）\n`);
  }
}

// ---- まとめ ----
const round = (v, k = 2) => Math.round(v * 10 ** k) / 10 ** k;
const summarize = (row, s, scale) => {
  const [diff, diffMargin] = meanMargin(s.n, s.d, s.dd);
  const [win, winMargin] = meanMargin(s.n, s.w, s.ww);
  return {
    group: row.group,
    key: row.key,
    value: row.value,
    label: row.label,
    base: row.base,
    n: s.games ?? s.n,
    changed: s.changed ?? null,
    diff: round(diff),
    diffMargin: round(diffMargin),
    wins: round(win * scale, 1),
    winsMargin: round(winMargin * scale, 1),
    clear: Math.abs(diff) > diffMargin && diffMargin > 0,
  };
};
const rows = [...inGame].map(([row, s]) => summarize(row, s, PER));
const season = [...seasonRows].map(([row, s]) => summarize(row, s, PER));

const sign = (v, k) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(k)}`;
const verdict = (r) => (r.changed === 0 ? '変わらない' : r.clear ? (r.diff > 0 ? '効く（上がる）' : '効く（下がる）') : 'はっきりしない');
const line = (r, withChanged = true) =>
  `| ${r.group} | ${r.base} → ${r.label} |${withChanged ? ` ${r.changed} / ${r.n} |` : ''} ${sign(r.diff, 2)} ±${r.diffMargin.toFixed(2)} | ${sign(r.wins, 1)} ±${r.winsMargin.toFixed(1)} | ${verdict(r)} |`;
if (SEEDS > 0) {
  console.log(`\n## 試合の中の判断（種 ${SEEDS} × ${GAMES}試合の対）\n`);
  console.log('| 判断 | 標準 → 替えた値 | 結果が変わった試合 | 1試合の得失点差 | 120試合の勝ち数 | 見立て |');
  console.log('|---|---|---|---|---|---|');
  for (const r of rows) console.log(line(r));
}
if (season.length) {
  console.log(`\n## シーズンを通す判断（種 ${SEASON}、1年ずつ）\n`);
  console.log('| 判断 | 標準 → 替えた値 | 1試合の得失点差 | 120試合の勝ち数 | 見立て |');
  console.log('|---|---|---|---|---|');
  for (const r of season) console.log(line(r, false));
}
const result = { seeds: SEEDS, games: GAMES, seasonSeeds: SEASON, seconds: Math.round((Date.now() - started) / 1000), rows, season, seasonRuns };
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(result, null, 2));
console.log('RESULT ' + JSON.stringify(result));
