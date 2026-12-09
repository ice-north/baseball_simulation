// 選手の詳細の「打球方向を見る」（先方 Issue #31）を実画面で開く。
// オンラインの配布HTML（dist/online.html）を開き、通信はこの検査の中のリーグへつなぐ（`lib/serviceRoute.mjs`）。
//   npm run build && node tools/sim-harness/online-player-spray-ui-check.mjs
// 見ること（PC 1280px・スマホ 390px・320px）:
//  - 成績の下に「打球方向を見る」があり、押すと扇形の15区画と1行（引っ張り／センター／流し・ゴロ／ライナー／フライ）
//  - C型の打者は「引っ張り型」「流し型」が添えられる。投手は「打たれた打球」
//  - 区画を押すと「左中間・外野: 18球 7安打（.389）」の形が出る
//  - 図が横にはみ出さない（320px でも）。文に null・undefined・NaN が出ない
// SPRAY_SHOTS=<dir> を付けると画面写真を書き出す（PR に貼る用）。
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { launchBrowser, distHtml } from './lib/browser.mjs';
import { seasonService, routeToService } from './lib/serviceRoute.mjs';
import { failureShots } from './lib/failureShots.mjs';
import { getBatterType, cSideOf } from '../../src/game/batterType.js';
import { sprayTotal } from '../../src/online/sprayZones.js';

const html = await distHtml();
const base = 'http://localhost:3000';
const shots = process.env.SPRAY_SHOTS || null;
const browser = await launchBrowser();
const errors = [];
try {
  const fixture = await seasonService({ days: 24 });
  // 見せる3人（自球団の、打球のいちばん多い C型の引っ張り型・流し型の打者と、投手）
  const league = (await fixture.store.read()).league;
  const teamName = league.members[0].teamName;
  const season = league.records.seasons[league.season.year];
  const recordOf = (p) => Object.values(season.players).find((r) => r.id === p.id && r.teams.includes(teamName));
  const players = league.game.teams[teamName].players.map((p) => ({ p, r: recordOf(p) })).filter((x) => x.r);
  const best = (list, field) => list.sort((a, b) => sprayTotal(b.r[field]) - sprayTotal(a.r[field]))[0];
  const cBatters = players.filter(({ p }) => p.position !== 'pitcher' && getBatterType(p) === 'C');
  const picks = [
    ['pull', best(cBatters.filter(({ p }) => cSideOf(p) > 0), 'spray'), '引っ張り型'],
    ['oppo', best(cBatters.filter(({ p }) => cSideOf(p) < 0), 'spray'), '流し型'],
    ['pitcher', best(players.filter(({ p }) => p.position === 'pitcher'), 'sprayAllowed'), '打たれた打球'],
  ].filter(([, x]) => x);
  assert.ok(picks.some(([k]) => k === 'pull') && picks.some(([k]) => k === 'pitcher'), '前提: 見せる選手が居ない');

  for (const [width, height] of [
    [1280, 900],
    [390, 844],
    [320, 700],
  ]) {
    const context = await browser.newContext({ viewport: { width, height } });
    await routeToService(context, fixture);
    await context.route(`${base}/online`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
    const p = await context.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`${base}/online`);
    await p.locator('.online').first().waitFor();
    const openStats = async () => {
      const nav = p.locator('.online-page-nav');
      if (await nav.getByRole('button', { name: 'チーム分析', exact: true }).count()) {
        await nav.getByRole('button', { name: 'チーム分析', exact: true }).click();
        await p.locator('.online-page-tabs').getByRole('button', { name: '選手成績', exact: true }).click();
      } else {
        if (await p.getByRole('button', { name: 'ホーム', exact: true }).count())
          await p.getByRole('button', { name: 'ホーム', exact: true }).first().click();
        await p.getByRole('button', { name: '選手成績', exact: true }).first().click();
      }
      await p.locator('.online-roster-row').first().waitFor();
    };
    for (const [kind, { p: player }, mark] of picks) {
      await openStats();
      // 投手は投手の並びに居る（打者と投手の切り替えがあれば投手へ）
      const pitcherTab = p.getByRole('button', { name: '投手', exact: true });
      if (kind === 'pitcher' && (await pitcherTab.count())) await pitcherTab.first().click();
      const row = p.locator('.online-roster-row').filter({ hasText: player.name }).first();
      await row.scrollIntoViewIfNeeded();
      await row.click();
      const dialog = p.getByRole('dialog');
      await dialog.getByRole('heading', { name: '成績' }).waitFor();
      const open = dialog.getByRole('button', { name: '打球方向を見る', exact: true });
      await open.click();
      const spray = dialog.locator('.online-player-spray');
      await spray.locator('.online-spray-zone').first().waitFor();
      assert.equal(await spray.locator('.online-spray-zone').count(), 15, `${width}px ${player.name}: 区画が15でない`);
      const summary = await spray.locator('.online-spray-summary').innerText();
      assert.match(summary, /引っ張り \d+%・センター \d+%・流し \d+%\nゴロ \d+%・ライナー \d+%・フライ \d+%/, `1行の形が違う: ${summary}`);
      assert.ok(summary.includes(mark), `${width}px ${player.name}: 「${mark}」が無い: ${summary}`);
      for (const bad of ['null', 'undefined', 'NaN']) assert.ok(!summary.includes(bad), `${bad} が出た: ${summary}`);
      // 打球のある区画（塗ってある最初の区画）を押す
      const zone = spray.locator('.online-spray-zone[style]').first();
      await zone.click();
      assert.match(
        await spray.locator('figcaption').innerText(),
        /^(レフト線|左中間|センター|右中間|ライト線)・(内野|外野|柵越え): \d+球 \d+安打（(\.\d{3}|1\.000)）$/,
        '区画を押しても数が出ない',
      );
      // 横にはみ出さない（図・凡例とも）
      const over = await dialog.evaluate((d) => {
        const box = d.getBoundingClientRect();
        return [...d.querySelectorAll('.online-player-spray *')]
          .filter((n) => n.getBoundingClientRect().right > Math.min(box.right, innerWidth) + 1)
          .map((n) => `${n.textContent.slice(0, 20)}|${n.parentElement.className}|${n.tagName}.${n.className?.baseVal ?? n.className}:${Math.round(n.getBoundingClientRect().right)}>${Math.round(Math.min(box.right, innerWidth))}`)
          .slice(0, 3);
      });
      assert.deepEqual(over, [], `${width}px ${player.name}: 打球方向がはみ出す`);
      if (shots) {
        await spray.scrollIntoViewIfNeeded();
        await p.screenshot({ path: join(shots, `spray-${width}-${kind}.png`) });
      }
      await p.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' }).catch(() => {});
    }
    await context.close();
  }
  assert.deepEqual(errors, [], `画面のエラー: ${errors.join(' / ')}`);
  console.log(`online-player-spray-ui-check OK（${picks.map(([k, { p }]) => `${k}=${p.name}`).join('・')}）`);
} catch (error) {
  await failureShots(browser, 'online-player-spray-ui-check');
  throw error;
} finally {
  await browser.close();
}
