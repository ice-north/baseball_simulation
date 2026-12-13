// 手元で回す短い長期シミュ（npm run check:long）。種2本×5年を同時に回し、週1の見張りと同じ表を出す。
// 4コアで約15〜25分。数字の調整（バランス）を変える PR の前に回し、出た表（long-run-report/report.md）を PR の本文に貼る。
//
//   npm run check:long                      # 種 11・22、5年
//   npm run check:long -- 3 11              # 3年・種11だけ
//   npm run check:long -- 5 11,22 --prev long-run-report-before   # 前に回した結果（の summary.json）と比べる
//
// 結果は long-run-report/（表 report.md・絵 charts/・まとめ summary.json・種ごとの JSON runs/）。
// ずれの決まり（long-run-budget.json）は10年の量を5年なら半分弱に縮めて当てる。種が2本なら2本とも同じ向きで落ちる。
// ⚠ 種が少なく年も短いので、週1（種4本・10年）より揺れが大きい。落ちたら週1の実行（sim/ に push）で確かめる。
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const flags = [];
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--prev' || args[i] === '--out') flags.push(args[i], args[++i]);
  else if (args[i].startsWith('--')) flags.push(args[i]);
  else pos.push(args[i]);
}
const years = Number(pos[0] || 5);
if (!Number.isInteger(years) || years < 1) { console.error(`年数が数でない: ${pos[0]}`); process.exit(2); }
const seeds = String(pos[1] || '11,22').split(',').map(Number).filter(Number.isFinite);
const outIdx = flags.indexOf('--out');
const out = resolve(outIdx >= 0 ? flags[outIdx + 1] : 'long-run-report');
mkdirSync(join(out, 'runs'), { recursive: true });
// 前に回した結果を使い回さない（計測が1年目の前に落ちると JSON を書かない）
for (const s of seeds) rmSync(join(out, 'runs', `long-sim-${s}.json`), { force: true });

const run = (cmd, argv) => new Promise((resolve) => {
  const p = spawn(cmd, argv, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  p.on('close', (code) => resolve(code));
});

const t0 = Date.now();
console.log(`長期シミュ: 種 ${seeds.join('・')}、${years}年（同時に回す）`);
const codes = await Promise.all(seeds.map((s) => run(process.execPath,
  ['--max-old-space-size=6144', 'tools/sim-harness/long-run-probe.mjs', String(years), String(s), join(out, 'runs', `long-sim-${s}.json`)])));
console.log(`回し終えた（${Math.round((Date.now() - t0) / 60000)}分、終了コード ${codes.join(',')}）`);
const files = seeds.map((s) => join(out, 'runs', `long-sim-${s}.json`)).filter((f) => existsSync(f));
if (!files.length) { console.error('どの種も結果を書かなかった'); process.exit(1); }
const extra = flags.filter((f, i) => f !== '--out' && flags[i - 1] !== '--out');
const code = await new Promise((resolve) => {
  const p = spawn(process.execPath, ['tools/sim-harness/long-run-report.mjs', '--out', out, '--years', String(years), ...extra, ...files], { cwd: root, stdio: 'inherit' });
  p.on('close', resolve);
});
process.exitCode = codes.some((c) => c !== 0) ? 1 : code;
