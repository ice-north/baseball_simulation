// ストーブリーグ（契約更改とトライアウトを1つの手続きに）の手続きの画面を、実画面で操作する。
// オンラインの配布HTML（dist/online.html）を開き、通信はこの検査の中のリーグへつなぐ（`lib/serviceRoute.mjs`）。
//
// ⚠ 監査26: 契約更改の「下書きを保存」のあと、PC は確定・保存し直しが 409（edit_conflict）、スマホは編集した案が
//    消えて標準案に戻っていた（ビューが契約更改の段の提出を返さず、命令は別のものと比べていた）。
//    エンジンを直に呼ぶ検査（`online-stove-flow-check`）では見えない、画面と命令のつなぎ目を見る。
// 見ること:
//  - PC: 下書きを保存 → 食い違いの知らせが出ない → 読み直しても下書きが出る → 確定が通ってトライアウトへ
//  - PC: 締め切りの日時は手順の帯に出さない（1年の流れの帯とページの見出しの下の2か所だけ）
//  - スマホ: 編集 → 下書きを保存 → 「保存済みの内容です。」のまま（標準案に戻らない）→ 読み直しても同じ → 確定
import assert from 'node:assert/strict';
import { launchBrowser, distHtml } from './lib/browser.mjs';
import { routeToService, tryoutService } from './lib/serviceRoute.mjs';
import { failureShots } from './lib/failureShots.mjs';

const html = await distHtml();
const base = 'http://localhost:3000';
const browser = await launchBrowser();
const errors = [];

