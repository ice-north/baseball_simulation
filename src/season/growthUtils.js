// ============================================================
// 成長システム共通ユーティリティ
// ============================================================

export const PHYSICAL_STATS = ['speed', 'arm', 'stamina', 'velocity', 'bodyStamina', 'recovery'];
export const TECHNICAL_STATS = ['meet', 'power', 'eye', 'control', 'defense', 'steal', 'bunt'];


// 体幹(muscle)・器用さ(dexterity)がどの能力の成長に効くか。
// ⚠ **3箇所に同じ配列が別々に書かれていた**（`applyAgeCurveChanges` /
//    `campTraining` / 年次成長）。物差しを二重に作らないこと。
// ⚠ `breaking`（変化球レベル）を器用さ側に入れてある（2026-11-24。いしだ「自然成長をやや
//    下げる。その代わりに器用さをちょっと増やす」）。これで年次成長の変化球に
//    `physiqueMultFor` が効く（`PHYSIQUE_W` 0.30 なので 器用0→0.85 / 100→1.15）。
//    ⚠ `breaking` は `PHYSICAL_STATS` にも `TECHNICAL_STATS` にも**入っていない**ので、
//      `applyAgeCurveChanges` の対象は増えない（あちらは2つの配列を回している）。
export const MUSCLE_STATS = ['power', 'arm', 'speed', 'velocity', 'bodyStamina'];
export const DEXTERITY_STATS = ['meet', 'eye', 'defense', 'control', 'steal', 'bunt', 'breaking'];

/**
 * 成長方向にのみ掛ける体格補正（既定 0.5〜1.5倍）。衰退には効かない。
 *
 * ⚠ **`w` で効きの幅を変えられる**。同じ倍率でも「掛かる回数」が違うため。
 *    キャンプは1クールで1能力にしか掛からないが、年次成長は**毎年・全能力**に
 *    掛かるので、同じ 0.5〜1.5 を使うと累積が桁違いになる
 *    （実測: 7年で 体幹20と100の差が +14.6。キャンプ経由は +6）。
 */
export function physiqueMultFor(player, stat, w = 1.0) {
  let raw = 1.0;
  if (MUSCLE_STATS.includes(stat)) raw = 0.5 + ((player?.physical?.muscle ?? 50) / 100);
  else if (DEXTERITY_STATS.includes(stat)) raw = 0.5 + ((player?.physical?.dexterity ?? 50) / 100);
  return 1.0 + (raw - 1.0) * w;
}

// ============================================================
// 器用さ(dexterity)は「新しい形を身につけられるか」の物差し
//
// ⚠ 長らく **`DEXTERITY_STATS` の成長倍率（ミート・制球・守備…）と
//    変化球練習・スピン分析にしか効いていなかった**。そのため
//    「器用な選手ほど新しいことを覚える」という一番それらしい場面
//    ——フォーム改造・球種習得・打席変更・サブポジ習得——が**全部素通り**で、
//    器用さ5の選手も87の選手も同じ確率でフォームを変えられた。
//
// ⚠ **中心は50**。実測（チーム所属15845人）で 平均48.9 / σ13.8 /
//    p5 27 / p95 72 なので、50 を 1.0 に置けば**リーグ全体の習得率はほぼ動かず、
//    選手間の差だけ**が出る。ここを「高いほど得」の片側加点にしないこと——
//    リーグ全体の球種数や両打ちの割合が動き、打者の読み合い
//    （`arsenal.effectiveArsenalSize`）や左右比率（`handedness.js` の目標）まで釣られる。
//
// ⚠ **幅 `w` は用途ごとに変える**。`physiqueMultFor` と同じ理由で、
//    1回勝負の判定（キャンプのフォーム改造）と毎年掛かる判定（背景の球種習得）では
//    同じ倍率でも累積が桁違いになる。
// ============================================================

/** 器用さの偏り。50を0とし、`w` が幅（p5(27)で -0.46w / p95(72)で +0.44w） */
export function dexterityShift(player, w = 1.0) {
  const dex = player?.physical?.dexterity ?? 50;
  return ((dex - 50) / 50) * w;
}

