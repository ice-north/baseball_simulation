// ============================================================
// セーブデータのバージョン移行・正規化 - src/game/saveMigration.js
//
// 将来アップデートで能力やデータ構造が変わっても、旧セーブを壊さず読み込むための層。
// ロード時に:
//   1) バージョンを判定し、必要なマイグレーションを順に適用
//   2) 全選手に必須フィールドの既定値をバックフィル（欠損によるクラッシュ防止）
// 新しい破壊的変更を入れたら MIGRATIONS に1ステップ足すだけで対応できる。
// ============================================================

// 現行スキーマのバージョン。破壊的変更のたびに上げ、MIGRATIONSにステップを追加する。
// 2.16.0: トライアウトの途中の状態（seasonData.tryoutDraft）を足した。項目を足しただけで
//         古い保存を書き換える段は無い（持たない保存はトライアウトを最初からやり直す）。
// 2.17.0: 大学の卒業・入部レポート（seasonData.universityGraduationReport）に NPB の指名
//         （npbDrafted）を足した。項目を足しただけで段は無い（持たない保存は指名の欄を出さない）。
// 2.18.0: 重い球（生まれつきの低回転の投手の印 `pitching.heavyBall`）を足した。前からいる投手は
//         いまの回転が20以下なら付ける（`heavyBall.js` の `markHeavyBall`）。
// 2.18.1: 2.18.0 の段が高校・大学の母集団（universityPool）の投手に付けていなかった（監査25）。
//         母集団の回転は在学中に伸びないので、いまの回転で付ける。
// 2.19.0: 打者の型を生まれつきの個性にした（`batting.batterType`）。前からいる選手は、いまの能力で決まる
//         型で固定する（`batterType.js` の `freezeBatterType`）。母集団も同じ。
// 2.20.0: 一人用の成績に完投・完封（`pitching.completeGames`・`shutouts`）と、打順・守備位置ごとの試合数
//         （`batting.slots` = { order: {'1': 試合数}, pos: {short: 試合数} }）を足した（先方 Issue #32。
//         `gameSlots.js`）。項目を足しただけで段は無い（前の保存は数え始める前なので 0・空。付いた選手に
//         だけ項目がある。読む側は無ければ 0・空）。
export const CURRENT_SAVE_VERSION = '2.20.0';

// "a.b.c" を比較。a<b→-1, a>b→1, 等しい→0。数値でない部分は0扱い。
export function compareVersions(a, b) {
  const pa = String(a || '0').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '0').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

import { slimSeasonResults } from './storedResults.js';
import { createSeededRandom, hashSeed } from './rng.js';
import { tryoutDraftPlayers } from '../season/tryoutDraftState.js';
import { clampOverCap } from '../utils/constants.js';
import { markHeavyBall } from './heavyBall.js';
import { freezeBatterType } from './batterType.js';

const STRAY_PITCH_TYPES = { shuuto: 'shoot', palmball: 'palm', screwball: 'sinker' };

