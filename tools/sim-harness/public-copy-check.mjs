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
  assert.ok(existsSync(join(out, 'public/ogp.png')), 'SNS 用の絵が無い');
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