/** 器用さの倍率。確率・伸び幅に掛ける。50で 1.0 */
export function dexterityMult(player, w = 1.0) {
  return Math.max(0.1, 1 + dexterityShift(player, w));
}

export function getAgeGrowthBase(age, isPhysical) {
  if (isPhysical) {
    if (age <= 20) return 0.8;
    if (age <= 22) return 0.6;
    if (age <= 24) return 0.3;
    if (age <= 25) return 0.0;
    if (age <= 28) return -0.5;
    if (age <= 31) return -1.2;
    if (age <= 34) return -2.5;
    return -4.0;
  } else {
    if (age <= 21) return 0.3;
    if (age <= 24) return 0.9;
    if (age <= 25) return 0.0;
    if (age <= 28) return -0.4;
    if (age <= 31) return -0.8;
    if (age <= 34) return -1.8;
    return -3.0;
  }
}

// 回復力(recovery)専用の年齢カーブ。若い頃がピークで、年々ゆるやかに低下する
// （成長方向なし）。加齢で回復が鈍る → 疲労が抜けにくい → 摩耗しやすい、という
// 疲労・摩耗システムと噛み合うフィードバックを生む。戻り値は常に ≤ 0。
export function getRecoveryAgeBase(age) {
  if (age <= 22) return 0;      // 22歳までは若さのピークを維持
  if (age <= 26) return -0.5;
  if (age <= 29) return -0.9;
  if (age <= 32) return -1.4;
  if (age <= 35) return -2.0;
  return -2.6;
}

export function getStatPath(statKey) {
  const pathMap = {
    meet: 'batting.meet',
    power: 'batting.power',
    eye: 'batting.eye',
    steal: 'batting.steal',
    speed: 'physical.speed',
    arm: 'physical.arm',
    bodyStamina: 'physical.bodyStamina',
    recovery: 'physical.recovery',
    defense: 'fielding.defense',
    velocity: 'pitching.velocity',
    control: 'pitching.control',
    stamina: 'pitching.stamina',
    bunt: 'batting.bunt',
  };
  return pathMap[statKey] || null;
}

export function getStatName(statKey) {
  const nameMap = {
    meet: 'ミート',
    power: 'パワー',
    eye: '選球眼',
    steal: '盗塁',
    speed: '走力',
    arm: '肩力',
    defense: '守備',
    velocity: '球速',
    control: '制球',
    stamina: 'スタミナ',
    bodyStamina: '体力',
    recovery: '回復',
    bunt: 'バント'
  };
  return nameMap[statKey] || statKey;
}

export function getNestedValue(obj, path) {
  return path.split('.').reduce((o, k) => (o || {})[k], obj);
}

// 道筋の上の入れ物だけを写した新しいオブジェクトを返す（元は変えない）。道筋の外の中身は元と共有する。
// ⚠ 前は選手を丸ごと JSON で複製していて、年度別の成績・成長の記録が年々太るぶん、キャンプと年次成長が
//    年を追うごとに重くなっていた（10年の長期シミュで5年目のキャンプの約4割）。呼ぶ側はどれも、
//    先に自分で丸ごと複製した選手（`updatedPlayer`）に使っている
export function setNestedValue(obj, path, value) {
  const keys = path.split('.');
  const result = { ...obj };
  let current = result;
  for (let i = 0; i < keys.length - 1; i++) {
    const next = current[keys[i]];
    // 空なら作る（前と同じ）。数などの値はそのまま残す（下の代入が前と同じく例外になる）
    current[keys[i]] = !next ? {} : typeof next === 'object' ? (Array.isArray(next) ? [...next] : { ...next }) : next;
    current = current[keys[i]];
  }
  current[keys[keys.length - 1]] = value;
  return result;
}

export function setNestedValueMut(obj, path, value) {
  const keys = path.split('.');
  let current = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    if (!current[keys[i]]) current[keys[i]] = {};
    current = current[keys[i]];
  }
  current[keys[keys.length - 1]] = value;
}
