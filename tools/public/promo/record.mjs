// 紹介動画に使うゲーム画面を、公開版（オリジナル名）から1コマずつ撮る。時計と CSS の動きを止めて進めるので、重くてもカクつかない。
//   node tools/public/promo/record.mjs <公開用の置き場のフォルダ（ビルド済み）> <コマを置くフォルダ> [order|game|draft|select]   約3分。名前を付けると、作ったセーブからその画面だけ撮る
//   続けて: render.mjs → sound.py → ffmpeg（README.md）
// ⚠ 本塁打の球は、試合を進めて探してから、同じ種で同じ球まで進め直して撮る。種（試合）を4つ同時に探し、本塁打が無ければ長打を撮る
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const site = resolve(process.argv[2]), out = resolve(process.argv[3]), only = process.argv[4];
process.env.SINGLE_TEST_PORT ||= '4211'; // セーブはポートごとに分かれるので、途中で変えない
const { BASE, NAMES, PORT, driver, launchBrowser, root } = await import('../../sim-harness/lib/singleplayer.mjs');
const made = JSON.parse(readFileSync(join(root, 'src/names/original-names.json'))).names;
Object.assign(NAMES, { hosei: made['uni.4'], tokyo: made['uniLeague.tokyo_big6'], shikoku: made['league.shikoku'], tokushima: made['team.il_shikoku_1'] });
mkdirSync(out, { recursive: true });
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: site, stdio: 'ignore' });
for (let i = 0; i < 50 && !(await fetch(BASE).then((r) => r.ok, () => false)); i += 1) await new Promise((r) => setTimeout(r, 100));

