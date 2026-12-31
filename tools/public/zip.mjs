// ⚠ 作りかけ（2026-12-31）: 最後の確かめ（チームを選んで始める所）がまだ通らず、ZIP は書き出せない。使うと決まったら仕上げ、使わないなら消す。
// ゲーム投稿サイト（PLiCy・ゲームメグリン・ふりーむ！など）へ送る ZIP を、公開版の dist から作る。
//   node tools/public/zip.mjs <公開用の置き場>/dist <書き出す .zip>
// 投稿サイトではゲームが下の階層や別の窓（iframe）の中で開くので、`/` から始まるアドレスを相対に直す。
// 公開サイトだけの物（検索の印・sitemap・404）は外し、規約の配信とアクセス数の説明を、載せているサイトに任せる文へ替える。
// ⚠ 送った後の ZIP は自動では新しくならない。公開版を上げたら作り直して送り直す。
// 作ったあと、下の階層の iframe（別のアドレス）の中で開き、始める→保存→読み直しまで通るかを確かめる。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { launchBrowser } from '../sim-harness/lib/browser.mjs';

const [dist, zip] = process.argv.slice(2).map((path) => path && resolve(path));
if (!dist || !zip?.endsWith('.zip') || !existsSync(join(dist, 'index.html'))) {
  console.error('使い方: node tools/public/zip.mjs <公開用の置き場>/dist <書き出す .zip>');
  process.exit(1);
}
const top = mkdtempSync(join(tmpdir(), 'nextstage-zip-')), dir = join(top, 'game');
cpSync(dist, dir, { recursive: true });
const edit = (path, change) => { const file = join(dir, path); writeFileSync(file, change(readFileSync(file, 'utf8'))); };
/** 1か所だけあるはずの所を替える。形が変わっていたら止める */
const swap = (text, from, to) => { const parts = text.split(from); assert.equal(parts.length, 2, `替える所が ${parts.length - 1} か所: ${from}`); return parts.join(to); };

