// タイトルを先に出す作り（src/components/TitleHost.jsx）が崩れていないか:
//   1. タイトルの読み込みに、ゲーム本体（App・選手や世界の表）が入っていない
//   2. 見た目の表が soloStyles.js に全部並んでいる（抜けると重なる順番が変わる）
//   3. タイトルとオープニングの字が、小さい字のファイルに入っている（tools/title-font.py）
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url)), read = (path) => readFileSync(join(root, path), 'utf8');
const strip = (code) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
/** 入口から読まれるファイル。`later` なら、後で読むもの（import()）もたどる */
function reach(entry, later) {
  const seen = new Set();
  const go = (path) => {
    if (seen.has(path)) return;
    assert.ok(existsSync(join(root, path)), `読まれているファイルが無い: ${path}`);
    seen.add(path);
    if (!/\.jsx?$/.test(path)) return;
    const refs = strip(read(path)).matchAll(later ? /(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.[^'"]+)['"]/g : /(?:\bfrom\s*|\bimport\s*)['"](\.[^'"]+)['"]/g);
    for (const [, ref] of refs) go(relative(root, resolve(root, dirname(path), ref)));
  };
  go(entry);
  return seen;
}
const first = [...reach('src/main.jsx', false)].filter((path) => /\.jsx?$/.test(path)), all = reach('src/main.jsx', true);
assert.ok(all.has('src/App.jsx') && !first.includes('src/App.jsx'), 'ゲーム本体が、タイトルの後ろで読まれていない');
const size = first.reduce((sum, path) => sum + statSync(join(root, path)).size, 0);
const big = first.map((path) => [statSync(join(root, path)).size, path]).sort((a, b) => b[0] - a[0]).slice(0, 5);
assert.ok(size < 200_000, `タイトルの読み込みが重い（${Math.round(size / 1000)}KB）: ${big.map(([n, path]) => `${path} ${Math.round(n / 1000)}KB`).join('・')}`);

const listed = [...read('src/soloStyles.js').matchAll(/^import '\.\/(.+)';$/gm)].map((m) => `src/${m[1]}`);
const missing = [...all].filter((path) => path.endsWith('.css') && !listed.includes(path));
assert.deepEqual(missing, [], 'src/soloStyles.js に並んでいない見た目の表');
assert.match(read('src/main.jsx'), /^import '\.\/soloStyles\.js';/, 'soloStyles.js をいちばん先に読んでいない');

const have = new Set(read('tools/title-font.txt'));
const lack = new Set();
for (const path of ['src/components/StartScreen.jsx', 'src/components/opening/openingScene.js', 'tools/public/about.html']) {
  for (const c of strip(read(path))) if (c.codePointAt(0) > 126 && !have.has(c)) lack.add(c);
}
assert.equal([...lack].join(''), '', '小さい字のファイルに無い字（python3 tools/title-font.py で作り直す）');
console.log(`solo-title-check PASS（タイトルで読む ${first.length}ファイル ${Math.round(size / 1000)}KB・見た目の表 ${listed.length}）`);
