// オンラインのリーグを何年も試合込みで進め、年ごとのバランスと不整合を出す（計測だけ。合否なし）。
//   node tools/sim-harness/long-run-probe.mjs [年数=10] [種=20261028] [出力JSON]
//   HUMAN_CAMP=push で人の球団がキャンプで集中練習を当て続ける（野手はミートかパワー・投手は制球）
//     ⚠ 既定の人は勇退で空いた指導者の席を呼ばない（この道具は呼ばない）ので、年々弱く出る。集中の効き目だけを
//       見るときは HUMAN_STAFF=delegate-nocamp と組み、HUMAN_STAFF=delegate と比べる（2026-12-19。前は既定のまま比べて
//       「7〜10年目 .44 対 .49」と出ていたが、席を埋めた形では .48 対 .50）
//   HUMAN_TRADE=delegate で人の球団がトレードを監督に任せる
//   HUMAN_STAFF=delegate で人の球団がどの分野も指導者に任せる（トレードも）
//   HUMAN_LEAVE=1 で初期メンバーを選んだ後に人が抜け、その球団を CPU が動かす（同じ球団を「人」として数える対照）
// 人2人（標準案）＋CPU40球団。シーズンの終わり（ストーブリーグ／契約更改が開いた時点）ごとに
// 勝率の散らばり・打撃投手の成績・能力の平均と上位・年齢・名簿・保存の大きさ・不整合を記録する。
// ⚠ 打撃・投球の成績（stats）だけは、レギュラーシーズンの最後の試合の直後に取ったもの（`captureSeasonStats`）。
//    ストーブリーグが開いた時には解雇された選手が名簿から抜けていて、その人の成績が数えられないため。
// console.error / console.warn と例外も数える。
import { quiet } from './lib/quiet.mjs';
import './lib/bootstrap.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createLeague, advanceLeagueDay } from '../../server/leagueEngine.mjs';
import { resolveSettledPhase } from '../../server/engine/phases.mjs';
import { loadLeagueWorld } from '../../server/engine/shared.mjs';
import { captureWorld } from '../../server/worldSnapshot.mjs';
import { submitDefaults } from './lib/leagueDays.mjs';
import { touchPresence } from '../../server/social.mjs';
import { splitBundle } from '../../server/storage/snapshotParts.mjs';
import { projectLeague } from '../../server/projection.mjs';
import { squadStrength } from '../../src/online/tradeSearch.js';
import { getBatterType } from '../../src/game/batterType.js';
import { SEASON_PHASES } from '../../src/season/seasonManager.js';
import { STAFF_AREA_KEYS } from '../../src/online/coaches.js';
import { stealSuccessRate } from '../../src/game/stealing.js';

const YEARS = Number(process.argv[2] || 10);
const SEED = Number(process.argv[3] || 20261028);
const OUT = process.argv[4] || null;
// ⚠ 年数が数でないと終わらずに打ち切り（120分）まで回っていた（手で回すときの入力。監査27）
if (!Number.isInteger(YEARS) || YEARS < 1 || YEARS > 40) {
  console.error(`年数が不正です: ${process.argv[2]}（1〜40）`);
  process.exit(2);
}
const issues = new Map(); // 文 → 回数
// ⚠ 例外は終了コードにも出す（監査27）。0 のままだと種が「通った」扱いになり、週1の後片付けが sim/ のブランチを消していた
const note = (kind, msg) => {
  const k = `${kind}: ${String(msg).slice(0, 300)}`;
  issues.set(k, (issues.get(k) || 0) + 1);
  if (kind === 'exception') process.exitCode = 1;
};
const origLog = console.log;
console.error = (...a) => note('console.error', a.map(String).join(' '));
console.warn = (...a) => note('console.warn', a.map(String).join(' '));
const out = (...a) => origLog(...a);

// LOAD=<DUMP で書き出した JSON> で、その状態から続きを回す（年数は読んだ年の次の年から数える。直しの前後を、伸びきった後の世界で
// 1年だけ比べるときに使う。DUMP は最後の年の終わり＝ストーブリーグが開いた時の状態）
let now = new Date('2026-10-28T00:00:00Z');
const league = process.env.LOAD
  ? JSON.parse(readFileSync(process.env.LOAD, 'utf8'))
  : quiet(() => createLeague({ seed: SEED, members: [{ userId: 'a' }, { userId: 'b' }], now: now.toISOString() }));
