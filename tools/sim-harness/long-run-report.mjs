// 10年の長期シミュ（long-run-probe.mjs の出力 JSON、種ごとに1本）をまとめて、年ごとの平均と幅の表・
// 小さな折れ線の絵（SVG）・前回との比べ・「年をまたいでずれていく」数字の見張りを出す（計測だけ。試合の動きは変えない）。
//
//   node tools/sim-harness/long-run-report.mjs [オプション] <long-sim-11.json> <long-sim-22.json> ...
//     --out <dir>       表（report.md）・まとめ（summary.json）・絵（charts/*.svg）を書く場所（既定 long-run-report）
//     --prev <dir>      前回の summary.json がある場所（無ければ比べない）
//     --budget <file>   ずれの上限（既定 tools/sim-harness/long-run-budget.json）
//     --commit <sha>    今回の main のコミット（summary.json に残し、次回の「前回からのコミット」に使う）
//     --years <n>       回したはずの年数（既定は決まりの years）。届かなかった種があれば落とす
//     --no-fail         上限を超えても終了コードを 0 にする（表だけ欲しいとき）
//   GITHUB_STEP_SUMMARY があれば、表をそこへ足す（GitHub の実行の要約に出る）。
//
// 見張りの決まり（long-run-budget.json）: 1年目→最終年の動きが上限を超えた種が、種の数の 3/4 以上
// （4本なら3本・2本なら2本・1本なら1本）で**同じ向き**のときだけ落とす。種1本だけの外れは揺れとして見逃す。
// 落ちた文には、数字・向き・何年目から外れたか（外れた種の中央）と、前回からの main のコミットを出す。
// 週1の実行は .github/workflows/long-sim.yml、手元は npm run check:long（種2本・5年）。
import { readFileSync, writeFileSync, mkdirSync, existsSync, appendFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const sum = (a) => a.reduce((x, y) => x + y, 0);
const mean = (a) => (a.length ? sum(a) / a.length : NaN);
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

/** 見る数字。get は1年分の記録（probe の years[]）から値を取る。digits は表の桁 */
export const METRICS = [
  { key: 'avg', label: '打率', group: '打撃', digits: 3, get: (y) => y.stats?.avg },
  { key: 'obp', label: '出塁率', group: '打撃', digits: 3, get: (y) => y.stats?.obp },
  { key: 'slg', label: '長打率', group: '打撃', digits: 3, get: (y) => y.stats?.slg },
  { key: 'hrPerGame', label: '本塁打/試合', group: '打撃', digits: 2, get: (y) => y.stats?.hrPerGame },
  { key: 'runsPerTeamGame', label: '得点/試合', group: '打撃', digits: 2, get: (y) => y.stats?.runsPerTeamGame },
  { key: 'kPct', label: 'K%', group: '打撃', digits: 3, get: (y) => y.stats?.kPct },
  { key: 'bbPct', label: 'BB%', group: '打撃', digits: 3, get: (y) => y.stats?.bbPct },
  // 盗塁（2026-12-19 から。チームの1試合あたりと、成功の割合）
  { key: 'sbPerGame', label: '盗塁/試合', group: '打撃', digits: 2, get: (y) => y.stats?.sbPerGame },
  { key: 'sbRate', label: '盗塁の成功率', group: '打撃', digits: 3, get: (y) => y.stats?.sbRate },
  { key: 'era', label: '防御率', group: '投手', digits: 2, get: (y) => y.stats?.era },
  { key: 'k9', label: 'K/9', group: '投手', digits: 1, get: (y) => y.stats?.k9 },
  { key: 'bb9', label: 'BB/9', group: '投手', digits: 1, get: (y) => y.stats?.bb9 },
  ...[['meet', 'ミート'], ['power', 'パワー'], ['eye', '選球眼'], ['speed', '走力'], ['defense', '守備'],
    ['velocity', '球速'], ['control', '制球'], ['stamina', 'スタミナ'], ['spin', '回転'], ['breaking', '変化球']]
    .map(([k, label]) => ({ key: k, label, group: '能力の平均', digits: 1, get: (y) => y.abilities?.[k]?.avg })),
  { key: 'age', label: '年齢', group: '能力の平均', digits: 1, get: (y) => y.age?.avg },
  ...['A', 'B', 'C', 'D'].map((t) => ({ key: `type${t}`, label: `${t}型の割合`, group: '個性', digits: 3, get: (y) => y.traits?.[`type${t}`] })),
  { key: 'heavyBall', label: '重い球の割合', group: '個性', digits: 3, get: (y) => y.traits?.heavyBall },
  { key: 'wrSd', label: '勝率の散らばり', group: 'リーグ', digits: 3, get: (y) => { const v = Object.values(y.leagues || {}).map((l) => l.wrSd).filter(isNum); return v.length ? mean(v) : undefined; } },
  { key: 'saveGz', label: '保存（gz KB）', group: 'リーグ', digits: 0, get: (y) => { const s = y.size || {}; const v = Object.entries(s).filter(([k, x]) => k.endsWith('Gz') && k !== 'viewGz' && isNum(x)).map(([, x]) => x); return v.length ? sum(v) : undefined; } },
];

/** 種ごとの JSON から、年ごと・数字ごとの値を集める。years は全部の種にそろっている年だけ */
export function collect(runs) {
  const yearSets = runs.map((r) => new Set((r.years || []).map((y) => y.year)));
  const years = [...(yearSets[0] || [])].filter((y) => yearSets.every((s) => s.has(y))).sort((a, b) => a - b);
  const metrics = {};
  for (const m of METRICS) {
    // perSeed[i][j] = 種 i の years[j] の値
    const perSeed = runs.map((r) => years.map((yr) => { const v = m.get(r.years.find((y) => y.year === yr) || {}); return isNum(v) ? v : null; }));
    const rows = years.map((_, j) => {
      const v = perSeed.map((s) => s[j]).filter(isNum);
      return v.length ? { mean: mean(v), min: Math.min(...v), max: Math.max(...v), n: v.length } : null;
    });
    metrics[m.key] = { perSeed, rows };
  }
  return { seeds: runs.map((r) => r.seed), years, metrics };
}

/** budget.limits[key] を { base, allow } にそろえる。数だけなら base 0。base が null（まだ測っていない）は見ない */
export function limitOf(spec) {
  if (isNum(spec)) return { base: 0, allow: spec };
  if (spec && isNum(spec.base) && isNum(spec.allow)) return { base: spec.base, allow: spec.allow };
  return null;
}

/**
 * ずれの見張り。budget.limits[key] は1年目→最終年の動きの決まり: 今の main がもともと動く量 base と、
 * それを超えてよい幅 allow（1年目→最終年の差 − base が ±allow の外ならずれ）。
 * 種の数の 3/4 以上（切り上げ）が同じ向きに外れたら fail。何年目から外れたかは、外れた種ごとに
 * 1年目との差が外へ出た最初の年を取り（途中の年の base は年の割合で按分）、その中央を出す。
 */
export function driftCheck(data, budget) {
  const n = data.seeds.length;
  const need = Math.max(1, Math.ceil((n * 3) / 4));
  const out = [];
  if (data.years.length < 2) return { need, results: out };
  for (const m of METRICS) {
    const lim = limitOf(budget.limits?.[m.key]);
    if (!lim) continue;
    const { perSeed } = data.metrics[m.key];
    const last = data.years.length - 1;
    // base は「budget.years 年で動く量」。短い実行（手元の5年）では年の割合で縮める
    const span = budget.years > 1 ? budget.years - 1 : last;
    const baseAt = (j) => (lim.base * j) / span;
    const off = (s, j) => (isNum(s[0]) && isNum(s[j]) ? s[j] - s[0] - baseAt(j) : null);
    for (const dir of [1, -1]) {
      const hit = perSeed.map((s) => ({ s, d: off(s, last) })).filter((x) => isNum(x.d) && x.d * dir > lim.allow);
      if (hit.length < need) continue;
      const starts = hit.map(({ s }) => s.findIndex((_, j) => j > 0 && isNum(off(s, j)) && off(s, j) * dir > lim.allow)).filter((j) => j > 0).sort((a, b) => a - b);
      const startIdx = starts[Math.floor((starts.length - 1) / 2)] ?? last;
      out.push({ key: m.key, label: m.label, dir: dir > 0 ? 'up' : 'down', base: baseAt(last), allow: lim.allow, seeds: hit.length, of: n,
        delta: mean(hit.map((x) => x.d + baseAt(last))), startYear: data.years[startIdx], startIndex: startIdx + 1 });
    }
  }
  return { need, results: out };
}

const fmt = (v, d) => (isNum(v) ? v.toFixed(d) : '—');
const cell = (r, d) => (r ? (r.n > 1 && r.max - r.min > 0 ? `${fmt(r.mean, d)} (${fmt(r.min, d)}〜${fmt(r.max, d)})` : fmt(r.mean, d)) : '—');

/**
 * 回し方の不具合（ずれとは別に落とす）: 年数が届かなかった種・手続きが進まなかった（stuck）・例外。
 * ⚠ 計測の道具は止まっても JSON を書いて終わるので、見ないと「ずれなし」で緑になる（2026-12-13、#196 の後に
 *    long-run-probe.mjs が1年目で止まっていた）。不整合（invariant）と console の出力は数だけ知らせる（落とさない）
 */
export function runProblems(runs, expectedYears) {
  const out = [];
  for (const r of runs) {
    const n = (r.years || []).length;
    if (isNum(expectedYears) && n < expectedYears) out.push(`種 ${r.seed}: ${n}年で止まった（${expectedYears}年のはず）`);
    for (const [k, v] of Object.entries(r.issues || {})) if (/^(stuck|exception)/.test(k)) out.push(`種 ${r.seed}: ${v}× ${k}`);
  }
  return out;
}

export function issueNotes(runs) {
  return runs.map((r) => {
    const e = Object.entries(r.issues || {}).filter(([k]) => !/^(stuck|exception)/.test(k));
    return e.length ? `種 ${r.seed}: ${e.slice(0, 5).map(([k, v]) => `${v}× ${k}`).join(' / ')}${e.length > 5 ? ` ほか${e.length - 5}件` : ''}` : null;
  }).filter(Boolean);
}

/** Markdown の表（年ごとの平均（幅）・1年目→最終年・前回の最終年との差） */
export function markdown(data, drift, prev, { commits = [], problems = [], notes = [] } = {}) {
  const lines = [];
  const prevMetrics = prev?.metrics || {};
  lines.push(`## 長期シミュの見張り（種 ${data.seeds.join('・')}、${data.years[0] ?? '-'}〜${data.years.at(-1) ?? '-'}年）`, '');
  if (problems.length) {
    lines.push('### ⚠ 計測が最後まで回らなかった', '');
    for (const p of problems) lines.push(`- ${p}`);
    lines.push('');
  }
  if (notes.length) {
    lines.push('不整合などの知らせ（落とさない）:', '');
    for (const p of notes) lines.push(`- ${p}`);
    lines.push('');
  }
  if (drift.results.length) {
    lines.push(`### ⚠ 年をまたいでずれた数字（種 ${drift.need}本以上が同じ向き）`, '');
    for (const r of drift.results) lines.push(`- **${r.label}** が${r.dir === 'up' ? '上がり' : '下がり'}続けた: 1年目→最終年 ${r.delta >= 0 ? '+' : ''}${fmt(r.delta, 3)}（今の main の動き ${r.base >= 0 ? '+' : ''}${fmt(r.base, 3)} ±${r.allow}、種 ${r.seeds}/${r.of}）。${r.startIndex}年目（${r.startYear}年）から上限の外`);
    if (commits.length) {
      lines.push('', '前回の実行からの main のコミット:', '');
      for (const c of commits.slice(0, 40)) lines.push(`- ${c}`);
      if (commits.length > 40) lines.push(`- …ほか ${commits.length - 40} 本`);
    }
    lines.push('');
  } else lines.push('年をまたいだずれは上限の中でした。', '');
  if (prev?.commit) lines.push(`前回: ${prev.date || ''} ${String(prev.commit).slice(0, 8)}（種 ${(prev.seeds || []).join('・')}）`, '');
  const head = ['数字', ...data.years.map((y, i) => `${i + 1}年目`), '1→最終', '前回の最終年'];
  lines.push(`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`);
  let group = null;
  for (const m of METRICS) {
    if (m.group !== group) { group = m.group; lines.push(`| **${group}** |${data.years.map(() => '').join('|')}| | |`); }
    const { rows } = data.metrics[m.key];
    const first = rows[0]?.mean, last = rows.at(-1)?.mean;
    const d = isNum(first) && isNum(last) ? `${last - first >= 0 ? '+' : ''}${fmt(last - first, m.digits)}` : '—';
    const pv = prevMetrics[m.key]?.at?.(-1)?.mean;
    const p = isNum(pv) ? `${fmt(pv, m.digits)}${isNum(last) ? `（今回 ${last - pv >= 0 ? '+' : ''}${fmt(last - pv, m.digits)}）` : ''}` : '—';
    lines.push(`| ${m.label} | ${rows.map((r) => cell(r, m.digits)).join(' | ')} | ${d} | ${p} |`);
  }
  lines.push('', '値は種の平均、かっこは種の中の最小〜最大。絵（平均の線と幅の帯、点線は前回）は実行の成果物 long-sim-report。');
  return lines.join('\n');
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 1つの数字の小さな折れ線（平均の線・最小〜最大の帯・前回の平均を点線）。1本の線なので凡例は置かず、題に書く */
export function chartSvg(metric, data, prevRows) {
  const W = 320, H = 150, L = 44, R = 12, T = 30, B = 26;
  const rows = data.metrics[metric.key].rows;
  const vals = [...rows.flatMap((r) => (r ? [r.min, r.max] : [])), ...(prevRows || []).map((r) => r?.mean)].filter(isNum);
  const n = data.years.length;
  if (!vals.length || !n) return null;
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.1; lo -= pad; hi += pad;
  const x = (j) => L + (n === 1 ? (W - L - R) / 2 : (j * (W - L - R)) / (n - 1));
  const y = (v) => T + ((hi - v) * (H - T - B)) / (hi - lo);
  const pts = rows.map((r, j) => (r ? [x(j), y(r.mean)] : null));
  const line = (p) => p.filter(Boolean).map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)},${b.toFixed(1)}`).join(' ');
  const band = rows.every(Boolean) && n > 1
    ? `M${rows.map((r, j) => `${x(j).toFixed(1)},${y(r.max).toFixed(1)}`).join(' L')} L${rows.map((r, j) => [j, r]).reverse().map(([j, r]) => `${x(j).toFixed(1)},${y(r.min).toFixed(1)}`).join(' L')} Z`
    : '';
  const prevPts = (prevRows || []).slice(0, n).map((r, j) => (r && isNum(r.mean) ? [x(j), y(r.mean)] : null));
  const ticks = [hi - pad, (hi + lo) / 2, lo + pad];
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="system-ui, sans-serif" role="img" aria-label="${esc(metric.label)}の年ごとの平均">`);
  out.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);
  out.push(`<text x="${L}" y="16" font-size="12" fill="#191919">${esc(metric.label)}<tspan fill="#666666" font-size="10">  平均と種の幅${prevPts.some(Boolean) ? '・点線は前回' : ''}</tspan></text>`);
  for (const t of ticks) out.push(`<line x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" stroke="#e5e5e5" stroke-width="1"/><text x="${L - 4}" y="${(y(t) + 3).toFixed(1)}" font-size="9" fill="#666666" text-anchor="end">${fmt(t, metric.digits)}</text>`);
  data.years.forEach((yr, j) => { if (n <= 6 || j % 2 === 0 || j === n - 1) out.push(`<text x="${x(j).toFixed(1)}" y="${H - 8}" font-size="9" fill="#666666" text-anchor="middle">${j + 1}年</text>`); });
  if (band) out.push(`<path d="${band}" fill="#257de0" fill-opacity="0.16" stroke="none"/>`);
  if (prevPts.filter(Boolean).length > 1) out.push(`<path d="${line(prevPts)}" fill="none" stroke="#9c9c9c" stroke-width="1.5" stroke-dasharray="4 3"/>`);
  if (pts.filter(Boolean).length > 1) out.push(`<path d="${line(pts)}" fill="none" stroke="#257de0" stroke-width="2" stroke-linejoin="round"/>`);
  pts.forEach((p, j) => { if (p) out.push(`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="#257de0" stroke="#ffffff" stroke-width="1.5"><title>${j + 1}年目（${data.years[j]}年） 平均 ${fmt(rows[j].mean, metric.digits)}（${fmt(rows[j].min, metric.digits)}〜${fmt(rows[j].max, metric.digits)}）</title></circle>`); });
  out.push('</svg>');
  return out.join('\n');
}

