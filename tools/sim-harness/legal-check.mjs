// 利用規約・プライバシーポリシー・著作権表示（`public/legal.html`）が、中身と食い違っていないか。
//   node tools/sim-harness/legal-check.mjs            # 普段
//   node tools/sim-harness/legal-check.mjs --release  # 公開の前。決めていない所（data-todo・data-draft）が残っていたら落とす
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), 'utf8');
const html = read('public/legal.html');

// ① ページの中のリンク（章・使用条件のファイル）は全部開ける
for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
  if (/^(https:|data:)/.test(href) || href === './') continue;
  if (href.startsWith('#')) assert.ok(html.includes(`id="${href.slice(1)}"`), `${href} の章が無い`);
  else assert.ok(existsSync(join(root, 'public', href)), `${href} が public に無い`);
}
// ② 置いてある素材の使用条件は、全部ページに載っている
for (const dir of ['fonts', 'look'])
  for (const file of readdirSync(join(root, 'public', dir)).filter((name) => /^(OFL|LICENSE)/.test(name)))
    assert.ok(html.includes(`href="${dir}/${file}"`), `${dir}/${file} が著作権表示に無い`);
// ③ 配るプログラムが増えたら、著作権表示にも足す
for (const name of Object.keys(JSON.parse(read('package.json')).dependencies))
  assert.ok(['react', 'react-dom'].includes(name), `${name} を著作権表示に足して、この表にも足す`);
// ④ 「クッキーと分析は使っていない」「画面から外へは送らない」が本当のまま
const files = (dir) => readdirSync(join(root, dir)).flatMap((name) => {
  const path = join(dir, name);
  return statSync(join(root, path)).isDirectory() ? files(path) : /\.(jsx?|mjs)$/.test(name) ? [path] : [];
});
for (const path of [...files('src'), ...files('server'), ...files('api')]) {
  const code = read(path).replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
  assert.doesNotMatch(code, /document\.cookie|Set-Cookie|googletagmanager|google-analytics|gtag\(|sendBeacon|@vercel\/analytics|adsbygoogle/i, `${path}: プライバシーポリシーと食い違う（クッキー・分析・広告）`);
  if (path.startsWith('src')) assert.doesNotMatch(code, /(fetch|import|WebSocket|EventSource)\(\s*['"`](https?|wss?):/, `${path}: 画面から外の送り先へ送っている。プライバシーポリシーに足す`);
}
for (const path of ['index.html', 'online.html', 'public/legal.html'])
  assert.doesNotMatch(read(path), /<(script|img|iframe|link)[^>]+(src|href)="(https?:)?\/\//, `${path}: 外のサイトのものを読み込んでいる`);
// ⑤ タイトル・ログイン・招待の画面から開ける
for (const path of ['src/components/StartScreen.jsx', 'src/online/panels/Entry.jsx', 'src/online/Invites.jsx'])
  assert.match(read(path), /<LegalLinks /, `${path} から規約へのリンクが無い`);

const left = (html.match(/data-todo>/g) || []).length;
if (process.argv.includes('--release')) assert.ok(!left && !html.includes('data-draft'), `公開の前に決める所が ${left} か所残っている（docs/legal.md）`);
console.log(`legal-check PASS（公開の前に決める所 ${left} か所）`);
