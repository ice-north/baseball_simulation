// 公開用の置き場（オリジナル名の一人用だけ）へ写す。
//   node tools/public-copy.mjs <公開用の置き場のフォルダ>           写す（.git と node_modules のほかは入れ替える）
//   node tools/public-copy.mjs --check <公開用の置き場のフォルダ>   ビルドした dist に、実名とオンラインの物が残っていないか
// 写すもの: `src/main.jsx` から読まれるファイル・public（オンラインだけの物とプロの旗は外す）・ビルドの設定。検査とサーバーは写さない（検査はこの置き場で回す）。
// ⚠ 公開用の置き場は手で直さない。次に写したときに消える。
import './sim-harness/lib/bootstrap.mjs';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const check = process.argv[2] === '--check';
const target = process.argv[check ? 3 : 2];
const die = (message) => { console.error(message); process.exit(1); };
if (!target) die('使い方: node tools/public-copy.mjs [--check] <公開用の置き場のフォルダ>');
const out = resolve(target);
if (!existsSync(join(out, '.git'))) die(`${out} は git の置き場ではない`);
if (existsSync(join(out, 'vercel.json'))) die(`${out} は公開用の置き場ではない（vercel.json がある）`);
const read = (path) => readFileSync(path, 'utf8');
const swap = (text, from, to) => { if (!text.includes(from)) die(`書き換える所が見つからない: ${from}`); return text.replace(from, () => to); };

if (check) {
  const { shippedNames } = await import('../src/names/nameBook.js');
  const made = JSON.parse(read(join(root, 'src/names/original-names.json'))).names;
  const names = Object.values(made);
  const words = ['Oceans', 'レジェンズ', '王子']; // 愛称の表の言葉と「八王子」
  const kept = { has: (name) => words.includes(name) || names.some((own) => own.includes(name)) };
  const left = [];
  const html = readdirSync(join(out, 'dist')).filter((name) => name.endsWith('.html'));
  const code = readdirSync(join(out, 'dist/assets')).map((name) => `assets/${name}`);
  if (code.filter((name) => name.endsWith('.js')).length < 2) die('ゲーム本体が、タイトルと分かれていない');
  for (const file of [...html, ...code]) {
    const text = read(join(out, 'dist', file));
    for (const [key, name] of Object.entries(shippedNames())) {
      // 高校と略称は地名・名字と同じ字が多いので、4文字以上の高校だけ見る
      if (kept.has(name) || /^(abbr|proShort|proScout)\./.test(key) || (key.startsWith('hs.') && name.length < 4)) continue;
      if (text.includes(name)) left.push(`${file}: ${key} ${name}`);
    }
    for (const word of ['オンラインペナント', 'Supabase', 'supabase', 'Vercel', '/api/online']) if (text.includes(word)) left.push(`${file}: ${word}`);
  }
  for (const path of ['flag', 'online.html', 'online.webmanifest']) if (existsSync(join(out, 'dist', path))) left.push(`dist/${path}`);
  const page = readFileSync(join(out, 'dist/index.html'));
  if (page.indexOf('id="about"') < 0 || page.length > 100_000) die('紹介文が無いか、ページが重い（検索エンジンは先頭 2MB しか読まない）');
  if (left.length) die(`公開用に残っている:\n  ${left.join('\n  ')}`);
  console.log(`public-copy --check PASS（${[...html, ...code].join('・')}）`);
  process.exit(0);
}

// 1. 前の中身を片付ける
for (const name of readdirSync(out)) if (!['.git', 'node_modules'].includes(name)) rmSync(join(out, name), { recursive: true });