async function open(fixture, viewport, mobile) {
  const context = await browser.newContext({ viewport, ...(mobile ? { isMobile: true } : {}) });
  await routeToService(context, fixture);
  await context.route(`${base}/online`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/online`);
  return { context, page };
}
const leagueOf = async (fixture) => (await fixture.store.read()).league;

try {
  // --- PC --------------------------------------------------------------
  {
    const fixture = await tryoutService({ stove: true });
    const before = await leagueOf(fixture);
    const team = before.members[0].teamName;
    assert.ok(before.phase?.stove && !before.phase.contracts[team], '前提: 契約更改の段のストーブリーグ');
    const { context, page } = await open(fixture, { width: 1440, height: 1100 }, false);
    const toPhase = async () => {
      await page.locator('.online-page-nav').getByRole('button', { name: '現在の手続き', exact: true }).click();
      await page.locator('.online-stove-steps').waitFor();
      await page.locator('.online-contract-table .online-contract-release').first().waitFor();
    };
    await toPhase();
    // 締め切りの日時は2か所だけ（1年の流れの帯・ページの見出しの下）。手順の帯には出さない
    assert.equal(await page.locator('.online-stove-steps .online-stove-deadline').count(), 0, 'PC の手順の帯に締め切りの日時が出ている');
    const text = await page.locator('main').first().innerText();
    const due = text.match(/締め切り (\d+\/\d+\(.\) \d+:\d+)/)?.[1];
    assert.ok(due, '手続きの画面に締め切りの日時が無い');
    const shown = text.split(due).length - 1;
    assert.equal(shown, 2, `PC の手続きの画面に締め切りの日時が${shown}回出ている（帯と見出しの下の2回のはず）`);

    // 解雇の印を1人ぶん変えて、下書きを保存
    const toggle = page.locator('.online-contract-table .online-contract-release').first();
    const wasOn = await toggle.evaluate((n) => n.classList.contains('is-on'));
    await toggle.click();
    await page.getByRole('button', { name: '下書きを保存', exact: true }).click();
    await page.getByText('下書きを保存しました').first().waitFor();
    const draft = (await leagueOf(fixture)).phase.contractDrafts?.admin;
    assert.ok(draft, '下書きがサーバーに控えられていない');
    // ⚠ 以前はここで「別の操作で提出が更新されました」が出て、確定・保存し直しが 409 になった
    assert.equal(await page.getByText('別の操作で提出が更新されました').count(), 0, '自分の保存なのに食い違いの知らせが出た');
    // 保存し直しも通る
    await page.getByRole('button', { name: '下書きを保存', exact: true }).click();
    await page.waitForTimeout(300);
    assert.equal(await page.getByText('保存済みの提出が更新されています').count(), 0, '下書きの保存し直しが食い違いで断られた');

    // 読み直しても下書きが出る（標準案に戻らない）
    await page.reload();
    await toPhase();
    assert.equal(
      await page.locator('.online-contract-table .online-contract-release').first().evaluate((n) => n.classList.contains('is-on')),
      !wasOn,
      '読み直すと保存した下書きが出ない（標準案に戻った）',
    );

    // 確定 → トライアウトの段
    await page.getByRole('button', { name: '確定する（取り消せません）', exact: true }).click();
    await page.getByRole('button', { name: '確定する', exact: true }).click();
    await page.getByRole('button', { name: 'このリストを出す', exact: true }).waitFor();
    const after = await leagueOf(fixture);
    assert.ok(after.phase.contracts[team], '確定が通っていない');
    assert.deepEqual(
      before.game.teams[team].players.map((p) => p.id).filter((id) => !after.game.teams[team].players.some((p) => p.id === id)).sort(),
      [...draft.releaseIds].sort(),
      '確定した解雇が、保存した下書きと違う',
    );
    assert.equal(
      await page.locator('.online-stove-steps li[aria-current="step"]').innerText(),
      '② トライアウト（締め切りまで何度でも出し直せます）',
    );
    await context.close();
  }

  // --- スマホ ----------------------------------------------------------
  {
    const fixture = await tryoutService({ stove: true });
    const before = await leagueOf(fixture);
    const team = before.members[0].teamName;
    const { context, page } = await open(fixture, { width: 390, height: 844 }, true);
    const toPhase = async () => {
      await page.getByRole('button', { name: '手続き', exact: true }).first().click();
      await page.locator('.online-stove-steps').waitFor();
      await page.getByText('標準案です。').or(page.getByText('保存済みの内容です。')).first().waitFor();
    };
    await toPhase();
    await page.getByText('標準案です。').waitFor();
    // スマホの手順の帯には締め切りを残す
    assert.equal(await page.locator('.online-stove-steps .online-stove-deadline').count(), 1, 'スマホの手順の帯に締め切りが無い');
    await page.getByRole('button', { name: '退団させる選手を変える', exact: true }).click();
    const toggle = page.locator('.online-contract-table .online-contract-release').first();
    await toggle.waitFor();
    await toggle.click();
    await page.getByText('編集中の内容（未保存）です。').waitFor();
    await page.getByRole('button', { name: '下書きを保存', exact: true }).click();
    // ⚠ 以前は保存した案が消えて、標準案を読み直していた（「標準案です。」に戻る）
    await page.getByText('保存済みの内容です。').waitFor();
    const draft = (await leagueOf(fixture)).phase.contractDrafts?.admin;
    assert.ok(draft, '下書きがサーバーに控えられていない');
    await page.waitForTimeout(500);
    assert.equal(await page.getByText('標準案です。').count(), 0, '下書きを保存した後、標準案に戻った');
    await page.reload();
    await toPhase();
    await page.getByText('保存済みの内容です。').waitFor();
    // 確定
    await page.getByRole('button', { name: '確定する（取り消せません）', exact: true }).click();
    await page.getByRole('group', { name: '決定の確認' }).getByRole('button', { name: '確定する', exact: true }).click();
    await page.getByRole('button', { name: 'このリストを出す', exact: true }).waitFor();
    const after = await leagueOf(fixture);
    assert.ok(after.phase.contracts[team], '確定が通っていない');
    assert.deepEqual(
      before.game.teams[team].players.map((p) => p.id).filter((id) => !after.game.teams[team].players.some((p) => p.id === id)).sort(),
      [...draft.releaseIds].sort(),
      'スマホで確定した解雇が、保存した下書きと違う',
    );
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    'online-stove-ui-check PASS（PC: 下書きを保存 → 食い違いなし → 読み直しても下書き → 確定してトライアウト / PC の締め切りの日時は2か所 / スマホ: 編集 → 下書きを保存 → 保存済みのまま → 確定）',
  );
} catch (error) {
  await failureShots(browser, 'online-stove-ui');
  throw error;
} finally {
  await browser.close();
}
