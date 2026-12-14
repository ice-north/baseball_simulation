// ============================================================
// ストーブリーグ（契約更改とトライアウトを1つの手続きに。`server/engine/stove.mjs`）を、検査の中で直に開く。
//
// 1シーズン回してから開くと長いので、開幕前の手続きを済ませたリーグでそのまま開く。
// 以前は同じ手順を検査ごとに（`online-stove-flow-check` の中だけで3回）書き写していた（監査26 の整理）。
// ⚠ 画面の検査（配布HTMLを開く）は `serviceRoute.mjs` の `tryoutService({ stove: true })`（名簿を減らしてから開く）
// ============================================================
import assert from 'node:assert/strict';
import { createLeague, loadLeagueWorld, openPhase } from '../../../server/leagueEngine.mjs';
import { captureWorld } from '../../../server/worldSnapshot.mjs';
import { submitDefaults } from './leagueDays.mjs';
import { quiet } from './quiet.mjs';

/**
 * いまのリーグでストーブリーグを開く（世界を読む → 開く → 開いた後の名簿を保存に写す）。
 * ⚠ CPU 球団の契約更改は開いた時に済むので、保存（`league.game`）へ写すまでが1組
 */
export function openStove(league, now) {
  loadLeagueWorld(league);
  openPhase(league, 'tryout', now, { stove: true });
  league.game = captureWorld();
}

/**
 * 開幕前の手続き（セット選び・キャンプ）を全員が標準案で済ませて、ストーブリーグを開いたリーグ。
 * @param userIds 参加者の id（この順に球団が付く）
 * @param now     時計（ISO の文字。締め切りはここから決まる）
 */
export function stoveLeague(userIds, now) {
  const league = quiet(() => createLeague({ members: userIds.map((userId) => ({ userId })), now }));
  for (let guard = 0; league.phase && guard < 10; guard++) quiet(() => submitDefaults(league, now));
  assert.equal(league.phase, null, '前提: 開幕前の手続きが済んでいない');
  quiet(() => openStove(league, now));
  return league;
}
