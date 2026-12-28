// 一人用のロゴの画面（エディット → ロゴ）に画像を入れる通し検査（ブラウザ）。`npm run check:ui:logo`（約20秒）。
// 1. 1球団に画像を入れる → 札・チーム選びに出る・背景が透明になる・読み直しても残る
// 2. まとめて入れる: ファイル名から当てる。当たらないものは選んでから入る
// 3. プロの旗も替わる  4. ファイルに書き出して全部消し、読むと戻る
// 引数: --shots <置き場>（見た目を撮る） --mobile（390幅）
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { driver, launchBrowser, startPreview, BASE } from './lib/singleplayer.mjs';

const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const mobile = process.argv.includes('--mobile');
const viewport = mobile ? { width: 390, height: 844 } : { width: 1400, height: 900 };
const stop = await startPreview();
const browser = await launchBrowser();
const page = await (await browser.newContext({ viewport, deviceScaleFactor: shots ? 2 : 1 })).newPage();
page.setDefaultTimeout(15000);
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console.error: ${m.text().slice(0, 300)}`); });
const { click } = driver(page);
let n = 0;
const shot = async (name) => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/logo-${mobile ? 'sp' : 'pc'}-${++n}-${name}.png` }); } };
/** 白地（か透明）に、色の丸と字を描いた PNG */
const picture = async (name, color, { w = 600, h = 600, bg = '#fff' } = {}) => {
  const url = await page.evaluate(([c, cw, ch, b]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: cw, height: ch });
    const ctx = canvas.getContext('2d');
    if (b) { ctx.fillStyle = b; ctx.fillRect(0, 0, cw, ch); }
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(cw / 2, ch / 2, ch * 0.35, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `900 ${ch * 0.4}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('A', cw / 2, ch / 2);
    return canvas.toDataURL('image/png');
  }, [color, w, h, bg]);
  return { name, mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1], 'base64') };
};
const now = async () => Number((await page.getByTestId('logos-now').innerText()).split('/')[0]);
const tile = (name) => page.locator('.logo-tiles li', { hasText: name }).first();
const openScreen = async () => { await click('^エディット$'); await click('^ロゴ'); await page.getByTestId('logos-now').waitFor(); };
/** 描かれた画像の隅と真ん中の透け方 */
const alphas = (locator) => locator.evaluate(async (img) => {
  await img.decode();
  const c = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight });
  const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
  return [ctx.getImageData(1, 1, 1, 1).data[3], ctx.getImageData(c.width / 2, c.height * 0.1, 1, 1).data[3], c.width];
});

try {
  await page.goto(`${BASE}/`);
  await openScreen();
  const names = await page.locator('.logo-tiles span').allInnerTexts();
  const league = (await page.locator('.names nav button').first().innerText()).trim();
  assert.ok(names.length >= 6);

  await shot('screen');
  // 1. 1球団。白い背景は初めから透明。外すと残る
  await tile(names[0]).getByRole('button').click();
  await shot('window');
  await page.getByTestId('logo-image').setInputFiles(await picture('なんでも.png', '#c8102e'));
  const check = page.getByLabel('背景を透明にする');
  await check.waitFor();
  assert.equal(await check.isChecked(), true, '白い背景なのに、透明にする印が付いていない');
  await shot('picked');
  await check.uncheck();
  await page.waitForTimeout(400);
  assert.equal((await alphas(page.locator('.logo-look .is-big img')))[0], 255, '印を外しても背景が消えたまま');
  await check.check();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'このロゴにする' }).click();
  await page.locator('.logo-window').waitFor({ state: 'detached' });
  const shown = await alphas(tile(names[0]).locator('img'));
  assert.deepEqual(shown.slice(0, 2), [0, 255], `背景が透明になっていない: ${shown}`);
  assert.equal(shown[2], 384, '余白を切って 384px にそろえていない');
  assert.equal(await now(), 1);
  // 画像でないものは断る
  await tile(names[1]).getByRole('button').click();
  await page.getByTestId('logo-image').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('こわれた画像') });
  await page.locator('.logo-error').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.logo-window').waitFor({ state: 'detached' });

  // 2. まとめて。名前・「大学」を取った名前・当たらない名前・プロの旗
  await page.getByRole('button', { name: 'プロ野球', exact: true }).click();
  const club = (await page.locator('.logo-tiles span').allInnerTexts())[0];
  assert.ok(!(await page.locator('.pick-words canvas').getAttribute('data-word')).includes('undefined'));
  await shot('pro');
  await page.getByRole('button', { name: '大学', exact: true }).click();
  await page.getByTestId('logo-images').setInputFiles([
    await picture(`${names[1]}.png`, '#0a4da2'), await picture(`${names[2].normalize('NFD')}_ロゴ.png`, '#11683a', { bg: null }),
    await picture('IMG_0012.png', '#6d3fc4'), await picture(`${club}.png`, '#e8b620', { w: 900, bg: '#111' }),
  ]);
  await page.getByRole('button', { name: '3球団に入れる' }).waitFor();
  await shot('bulk');
  await page.locator('.logo-bulk li.is-bad input').fill(names[3]);
  await page.getByRole('button', { name: '4球団に入れる' }).click();
  await page.locator('.logo-window').waitFor({ state: 'detached' });
  assert.equal(await now(), 5);
  // フォルダを選ぶ: 中のフォルダの画像まで、画像でないものは飛ばす（名前は番号の鍵で付ける。日本語の名前は上で見た）
  const dir = mkdtempSync(join(tmpdir(), 'logos-'));
  mkdirSync(join(dir, 'corp'));
  writeFileSync(join(dir, 'uni.1.png'), (await picture('', '#ab2f8c')).buffer);
  writeFileSync(join(dir, 'corp', 'corp.1.png'), (await picture('', '#0f756b')).buffer);
  writeFileSync(join(dir, 'memo.txt'), 'x');
  // ⚠ 幅390のままだと、Playwright のブラウザが空のページでもフォルダを受け取れずに止まる
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.getByTestId('logo-folder').setInputFiles(dir);
  await page.setViewportSize(viewport);
  await page.getByRole('button', { name: '2球団に入れる' }).waitFor();
  assert.equal(await page.locator('.logo-bulk li').count(), 2);
  await page.getByRole('button', { name: 'やめる' }).click();
  rmSync(dir, { recursive: true });
  await shot('tiles');
  await page.getByRole('button', { name: 'プロ野球', exact: true }).click();
  assert.match(await tile(club).locator('img').getAttribute('src'), /^blob:/, 'プロの旗が替わらない');
  assert.equal((await alphas(tile(club).locator('img')))[0], 255, '旗の地の色が消えた');
  await click('^ここをおまかせで付ける');
  // オリジナル名の12球団は描いた旗（img）、ほかの名前は字の旗（.club-flag）になる
  await page.waitForFunction(() => document.querySelector('[data-testid=logos-now]').innerText.startsWith('16'));
  await page.locator('.is-club i > :is(img, .club-flag)').nth(11).waitFor();
  await shot('pro-after');

  // 4. 書き出す → 読み直しても残る → 全部戻す → 読む
  const total = await now();
  assert.equal(total, 16);
  const [download] = await Promise.all([page.waitForEvent('download'), click('ファイルに書き出す')]);
  const file = await download.path();
  assert.equal(Object.values(JSON.parse(readFileSync(file, 'utf8')).logos).filter((v) => v.img).length, 5);
  await page.reload();
  await openScreen();
  await tile(names[3]).locator('img').waitFor();
  assert.equal(await now(), total, '読み直したらロゴが減った');
  await click('^すべて元に戻す');
  await page.locator('.names-now small').first().click(); // 確認の窓は driver が「はい」で閉じる
  await page.waitForFunction(() => document.querySelector('[data-testid=logos-now]').innerText.startsWith('0'));
  assert.equal(await page.locator('.logo-tiles img').count(), 0);
  await page.getByTestId('logos-file').setInputFiles({ name: 'team-logos.json', mimeType: 'application/json', buffer: readFileSync(file) });
  await page.locator('.names-now small').first().click(); // 確認の窓は driver が「はい」で閉じる
  await tile(names[3]).locator('img').waitFor();
  assert.equal(await now(), total);
  await page.reload();
  await click('^はじめから$'); await click('大学野球');
  await page.waitForTimeout(500);
  await page.locator('button', { hasText: league }).first().click();
  await page.locator('.team-crest img').first().waitFor();
  assert.ok(await page.locator('.team-crest img').count() >= 4, 'チーム選びに画像のロゴが出ない');
  await shot('select');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(wide <= 0, `横にはみ出す（${wide}px）`);
  // 5. チーム名の画面で変えたランクが、チーム選びに出る
  await page.goto(`${BASE}/`);
  await click('^エディット$'); await click('^チーム名');
  const badge = page.locator('.name-rank').first();
  const was = await badge.innerText(), to = was === 'D' ? 'B' : 'D';
  await badge.click();
  await page.locator('.rank-line').getByRole('button', { name: to, exact: true }).click();
  assert.equal(await badge.innerText(), to);
  await shot('rank');
  await page.goto(`${BASE}/`);
  await click('はじめから'); await click('大学野球');
  await page.locator('.pick-card').first().click();
  assert.equal((await page.locator('.team-pick .pick-rank').first().innerText()).trim(), to, '変えたランクで始まらない');

  assert.deepEqual(errors, []);
  console.log('solo-logo-ui-check PASS');
} catch (e) {
  await page.screenshot({ path: '/tmp/baseball-logo-fail.png' }).catch(() => {});
  console.error(e, errors);
  process.exitCode = 1;
} finally { await browser.close(); stop(); }