if (process.env.LOAD && league.phase?.deadline) now = new Date(Date.parse(league.phase.deadline) - 86400000);
// ⚠ LOAD のときは読んだ年（その年の終わり＝ストーブリーグ）を数えず、次の年から数える（下で snappedYears に入れる）
const startYear = league.season.year + (process.env.LOAD ? 1 : 0);
// HUMAN_TRADE=delegate で人の球団がトレードを監督に任せる（CPU同士の交換に加わる）
// HUMAN_STAFF=delegate で人の球団がどの分野も指導者に任せる（任せた人・おるすばんの人の球団が CPU 球団と同じように
// 回るかを見る形）。⚠ 既定（「意見を聞く」）の人は、勇退で空いた席に自分で指導者を呼ぶ前提（この道具は呼ばない）
// HUMAN_STAFF=delegate-nocamp はキャンプだけ「自分で」（ほかは任せる）。HUMAN_CAMP=push と組んで、キャンプの集中ばかりの
// 効き目だけを「全部任せる」と比べる（既定の人は勇退で空いた席を呼ばないので、席の空きの差が混ざる）
if (process.env.HUMAN_STAFF === 'delegate' || process.env.HUMAN_STAFF === 'delegate-nocamp') for (const m of league.members) m.staffModes = Object.fromEntries(STAFF_AREA_KEYS.map((k) => [k, k === 'camp' && process.env.HUMAN_STAFF === 'delegate-nocamp' ? 'self' : 'delegate']));
else if (process.env.HUMAN_TRADE === 'delegate') for (const m of league.members) m.staffModes = { ...(m.staffModes || {}), trade: 'delegate' };
// HUMAN_LEAVE=1: 初期メンバーを選んだ後（最初のキャンプ）で人が抜け、その球団は CPU が動かす（同じ球団名を「人」として
// 数える）。人の球団だけに通る処理が原因か、球団の生まれ（初期セット）が原因かを分ける対照（2026-12-16 の調べでは、
// 任せた人の球団の15〜20年目の勝率 .42 に対して、同じ球団を CPU が動かすと .50 だった）
let leftHumans = null;
const humans = () => leftHumans || new Set(league.members.map((m) => m.teamName));
// 人が居ないとき（HUMAN_LEAVE）の手続き: 締め切りを今にして閉じる
function resolveNoMembers(at) {
  loadLeagueWorld(league);
  league.phase.deadline = at;
  resolveSettledPhase(league, at);
  league.game = captureWorld();
}
const names = () => league.season.settings.teamNames;
const sum = (a) => a.reduce((x, y) => x + y, 0);
const avg = (a) => (a.length ? sum(a) / a.length : NaN);
const sd = (a) => { const m = avg(a); return Math.sqrt(avg(a.map((x) => (x - m) ** 2))); };
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const r3 = (x) => Math.round(x * 1000) / 1000;
const r1 = (x) => Math.round(x * 10) / 10;
const isP = (p) => p.position === 'pitcher';

function scanNumbers(obj, path, found) {
  if (obj == null) return;
  if (typeof obj === 'number') { if (!Number.isFinite(obj)) found.push(path); return; }
  if (typeof obj !== 'object') return;
  if (found.length > 20) return;
  for (const [k, v] of Object.entries(obj)) scanNumbers(v, `${path}.${k}`, found);
}

function invariants(label, { roster = true } = {}) {
  const teams = league.game.teams;
  const seen = new Map();
  for (const name of names()) {
    const t = teams[name];
    if (!t) { note('invariant', `${label} 球団が無い ${name}`); continue; }
    const ps = t.players || [];
    if (ps.length > 28) note('invariant', `${label} 28人超 ${name} ${ps.length}`);
    // ⚠ シーズンの終わり（契約更改が開いた時点）は、その年のプロ指名（10月）で抜けた後で、トライアウトの補充
    //    （26〜27人まで）の前。指名で抜けた人数は足して見る（2026-12-10 毎晩チェック: 種33で1球団から19歳が
    //    4人指名されて19人と出たが、トライアウトで27人に戻っていた）。年度更新の後は足さずにそのまま見る
    const drafted = label.endsWith('終わり')
      ? (league.chronicle?.proDrafted || []).filter((r) => r.year === league.season.year && r.team === name).length
      : 0;
    //    （指名で抜けても15人を切るのは別の不具合として出す）
    if (roster && (ps.length + drafted < 20 || ps.length < 15)) note('invariant', `${label} 20人未満 ${name} ${ps.length}${drafted ? `（プロ指名 ${drafted}人）` : ''}`);
    const pitchers = ps.filter(isP).length;
    if (roster && pitchers < 8) note('invariant', `${label} 投手8人未満 ${name} ${pitchers}`);
    // ⚠ シーズンの終わりは、ただ1人の捕手がプロ指名で抜けた後のことがある（2026-12-12 種88: 1年目に
    //    福山の捕手1人が指名）。年度更新の後に捕手を足す（fillMissingCatchers）ので、そのときは数えない
    const draftedCatcher = label.endsWith('終わり')
      && (league.chronicle?.proDrafted || []).some((r) => r.year === league.season.year && r.team === name && r.position === 'catcher');
    if (roster && !ps.some((p) => p.position === 'catcher') && !draftedCatcher) note('invariant', `${label} 捕手なし ${name}`);
    for (const p of ps) {
      const key = p.onlinePlayerId || p.id;
      if (seen.has(p.id)) note('invariant', `${label} 同じ選手idが2球団 ${p.name} ${seen.get(p.id)}/${name}`);
      seen.set(p.id, name);
      const bad = [];
      scanNumbers({ batting: p.batting, physical: p.physical, pitching: p.pitching, fielding: p.fielding, seasonStats: p.seasonStats, careerStats: p.careerStats, age: p.age, fatigue: p.fatigue }, p.name, bad);
      if (bad.length) note('invariant', `${label} 数でない値 ${bad.slice(0, 3).join(',')}`);
      for (const k of ['meet', 'power', 'eye', 'steal', 'bunt']) { const v = p.batting?.[k]; if (v != null && (v < 1 || v > 100)) note('invariant', `${label} 範囲外 batting.${k}=${v}`); }
      for (const k of ['speed', 'arm', 'bodyStamina', 'recovery', 'muscle', 'dexterity']) { const v = p.physical?.[k]; if (v != null && (v < 1 || v > 100)) note('invariant', `${label} 範囲外 physical.${k}=${v}`); }
      if (p.fielding?.defense != null && (p.fielding.defense < 1 || p.fielding.defense > 100)) note('invariant', `${label} 範囲外 defense=${p.fielding.defense}`);
      for (const k of ['control', 'spinRate']) { const v = p.pitching?.[k]; if (isP(p) && v != null && (v < 1 || v > 100)) note('invariant', `${label} 範囲外 pitching.${k}=${v}`); }
      if (isP(p) && p.pitching?.stamina != null && (p.pitching.stamina < 1 || p.pitching.stamina > 200)) note('invariant', `${label} 範囲外 stamina=${p.pitching.stamina}`);
      if (isP(p) && p.pitching?.velocity != null && (p.pitching.velocity < 100 || p.pitching.velocity > 170)) note('invariant', `${label} 範囲外 velocity=${p.pitching.velocity}`);
      if (p.age < 15 || p.age > 45) note('invariant', `${label} 年齢 ${p.age}`);
      if (p.fatigue != null && (p.fatigue < 0 || p.fatigue > 200)) note('invariant', `${label} 疲労 ${p.fatigue} ${name}${humans().has(name) ? '(人)' : ''} ${p.name} ${p.position} 先発${p.isStarter ? '○' : '×'} 試合${p.seasonStats?.batting?.games ?? '-'}/${p.seasonStats?.pitching?.games ?? '-'}`);
      for (const side of ['batting', 'pitching']) for (const [k, v] of Object.entries(p.seasonStats?.[side] || {})) if (typeof v !== 'number') note('invariant', `${label} 成績が数でない ${side}.${k}=${JSON.stringify(v)?.slice(0, 40)}`);
      const b = p.seasonStats?.batting; if (b && b.hits > b.atBats) note('invariant', `${label} 安打>打数 ${p.name}`);
      if (b && b.homeruns > b.hits) note('invariant', `${label} 本塁打>安打 ${p.name}`);
      const pp = p.seasonStats?.pitching; if (pp && pp.earnedRuns > pp.runsAllowed) note('invariant', `${label} 自責>失点 ${p.name}`);
      if (!key) note('invariant', `${label} onlinePlayerId なし ${p.name}`);
    }
  }
}

