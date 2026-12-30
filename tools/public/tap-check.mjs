// 公開版で、ボタンを押してから画面が変わるまで（INP）を測る。スマホの幅・CPU 4分の1。
//   node tools/public/tap-check.mjs <公開用の置き場>/dist [new|play|more|corp|il|all] [保存の入った storageState.json]
// new: はじめから→球界→リーグ→チーム→就任→キャンプ。play: 保存を開いて、日を進める・画面を行き来する（保存が要る）
// more: 一覧の並べ替え・絞り込み・選手を開く・采配の試合（保存が要る）。corp・il: 社会人・独立リーグの始め
// 遅い順に出す。内訳は「待ち（前の処理）+ 計算 + 描画」ミリ秒。200以下が良好、500を超えると遅い（Google の目安）
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
process.env.SINGLE_TEST_PORT ??= '4231';
const { BASE, launchBrowser, root } = await import('../sim-harness/lib/singleplayer.mjs');
const [dist, part = 'new', saved] = process.argv.slice(2);
const names = JSON.parse(readFileSync(join(root, 'src/names/original-names.json'), 'utf8')).names;
const NAMES = { tokyo: names['uniLeague.tokyo_big6'], hosei: names['uni.4'] };
// 保存はアドレスごとなので、いま配るアドレスのものとして読ませる
const state = saved && JSON.parse(readFileSync(saved, 'utf8'));
state?.origins.forEach((o) => { o.origin = BASE; });
const CPU = Number(process.env.CPU || 4);
const server = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--port', process.env.SINGLE_TEST_PORT, '--strictPort', '--host', '127.0.0.1'], { cwd: dirname(dist), stdio: 'ignore' });
for (let i = 0; i < 80 && !(await fetch(BASE).then((r) => r.ok, () => false)); i += 1) await new Promise((r) => { setTimeout(r, 150); });
const browser = await launchBrowser();
const rows = [];
try {
  const context = await browser.newContext({ viewport: process.env.PC ? { width: 1280, height: 800 } : { width: 390, height: 844 }, ...(state && { storageState: state }) });
  await context.addInitScript(() => {
    window.taps = {};
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (!e.interactionId) continue;
        const old = window.taps[e.interactionId], start = Math.round(e.processingStart - e.startTime), work = Math.round(e.processingEnd - e.processingStart);
        if (!old || e.duration > old.ms || (e.duration === old.ms && work > old.work)) window.taps[e.interactionId] = { ms: e.duration, start, work, paint: Math.max(0, e.duration - start - work), name: e.name };
      }
    }).observe({ type: 'event', durationThreshold: 16, buffered: true });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => { console.error('画面のエラー:', e.message); process.exitCode = 1; });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const tap = async (target, label, { rest = 700, optional = false, force = false } = {}) => {
    const ask = page.getByTestId('ask');
    if (await ask.count()) { await ask.locator('.ask-yes').click(); await page.waitForTimeout(400); }
    const hint = page.getByRole('button', { name: 'ヒントを今後表示しない' });
    if (await hint.count()) { await hint.first().click(); await page.waitForTimeout(300); }
    const spot = (typeof target === 'string' || target instanceof RegExp ? page.getByRole('button', { name: target }) : target).first();
    if (optional && !(await spot.isVisible() && await spot.isEnabled())) return false;
    await spot.waitFor({ timeout: 40_000 });
    await page.evaluate(() => { window.taps = {}; });
    await spot.click({ timeout: 20_000, force });
    await page.waitForTimeout(rest);
    const got = Object.values(await page.evaluate(() => window.taps)).sort((a, b) => b.ms - a.ms)[0];
    rows.push({ label, ms: 0, start: 0, work: 0, paint: 0, ...got });
    return true;
  };
  await page.goto(`${BASE}/`);
  const list = (names, wait = 1200) => names.reduce((before, [target, label]) => before.then(() => tap(target, label, { rest: wait, optional: true })), Promise.resolve());
  const menu = async (name) => {
    const spot = page.locator('nav').getByRole('button', { name: new RegExp(`^${name}`) });
    if (!(await spot.first().isVisible())) await tap(/メニュー/, 'メニューを開く', { optional: true });
    await tap(spot, `メニュー: ${name.replace('$', '')}`, { rest: 1500, optional: true });
  };
  if (part === 'corp' || part === 'il') {
    await page.locator('.title-item').first().waitFor();
    await tap('はじめから', 'タイトル: はじめから', { rest: 2000 });
    await tap(part === 'corp' ? /社会人野球/ : /独立リーグ/, '球界を選ぶ', { rest: 1200 });
    const pick = (key) => new RegExp(names[key]);
    if (part === 'il') {
      await tap(pick('league.shikoku'), 'リーグを選ぶ'); await tap(pick('team.il_shikoku_1'), 'チームを選ぶ', { rest: 6000 });
      await tap(/トライアウトへ進む/, 'トライアウトへ進む', { rest: 3000 });
      await page.getByText('あなたの指名順です').waitFor({ timeout: 40_000 });
      await list([[/指名|獲得/, 'トライアウト: 指名'], [/投手/, 'トライアウト: 投手に絞る'], [/自動|おまかせ/, 'トライアウト: おまかせ']], 2500);
    } else {
      await tap(/四国/, '地区を選ぶ', { rest: 1200 });
      await tap(page.getByText(names['corp.267'], { exact: true }), 'チームを選ぶ', { rest: 1500 });
      await tap(new RegExp(`${names['corp.267']}（`), 'チームを決める（就任）', { rest: 7000 });
      await tap(/キャンプへ進む|開幕の準備へ進む/, 'キャンプへ進む', { rest: 3000 });
      for (let i = 0; i < 2; i += 1) { await tap(/練習を実行/, 'キャンプ: 練習を実行', { rest: 2500, optional: true }); await tap(/次のクールへ/, 'キャンプ: 次のクールへ', { rest: 2500, optional: true }); }
    }
  }
  if (part === 'more') {
    await tap('つづきから', 'タイトル: つづきから', { rest: 1500 });
    await tap(/スロット\s*1/, 'スロットを開く', { rest: 1500, optional: true });
    await page.getByRole('button', { name: /1日進める/ }).first().waitFor({ timeout: 40_000 });
    await page.waitForTimeout(2500);
    await menu('能力ランキング');
    await list([[/^全体$/, 'ランキング: 全体'], [/^投手$/, 'ランキング: 投手'], [/ドラフト/, 'ランキング: ドラフト']]);
    await menu('選手検索');
    await list([[page.locator('th', { hasText: 'パワー' }), '検索: パワーで並べ替え'], [/^投手$/, '検索: 投手'], [page.locator('tbody tr'), '検索: 選手を開く']]);
    await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    await list([[/閉じる|✕/, '選手を閉じる']]);
    await menu('編成'); await list([[page.locator('tbody tr[data-slot]'), '編成: 選手を選ぶ'], [page.locator('tbody tr[data-slot]').nth(2), '編成: 入れ替える']]);
    await menu('日程進行');
    for (let i = 0; i < 9 && !(await page.getByRole('button', { name: /試合采配/ }).count()); i += 1) await tap(/1日進める/, '1日進める', { rest: 1200, optional: true });
    await tap(/試合采配/, '試合采配', { rest: 2500, optional: true });
    for (let i = 0; i < 4; i += 1) await tap(/^1球/, '采配: 1球', { rest: 1500, optional: true });
    await tap(/試合終了まで/, '采配: 試合終了まで', { rest: 4000, optional: true });
  }
  if (part === 'new' || part === 'all') {
    await page.locator('.title-item').first().waitFor();
    await tap('はじめから', 'タイトル: はじめから', { rest: 2500 });
    await tap(/大学野球/, '球界を選ぶ', { rest: 1500 });
    await tap(new RegExp(NAMES.tokyo), 'リーグを選ぶ', { rest: 1500 });
    await tap(new RegExp(NAMES.hosei), 'チームを選ぶ', { rest: 1500 });
    await tap(new RegExp(`${NAMES.hosei}で始める`), 'チームを決める（就任）', { rest: 6000 });
    await tap(/キャンプへ進む/, 'キャンプへ進む', { rest: 2500 });
    for (let i = 0; i < 2; i += 1) { await tap(/練習を実行/, 'キャンプ: 練習を実行', { rest: 2500 }); await tap(/次のクールへ/, 'キャンプ: 次のクールへ', { rest: 2500, optional: true }); }
  }
  if (part === 'play' || part === 'all') {
    if (part === 'all') await page.reload();
    await tap('つづきから', 'タイトル: つづきから', { rest: 1500 });
    await tap(/スロット\s*1/, 'スロットを開く', { rest: 1500, optional: true });
    await page.getByRole('button', { name: /1日進める/ }).first().waitFor({ timeout: 40_000 });
    await page.waitForTimeout(3000);
    for (let i = 0; i < 6; i += 1) {
      if (!(await tap(/試合スキップ/, '試合スキップ', { rest: 2500, optional: true }))) await tap(/1日進める/, '1日進める', { rest: 1500, optional: true });
    }
    await tap(/試合スキップ/, '試合スキップ', { rest: 2500, optional: true });
    for (const name of (process.env.MENU || '編成,チーム$,選手成績,能力ランキング,選手検索,資料室,日程進行').split(',')) {
      await menu(name);
    }
    await tap(/次の試合まで/, '次の試合まで', { rest: 3000, optional: true });
  }
} catch (e) { console.error(e.message.split('\n').slice(0, 6).join('\n')); process.exitCode = 1; await browser.contexts()[0].pages()[0].screenshot({ path: `/tmp/tap-fail-${part}.png` }).catch(() => {}); } finally { await browser.close(); server.kill(); }
rows.sort((a, b) => b.ms - a.ms);
for (const r of rows) console.log(`${String(r.ms).padStart(5)}ms  ${r.label}（待ち${r.start} + 計算${r.work} + 描画${r.paint}・${r.name}）`);
