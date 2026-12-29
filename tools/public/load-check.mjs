// 公開版の最初の読み込みを、遅いスマホの回線（1.6Mbps・往復150ms・CPU 4分の1）で確かめて測る。
//   node tools/public/load-check.mjs <公開用の置き場>/dist [比べる前の dist]
// 見るもの: タイトルが出るまで・「はじめから」が次の画面になるまで、届く前に押したボタンが後で効く、本体が無い・つながらないときの知らせ
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { launchBrowser } from '../sim-harness/lib/browser.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png' };
const cache = new Map();
/** 配信のまね（gzip・名前の変わるファイルは取り直さない）。`miss(path)` が true の間は 404 */
async function serve(dir) {
  const site = { miss: () => false };
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname, file = join(dir, path === '/' ? 'index.html' : path);
    if (site.miss(path) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
    if (!cache.has(file)) cache.set(file, extname(file) === '.woff2' ? readFileSync(file) : gzipSync(readFileSync(file)));
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'text/plain', ...(extname(file) !== '.woff2' && { 'Content-Encoding': 'gzip' }),
      'Cache-Control': path.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache' }).end(cache.get(file));
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  return Object.assign(site, { url: `http://127.0.0.1:${server.address().port}/`, close: () => { server.closeAllConnections(); server.close(); } });
}
const browser = await launchBrowser();
const PHONE = { viewport: { width: 390, height: 844 } };
async function open(url, { slow = true, first = false } = {}) {
  const page = await (await browser.newContext({ ...PHONE, ...(first && { soloOpening: true }) })).newPage();
  page.on('pageerror', (e) => { console.error('画面のエラー:', e.message); process.exitCode = 1; });
  if (slow) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 93_750 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }
  const from = Date.now();
  await page.goto(url, { waitUntil: 'commit' });
  return { page, since: () => ((Date.now() - from) / 1000).toFixed(1) };
}
const start = (page) => page.getByRole('button', { name: 'はじめから' });
const MODES = /球界/;
try {
  for (const dir of process.argv.slice(2, 4)) {
    const site = await serve(dir);
    const { page, since } = await open(site.url);
    await page.locator('.title-item').first().waitFor({ timeout: 60_000 }); const title = since();
    await page.evaluate(() => document.fonts.ready); const fonts = since();
    await start(page).click(); await page.locator('.pick-back, .pick-stage, [class*="pick"]').first().waitFor({ timeout: 60_000 });
    console.log(`${dir}: タイトル ${title}秒・字がそろう ${fonts}秒・すぐ「はじめから」を押して次の画面 ${since()}秒`);
    const again = Date.now(); await page.reload({ waitUntil: 'commit' }); await page.locator('.title-item').first().waitFor({ timeout: 60_000 });
    console.log(`  2回目: タイトル ${((Date.now() - again) / 1000).toFixed(1)}秒`);
    const movie = await open(site.url, { first: true });
    await movie.page.locator('[data-testid=opening]').waitFor({ timeout: 60_000 }); console.log(`  初めての人: オープニング ${movie.since()}秒`);
    site.close();
  }
  const site = await serve(process.argv[2]);
  site.miss = (path) => path.startsWith('/assets/App-');
  {
    const { page } = await open(site.url, { slow: false });
    let loads = 0; page.on('load', () => { loads += 1; });
    await page.getByText('ゲームを読み込めませんでした').waitFor({ timeout: 15_000 });
    assert.ok(loads >= 1 && loads <= 3, `読み直しは1回だけのはず: ${loads}`);
    site.miss = () => false;
    await page.getByRole('button', { name: 'もう一度読み込む' }).click();
    await start(page).click(); await page.getByText(MODES).first().waitFor({ timeout: 15_000 });
  }
  console.log('load-check PASS（本体が無いとき: 1回読み直してから知らせる）');
  site.close();
} finally { await browser.close(); }
