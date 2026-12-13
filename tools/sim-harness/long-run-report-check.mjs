// 長期シミュの見張り（long-run-report.mjs）の検査（Issue #33）。
//   ① 計測の小さな結果（fixtures/long-run-mini.json: 種11・2年。long-run-probe.mjs の出力から見る項目だけ残したもの）
//      で表の列と数字の行がそろい、どの数字も値が取れる（probe の項目の名前が変わったら落ちる）
//   ② 絵（SVG）が数字の数だけでき、前回の点線が出る
//   ③ ずれの決まり: 4本中3本が同じ向きに外れたら落ち、2本だけ・向きがばらばらなら落ちない。base（今の main の動き）は
//      差から引く。base が null の数字は見ない。短い実行は base を年の割合で縮める
//   ④ コマンドとして回すと、ずれで終了コード 1、--no-fail で 0。表・まとめ・絵のファイルを書く
//   ⑤ 決まりのファイル（long-run-budget.json）の数字の名前が、表の数字にある
//   ⑥ 年数が届かない・手続きが進まない（stuck）・例外は、ずれが無くても落とす
import { readFileSync, mkdtempSync, existsSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { METRICS, collect, driftCheck, markdown, chartSvg, summaryJson, limitOf, runProblems } from './long-run-report.mjs';

const here = dirname(fileURLToPath(import.meta.url));
let failed = 0;
const ok = (cond, msg) => { if (!cond) { failed++; console.error(`✗ ${msg}`); } else console.log(`✓ ${msg}`); };

const mini = JSON.parse(readFileSync(join(here, 'fixtures', 'long-run-mini.json'), 'utf8'));
const budget = JSON.parse(readFileSync(join(here, 'long-run-budget.json'), 'utf8'));

// ① 表
const data = collect([mini]);
ok(data.years.length === 2, `2年分そろう（${data.years.join(',')}）`);
const missing = METRICS.filter((m) => data.metrics[m.key].rows.some((r) => !r));
ok(!missing.length, `どの数字も値が取れる${missing.length ? `（取れない: ${missing.map((m) => m.key).join(',')}）` : ''}`);
const md = markdown(data, driftCheck(data, budget), null);
const header = md.split('\n').find((l) => l.startsWith('| 数字'));
ok(header && header.split('|').length - 2 === 2 + data.years.length + 1, `表の列（数字・年ごと・1→最終・前回）: ${header}`);
for (const m of METRICS) ok(md.includes(`| ${m.label} |`), `表に「${m.label}」の行`);

// ② 絵
const prevRows = data.metrics.avg.rows.map((r) => ({ ...r, mean: r.mean + 0.01 }));
const svg = chartSvg(METRICS.find((m) => m.key === 'avg'), data, prevRows);
ok(svg?.startsWith('<svg') && svg.includes('stroke="#257de0"') && svg.includes('stroke-dasharray'), '打率の絵に平均の線と前回の点線');

// ③ ずれの決まり。種4本を作り、打率を1年目→最終年で動かす
const fake = (seed, d) => ({ seed, years: mini.years.map((y, j) => ({ ...y, stats: { ...y.stats, avg: 0.25 + (j === mini.years.length - 1 ? d : 0) } })) });
const b = { years: 2, limits: { avg: { base: 0, allow: 0.015 } } };
const up3 = driftCheck(collect([fake(1, 0.03), fake(2, 0.03), fake(3, 0.02), fake(4, 0)]), b);
ok(up3.results.length === 1 && up3.results[0].dir === 'up' && up3.results[0].seeds === 3, '4本中3本が上へ外れたら落ちる');
ok(driftCheck(collect([fake(1, 0.03), fake(2, 0.03), fake(3, 0), fake(4, 0)]), b).results.length === 0, '2本だけなら落ちない');
ok(driftCheck(collect([fake(1, 0.03), fake(2, -0.03), fake(3, 0.03), fake(4, -0.03)]), b).results.length === 0, '向きがばらばらなら落ちない');
ok(driftCheck(collect([fake(1, 0.03), fake(2, 0.03), fake(3, 0.03), fake(4, 0.03)]), { years: 2, limits: { avg: { base: 0.03, allow: 0.015 } } }).results.length === 0, 'base（今の main の動き）の分は落ちない');
ok(driftCheck(collect([fake(1, 0.03), fake(2, 0.03), fake(3, 0.03)]), { years: 2, limits: { avg: { base: null, allow: 0.015 } } }).results.length === 0, 'base が null の数字は見ない');
ok(driftCheck(collect([fake(1, -0.02)]), { years: 2, limits: { avg: 0.015 } }).results[0]?.dir === 'down', '数だけの決まり（base 0）・種1本なら1本で落ちる');
// 10年の決まりを2年の実行に当てると base は 1/9
ok(driftCheck(collect([fake(1, 0.03)]), { years: 10, limits: { avg: { base: 0.18, allow: 0.015 } } }).results.length === 0, '短い実行は base を年の割合で縮める（0.18×1/9=0.02 → 差0.01）');
const md2 = markdown(collect([fake(1, 0.03), fake(2, 0.03), fake(3, 0.03), fake(4, 0)]), up3, null, { commits: ['abc1234 なにかの変更'] });
ok(md2.includes('打率') && md2.includes('上がり続けた') && md2.includes('2年目') && md2.includes('abc1234'), '落ちた文に数字・向き・何年目から・前回からのコミット');

// ④ コマンド
const dir = mkdtempSync(join(tmpdir(), 'long-run-report-'));
const runs = [1, 2, 3, 4].map((s) => { const f = join(dir, `long-sim-${s}.json`); writeFileSync(f, JSON.stringify(fake(s, s === 4 ? 0 : 0.05))); return f; });
const prevDir = join(dir, 'prev');
const first = spawnSync(process.execPath, [join(here, 'long-run-report.mjs'), '--out', prevDir, '--years', '2', '--no-fail', '--commit', 'deadbeef', ...runs], { encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '' } });
ok(first.status === 0, `--no-fail なら終了コード 0（${first.status}）`);
const outDir = join(dir, 'out');
const second = spawnSync(process.execPath, [join(here, 'long-run-report.mjs'), '--out', outDir, '--years', '2', '--prev', prevDir, '--commit', 'cafebabe', ...runs], { encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '' } });
ok(second.status === 1, `ずれがあれば終了コード 1（${second.status}）`);
ok(existsSync(join(outDir, 'report.md')) && existsSync(join(outDir, 'summary.json')), '表とまとめを書く');
ok(readdirSync(join(outDir, 'charts')).filter((f) => f.endsWith('.svg')).length === METRICS.length, `絵が数字の数（${METRICS.length}枚）`);
const sum2 = JSON.parse(readFileSync(join(outDir, 'summary.json'), 'utf8'));
ok(sum2.commit === 'cafebabe' && sum2.seeds.length === 4, 'まとめに今回のコミットと種');
ok(readFileSync(join(outDir, 'report.md'), 'utf8').includes('前回: ') && second.stdout.includes('deadbeef'.slice(0, 8)), '前回のまとめを読んで比べる');
ok(JSON.stringify(summaryJson(data)).length > 100, 'まとめの形');