function sizes() {
  const { core, parts } = splitBundle({ league, sessions: {} });
  const gz = (v) => Math.round(gzipSync(JSON.stringify(v ?? null)).length / 1024);
  const kb = (v) => Math.round(Buffer.byteLength(JSON.stringify(v ?? null)) / 1024);
  const o = { coreKB: kb(core), coreGz: gz(core) };
  for (const [k, v] of Object.entries(parts)) { o[`${k}KB`] = kb(v); o[`${k}Gz`] = gz(v); }
  try { const view = quiet(() => projectLeague({ league, sessions: {} }, 'a', null, null)); o.viewKB = kb(view); o.viewGz = gz(view); } catch (e) { note('exception', `projectLeague ${e.message}`); }
  return o;
}

function seasonSnapshot() {
  const hs = humans();
  const teams = league.game.teams;
  const byLeague = {};
  for (const def of league.teams) (byLeague[def.league] ||= []).push(def.name);
  const st = new Map(league.season.standings.map((s) => [s.team, s]));
  const leagues = {};
  for (const [lg, ns] of Object.entries(byLeague)) {
    const rows = ns.map((n) => st.get(n)).filter(Boolean);
    const wr = rows.map((s) => s.wins / Math.max(1, s.wins + s.losses));
    const top = rows.slice().sort((a, b) => b.wins / (b.wins + b.losses) - a.wins / (a.wins + a.losses))[0];
    leagues[lg] = { teams: rows.length, games: avg(rows.map((s) => s.wins + s.losses + (s.draws || 0))), wrSd: r3(sd(wr)), wrMax: r3(Math.max(...wr)), wrMin: r3(Math.min(...wr)), first: top?.team, humans: rows.filter((s) => hs.has(s.team)).map((s) => ({ team: s.team, w: s.wins, l: s.losses, d: s.draws || 0 })) };
    const g = rows.map((s) => s.wins + s.losses + (s.draws || 0));
    if (Math.max(...g) - Math.min(...g) > 2) note('invariant', `y${league.season.year} 部${lg} 試合数がそろわない ${Math.min(...g)}〜${Math.max(...g)}`);
  }
  const stats = seasonStatsByYear.get(league.season.year) || seasonStats();
  // 能力（42球団）
  const all = names().flatMap((n) => (teams[n]?.players || []).map((p) => ({ p, n })));
  const bats = all.filter(({ p }) => !isP(p)).map(({ p }) => p), pits = all.filter(({ p }) => isP(p)).map(({ p }) => p);
  const ab_ = (arr, f) => { const v = arr.map(f).filter((x) => x != null); return { avg: r1(avg(v)), p90: pct(v, 0.9), max: Math.max(...v), n90: v.filter((x) => x >= 90).length }; };
  const abilities = {
    meet: ab_(bats, (p) => p.batting?.meet), power: ab_(bats, (p) => p.batting?.power), eye: ab_(bats, (p) => p.batting?.eye),
    speed: ab_(bats, (p) => p.physical?.speed), defense: ab_(bats, (p) => p.fielding?.defense), arm: ab_(bats, (p) => p.physical?.arm),
    velocity: ab_(pits, (p) => p.pitching?.velocity), control: ab_(pits, (p) => p.pitching?.control), stamina: ab_(pits, (p) => p.pitching?.stamina),
    spin: ab_(pits, (p) => p.pitching?.spinRate),
    // 変化球の出来（直球 straight を除く持ち球の level の平均。投手ごとに平均してから並べる）
    breaking: ab_(pits, (p) => { const v = (p.pitching?.arsenal || []).filter((b) => b?.type && b.type !== 'straight').map((b) => b.level ?? 50); return v.length ? avg(v) : null; }),
  };
  // 打者の型（A〜D）の割合と、重い球を持つ投手の割合（生まれつきの個性。年をまたいで偏らないかを見る）
  const typeCount = { A: 0, B: 0, C: 0, D: 0 };
  for (const p of bats) typeCount[getBatterType(p)] = (typeCount[getBatterType(p)] || 0) + 1;
  const traits = { ...Object.fromEntries(Object.entries(typeCount).map(([k, v]) => [`type${k}`, r3(v / Math.max(1, bats.length))])),
    heavyBall: r3(pits.filter((p) => p.pitching?.heavyBall).length / Math.max(1, pits.length)) };
  // 部ごとの戦力（squadStrength）
  const strength = {};
  for (const [lg, ns] of Object.entries(byLeague)) { const v = ns.map((n) => squadStrength(teams[n]?.players || [])); strength[lg] = { avg: r1(avg(v)), min: r1(Math.min(...v)), max: r1(Math.max(...v)) }; }
  const humanStrength = [...hs].map((n) => ({ team: n, lg: league.teams.find((t) => t.name === n)?.league, s: r1(squadStrength(teams[n]?.players || [])) }));
  // 指導者の空席（人の球団の合計と、CPU 球団の合計）。任せた席が空いたままだと、その分野は誰も決めない
  const emptySeats = (ns) => sum(ns.map((n) => ['manager', 'pitching', 'batting'].filter((r) => !league.coaches?.teams?.[n]?.[r]).length));
  const staffEmpty = { humans: emptySeats([...hs]), cpu: emptySeats(names().filter((n) => !hs.has(n))) };
  // 対人リーグの外（社会人・独立・クラブなど世界の残り）。トライアウトの候補はここから来るので、インフレの元を見る
  const inLeague = new Set(names());
  const outside = Object.entries(teams).filter(([n]) => !inLeague.has(n)).flatMap(([, t]) => t?.players || []);
  const oBats = outside.filter((p) => !isP(p)), oPits = outside.filter(isP);
  const world = {
    players: outside.length, young: outside.filter((p) => p.age <= 22).length, ageAvg: r1(avg(outside.map((p) => p.age))),
    meet: r1(avg(oBats.map((p) => p.batting?.meet).filter((x) => x != null))), power: r1(avg(oBats.map((p) => p.batting?.power).filter((x) => x != null))),
    eye: r1(avg(oBats.map((p) => p.batting?.eye).filter((x) => x != null))), control: r1(avg(oPits.map((p) => p.pitching?.control).filter((x) => x != null))),
    velocity: r1(avg(oPits.map((p) => p.pitching?.velocity).filter((x) => x != null))),
  };
  // 成長の確かめ: スタメン野手のうちミートかパワーが70以上の割合・スタメンのミートとパワーの平均・投手の制球の平均・BB/9（人の球団とリーグ全体）
  // ⚠ 契約更改の時点では isStarter が落ちているので、球団ごとに打席の多い野手9人をスタメンと見る
  const regulars = (ps) => ps.filter((p) => !isP(p)).map((p) => ({ p, pa: (p.seasonStats?.batting?.atBats || 0) + (p.seasonStats?.batting?.walks || 0) }))
    .sort((a, b) => b.pa - a.pa).slice(0, 9).filter((x) => x.pa > 0).map((x) => x.p);
  const growthOf = (ns) => {
    const ps = ns.flatMap((n) => teams[n]?.players || []);
    const st = ns.flatMap((n) => regulars(teams[n]?.players || [])), pit = ps.filter(isP);
    const w = sum(pit.map((p) => p.seasonStats?.pitching?.walks || 0)), outs = sum(pit.map((p) => p.seasonStats?.pitching?.inningsPitched || 0));
    return { starters: st.length, share70: r3(st.filter((p) => (p.batting?.meet ?? 0) >= 70 || (p.batting?.power ?? 0) >= 70).length / Math.max(1, st.length)),
      meet: r1(avg(st.map((p) => p.batting?.meet ?? 0))), power: r1(avg(st.map((p) => p.batting?.power ?? 0))),
      control: r1(avg(pit.map((p) => p.pitching?.control).filter((x) => x != null))), bb9: r1(w * 27 / Math.max(1, outs)) };
  };
  const growth = { league: growthOf(names()), humans: growthOf(names().filter((n) => hs.has(n))) };
  // 盗塁まわり（2026-12-19 盗塁が年々減る調べ）: スタメン野手の走力・盗塁、正捕手（打席の多い捕手）の肩、
  // 投手の制球（投球回の重み）と、その平均どうしの盗塁の成功の見込み（`stealSuccessRate`。二塁・右投手）
  const stealOf = (ns) => {
    const regs = ns.flatMap((n) => regulars(teams[n]?.players || []));
    const paOf = (p) => (p.seasonStats?.batting?.atBats || 0) + (p.seasonStats?.batting?.walks || 0);
    const cats = ns.map((n) => (teams[n]?.players || []).filter((p) => p.position === 'catcher').sort((a, b) => paOf(b) - paOf(a))[0]).filter(Boolean);
    const pit = ns.flatMap((n) => teams[n]?.players || []).filter(isP);
    const ipSum = sum(pit.map((p) => p.seasonStats?.pitching?.inningsPitched || 0));
    const control = ipSum ? sum(pit.map((p) => (p.pitching?.control ?? 50) * (p.seasonStats?.pitching?.inningsPitched || 0))) / ipSum : NaN;
    const catcherArm = avg(cats.map((p) => p.physical?.arm ?? 50));
    const succ = regs.map((p) => stealSuccessRate({ runnerSpeed: p.physical?.speed ?? 55, runnerSteal: p.batting?.steal ?? 50, catcherArm, pitcherControl: control }));
    return { speed: r1(avg(regs.map((p) => p.physical?.speed ?? 0))), steal: r1(avg(regs.map((p) => p.batting?.steal ?? 0))),
      catcherArm: r1(catcherArm), control: r1(control), success: r3(avg(succ)), over65: r3(succ.filter((x) => x >= 0.65).length / Math.max(1, succ.length)) };
  };
  const steal = stealOf(names());
  // 人の球団と CPU 球団の能力の平均（野手・投手）。キャンプの集中ばかりの人の球団がどこで後れるかを見る
  const profileOf = (ns) => {
    const ps = ns.flatMap((n) => teams[n]?.players || []);
    const b = ps.filter((p) => !isP(p)), q = ps.filter(isP);
    const m = (arr, f) => r1(avg(arr.map(f).filter((x) => x != null)));
    return { meet: m(b, (p) => p.batting?.meet), power: m(b, (p) => p.batting?.power), eye: m(b, (p) => p.batting?.eye), speed: m(b, (p) => p.physical?.speed),
      defense: m(b, (p) => p.fielding?.defense), arm: m(b, (p) => p.physical?.arm), steal: m(b, (p) => p.batting?.steal),
      velocity: m(q, (p) => p.pitching?.velocity), control: m(q, (p) => p.pitching?.control), stamina: m(q, (p) => p.pitching?.stamina), pArm: m(q, (p) => p.physical?.arm),
      breaking: m(q, (p) => { const v = (p.pitching?.arsenal || []).filter((x) => x?.type && x.type !== 'straight').map((x) => x.level ?? 50); return v.length ? avg(v) : null; }),
      age: m(ps, (p) => p.age), strength: r1(avg(ns.map((n) => squadStrength(teams[n]?.players || [])))) };
  };
  const profile = { humans: profileOf(names().filter((n) => hs.has(n))), cpu: profileOf(names().filter((n) => !hs.has(n))) };
  const ages = all.map(({ p }) => p.age);
  const ageBins = {}; for (const a of ages) { const b = a <= 22 ? '〜22' : a <= 26 ? '23-26' : a <= 30 ? '27-30' : a <= 34 ? '31-34' : '35〜'; ageBins[b] = (ageBins[b] || 0) + 1; }
  const roster = names().map((n) => teams[n]?.players?.length || 0);
  // CPU球団の監督の時間軸（育成・中間・勝負の数）と、球団ごとの勝率（年をまたいだ順位の入れ替わりを見る）
  const horizons = {};
  for (const [team, seats] of Object.entries(league.coaches?.teams || {})) {
    if (hs.has(team)) continue;
    const h = league.coaches.people?.[seats.manager]?.vision?.horizon || 'none';
    horizons[h] = (horizons[h] || 0) + 1;
  }
  const winRates = Object.fromEntries(league.season.standings.map((x) => [x.team, r3(x.wins / Math.max(1, x.wins + x.losses))]));
  return { year: league.season.year, leagues, stats, abilities, traits, growth, steal, profile, horizons, winRates, world, strength, humanStrength, staffEmpty, age: { avg: r1(avg(ages)), max: Math.max(...ages), bins: ageBins }, roster: { min: Math.min(...roster), max: Math.max(...roster), avg: r1(avg(roster)) }, players: all.length };
}

