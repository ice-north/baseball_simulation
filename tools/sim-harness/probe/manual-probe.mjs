// ゲーム内のマニュアル（src/components/manual/）に載せる「試合で測った数字」をまとめて測る（4コアで約5分）。
//
//   node tools/sim-harness/probe/manual-probe.mjs              # 全部
//   node tools/sim-harness/probe/manual-probe.mjs 制球 球種    # 名前の頭が合うものだけ
//
// 投手・打撃・配球の計算を変えたら流して、マニュアルの表を直す（打球の向きの表は spray-probe.mjs）。
// 測り方: 自然に生まれた名簿（トライアウトの候補の強さ。season-check と同じ）で、見たい能力だけを全員同じ値に替えて、
//   8球団×120試合×種6つ。種は固定なので同じコードなら同じ数が出る。防御率の揺れは ±0.05 ほど
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

const pit = (fn) => (p) => { if (p.position === 'pitcher') fn(p.pitching, p); };
const bat = (fn) => (p) => { if (p.position !== 'pitcher') fn(p); };
const catcher = (fn) => (p) => { if (p.position === 'catcher') fn(p); };
const arsenal = (...list) => pit((x) => { x.arsenal = [['straight', 50], ...list].map(([type, level], i) => ({ id: i + 1, type, level })); });
const both = (...fns) => (p) => fns.forEach((f) => f(p));
const lead = (v) => catcher((p) => { (p.catching ??= {}).lead = v; });
const glove = (v) => catcher((p) => { p.fielding.defense = v; });
const arm = (v) => catcher((p) => { p.physical.arm = v; });
const control = (v) => pit((x) => { x.control = v; });

const SCENES = {
  基準: () => {},
  ...Object.fromEntries([20, 40, 60, 80, 100].map((v) => [`制球 ${v}`, control(v)])),
  ...Object.fromEntries([['絶好調', 4], ['好調', 3], ['普通', 2], ['不調', 1], ['絶不調', 0]].map(([k, v]) => [`調子 ${k}`, bat((p) => { p.condition = v; })])),
  '球種 直球だけ': arsenal(),
  ...Object.fromEntries(['curve', 'knuckle', 'changeup', 'sinker', 'fork', 'slider', 'shoot', 'cutter', 'twoSeam'].map((t) => [`球種 ${t}`, arsenal([t, 50])])),
  ...Object.fromEntries([10, 30, 70, 90].map((v) => [`習熟 slider${v}`, arsenal(['slider', v])])),
  '組合せ slider+shoot': arsenal(['slider', 60], ['shoot', 60]),
  '組合せ slider+cutter': arsenal(['slider', 60], ['cutter', 60]),
  '封印 slider50+curve10': arsenal(['slider', 50], ['curve', 10]),
  '出どころ 30': pit((x) => { x.deception = 30; }),
  '出どころ 80': pit((x) => { x.deception = 80; }),
  'リード 18': lead(18), 'リード 81': lead(81),
  '捕手守備 30': glove(30), '捕手守備 75': glove(75),
  '捕手肩 20': arm(20), '捕手肩 80': arm(80),
  '捕手 三拍子低': both(lead(18), glove(30), arm(20)), '捕手 三拍子高': both(lead(81), glove(75), arm(80)),
  '捕手守備×制球 40・30': both(control(40), glove(30)), '捕手守備×制球 40・75': both(control(40), glove(75)),
  '捕手守備×制球 80・30': both(control(80), glove(30)), '捕手守備×制球 80・75': both(control(80), glove(75)),
  ...Object.fromEntries(['overhand', 'submarine'].map((f) => [`フォーム ${f}`, pit((x) => { x.form = f; x.velocity = 145; })])),
  ...Object.fromEntries([40, 50, 60, 70, 80].map((v) => [`守備 ${v}`, (p) => { p.fielding.defense = v; }])),
  ...Object.fromEntries([40, 80].map((v) => [`外野の肩 ${v}`, (p) => { if (['left', 'center', 'right'].includes(p.position)) p.physical.arm = v; }])),
};
const TEAMS = 8, GAMES = 120, SEEDS = 6;

async function measure(name) {
  await import('../lib/bootstrap.mjs');
  const { SRC } = await import('../lib/bootstrap.mjs');
  const { withSeededRandom } = await import(SRC + '/game/rng.js');
  const { buildLeague, runSeason, TEAMS_DATA } = await import('../lib/league.mjs');
  const { aggregateStats } = await import('../lib/stats.mjs');
  const sum = {}; const add = (k, v) => { sum[k] = (sum[k] || 0) + v; };
  for (let seed = 1; seed <= SEEDS; seed++) {
    withSeededRandom(seed * 7919, () => {
      const names = buildLeague(TEAMS);
      const all = names.flatMap((n) => TEAMS_DATA[n].players);
      all.forEach(SCENES[name]);
      const observer = {
        plateAppearance: (pa) => { const b = pa.result?.batted; if (b) { add('batted', 1); if (b.launchAngle < 10) add('ground', 1); } },
      };
      add('games', runSeason(names, GAMES, { observer }) * 2);
      const st = aggregateStats(TEAMS_DATA, names);
      for (const k of ['avg', 'slg', 'era', 'k9', 'bb9', 'kRate']) add(k, st[k] / SEEDS);
      add('hr', st.HR); add('sb', st.SB);
      for (const p of all) { add('runs', p.seasonStats?.pitching?.runsAllowed ?? p.seasonStats?.pitching?.runs ?? 0); add('cs', p.seasonStats?.batting?.caughtStealing || 0); add('err', p.seasonStats?.fielding?.errors || p.seasonStats?.batting?.errors || 0); }
    });
  }
  const per = (k) => sum[k] / sum.games;
  return {
    打率: sum.avg.toFixed(3), 長打率: sum.slg.toFixed(3), 防御率: sum.era.toFixed(2), '三振/9': sum.k9.toFixed(2), '四球/9': sum.bb9.toFixed(2),
    '三振%': (sum.kRate * 100).toFixed(1), 'ゴロ%': (sum.ground / sum.batted * 100).toFixed(1),
    '本塁打/試合': per('hr').toFixed(2), '失点/試合': per('runs').toFixed(2), '失策/試合': per('err').toFixed(2), '盗塁/試合': per('sb').toFixed(2),
    '盗塁成功%': (sum.sb / (sum.sb + sum.cs) * 100).toFixed(0),
  };
}

const self = fileURLToPath(import.meta.url);
if (process.argv[2] === '--one') {
  const log = console.log; console.log = () => {};
  const row = await measure(process.argv[3]);
  log(`@@${JSON.stringify(row)}`);
} else {
  const want = process.argv.slice(2);
  const names = Object.keys(SCENES).filter((n) => !want.length || want.some((w) => n.startsWith(w)));
  const out = {}; const queue = [...names];
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      out[name] = await new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [self, '--one', name], { stdio: ['ignore', 'pipe', 'inherit'] });
        let text = ''; child.stdout.on('data', (d) => { text += d; });
        child.on('close', () => { const m = text.match(/@@(.*)/); if (m) resolve(JSON.parse(m[1])); else reject(new Error(`${name} が測れない`)); });
      });
    }
  }));
  console.table(Object.fromEntries(names.map((n) => [n, out[n]])));
}