// ⑥ 回し方の不具合: 年数が届かない・手続きが進まない・例外は落とす。不整合は落とさない
ok(runProblems([mini], 2).length === 0, '2年回った結果は不具合なし');
ok(runProblems([mini], 10).some((p) => p.includes('2年で止まった')), '年数が届かなければ不具合');
ok(runProblems([{ ...mini, issues: { 'stuck: 手続き tryout が進まない': 1, 'invariant: y1 終わり 捕手なし': 1 } }], 2).length === 1, 'stuck は不具合・invariant は数えない');
const okRuns = [1, 2].map((s) => { const f = join(dir, `ok-${s}.json`); writeFileSync(f, JSON.stringify(fake(s, 0))); return f; });
const short = spawnSync(process.execPath, [join(here, 'long-run-report.mjs'), '--out', join(dir, 'short'), '--years', '10', ...okRuns], { encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '' } });
ok(short.status === 1 && short.stdout.includes('最後まで回らなかった'), `ずれが無くても年数が届かなければ終了コード 1（${short.status}）`);

// ⑤ 決まりのファイル
const keys = new Set(METRICS.map((m) => m.key));
const unknown = Object.keys(budget.limits).filter((k) => !keys.has(k));
ok(!unknown.length, `決まりの数字の名前が表にある${unknown.length ? `（無い: ${unknown.join(',')}）` : ''}`);
ok(Object.values(budget.limits).every((v) => limitOf(v) || (v && v.base === null && Number.isFinite(v.allow))), '決まりはどれも数か { base, allow }（base は null 可）');
ok(Number.isFinite(budget.years) && budget.years >= 2, '決まりに年数');

if (failed) { console.error(`long-run-report-check: ${failed} 件落ちた`); process.exit(1); }
console.log('long-run-report-check: OK');