/** 次回の比べに使うまとめ（数字ごとに年ごとの平均・最小・最大） */
export function summaryJson(data, { commit = null, date = null } = {}) {
  return { version: 1, commit, date, seeds: data.seeds, years: data.years,
    metrics: Object.fromEntries(METRICS.map((m) => [m.key, data.metrics[m.key].rows])) };
}

function commitsSince(prevCommit, head) {
  if (!prevCommit) return [];
  try {
    return execFileSync('git', ['log', '--oneline', '--first-parent', `${prevCommit}..${head || 'HEAD'}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      .split('\n').filter(Boolean);
  } catch { return [`（前回のコミット ${String(prevCommit).slice(0, 8)} から辿れませんでした）`]; }
}

function main(argv) {
  const opts = { out: 'long-run-report', prev: null, budget: join(HERE, 'long-run-budget.json'), commit: null, fail: true };
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') opts.out = argv[++i];
    else if (a === '--prev') opts.prev = argv[++i];
    else if (a === '--budget') opts.budget = argv[++i];
    else if (a === '--commit') opts.commit = argv[++i];
    else if (a === '--years') opts.years = Number(argv[++i]);
    else if (a === '--no-fail') opts.fail = false;
    else files.push(a);
  }
  if (!files.length) { console.error('使い方: node tools/sim-harness/long-run-report.mjs [--out dir] [--prev dir] <long-sim-*.json>...'); return 2; }
  const runs = files.map((f) => JSON.parse(readFileSync(f, 'utf8'))).sort((a, b) => a.seed - b.seed);
  const data = collect(runs);
  const budget = JSON.parse(readFileSync(opts.budget, 'utf8'));
  const prevFile = opts.prev && join(opts.prev, 'summary.json');
  const prev = prevFile && existsSync(prevFile) ? JSON.parse(readFileSync(prevFile, 'utf8')) : null;
  const drift = driftCheck(data, budget);
  const commits = drift.results.length ? commitsSince(prev?.commit, opts.commit) : [];
  const problems = runProblems(runs, Number.isFinite(opts.years) ? opts.years : budget.years);
  const md = markdown(data, drift, prev, { commits, problems, notes: issueNotes(runs) });
  mkdirSync(join(opts.out, 'charts'), { recursive: true });
  writeFileSync(join(opts.out, 'report.md'), md + '\n');
  writeFileSync(join(opts.out, 'summary.json'), JSON.stringify(summaryJson(data, { commit: opts.commit, date: new Date().toISOString().slice(0, 10) }), null, 1));
  for (const m of METRICS) { const svg = chartSvg(m, data, prev?.metrics?.[m.key]); if (svg) writeFileSync(join(opts.out, 'charts', `${m.key}.svg`), svg + '\n'); }
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
  console.log(md);
  for (const p of problems) console.error(`回らなかった: ${p}`);
  if (problems.length && opts.fail) return 1;
  if (drift.results.length) {
    for (const r of drift.results) console.error(`ずれ: ${r.label} ${r.dir === 'up' ? '上がり' : '下がり'}続け（種 ${r.seeds}/${r.of}、${r.startIndex}年目から）`);
    return opts.fail ? 1 : 0;
  }
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2));