// 打撃・投球の成績（42球団の全選手の今季成績の合計）。
// ⚠ **レギュラーシーズンの最後の試合の直後に取る**（`captureSeasonStats`）。ストーブリーグが開いた時（年の終わりの記録）には
//    CPU 球団の解雇が済んでいて、解雇された選手の成績が名簿ごと消えている（2026-12-15 の毎晩チェック: 1年目は投球回・自責点の
//    約1割が抜け、得点/試合 2.37 が防御率 2.54 より小さく出た）。打率などの割合も、抜けた選手のぶん偏る
// ⚠ 得点/試合は日程の試合の点数から数える（前は自責点÷0.9 の見積もりで、自責でない失点の割合が変わるとずれた）
function seasonStats() {
  const teams = league.game.teams;
  const st = new Map(league.season.standings.map((s) => [s.team, s]));
  let ab = 0, h = 0, d2 = 0, d3 = 0, hr = 0, bb = 0, so = 0, hbp = 0, sb = 0, cs = 0, sf = 0;
  let ip = 0, er = 0, pk = 0, pbb = 0;
  const qualBat = [], qualPit = [];
  const playedGames = avg(names().map((n) => { const s = st.get(n); return s ? s.wins + s.losses + (s.draws || 0) : 0; }));
  for (const n of names()) for (const p of teams[n]?.players || []) {
    const b = p.seasonStats?.batting; const q = p.seasonStats?.pitching;
    if (b) { ab += b.atBats || 0; h += b.hits || 0; d2 += b.doubles || 0; d3 += b.triples || 0; hr += b.homeruns || 0; bb += b.walks || 0; so += b.strikeouts || 0; hbp += b.hitByPitch || 0; sb += b.stolenBases || 0; cs += b.caughtStealing || 0; sf += b.sacrificeFlies || 0;
      const pa = b.atBats + b.walks + (b.hitByPitch || 0);
      if (pa >= 3.1 * playedGames) qualBat.push({ name: p.name, team: n, avg: b.hits / b.atBats, hr: b.homeruns, age: p.age }); }
    if (q) { ip += q.inningsPitched || 0; er += q.earnedRuns || 0; pk += q.strikeouts || 0; pbb += q.walks || 0;
      if ((q.inningsPitched || 0) / 3 >= playedGames) qualPit.push({ name: p.name, team: n, era: (q.earnedRuns * 27) / q.inningsPitched, w: q.wins }); }
  }
  const inn = ip / 3; // ⚠ inningsPitched はアウト数
  const totalGames = sum(names().map((n) => { const s = st.get(n); return s ? s.wins + s.losses + (s.draws || 0) : 0; })) / 2;
  // 得点はレギュラーシーズンの試合の点数（自責でない点も入る。防御率より少し大きいのがふつう）
  const played = (league.season.schedule || []).filter((g) => g.phase === SEASON_PHASES.REGULAR_SEASON && g.result);
  const runs = sum(played.map((g) => (Number(g.result.homeScore) || 0) + (Number(g.result.awayScore) || 0)));
  const stats = {
    avg: r3(h / ab), obp: r3((h + bb + hbp) / (ab + bb + hbp + sf)), slg: r3((h + d2 + 2 * d3 + 3 * hr) / ab),
    hrPerGame: r3(hr / totalGames / 2), runsPerTeamGame: r3(runs / Math.max(1, played.length) / 2), era: r1(er * 9 / inn * 100) / 100,
    k9: r1(pk * 9 / inn), bb9: r1(pbb * 9 / inn),
    // 打席に対する三振・四球の割合（週1の見張り long-run-report.mjs が読む。打席＝打数＋四球＋死球＋犠飛）
    kPct: r3(so / Math.max(1, ab + bb + hbp + sf)), bbPct: r3(bb / Math.max(1, ab + bb + hbp + sf)), sbPerGame: r3(sb / totalGames / 2), sbRate: r3(sb / Math.max(1, sb + cs)),
    topAvg: qualBat.sort((a, b) => b.avg - a.avg).slice(0, 3).map((x) => `${x.name}(${x.team.slice(0, 2)},${x.age}) ${x.avg.toFixed(3)}`),
    topHr: qualBat.slice().sort((a, b) => b.hr - a.hr).slice(0, 3).map((x) => `${x.name} ${x.hr}`),
    bestEra: qualPit.sort((a, b) => a.era - b.era).slice(0, 3).map((x) => `${x.name} ${x.era.toFixed(2)}`),
    qualifiedBatters: qualBat.length, qualifiedPitchers: qualPit.length,
  };
  return stats;
}

