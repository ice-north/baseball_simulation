// 撮ってあるコマから紹介動画の絵を描き出す（scene.js）。4つに分けて同時に描く。
//   node tools/public/promo/render.mjs <コマのフォルダ> <出すフォルダ> <幅>x<高さ> [時刻,時刻…]   時刻を渡すとその1枚ずつだけ
//   最後に --play を付けると、オープニングを使わない版
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../../sim-harness/lib/browser.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const args = process.argv.slice(2), SCENE = `/tools/public/promo/scene.js${args.includes('--play') ? '?play' : ''}`;
const [clips, out, size, only] = args.filter((a) => a !== '--play'), [w, h] = size.split('x').map(Number);
mkdirSync(out, { recursive: true });
const TYPES = { '.js': 'text/javascript', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  if (path === '/') { res.setHeader('content-type', 'text/html'); res.end(`<style>@font-face{font-family:'Opening Head';src:url(/public/fonts/opening-head.woff2)}@font-face{font-family:'Solo Num';font-weight:700;src:url(/public/fonts/look-num-bold.woff2)}</style><canvas id=c width=${w} height=${h}></canvas>`); return; }
  const file = path.startsWith('/clips/') ? join(clips, path.slice(7)) : join(root, path);
  if (!existsSync(file)) { res.statusCode = 404; res.end(); return; }
  res.setHeader('content-type', TYPES[extname(file)] || 'application/octet-stream'); res.end(readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const url = `http://127.0.0.1:${server.address().port}/`, browser = await launchBrowser();
const lane = async (list) => {
  const page = await browser.newPage(); page.on('pageerror', (e) => { console.error(e.message); process.exitCode = 1; });
  await page.goto(url);
  await page.evaluate(async (src) => { await Promise.all([document.fonts.load("900 40px 'Opening Head'", '大A'), document.fonts.load("700 40px 'Solo Num'", '1')]); window.promo = await import(src); }, SCENE);
  for (const { name, t } of list) {
    const data = await page.evaluate(async ([time, w, h]) => {
      const images = await Promise.all(window.promo.clipsAt(time).map(async (src) => { const i = new Image(); i.src = `/clips/${src}`; await i.decode(); return i; }));
      const cv = document.getElementById('c'), c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.imageSmoothingQuality = 'high'; window.promo.drawFrame(c, w, h, time, images);
      return cv.toDataURL('image/jpeg', 0.95).slice(23);
    }, [t, w, h]);
    writeFileSync(join(out, `${name}.jpg`), Buffer.from(data, 'base64'));
  }
  await page.close();
};
const probe = await browser.newPage(); await probe.goto(url);
const { TOTAL, FPS, MARKS } = await probe.evaluate(async (src) => { const s = await import(src); return { TOTAL: s.TOTAL, FPS: s.FPS, MARKS: s.MARKS }; }, SCENE);
writeFileSync(join(out, 'marks.json'), JSON.stringify(MARKS));
const all = only ? only.split(',').map((t) => ({ name: `t${t}`, t: Number(t) })) : Array.from({ length: Math.round(TOTAL * FPS) }, (_, i) => ({ name: String(i).padStart(5, '0'), t: i / FPS }));
await Promise.all([0, 1, 2, 3].map((n) => lane(all.filter((_, i) => i % 4 === n))));
console.log(`${all.length} コマ（${TOTAL.toFixed(1)}秒）`); await browser.close(); server.close();
