// 公開用の置き場へ写す道具（tools/public-copy.mjs）が、いまの中身で最後まで通るか。ビルドはしない。
import './lib/bootstrap.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), 'public-copy-'));
try {
  mkdirSync(join(out, '.git'));
  execFileSync(process.execPath, ['tools/public-copy.mjs', out], { cwd: root, stdio: 'pipe' });
  const read = (path) => readFileSync(join(out, path), 'utf8');
  const { FEEDBACK_URL, RELEASES } = await import('../../src/releases.js');
  assert.ok(read('public/legal.html').includes(FEEDBACK_URL), '意見のボタンと規約で、フォームの宛先が違う');
  assert.ok(RELEASES.every((r) => /^\d+\.\d+(\.\d+)?$/.test(r.version) && r.date && r.items.length), 'お知らせの書き方');
  const page = read('index.html');
  for (const mark of ['name="description"', 'property="og:image"', 'summary_large_image']) assert.ok(page.includes(mark), `検索・SNS 用の ${mark} が無い`);
  assert.ok(page.includes(`<title>${page.match(/og:title" content="([^"]+)/)[1]}</title>`), 'SNS 用の題が、ページの題と違う');
  assert.ok(existsSync(join(out, 'public', page.match(/og:image" content="[^"]+\/([^"/]+)"/)[1])), 'SNS 用の絵が無い');
  for (const file of ['favicon.ico', 'icon.svg', 'icon.png']) assert.ok(page.includes(`href="/${file}"`) && existsSync(join(out, 'public', file)), `アイコン ${file} が無い`);
  assert.equal(JSON.parse(page.match(/<script type="application\/ld\+json">(.+)<\/script>/)[1]).name, 'NEXT STAGE', '検索結果に出るサイト名');
  assert.match(page, /name="google-site-verification" content="[\w-]{43}"/, 'Search Console の印が無い');
  assert.match(page, /<section id="about"[\s\S]+よくある質問/, '検索エンジンが読む紹介文が無い');
  assert.match(read('public/robots.txt'), /Sitemap: https:.+sitemap\.xml/);
  assert.match(read('public/sitemap.xml'), /<loc>https:[^<]+<\/loc><lastmod>\d{4}-\d\d-\d\d</);
  const share = await import('../../src/season/shareText.js'), link = new URL(share.shareUrl(share.draftShareText('甲大学', 3)));
  assert.equal(link.origin + link.pathname, 'https://x.com/intent/tweet');
  assert.match(link.searchParams.get('text'), /^甲大学から3人がプロ入りしました。/);
  assert.equal(link.searchParams.get('hashtags'), '社会人野球,大学野球,独立リーグ');
  assert.ok(page.includes(`href="${link.searchParams.get('url')}"`), 'シェアのアドレスが、ページのアドレスと違う');
  assert.equal(share.draftShareText('甲大学', 0), '');
  assert.match(read('src/edition.js'), /PUBLIC_EDITION = true/);
  assert.match(read('src/season/npbTeams.js'), /CLUB_FLAGS = false/);
  const { NPB_CLUBS } = await import('../../src/season/npbTeams.js');
  assert.ok(NPB_CLUBS.every((club) => !read('src/season/npbTeams.js').includes(`'${club.name}'`)), 'プロの球団の実名が残っている');
  for (const path of ['public/flag', 'public/online.webmanifest', 'online.html', 'api', 'tools', 'src/onlineMain.jsx', 'src/online/OnlineApp.jsx']) assert.ok(!existsSync(join(out, path)), `${path} まで写している`);
  assert.doesNotMatch(read('public/legal.html'), /身内|<!--公開|オンライン/);
  assert.match(read('public/legal.html'), /Web Analytics/);
  assert.doesNotMatch(read('public/legal.html'), /分析の道具は入れていません/);
} finally { rmSync(out, { recursive: true, force: true }); }
console.log('public-copy-check PASS');