// 名簿の人数（42球団）。年の終わりの記録（snap.roster）は解雇の後・トライアウトの補充の前なので少なく出る。
// 補充の後の人数は年度更新の後（offseasons[].roster）で見る
function rosterNow() {
  const r = names().map((n) => league.game.teams[n]?.players?.length || 0);
  return { min: Math.min(...r), max: Math.max(...r), avg: r1(avg(r)) };
}

// レギュラーシーズンの最後の試合が済んだ年の成績（年 → stats）。年の終わりの記録（takeSnapshot）はこちらを使う
const seasonStatsByYear = new Map();
function captureSeasonStats() {
  const year = league.season.year;
  if (seasonStatsByYear.has(year)) return;
  const regular = (league.season.schedule || []).filter((g) => g.phase === SEASON_PHASES.REGULAR_SEASON);
  if (!regular.length || regular.some((g) => !g.result)) return;
  seasonStatsByYear.set(year, seasonStats());
}

function teamDiag(n) {
  const t = league.game.teams[n]; const ps = t?.players || [];
  const s = league.season.standings.find((x) => x.team === n) || {};
  const rot = t?.pitchingRotation || {};
  const starters = ps.filter((p) => p.isStarter);
  const bat = (p) => p.seasonStats?.batting || {};
  return { team: n, human: humans().has(n), w: s.wins, l: s.losses, players: ps.length, pitchers: ps.filter(isP).length, catchers: ps.filter((p) => p.position === 'catcher').length,
    starters: starters.length, pitcherStarters: starters.filter(isP).length, rotation: (rot.starters || []).length, rotationMissing: (rot.starters || []).filter((id) => !ps.some((p) => p.id === id)).length,
    closer: rot.closer ? ps.some((p) => p.id === rot.closer) : null, avgFatigue: r1(avg(ps.map((p) => p.fatigue || 0))), maxFatigue: Math.max(0, ...ps.map((p) => p.fatigue || 0)),
    strength: r1(squadStrength(ps)), runs: sum(ps.map((p) => (bat(p).hits || 0))), teamAvg: r3(sum(ps.map((p) => bat(p).hits || 0)) / Math.max(1, sum(ps.map((p) => bat(p).atBats || 0)))),
    era: r1(sum(ps.map((p) => p.seasonStats?.pitching?.earnedRuns || 0)) * 27 / Math.max(1, sum(ps.map((p) => p.seasonStats?.pitching?.inningsPitched || 0))) * 100) / 100,
    topPA: ps.filter((p) => !isP(p)).map((p) => ({ n: p.name, pa: (bat(p).atBats || 0) + (bat(p).walks || 0), pos: p.position, meet: p.batting?.meet, power: p.batting?.power })).sort((a, b) => b.pa - a.pa).slice(0, 9).map((x) => `${x.pos}${x.meet}/${x.power}:${x.pa}`).join(' '),
    topIP: ps.filter(isP).map((p) => ({ ip: Math.round((p.seasonStats?.pitching?.inningsPitched || 0) / 3), v: p.pitching?.velocity, c: p.pitching?.control, st: p.pitching?.stamina })).sort((a, b) => b.ip - a.ip).slice(0, 6).map((x) => `${x.v}/${x.c}/${x.st}:${x.ip}`).join(' ') };
}

