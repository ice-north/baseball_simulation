// 球団の色（一人用）。左メニュー・帯・「1日進める」・対戦の表示が、選んだ球団の色になる。
// 表示専用で保存しない。同じ球団はいつも同じ色になるよう、名前から決める。
//   accent: 暗い板の上の字と線 / solid: 塗り / on: 塗りの上の字
// ⚠ 色を足したら `solo-motion-check` が読みやすさ（4.5:1）を見る。オンラインの色（`online/look/teamLook.js`）とは別

const DARK = '#06232b';
const LIGHT = '#ffffff';
const TONES = [
  { key: 'crimson', accent: '#ffa3b1', solid: '#b8254a', on: LIGHT },
  { key: 'sky', accent: '#7ccbff', solid: '#6cc3fb', on: DARK },
  { key: 'orange', accent: '#ffb066', solid: '#ff9130', on: DARK },
  { key: 'green', accent: '#66dd97', solid: '#177a45', on: LIGHT },
  { key: 'violet', accent: '#cbb5ff', solid: '#6d3fc4', on: LIGHT },
  { key: 'gold', accent: '#f2ca55', solid: '#e8b620', on: DARK },
  { key: 'blue', accent: '#a5c3ff', solid: '#2459cf', on: LIGHT },
  { key: 'red', accent: '#ffa594', solid: '#cf3527', on: LIGHT },
  { key: 'cyan', accent: '#22d3ee', solid: '#22d3ee', on: DARK },
  { key: 'magenta', accent: '#f8a8e2', solid: '#ab2f8c', on: LIGHT },
  { key: 'lime', accent: '#b9dc55', solid: '#a4cf34', on: DARK },
  { key: 'teal', accent: '#4adcc6', solid: '#0f756b', on: LIGHT },
];
export const TEAM_TONES = TONES;
const byKey = new Map(TONES.map((t) => [t.key, t]));

// 色がよく知られた大学と、名前に色が入っている球団。上から順に見て、当たったものを使う
const KNOWN = [
  [/^早稲田/, 'crimson'], [/^慶應/, 'blue'], [/^明治大/, 'violet'], [/^法政/, 'orange'], [/^立教/, 'magenta'], [/^東京大学/, 'sky'],
  [/^青山学院/, 'green'], [/^専修/, 'green'], [/^同志社/, 'violet'], [/^立命館/, 'crimson'], [/^関西学院/, 'blue'],
  [/インディゴ|ブルー|ネイビー/, 'blue'], [/マンダリン|オレンジ/, 'orange'], [/オリーブ|グリーン/, 'green'], [/レッド|灼熱|ヒート|フェニックス/, 'red'],
  [/ゴールド|ゴールデン/, 'gold'], [/ピーチ/, 'magenta'],
];

const hash = (s) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  return (h ^ (h >>> 15)) >>> 0;
};

export function teamTone(name) {
  if (!name) return byKey.get('cyan');
  const known = KNOWN.find(([re]) => re.test(name));
  return known ? byKey.get(known[1]) : TONES[hash(name) % TONES.length];
}

// 並べたときに見分けにくい組（同じ色どうしも）
const NEAR = [['crimson', 'red'], ['crimson', 'magenta'], ['violet', 'magenta'], ['violet', 'blue'], ['sky', 'cyan'], ['green', 'teal'], ['gold', 'orange'], ['gold', 'lime']];
const alike = (a, b) => a === b || NEAR.some((n) => n.includes(a.key) && n.includes(b.key));

/** 対戦する2チームの色 `[a, b]`。似ていたら `keep`（自分の球団。無ければ b）の色を残し、もう片方を替える */
export function versusTones(a, b, keep = b) {
  const ta = teamTone(a), tb = teamTone(b);
  if (!alike(ta, tb)) return [ta, tb];
  const fixed = keep === a ? ta : tb;
  const from = TONES.indexOf(fixed);
  const other = TONES.map((_, i) => TONES[(from + 4 + i) % TONES.length]).find((t) => !alike(t, fixed));
  return keep === a ? [fixed, other] : [other, fixed];
}

/** 塗りと字の色を、その要素の中だけで使う CSS の変数にする */
export const toneVars = (tone) => ({ '--team': tone.solid, '--on-team': tone.on, '--team-ink': tone.accent });

/** 画面全体の強調の色を、その球団の色にする（null で元の色へ戻す） */
export function applyTeamTone(name) {
  const tone = name && teamTone(name);
  const vars = { '--accent': 'accent', '--accent-strong': 'accent', '--ink-accent': 'accent', '--team': 'solid', '--on-team': 'on' };
  for (const [key, from] of Object.entries(vars)) {
    if (tone) document.documentElement.style.setProperty(key, tone[from]);
    else document.documentElement.style.removeProperty(key);
  }
}
