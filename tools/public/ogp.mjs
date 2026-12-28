// 公開版を SNS に貼ったときに出る絵（1200×630）を、タイトル画面から作り直す。先に npm run build。
//   node tools/public/ogp.mjs   → tools/public/ogp.png（public-copy.mjs が公開用の置き場へ写す）
// ⚠ 版の番号は入れない（上げるたびに撮り直しになる）。実名も入れない
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../sim-harness/lib/browser.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const PORT = process.env.SINGLE_TEST_PORT || '4191';
const url = `http://127.0.0.1:${PORT}/`;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', PORT, '--strictPort'], { cwd: root, stdio: 'ignore' });
let browser;
try {
  for (let i = 0; i < 50; i += 1) { if (await fetch(url).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 100)); }
  browser = await launchBrowser();
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' })).newPage();
  await page.goto(url);
  await page.locator('.title-menu').waitFor();
  await page.evaluate(() => {
    document.querySelector('.title-name small')?.remove();
    const menu = document.querySelector('.title-menu');
    menu.innerHTML = `<p style="margin:0;font:900 47px/1.42 'Opening Head';letter-spacing:-.02em;white-space:nowrap">野球界を<br>支えているのは<br>アマチュアだ！</p>
      <p style="margin:26px 0 0;display:grid;gap:8px;font:900 25px/1.3 'Opening Head'">${[['大学野球', '#ffb020'], ['社会人野球', '#7cbcff'], ['独立リーグ', '#34d399']]
    .map(([name, color]) => `<span style="display:flex;align-items:center;gap:14px"><i style="width:26px;height:20px;background:${color};transform:skewX(-14deg)"></i>${name}</span>`).join('')}</p>`;
    menu.style.cssText = 'width:auto;margin:0 0 0 15%';
  });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: fileURLToPath(new URL('./ogp.png', import.meta.url)) });
} finally { await browser?.close(); server.kill(); }