const years = [];
const offseasons = [];
// 若手の追跡: 1年目の終わりに対人リーグにいた22歳以下を id で覚え、毎年どこにいて能力がどうなったかを見る
let cohort = null;
function cohortSnapshot() {
  const inLeague = new Set(names());
  const where = new Map();
  for (const [n, t] of Object.entries(league.game.teams)) for (const p of t?.players || []) where.set(p.id, { p, n, lg: inLeague.has(n) });
  if (!cohort) cohort = names().flatMap((n) => (league.game.teams[n]?.players || []).filter((p) => p.age <= 22).map((p) => ({ id: p.id, pit: isP(p) })));
  const rows = cohort.map((c) => ({ c, w: where.get(c.id) }));
  const found = rows.filter((r) => r.w);
  const b = found.filter((r) => !r.c.pit).map((r) => r.w.p), q = found.filter((r) => r.c.pit).map((r) => r.w.p);
  const m = (arr, f) => r1(avg(arr.map(f).filter((x) => x != null)));
  return { n: cohort.length, inLeague: found.filter((r) => r.w.lg).length, outside: found.filter((r) => !r.w.lg).length, gone: rows.length - found.length,
    meet: m(b, (p) => p.batting?.meet), power: m(b, (p) => p.batting?.power), eye: m(b, (p) => p.batting?.eye), defense: m(b, (p) => p.fielding?.defense),
    control: m(q, (p) => p.pitching?.control), velocity: m(q, (p) => p.pitching?.velocity), stamina: m(q, (p) => p.pitching?.stamina),
    top: [...b].map((p) => (p.batting?.meet || 0) + (p.batting?.power || 0)).sort((x, y) => y - x).slice(0, 5) };
}
// 手続きごとの能力の平均（42球団）。どの手続きで能力が動くか（キャンプ・年度更新・トライアウト…）を分けて見る
const phaseLog = [];
function abilityMeans() {
  const ps = names().flatMap((n) => league.game.teams[n]?.players || []);
  const b = ps.filter((p) => !isP(p)), q = ps.filter(isP);
  const m = (arr, f) => r1(avg(arr.map(f).filter((x) => x != null)));
  return { meet: m(b, (p) => p.batting?.meet), power: m(b, (p) => p.batting?.power), eye: m(b, (p) => p.batting?.eye),
    control: m(q, (p) => p.pitching?.control), velocity: m(q, (p) => p.pitching?.velocity), young: ps.filter((p) => p.age <= 22).length, age: r1(avg(ps.map((p) => p.age))) };
}
// その年の終わりの記録を取る。手続きが開いた時（トライアウトの補充の前）に取る。
// ⚠ 2026-12-13（#196）から契約更改とトライアウトは1つの手続き（ストーブリーグ、11/9 に開く。`phase.stove`）で、
//    **開いた時点で CPU 球団（と解雇を任せた人）の契約更改（解雇）が済んでいる**。前の形（契約更改だけの手続き、
//    kind が contract。解雇は締め切りの時）より、解雇された選手の分だけ名簿が少ない。解雇の前には取れない
//    （試合の無い日は1回の進行で最大60日まとめて進む＝ドラフトから 11/9 までが1回で過ぎる。`IDLE_DAYS_PER_TICK`）。
//    なので、ストーブリーグの年の終わりは名簿の人数（20人未満・投手8人未満・捕手なし）を見ない（年度更新の後に見る）
const snappedYears = new Set();
// LOAD で読んだ年の終わりはもう記録済み（解雇の後なので成績も偏る）。もう一度取らない
if (process.env.LOAD) snappedYears.add(league.season.year);
function takeSnapshot() {
  if (snappedYears.has(league.season.year)) return;
  snappedYears.add(league.season.year);
  invariants(`y${league.season.year} 終わり`, { roster: !league.phase?.stove });
  const snap = seasonSnapshot();
  snap.size = sizes();
  snap.cohort = cohortSnapshot();
  snap.history = { champion: null };
  snap.seconds = Math.round((Date.now() - tYear) / 1000);
  const worst = Object.values(snap.leagues).map((l) => league.season.standings.filter((x) => league.teams.find((t) => t.name === x.team)?.league === Object.keys(snap.leagues).find((k) => snap.leagues[k] === l)).sort((a, b) => a.wins / (a.wins + a.losses) - b.wins / (b.wins + b.losses))[0]?.team);
  snap.teams = [...new Set([...humans(), ...worst.filter(Boolean)])].map(teamDiag);
  out(JSON.stringify(snap.teams));
  if (process.env.DUMP && league.season.year >= startYear + YEARS - 1) writeFileSync(process.env.DUMP, JSON.stringify(league));
  tYear = Date.now();
  years.push(snap);
  out(`\n=== ${snap.year}年 終わり（${snap.seconds}秒） ===`);
  out(JSON.stringify({ leagues: snap.leagues, stats: snap.stats }, null, 0));
  out(JSON.stringify({ growth: snap.growth, steal: snap.steal, profile: snap.profile, horizons: snap.horizons }));
  out(JSON.stringify({ abilities: snap.abilities, world: snap.world, strength: snap.strength, humanStrength: snap.humanStrength, age: snap.age, roster: snap.roster, players: snap.players }));
  out(JSON.stringify(snap.size));
  if (OUT) writeFileSync(OUT, JSON.stringify({ seed: SEED, years, offseasons, phaseLog, gapLog, issues: Object.fromEntries(issues) }, null, 1));
}

