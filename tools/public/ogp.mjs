// 公開版を SNS に貼ったときに出る絵（1200×630）を、ゲーム画面のコマから作り直す。
//   node tools/public/ogp.mjs <コマ.jpg>   → tools/public/card.png（public-copy.mjs が公開用の置き場へ写す）
// コマは紹介動画と同じ道具で撮る（tools/public/promo/record.mjs の `game`。本塁打の帯が出ている 0030.jpg あたり）
// ⚠ 版の番号も実名も入れない。絵を替えたら名前も替える（X などは、同じアドレスの絵を覚えていて、しばらく前のものを出す）。ogp.png は前の絵
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../sim-harness/lib/browser.mjs';

const data = (path, type) => `data:${type};base64,${readFileSync(path).toString('base64')}`;
const font = data(fileURLToPath(new URL('../../public/fonts/opening-head.woff2', import.meta.url)), 'font/woff2');
const browser = await launchBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(`<style>
    @font-face { font-family: Head; src: url(${font}); }
    body { margin: 0; width: 1200px; height: 630px; overflow: hidden; position: relative; background: #143250; color: #f4f1e8; font: 900 30px/1.4 Head; }
    img { position: absolute; left: 290px; top: -76px; width: 1300px; }
    .edge, .side { position: absolute; inset: 0; clip-path: polygon(0 0, 590px 0, 450px 100%, 0 100%); background: #ffb020; }
    .side { clip-path: polygon(0 0, 574px 0, 434px 100%, 0 100%); background: #143250; }
    main { position: absolute; left: 44px; top: 66px; }
    h1 { margin: 0; font-size: 128px; line-height: .96; letter-spacing: -.03em; }
    i { display: block; height: 10px; margin-top: 7px; transform: skewX(-24deg); }
    p { margin: 34px 0 0; font-size: 31px; line-height: 1.5; white-space: nowrap; }
    b { display: inline-block; margin-top: 18px; padding: 6px 20px; font-size: 25px; color: #0e2438; background: #ffb020; }
  </style><img src="${data(process.argv[2], 'image/jpeg')}"><div class="edge"></div><div class="side"></div>
  <main><h1>NEXT<br>STAGE</h1><i style="width:370px;margin-top:22px;background:#ffb020"></i><i style="width:300px;background:#7cbcff"></i><i style="width:230px;background:#34d399"></i>
  <p>アマチュア野球の<br>監督ゲーム</p><b>無料・登録なし</b></main>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: fileURLToPath(new URL('./card.png', import.meta.url)) });
} finally { await browser.close(); }
