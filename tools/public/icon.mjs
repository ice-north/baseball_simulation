// 公開版のアイコン（タブ・検索結果・スマホのホーム画面）を、icon.svg から書き出す。
//   node tools/public/icon.mjs   → icon.png（180px）と favicon.ico（48px。Google は48の倍数を求める）
import { readFileSync, writeFileSync } from 'node:fs';
import { launchBrowser } from '../sim-harness/lib/browser.mjs';

const at = (name) => new URL(name, import.meta.url), svg = readFileSync(at('icon.svg')).toString('base64');
const browser = await launchBrowser();
const draw = async (size) => {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<body style="margin:0"><img src="data:image/svg+xml;base64,${svg}" width="${size}" height="${size}" style="display:block">`);
  return page.screenshot();
};
writeFileSync(at('icon.png'), await draw(180));
const png = await draw(48), head = Buffer.alloc(22);
head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); head[6] = 48; head[7] = 48; // 絵が1つ・48px
head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
writeFileSync(at('favicon.ico'), Buffer.concat([head, png]));
await browser.close();