// 戦力（squadStrength）の動きを区切りごとに分ける: 手続き（キャンプ・ストーブリーグ…）と、試合の月ごと。
// 人の球団の平均の動きと CPU 球団の平均の動きを年ごと・区切りごとに足す（どこで差が開くかを見る）
const gapLog = {}; // 年 → 区切り → { h, c, n }
let prevStrength = null;
const strengthNow = () => Object.fromEntries(names().map((n) => [n, squadStrength(league.game.teams[n]?.players || [])]));
function gapStep(label, year) {
  const cur = strengthNow();
  if (prevStrength) {
    const hs = humans();
    const d = (ns) => avg(ns.map((n) => cur[n] - prevStrength[n]));
    const row = ((gapLog[year] ||= {})[label] ||= { h: 0, c: 0, n: 0 });
    row.h = r1(row.h + d(names().filter((n) => hs.has(n)))); row.c = r1(row.c + d(names().filter((n) => !hs.has(n)))); row.n++;
  }
  prevStrength = cur;
}
let days = 0, lastPhase = null;
const t0 = Date.now();
let tYear = Date.now();
while (days < 20000) {
  if (league.status === 'waiting' && league.phase) {
    const phase = league.phase;
    if (process.env.HUMAN_LEAVE && !leftHumans && phase.kind === 'camp') {
      leftHumans = new Set(league.members.map((m) => m.teamName));
      league.members = [];
    }
    if ((phase.kind === 'contract' || phase.stove) && lastPhase !== phase.id) takeSnapshot();
    if (lastPhase !== phase.id) phaseLog.push({ year: league.season.year, at: `${phase.kind}:open`, ...abilityMeans() });
    lastPhase = phase.id;
    // 全員が標準案で決める（ストーブリーグは契約更改の確定→トライアウトのリストの2段。検査と同じ lib/leagueDays.mjs）
    // HUMAN_CAMP=push: 人の球団が毎年キャンプで集中練習を当て続ける（野手はミートかパワーの高い方、投手は制球）
    const extra = phase.kind === 'camp' && process.env.HUMAN_CAMP === 'push'
      ? Object.fromEntries(league.members.map((m) => [m.userId, { assignments: Object.fromEntries((league.game.teams[m.teamName]?.players || []).map((p) => [p.id,
        isP(p) ? 'intensive_control' : (p.batting?.meet ?? 0) >= (p.batting?.power ?? 0) ? 'intensive_meet' : 'intensive_power'])) }]))
      : {};
    // ⚠ ストーブリーグは1回目で契約更改を確定し、2回目でリストを出して締め切る（lib/leagueDays.mjs の runLeagueDays も2回呼ぶ）
    const gapYear = league.season.year;
    gapStep('pre', gapYear);
    for (let round = 0; round < 3 && league.phase?.id === phase.id && league.status === 'waiting'; round++) {
      const step = phase.stove ? `stove${round}` : phase.kind;
      try { quiet(() => (league.members.length ? submitDefaults(league, now.toISOString(), extra) : resolveNoMembers(now.toISOString()))); }
      catch (e) { note('exception', `submitPhase ${phase.kind} ${e.message}`); break; }
      gapStep(`phase:${step}`, gapYear);
    }
    if (league.phase?.id === phase.id && league.status === 'waiting') { note('stuck', `手続き ${phase.kind} が進まない`); process.exitCode = 1; break; }
    if (phase.kind === 'offseason' || league.offseasonResults?.year !== offseasons.at(-1)?.year) {
      const h = league.history.at(-1);
      if (h && offseasons.at(-1)?.year !== h.year) {
        offseasons.push({ year: h.year, champion: h.playoffChampion, moves: (league.notices.find((x) => x.type === 'promotion' && x.year === h.year)?.moves || []).length, roster: rosterNow() });
        invariants(`y${league.season.year} 年度更新の後`);
      }
    }
    continue;
  }
  if (league.season.year >= startYear + YEARS) break;
  now = new Date(now.getTime() + 4 * 3600000);
  for (const m of league.members) touchPresence(league, m.userId, now.toISOString());
  const gapAt = { y: league.season.year, m: league.season.currentDate?.month };
  try { quiet(() => advanceLeagueDay(league, `long:${days}`, now.toISOString())); }
  catch (e) { note('exception', `advanceLeagueDay ${league.season.year}/${league.season.currentDate?.month}/${league.season.currentDate?.day} ${e.stack?.split('\n').slice(0, 3).join(' | ')}`); if (issues.size > 200) break; now = new Date(now.getTime() + 3600000); }
  days++;
  captureSeasonStats();
  gapStep(`day:${String(gapAt.m).padStart(2, '0')}`, gapAt.y);
  const h = league.history.at(-1);
  if (h && offseasons.at(-1)?.year !== h.year) {
    offseasons.push({ year: h.year, champion: h.playoffChampion, moves: (league.notices.find((x) => x.type === 'promotion' && x.year === h.year)?.moves || []).length, roster: rosterNow() });
    invariants(`y${league.season.year} 年度更新の後`);
  }
}
out(`\n=== 終わり ${Math.round((Date.now() - t0) / 60000)}分 ${days}回 ===`);
out(JSON.stringify(offseasons));
out(JSON.stringify(sizes()));
for (const [k, v] of issues) out(`${v}× ${k}`);
if (OUT) writeFileSync(OUT, JSON.stringify({ seed: SEED, years, offseasons, phaseLog, gapLog, finalSize: sizes(), issues: Object.fromEntries(issues) }, null, 1));
