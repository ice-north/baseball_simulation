// エディットの「チーム名」→「社会人」（社会人チームの編集・追加・削除）の通し検査（ブラウザ）。約10秒。
// 足す → 同じ名前は断る → 直す（地区を移すと付いていく）→ 最初の内容に戻す → 消す・戻す → 読み直しても残る
// 引数: --shots <置き場>（見た目を撮る） --mobile（390幅）
import assert from 'node:assert/strict';
import { driver, launchBrowser, startPreview, BASE } from './lib/singleplayer.mjs';

const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const mobile = process.argv.includes('--mobile');
const stop = await startPreview();
const browser = await launchBrowser();
const page = await (await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 }, deviceScaleFactor: shots ? 2 : 1 })).newPage();
page.setDefaultTimeout(9000);
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console.error: ${m.text().slice(0, 300)}`); });
// 知らせの窓と確認の窓は、次の操作の前に driver が閉じる（確認には「はい」）
const told = [];
const { click } = driver(page, { onTell: (text) => told.push(text) });
let n = 0;
const shot = async (name) => {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(over <= 1, `${name}: 横に${over}pxはみ出している`);
  if (shots) { await page.waitForTimeout(800); await page.screenshot({ path: `${shots}/corp-${mobile ? 'sp' : 'pc'}-${++n}-${name}.png` }); }
};
const button = (name, exact = true) => page.getByRole('button', { name, exact });
const region = (name) => page.locator('.corp-region', { hasText: name });
const count = async (name) => Number(await region(name).first().locator('b').innerText());
const line = (name) => page.locator('.corp-line', { hasText: name });
const openScreen = async () => { await click('^エディット$'); await click('^チーム名'); await button('社会人').click(); await page.locator('.corp-list').waitFor(); };

try {
  await page.goto(`${BASE}/`);
  await openScreen();
  await shot('list');
  const hokkaido = await count('北海道'), tohoku = await count('東北');
  const first = await page.locator('.corp-line strong').first().innerText();

  await button('この地区にチームを追加').click();
  const name = page.getByLabel('チーム名', { exact: true }), city = page.getByLabel('都市', { exact: true });
  await name.fill(first); await city.fill('札幌');
  await shot('add');
  await button('追加する').click();
  await name.fill(' 検査ベアーズ ');
  assert.match(told.join(), /ほかで使っている名前です/, '同じ名前のチームを足せてしまう');
  await button('A').click();
  await button('追加する').click();
  await line('検査ベアーズ').waitFor();
  assert.equal(await count('北海道'), hokkaido + 1, '足したチームが地区の数に入らない');
  assert.equal(await line('検査ベアーズ').locator('.corp-rank').innerText(), 'A');

  // もとからあるチームを東北へ移す → 東北の一覧に付いていく → 最初の内容に戻す
  await line(first).click();
  await shot('edit');
  await name.fill('検査ドーム');
  await page.getByLabel('地区', { exact: true }).selectOption({ label: '東北' });
  await button('保存').click();
  await line('検査ドーム').waitFor();
  assert.equal(await count('東北'), tohoku + 1, '地区を移したチームが付いてこない');
  assert.match(await line('検査ドーム').innerText(), /変更済み/);
  assert.equal(await page.getByRole('button', { name: /^社会人チーム設定/ }).count(), 0);
  await page.reload();
  await openScreen();
  await page.getByLabel('名前で探す').fill('検査');
  assert.equal(await page.locator('.corp-line').count(), 2, '読み直すと、変えたチームが残っていない');
  await shot('search');
  await line('検査ドーム').click();
  await button('最初の内容に戻す').click();
  await page.getByLabel('名前で探す').fill('');
  await region('北海道').click();
  await line(first).waitFor();

  await line(first).click();
  await button('削除').click();
  await region('削除したチーム').click();
  assert.equal(await page.locator('.corp-list .corp-line').count(), 1);
  await shot('deleted');
  await button('戻す').click();
  await region('削除したチーム').waitFor({ state: 'detached' });
  await line(first).waitFor();
  assert.equal(await count('東北'), tohoku);
  assert.deepEqual(errors, []);
  console.log('PASS エディットの社会人チーム: 追加・同名の断り・編集・地区の移動・最初に戻す・削除と戻す・読み直し');
} catch (e) {
  if (shots) await page.screenshot({ path: `${shots}/corp-fail.png` });
  throw e;
} finally { await browser.close(); stop(); }