// 1選手に必須フィールドの既定値をバックフィルする（破壊しない・欠損のみ補う）。
export function normalizePlayer(p) {
  if (!p || typeof p !== 'object') return p;
  // ⚠ 上限が無かった頃の保存は、能力・疲労が上限を超えていることがある（体力118・疲労2000超）
  clampOverCap(p);
  const playerKey = p.id ?? `${p.name || ''}:${p.age || ''}:${p.position || ''}`;
  const fieldRandom = field => createSeededRandom(hashSeed(`${playerKey}:${field}`));
  const norm = (field, mu, sigma) => {
    const random = fieldRandom(field);
    const noise = Math.sqrt(-2 * Math.log(random() || 0.001)) * Math.cos(2 * Math.PI * random());
    return Math.max(1, Math.min(100, Math.round(mu + noise * sigma)));
  };

  // 能力コンテナが欠けていても参照でクラッシュしないよう保証
  if (!p.physical) p.physical = {};
  if (!p.batting) p.batting = {};
  if (!p.fielding) p.fielding = {};
  const isPitcher = p.position === 'pitcher';
  if (isPitcher && !p.pitching) p.pitching = {};

  const ph = p.physical, ba = p.batting, fi = p.fielding;
  // フィジカル
  if (ph.speed == null) ph.speed = norm('physical.speed', 45, 12);
  if (ph.arm == null) ph.arm = norm('physical.arm', 50, 12);
  if (ph.throws == null) ph.throws = 'right';
  if (ph.bodyStamina == null) ph.bodyStamina = norm('physical.bodyStamina', 50, 10);
  if (ph.recovery == null) ph.recovery = norm('physical.recovery', 55, 10);
  if (ph.muscle == null) ph.muscle = 50;
  if (ph.dexterity == null) ph.dexterity = 50;
  // 打撃
  if (ba.meet == null) ba.meet = norm('batting.meet', 40, 12);
  if (ba.power == null) ba.power = norm('batting.power', 35, 12);
  if (ba.eye == null) ba.eye = norm('batting.eye', 35, 10);
  if (ba.steal == null) ba.steal = norm('batting.steal', 30, 10);
  if (ba.bats == null) ba.bats = 'right';
  // バント（旧セーブ互換: 従来はミート/走力から推定）
  if (ba.bunt == null) {
    ba.bunt = Math.min(99, Math.max(1, Math.round((ba.meet || 50) * 0.4 + (ph.speed || 50) * 0.3 + fieldRandom('batting.bunt')() * 20)));
  }
  // 守備
  if (fi.defense == null) fi.defense = norm('fielding.defense', 40, 12);
  // 投手
  if (isPitcher && p.pitching) {
    const pi = p.pitching;
    if (pi.velocity == null) pi.velocity = norm('pitching.velocity', 130, 6);
    if (pi.control == null) pi.control = norm('pitching.control', 40, 12);
    if (pi.stamina == null) pi.stamina = norm('pitching.stamina', 70, 15);
    if (!Array.isArray(pi.arsenal)) pi.arsenal = [];
    // 大学への派遣が覚えさせていた、球種の表に無い名前（2026-12-25 に直した）を近い球種へ寄せる
    for (const ball of pi.arsenal) {
      const to = STRAY_PITCH_TYPES[ball?.type];
      if (to) ball.type = to;
    }
    pi.arsenal = pi.arsenal.filter((ball, i, all) => !ball?.type || all.findIndex((b) => b?.type === ball.type) === i);
  }

  // 成長・性格・その他のスカラ
  if (p.growthPotential == null) p.growthPotential = 1.0;
  if (p.growthModifier == null) p.growthModifier = 0;
  if (p.fame == null) p.fame = 0;
  if (!p.personality) p.personality = { discipline: norm('personality.discipline', 50, 18), mental: norm('personality.mental', 50, 18) };
  else {
    if (p.personality.discipline == null) p.personality.discipline = norm('personality.discipline', 50, 18);
    if (p.personality.mental == null) p.personality.mental = norm('personality.mental', 50, 18);
  }
  if (!p.positionFitness) p.positionFitness = {};

  // 旧DHポジションは実ポジションへ寄せる
  if (p.position === 'dh') {
    const best = Object.entries(p.positionFitness).sort((a, b) => b[1] - a[1])[0];
    p.position = best ? best[0] : 'first';
  }
  return p;
}

/**
 * 旧セーブの `npbAlumni` から「能力を持たない幽霊レコード」を落とす。
 *
 * かつて `npbDraft.js` に npbAlumni へ push するブロックが2つあり、片方は
 * `{name, position, npbTeam, draftRound, year}` だけの旧形式で**同じ選手を
 * 二重に登録していた**（実測で npbAlumni の **50%**）。生成側は除去したが、
 * セーブは `teamsData` にチームオブジェクトを丸ごと入れるので**既存セーブには残る**。
 *
 * 残すと実害が3つある:
 *   - `evaluateNpbAbility` が既定値（投手37.5 / 野手38.6）を返し続け、
 *     `npbRosterLines` の分位を押し下げて一軍の線が狂う
 *   - OB名鑑に能力欄が `速- 制- スタ-` の行が並ぶ（人数も倍に出る）
 *   - React の key が `undefined-N` になる
 *
 * ⚠ 判定は `playerId` の有無で行う。正規のレコードは必ず持つ。
 * @returns {number} 落とした件数
 */
export function pruneGhostAlumni(data) {
  let removed = 0;
  if (!data?.teamsData || typeof data.teamsData !== 'object') return 0;
  Object.values(data.teamsData).forEach(team => {
    if (!Array.isArray(team?.npbAlumni)) return;
    const kept = team.npbAlumni.filter(a => a && a.playerId != null);
    removed += team.npbAlumni.length - kept.length;
    if (kept.length !== team.npbAlumni.length) team.npbAlumni = kept;
  });
  return removed;
}

/**
 * 大学の保存で、設定の球団（settings.teamNames）の先頭を自チームに戻す。
 *
 * ⚠ 部制のリーグで入れ替え戦があると、以前は自分の部の球団を部の並び（静的データの順）の
 *    まま settings.teamNames にしていた。先頭を自チームとして読む所（保存の一覧の名前・年度更新で
 *    ローテーションを残す自チーム・監督移籍のいまのチーム）が、2年目から別の大学になる。
 *    生成側は直した（`processPromotionRelegation`）が、**既にある保存には残る**。
 * ⚠ 自チームは世界の記録（worldData.universityLeague.userTeam）で決める。何度呼んでも同じ
 *    結果になる（揃っていれば何もしない）ので、版を上げずに毎回のロードで確かめる。
 * @returns {boolean} 並べ直したか
 */
