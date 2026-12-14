// ============================================================
// 守備範囲（0〜1）とそのランク。一人用の守備分析（`LineupSettingScreen.jsx` の
// defense タブ）と、オンラインのスタメン設定の守備図（`src/online/FieldDiagram.jsx`）が
// 同じものを使う（別々に持つと、重みやランクを直したときに2つの画面がずれる）。
//
// 適性（0〜100）は呼ぶ側で決めて渡す。決め方が画面で違うため:
//   - 一人用: 適性の値そのもの（無ければ50）
//   - オンライン: 本職は100、ほかは適性の値（無ければ0）。サーバーの代役選びと同じ
//     （`src/online/lineupEdit.js` の `positionFitness`）
// ============================================================

/** 守備力・走力・肩を位置ごとの重みで足し、適性で割り引く（適性100→そのまま、0→半分） */
export function defenseRange(player, pos, fitness) {
  if (!player) return 0;
  const def = player.fielding?.defense || 50;
  const spd = player.physical?.speed || 50;
  const arm = player.physical?.arm || 50;
  const mult = 0.5 + (fitness / 100) * 0.5;
  let raw;
  if (['left', 'center', 'right'].includes(pos))
    raw = (def * 0.3 + spd * 0.5 + arm * 0.2) / 100;
  else if (['second', 'short'].includes(pos))
    raw = (def * 0.4 + spd * 0.3 + arm * 0.3) / 100;
  else if (pos === 'catcher') raw = (def * 0.5 + arm * 0.5) / 100;
  else raw = (def * 0.5 + spd * 0.25 + arm * 0.25) / 100;
  return raw * mult;
}

/** 守備範囲のランク（高い順）。`color` は図の印の色 */
export const DEFENSE_GRADES = [
  { min: 0.9, label: 'S', color: '#ec4899' },
  { min: 0.82, label: 'A', color: '#f87171' },
  { min: 0.7, label: 'B', color: '#fb923c' },
  { min: 0.55, label: 'C', color: '#facc15' },
  { min: 0.42, label: 'D', color: '#4ade80' },
  { min: 0.3, label: 'E', color: '#60a5fa' },
  { min: -Infinity, label: 'F', color: '#94a3b8' },
];

export const defenseGrade = (range) =>
  DEFENSE_GRADES.find((grade) => range >= grade.min);

// ------------------------------------------------------------
// 守備図の3つ（いしだ 2026-12-14「習熟度、守備の上手さ、範囲が分かれているか。上手さと範囲が同じに見える」）。
// 試合での効き方（`src/simulation-logic.js` の打球の処理）に合わせて分けて見せる:
//   - 範囲: 走力。内野ゴロで正面に来た扱いになる幅・外野の守れる広さが走力で決まる（`fieldReach`）
//   - 上手さ: 守備力。正面を外れた難しい打球を捕るか・失策のしにくさ（`fieldSkill`）
//   - 習熟度: その位置の適性（呼ぶ側の `positionFitness`）
// 上の `defenseRange` は3つを混ぜた総合（チーム守備・チーム能力の「守備」）のまま残す。
// ------------------------------------------------------------

/**
 * 位置ごとの、範囲（走力）の効き方（1 = そのまま。試合の内野ゴロの重み `posStatWeights.speed` と外野の広さに合わせた目安）。
 * 投手・捕手は範囲がほとんど効かないので入れない（`fieldReach` は null）
 */
export const REACH_WEIGHT = { left: 1, center: 1, right: 1, short: 1, second: 0.9, third: 0.5, first: 0.35 };

/**
 * 守備の範囲（0〜1。走力から。効き方の小さい位置ほど 0.5 に寄せる）。投手・捕手は null
 */
export function fieldReach(player, pos) {
  const w = REACH_WEIGHT[pos];
  if (!player || !w) return null;
  const spd = (player.physical?.speed ?? 50) / 100;
  return Math.max(0, Math.min(1, 0.5 + (spd - 0.5) * w));
}

/** 守備の上手さ（守備力のランク。`{ label, color }`。色は守備図の印と同じ表 `DEFENSE_GRADES`） */
export function fieldSkill(player) {
  const v = player?.fielding?.defense ?? 50;
  const label = v >= 90 ? 'S' : v >= 80 ? 'A' : v >= 70 ? 'B' : v >= 60 ? 'C' : v >= 50 ? 'D' : v >= 40 ? 'E' : 'F';
  return DEFENSE_GRADES.find((g) => g.label === label);
}