for (const name of ['404.html', '_headers', 'robots.txt', 'sitemap.xml', 'ogp.png', 'card.png']) rmSync(join(dir, name), { force: true });
const relativeLinks = (html) => html.replace(/((?:data-)?href|src)="\/(?!\/)/g, '$1="');
edit('index.html', (html) => relativeLinks(html)
  .replace(/^.*(google-site-verification|property="og:|name="twitter:|application\/ld\+json).*\n/gm, ''));
edit('legal.html', (html) => {
  let text = swap(relativeLinks(html), 'href="./"', 'href="index.html"');
  const from = text.indexOf('<li><strong>ゲームの配信</strong>'), to = text.indexOf('<li><strong>意見・不具合</strong>');
  assert.ok(from > 0 && to > from, '規約の配信の項目が見つからない');
  text = text.slice(0, from) + '<li><strong>ゲームの配信</strong>: ゲームは、いま載せているサイトから届きます。接続の記録、アクセスの数、クッキー、広告の扱いは、そのサイトの定めによります。</li>\n' + text.slice(to);
  return swap(text, '広告とクッキー（Cookie）は使っていません。', 'このゲーム自体は、広告とクッキー（Cookie）を使っていません。');
});
const files = (at = dir, base = '') => readdirSync(at, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(at, e.name), `${base}${e.name}/`) : `${base}${e.name}`));
for (const path of files()) {
  if (path.endsWith('.css')) edit(path, (css) => css.replace(/url\((["']?)\/(?!\/)/g, 'url($1../')); // CSS は assets/ の中
  if (path.endsWith('.js')) edit(path, (js) => js.replace(/(["'`])\/(look|flag|fonts)\//g, '$1$2/')); // 絵と表はページから見た場所
}
const { version } = JSON.parse(execFileSync('node', ['-e', `import(${JSON.stringify(new URL('../../src/releases.js', import.meta.url).href)}).then((m) => console.log(JSON.stringify(m.RELEASES[0])))`], { encoding: 'utf8' }));
writeFileSync(join(dir, 'readme.txt'), `\uFEFFNEXT STAGE（ネクストステージ） Ver. ${version}
アマチュア野球の監督シミュレーション（無料）

【遊び方】
ブラウザで index.html を開きます（投稿サイトの「遊ぶ」から開いてください。ファイルを直接開くと動きません）。
くわしい遊び方は、タイトルの「マニュアル」にあります。

【セーブ】
遊んでいる端末のブラウザの中に残ります。ブラウザのデータを消すと失われます。
大切なセーブは「セーブ＆ロード」からファイルに書き出してください。

【作者】 北乃あいす
【公式サイト】 https://nextstage-baseball.pages.dev/
【利用規約・プライバシーポリシー・著作権表示】 legal.html

チーム・大会・選手はすべて架空です。
`.replace(/\n/g, '\r\n'));

// 直し残し
for (const path of files()) {
  if (!/\.(html|css|js)$/.test(path)) continue;
  const text = readFileSync(join(dir, path), 'utf8');
  const left = text.match(/(?:(?:href|src)=["']|url\(["']?|["'`])\/(?:assets|look|flag|fonts|icon|favicon|legal)[^"'`)]{0,40}/);
  assert.ok(!left, `${path} に「/」から始まるアドレスが残っている: ${left?.[0]}`);
}

// 投稿サイトのまね: 別のアドレスのページの、下の階層の iframe で開く
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const missing = [];
const game = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = join(top, path.replace(/^\/up\/123\//, 'game/'));
  if (!path.startsWith('/up/123/') || !existsSync(file) || !statSync(file).isFile()) { missing.push(path); res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((r) => { game.listen(0, '127.0.0.1', r); });
const src = `http://127.0.0.1:${game.address().port}/up/123/index.html`;
const host = createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }).end(`<!doctype html><body style="margin:0"><iframe src="${src}" style="border:0;width:100vw;height:100vh"></iframe>`); });
await new Promise((r) => { host.listen(0, '127.0.0.1', r); });
const browser = await launchBrowser();
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const open = async () => { await page.goto(`http://localhost:${host.address().port}/`); return page.frameLocator('iframe'); };
  const press = (frame, name) => frame.getByRole('button', { name }).first().click({ timeout: 20_000 });
  let frame = await open();
  await press(frame, /はじめから/);
  await press(frame, /大学/);
  for (let i = 0; i < 12 && !(await frame.getByRole('button', { name: /1日進める/ }).count()); i += 1) {
    const names = await frame.getByRole('button').allInnerTexts();
    const go = names.find((t) => /就任|決定|始める|はじめる|次へ|進む|とばす|スキップ/.test(t)) ?? names.find((t) => /大学|リーグ/.test(t));
    if (process.env.SHOW) console.log(i, go?.replace(/\s+/g, ' '), '|', names.join('/').replace(/\s+/g, ' ').slice(0, 200));
    if (go) await frame.getByRole('button').nth(names.indexOf(go)).click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(1500);
  }
  await frame.getByRole('button', { name: /1日進める/ }).first().waitFor({ timeout: 20_000 });
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.waitForTimeout(6000); // 開幕のオートセーブ
  frame = await open();
  await press(frame, /つづきから/);
  await frame.getByText(/オートセーブ/).first().waitFor({ timeout: 20_000 });
  await frame.locator('body').evaluate(() => document.fonts.ready);
  const fonts = await frame.locator('body').evaluate(() => [...document.fonts].filter((f) => f.status === 'error').map((f) => f.family));
  assert.deepEqual(fonts, [], '字が読めない');
  assert.deepEqual(errors, [], '画面のエラー');
  assert.deepEqual([...new Set(missing)].filter((p) => !p.endsWith('favicon.ico')), [], '見つからないファイル');
} finally { await browser.close(); game.closeAllConnections(); host.closeAllConnections(); game.close(); host.close(); }

rmSync(zip, { force: true });
execFileSync('zip', ['-qr9X', zip, '.'], { cwd: dir });
const list = files(), size = list.reduce((sum, path) => sum + statSync(join(dir, path)).size, 0);
rmSync(top, { recursive: true });
console.log(`Ver. ${version} の ZIP を書き出した: ${zip}（${(statSync(zip).size / 1e6).toFixed(1)}MB。広げると ${(size / 1e6).toFixed(1)}MB・${list.length} ファイル）`);
