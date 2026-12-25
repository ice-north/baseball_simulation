// オンラインの画面の球団の色（2026-12-24 に一人用と同じ「紙の白と濃紺」に作り直した）。
//   --team      面の塗り（左メニューの頭・今日の一戦の板）
//   --on-team   その上の字
//   --accent    紙の上の字と線（読める濃さまで暗くする）
// ⚠ 帽子・ロゴの色そのもの（`teamLook.js` の c1〜c3）はアプリと写し合う表なので変えない。ここは画面の面の塗り方だけを決める
import { teamLook } from './teamLook.js';
import { SKIES } from '../../season/skies.js';

const INK = '#0e2438';
const WHITE = '#ffffff';
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const lum = (hex) => {
  const [r, g, b] = rgb(hex).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const chroma = (hex) => Math.max(...rgb(hex)) - Math.min(...rgb(hex));
/** `on` の上で `need` 倍の差が付くまで暗くする */
const darken = (hex, on, need) => {
  let c = rgb(hex);
  for (let i = 0; i < 40 && contrast(toHex(c), on) < need; i++) c = c.map((v) => v * 0.93);
  return toHex(c);
};
/** 紙のいちばん暗い段（表の1行おき）。字の色はこの上で読めること */
export const PAPER_LOW = '#dad5c7';
const plain = { team: '#2f6ea5', onTeam: WHITE, accent: '#1c5480' };

/** 球団の面の色。帽子の色・差し色・3つ目の色のうち、いちばん鮮やかな色を使う（濃紺や黒どうしだと、どの球団も同じに見える） */
export function teamPaint(name) {
  const look = teamLook(name);
  if (!look) return plain;
  const team = [look.c1, look.c2, look.c3].reduce((a, b) => (chroma(b) > chroma(a) ? b : a));
  const onTeam = contrast(team, WHITE) >= 4.5 ? WHITE : INK;
  // 真ん中の明るさの色は、濃紺でも白でも 4.5 に届かないことがある。そのときは少し暗くして白を載せる
  const face = contrast(team, onTeam) >= 4.5 ? team : darken(team, WHITE, 4.5);
  return { team: face, onTeam: face === team ? onTeam : WHITE, accent: darken(team, PAPER_LOW, 4.5) };
}

/** 画面の地の空の色。シーズンは4月から10月へ進み、オフは冬の空 */
export function skyOf(turn, turns, stage) {
  if (stage && !['season', 'pack_select'].includes(stage)) return SKIES[stage === 'camp' ? 2 : 12][0];
  const at = turns > 0 && turn > 0 ? Math.min(6, Math.floor((turn / turns) * 7)) : 0;
  return SKIES[4 + at][0];
}

export const paintVars = (name) => {
  const p = teamPaint(name);
  return { '--team': p.team, '--on-team': p.onTeam, '--accent': p.accent };
};