export function putUniversityUserTeamFirst(data) {
  if (data?.gameMode !== 'university') return false;
  const settings = data.seasonData?.settings;
  const league = data.worldData?.universityLeague;
  const user = league?.userTeam;
  const names = settings?.teamNames;
  if (!user || !Array.isArray(names) || names[0] === user || !names.includes(user)) return false;
  const order = [user, ...names.filter(n => n !== user)];
  const abbrs = settings.teamAbbreviations;
  if (Array.isArray(abbrs) && abbrs.length === names.length) {
    settings.teamAbbreviations = order.map(n => abbrs[names.indexOf(n)]);
  }
  settings.teamNames = order;
  if (Array.isArray(league.leagueTeams) && league.leagueTeams.includes(user)) {
    league.leagueTeams = [user, ...league.leagueTeams.filter(n => n !== user)];
  }
  return true;
}

// セーブ全体の選手を正規化（teamsData ＋ releasedPlayersPool）。
function normalizeSaveData(data) {
  slimSeasonResults(data.seasonData);
  if (putUniversityUserTeamFirst(data)) console.log('[Save] 大学の設定の球団の先頭を自チームに戻した');
  if (data.teamsData && typeof data.teamsData === 'object') {
    Object.values(data.teamsData).forEach(team => {
      if (Array.isArray(team?.players)) team.players.forEach(normalizePlayer);
    });
    const ghosts = pruneGhostAlumni(data);
    if (ghosts > 0) console.log(`[Save] 旧形式のOB重複レコードを除去: ${ghosts}件`);
  }
  if (Array.isArray(data.releasedPlayersPool)) {
    data.releasedPlayersPool.forEach(normalizePlayer);
  }
  // ⚠ トライアウトの途中の候補・指名した選手も補う。指名が終わると名簿（teamsData）に入る
  //    ので、ここで補わないと欠けた項目のまま名簿に入る
  tryoutDraftPlayers(data.seasonData?.tryoutDraft).forEach(normalizePlayer);
  return data;
}

// バージョン別の破壊的変更ステップ。version より古いセーブに apply() を適用する。
// 例: { version: '3.0.0', apply(data) { /* フィールド名変更など */ } }
const MIGRATIONS = [
  {
    version: '2.18.0',
    // 重い球: 生まれたときの回転は残っていないので、いまの回転が20以下の投手に付ける（何度当てても同じ）
    apply(data) {
      for (const team of Object.values(data.teamsData || {}))
        for (const p of team?.players || []) markHeavyBall(p);
      for (const p of data.releasedPlayersPool || []) markHeavyBall(p);
      for (const p of tryoutDraftPlayers(data.seasonData?.tryoutDraft)) markHeavyBall(p);
    },
  },
  {
    version: '2.18.1',
    // 重い球の付け漏れ: 高校・大学の母集団（`serializeUniversityPool` の形。古い形は大学だけで年 → 一覧）
    apply(data) {
      const pool = data.universityPool;
      if (!pool || typeof pool !== 'object') return;
      const university = pool.university || pool.highSchool ? pool.university : pool;
      for (const cohort of Object.values(university || {}))
        if (Array.isArray(cohort)) for (const entry of cohort) if (entry?.player) markHeavyBall(entry.player);
      for (const p of pool.highSchool?.players || []) if (p) markHeavyBall(p);
    },
  },
  {
    version: '2.19.0',
    // 打者の型: 前からいる選手は、いまの能力で決まる型で固定する（何度当てても同じ）
    apply(data) {
      for (const team of Object.values(data.teamsData || {}))
        for (const p of team?.players || []) freezeBatterType(p);
      for (const p of data.releasedPlayersPool || []) freezeBatterType(p);
      for (const p of tryoutDraftPlayers(data.seasonData?.tryoutDraft)) freezeBatterType(p);
      const pool = data.universityPool;
      if (!pool || typeof pool !== 'object') return;
      const university = pool.university || pool.highSchool ? pool.university : pool;
      for (const cohort of Object.values(university || {}))
        if (Array.isArray(cohort)) for (const entry of cohort) if (entry?.player) freezeBatterType(entry.player);
      for (const p of pool.highSchool?.players || []) if (p) freezeBatterType(p);
    },
  },
];

// セーブデータを現行スキーマへ移行する。
// @returns {{ data, fromVersion, applied: string[], warnings: string[] }}
export function migrateSaveData(saveData) {
  const applied = [];
  const warnings = [];
  const fromVersion = saveData.version || 'unknown';

  // 現行より新しいセーブ（ダウングレード）: 壊さずベストエフォートで読む
  if (fromVersion !== 'unknown' && compareVersions(fromVersion, CURRENT_SAVE_VERSION) > 0) {
    warnings.push(`このセーブは新しいバージョン(${fromVersion})のものです。一部データが正しく読めない可能性があります。`);
  }

  // 該当するマイグレーションを順に適用
  for (const m of MIGRATIONS) {
    if (compareVersions(fromVersion, m.version) < 0) {
      try { m.apply(saveData); applied.push(m.version); }
      catch (e) { warnings.push(`移行(${m.version})でエラー: ${e.message}`); }
    }
  }

  // 常に正規化（欠損フィールドのバックフィル）
  normalizeSaveData(saveData);
  saveData.version = CURRENT_SAVE_VERSION;

  return { data: saveData, fromVersion, applied, warnings };
}