async function open(save) {
  const browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2, ...(save ? { storageState: join(out, `${save}.json`) } : {}) });
  await context.addInitScript(() => {
    window.__reseed = (s) => { let a = s; Math.random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
    window.__reseed(7);
    localStorage.setItem('baseballSim_tutorial_enabled', 'false');
    addEventListener('DOMContentLoaded', () => { const e = document.createElement('style'); e.textContent = '[data-testid=dev-advance]{opacity:0!important}::-webkit-scrollbar{display:none}'; document.head.append(e); });
  });
  const page = await context.newPage(); page.setDefaultTimeout(40000); page.on('pageerror', (e) => console.error(e.message));
  await page.clock.install();
  const ui = driver(page), keep = async (name) => context.storageState({ path: join(out, `${name}.json`), indexedDB: true });
  const tap = (name) => () => page.getByRole('button', { name }).first().evaluate((e) => e.click());
  return { browser, context, page, ui, keep, tap };
}
async function shoot({ context, page }, name, frames, acts) {
  const dir = join(out, name); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir);
  const cdp = await context.newCDPSession(page);
  await page.evaluate(() => {
    const held = new WeakSet();
    window.__step = (dt) => { for (const a of document.getAnimations()) { if (!held.has(a)) { a.pause(); held.add(a); } const end = Number(a.effect.getComputedTiming().endTime), t = Number(a.currentTime || 0) + dt; if (t >= end && Number.isFinite(end)) a.finish(); else a.currentTime = t; } };
  });
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 40));
  for (let i = 0; i < frames; i += 1) {
    await acts[i]?.(); await page.clock.runFor(i % 3 ? 33 : 34); await page.evaluate(() => window.__step(1000 / 30));
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    writeFileSync(join(dir, `${String(i).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'));
  }
  await page.clock.resume(); console.log(name, frames);
}

async function tryout() {
  const s = await open(); await s.ui.newIndependentTryout(); await s.page.waitForTimeout(800);
  const row = (n) => () => s.page.locator('.cand-table tbody tr').nth(n).evaluate((e) => e.click());
  await shoot(s, 'tryout', 125, { 8: row(3), 30: row(1), 52: row(0), 74: s.tap(/^指名する$/) }); await s.browser.close();
}
async function select() {
  const s = await open(); await s.page.goto(BASE); await s.ui.click('はじめから'); await s.page.waitForTimeout(1500);
  await shoot(s, 'select', 125, { 34: s.tap('大学野球'), 54: s.tap(NAMES.tokyo), 74: s.tap(NAMES.hosei) }); await s.browser.close();
}
async function camp() {
  const s = await open(); await s.page.goto(`${BASE}/?dev=1`);
  for (const t of ['はじめから', '大学野球', NAMES.tokyo, NAMES.hosei, `${NAMES.hosei}で始める`, 'キャンプへ進む']) await s.ui.click(t);
  await s.page.waitForTimeout(1500);
  await shoot(s, 'camp', 125, { 6: s.tap(/幅を広げる/), 18: s.tap(/長所を伸ばす/), 36: s.tap(/練習を実行/) }); await s.browser.close();
}
/** 開幕のセーブと、ドラフト会議の前日のセーブを作る */
async function saves() {
  const s = await open(); await s.ui.newUniversityGame(); await s.ui.saveToSlot1(); await s.keep('open');
  const autumn = (async () => {
    await s.ui.advanceToSummerCamp(); await s.ui.runCamp(); await s.ui.click('秋季リーグへ'); await s.page.waitForTimeout(800);
    await s.ui.advance('phase'); await s.ui.click('キャンセル'); await s.ui.saveToSlot1(); await s.keep('autumn'); await s.browser.close(); await draft();
  })();
  await Promise.all([order(), game(), autumn]);
}
async function order() {
  const s = await open('open'); await s.ui.continueSlot1(); await s.ui.click('編成'); await s.page.waitForTimeout(900);
  const hit = (n) => async () => { const q = await s.page.locator('tbody[aria-label="スタメン"] tr[data-slot]').nth(n).locator('td').nth(5).boundingBox(); await s.page.mouse.click(q.x + q.width / 2, q.y + q.height / 2); };
  await shoot(s, 'order', 125, { 4: () => s.page.getByText('試合のオーダー').first().click(), 46: hit(1), 68: hit(4) }); await s.browser.close();
}
async function draft() {
  const s = await open('autumn'); await s.ui.continueSlot1();
  for (let i = 0; i < 3 && !(await s.ui.visible(/^進む$/)); i += 1) await s.ui.advance('phase');
  await shoot(s, 'draft', 230, { 4: s.tap(/^進む$/), 110: s.tap(/次の指名を発表/), 170: s.tap(/一斉発表/) }); await s.browser.close();
}
async function game() {
  const start = async (seed) => {
    const s = await open('open'), { page, ui } = s; await ui.continueSlot1();
    for (let i = 0; i < 20 && !(await ui.btn(/試合采配/).count()); i += 1) { await ui.btn(/1日進める/).first().click(); await page.waitForTimeout(500); }
    await page.evaluate((n) => window.__reseed(n), seed);
    const auto = ui.btn(/おまかせ采配/); if ((await auto.getAttribute('aria-pressed')) === 'true') await auto.click();
    await ui.btn(/試合采配/).click(); await ui.btn(/試合終了まで/).waitFor(); await page.waitForTimeout(1500);
    const once = (n) => page.evaluate((k) => { const b = [...document.querySelectorAll('button')].find((e) => /^1球/.test(e.textContent.trim())); if (!b || b.disabled) return false; window.__reseed(k); b.click(); return true; }, seed * 1000 + n);
    return { ...s, throwNo: async (n) => { for (let i = 0; i < 80; i += 1) { if (await once(n)) { await page.waitForTimeout(60); return; } await page.waitForTimeout(100); } throw new Error('投げられない'); } };
  };
  // こちらの攻撃（表）で本塁打が出る球の番号。無ければ最初の長打
  const search = async (seed) => {
    const look = await start(seed); let far = null;
    try {
      for (let n = 0; n < 250; n += 1) {
        await look.throwNo(n); const text = await look.page.evaluate(() => document.body.innerText);
        if (!/回表/.test(text)) continue;
        if (/ホームラン！/.test(text)) return { seed, n, homer: true };
        if (/(二塁打|三塁打)！/.test(text)) far ||= { seed, n };
      }
    } catch (e) { console.log(`種${seed}: ${e.message}`); } finally { await look.browser.close(); }
    return far;
  };
  const found = (await Promise.all([3, 4, 5, 6].map(search))).filter(Boolean), best = found.find((f) => f.homer) || found[0];
  if (!best) throw new Error('長打が出ない。種を変える');
  const { seed, n } = best; console.log(`種${seed} の ${n + 1}球目（${best.homer ? '本塁打' : '長打'}）`);
  const s = await start(seed); for (let i = 0; i < n; i += 1) await s.throwNo(i);
  await s.page.waitForTimeout(3000); await shoot(s, 'game', 130, { 6: () => s.page.evaluate((k) => { window.__reseed(k); [...document.querySelectorAll('button')].find((e) => /^1球/.test(e.textContent.trim())).click(); }, seed * 1000 + n) }); await s.browser.close();
}
try { await (only ? { order, game, draft, select }[only]() : Promise.all([saves(), tryout(), camp(), select()])); } finally { server.kill(); }
process.exit(0);