// 2. 一人用の入口から読まれるファイルだけを写す
const seen = new Set();
const visit = (path) => {
  if (seen.has(path)) return;
  if (!existsSync(path)) die(`読まれているファイルが無い: ${relative(root, path)}`);
  seen.add(path);
  if (!/\.(jsx?|css)$/.test(path)) return;
  const code = read(path).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const refs = path.endsWith('.css') ? code.matchAll(/@import\s+(?:url\()?['"](\.[^'"]+)['"]/g)
    : code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.[^'"]+)['"]/g);
  for (const [, ref] of refs) visit(resolve(dirname(path), ref));
};
visit(join(root, 'src/main.jsx'));
visit(join(root, 'src/names/original-names.json'));
for (const path of seen) {
  const to = join(out, relative(root, path));
  mkdirSync(dirname(to), { recursive: true });
  cpSync(path, to);
}
cpSync(join(root, 'public'), join(out, 'public'), { recursive: true });
for (const file of readdirSync(join(root, 'public'))) if (file === 'online.webmanifest' || file.startsWith('look-icon')) rmSync(join(out, 'public', file)); // オンラインだけの物
for (const file of ['package-lock.json', 'postcss.config.js', 'tailwind.config.js', 'index.html']) cpSync(join(root, file), join(out, file));

// 3. 名簿をオリジナル名にする（書き換える道具は、写した先のファイルを直す）
cpSync(join(root, 'tools'), join(out, 'tools'), { recursive: true, filter: (path) => !/\/(scenes|docs|names)$/.test(path) });
execFileSync(process.execPath, ['tools/names-file.mjs', 'bake', 'src/names/original-names.json'], { cwd: out, stdio: 'inherit' });
rmSync(join(out, 'tools'), { recursive: true });

// 4. 公開版だけの違い
const edit = (file, change) => writeFileSync(join(out, file), change(read(join(out, file))));
edit('src/edition.js', (text) => swap(text, 'PUBLIC_EDITION = false', 'PUBLIC_EDITION = true'));
const noComments = (text) => text.replace(/\s*<!--(?!\[)[\s\S]*?-->/g, '');
// 検索の結果と、SNS に貼ったときに出る文と絵（絵は tools/public/ogp.mjs で作る。アドレスを変えたらここも直す）。
// google-site-verification は Search Console の持ち主の印。消すと登録が外れる
const { PUBLIC_URL: SITE } = await import('../src/edition.js');
const { RELEASES } = await import('../src/releases.js');
const TITLE = 'NEXT STAGE｜アマチュア野球の監督ゲーム（大学・社会人・独立リーグ）無料ブラウザゲーム';
const ABOUT = '大学・社会人・独立リーグの監督になって選手を育て、プロへ送り出す無料ブラウザゲーム。登録なし、スマホ・PCで遊べます。';
// アイコン（絵は tools/public/icon.svg。直したら icon.mjs で書き出す）と、検索結果に出るサイト名
const NO_ICON = '<link rel="icon" href="data:,">';
const ICONS = `<link rel="icon" href="/favicon.ico" sizes="48x48">
  <link rel="icon" href="/icon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/icon.png">`;
const SITE_NAME = JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'NEXT STAGE', alternateName: ['NEXT STAGE 野球シミュレーター', 'ネクストステージ'], url: SITE });
for (const file of ['favicon.ico', 'icon.svg', 'icon.png']) cpSync(join(root, 'tools/public', file), join(out, 'public', file));
const rootTag = '<div id="root"></div>';
edit('index.html', (text) => swap(swap(swap(swap(noComments(text), NO_ICON, ICONS), /<title>.*<\/title>/.exec(text)[0], `<title>${TITLE}</title>`), rootTag, `<div id="root"><div id="boot"><h1>NEXT STAGE</h1><p>読み込んでいます…</p></div></div>
${read(join(root, 'tools/public/about.html'))}`), '</title>\n', `</title>
  <meta name="description" content="${ABOUT}">
  <link rel="canonical" href="${SITE}">
  <meta name="google-site-verification" content="WRF8MUv6xGbuoVWcuGZgshJHK1DrLSX4-Ii8nD6Axs4">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="NEXT STAGE">
  <meta property="og:title" content="${TITLE}">
  <meta property="og:description" content="${ABOUT}">
  <meta property="og:url" content="${SITE}">
  <meta property="og:image" content="${SITE}card.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="NEXT STAGE アマチュア野球の監督ゲーム">
  <meta property="og:locale" content="ja_JP">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">${SITE_NAME}</script>
`));
cpSync(join(root, 'tools/public/card.png'), join(out, 'public/card.png'));
cpSync(join(root, 'tools/public/ogp.png'), join(out, 'public/ogp.png')); // 前の絵。もう貼られた投稿が読む
const updated = RELEASES[0].date.replace(/(\d+)年(\d+)月(\d+)日/, (_, y, m, d) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);
writeFileSync(join(out, 'public/sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE}</loc><lastmod>${updated}</lastmod></url>
</urlset>
`);
writeFileSync(join(out, 'public/robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`);
edit('public/legal.html', (text) => {
  // <!--身内--> … <!--/身内--> は外し、<!--公開 … --> は中身を出す。項目の番号は振り直す
  let page = noComments(swap(text, NO_ICON, ICONS).replace(/<!--身内-->[\s\S]*?<!--\/身内-->\n?/g, '').replace(/<!--公開 ([\s\S]*?)-->/g, '$1'));
  page = page.replace(/<section[\s\S]*?<\/section>/g, (part) => { let n = 0; return part.replace(/<h3>\d+\. /g, () => `<h3>${n += 1}. `); });
  const left = page.match(/オンライン|参加者|アカウント|Vercel|Supabase|GitHub|アプリ/);
  if (left) die(`規約に身内用の言葉が残っている: ${left[0]}（public/legal.html に印を付ける）`);
  return page;
});
const pkg = JSON.parse(read(join(root, 'package.json')));
writeFileSync(join(out, 'package.json'), `${JSON.stringify({ ...pkg, name: 'next-stage', private: true, scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' } }, null, 2)}\n`);
writeFileSync(join(out, 'vite.config.js'), `import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// タイトルを先に出し、ゲーム本体（src/App.jsx）は後ろで読む（src/components/TitleHost.jsx）。
// 本体の場所を印に書いておき、オープニングの間に取っておけるようにする。見た目の表は「読み込んでいます」の後ろに置き、待たせない
const gameLater = {
  name: 'game-later',
  enforce: 'post',
  generateBundle(_, bundle) {
    const app = Object.values(bundle).filter((file) => file.type === 'chunk' && file.isDynamicEntry);
    if (app.length !== 1) throw new Error('後ろで読む本体は1つのはず: ' + app.map((file) => file.fileName).join('・'));
    const page = bundle['index.html'], html = String(page.source), css = html.match(/<link rel="stylesheet"[^>]*>/), about = '<section id="about"';
    if (!css || !html.includes(about)) throw new Error('index.html の形が、思った所と違う');
    page.source = html.replace(css[0], '').replace(about, () => css[0] + '\\n<link id="game-code" data-href="/' + app[0].fileName + '" crossorigin>\\n' + about);
  },
}

// セーブはアドレス（ポートも）ごとに分かれるので、番号を勝手にずらさない
export default defineConfig({
  plugins: [react(), gameLater],
  server: { port: 3000, strictPort: true },
  // 見た目の表は分けない（分けると読む順番が変わり、重ね方が変わる）
  build: { cssCodeSplit: false, modulePreload: { polyfill: false }, chunkSizeWarningLimit: 100000000 },
})
`);
writeFileSync(join(out, '.node-version'), '22\n');
writeFileSync(join(out, '.gitignore'), 'node_modules\ndist/\n*.log\n.env\n.env.*\n');
// 配信（Cloudflare Pages）の決まり。404.html が無いと、無いページでもゲームが開いてしまう
writeFileSync(join(out, 'public/_headers'), '/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: SAMEORIGIN\n  Referrer-Policy: strict-origin-when-cross-origin\n\n'
  // 中身が変わると名前も変わるファイルは、2回目から取り直さない。字は名前が変わらないので1日だけ
  + '/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n\n/fonts/*\n  Cache-Control: public, max-age=86400\n');
writeFileSync(join(out, 'public/404.html'), `<!DOCTYPE html>
<html lang="ja"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">${ICONS}<title>ページがありません | NEXT STAGE</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:16px;padding:24px;text-align:center;font:700 18px/1.7 sans-serif;color:#0e2438;background:#f4f1e8}a{color:#0b4f91}</style></head>
<body><p>このページはありません。</p><p><a href="/">NEXT STAGE のタイトルへ</a></p></body></html>
`);
writeFileSync(join(out, 'README.md'), `# NEXT STAGE

野球シミュレーター「NEXT STAGE」の公開用の置き場。© 2026 北乃あいす

- ここは開発の置き場から道具で写したもの。**直接直さない**（次に写したときに消える）。
- 作り方: \`npm ci\` → \`npm run build\` → \`dist\` を配信する。
- Cloudflare Pages: ビルドのコマンド \`npm run build\`、出力のフォルダ \`dist\`。
`);
console.log(`${seen.size} 個のファイルを ${out} へ写した。続けて: npm ci && npm run build → node tools/public-copy.mjs --check ${target}`);
