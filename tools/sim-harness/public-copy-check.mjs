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
