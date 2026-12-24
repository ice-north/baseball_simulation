// ============================================================
// 一人用の「紙の板」（`src/components/shell/paper.css`）の抜けを見つける
//
// 【なぜ必要か】
// 部品は暗い板のままの書き方（text-green-400 など）で、紙の上では paper.css が濃い字に読み替える。
// 表に無い色を使うと、明るい字が紙に溶けて読めない（監査 2026-12-24: 守備の適性の黄緑が 1.09:1）。
// 窓に `paper` を付け忘れると、そこだけ前の青い板で出る（同じ監査で9つ見つかった）。
//   1. 一人用で使う明るい字の色（50〜600番）が、paper.css の読み替えにある
//   2. 濃い色の面（900番台）も、紙に混ぜた明るい面への読み替えがある（字だけ濃くなると、面に沈む）
//   3. 画面を覆う窓（`fx-modal`・`fixed inset-0`）と確認の帯の板に、紙の見た目が付いている
// ============================================================
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SRC = new URL('../../src', import.meta.url).pathname;
const css = readFileSync(join(SRC, 'components/shell/paper.css'), 'utf8');
const files = readdirSync(SRC, { recursive: true }).filter((f) => /\.jsx?$/.test(f) && !f.startsWith('online/'))
  // 開発用のエディットは暗い板のまま。新聞は自前の紙の色を持つ
  .filter((f) => !/EditScreen\.jsx$|Newspaper\.jsx$/.test(f));
let failed = 0;
const fail = (msg) => { failed += 1; console.error(`  ✗ ${msg}`); };

// 濃い塗りの札の上だけで使う色（紙に直に置かない）
const ON_CHIP = new Set(['text-cyan-50', 'text-emerald-100', 'text-purple-100', 'text-sky-100']);
const COLOR = /(?<![\w:-])text-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|zinc)-(\d+)(?![\d/])/g;
const mapped = (c) => new RegExp(`\\.${c}(?!\\d)`).test(css);
let colors = 0;
for (const f of files) {
  const text = readFileSync(join(SRC, f), 'utf8');
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    for (const m of line.matchAll(COLOR)) {
      colors += 1;
      if (Number(m[1]) <= 600 && !ON_CHIP.has(m[0]) && !mapped(m[0])) {
        fail(`${f}:${i + 1} ${m[0]} が紙の上の読み替え（paper.css）に無い`);
      }
    }
    for (const m of line.matchAll(/(?<![\w:-])bg-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-9\d\d?/g)) {
      if (!css.includes(`bg-${m[1]}-9`)) fail(`${f}:${i + 1} ${m[0]} の面が紙の上の読み替え（paper.css）に無い`);
    }
    // 標準の窓（confirm・alert）は使わず `shell/ask.js` で頼む
    if (/(?:^|[^.\w])(?:window\.)?(?:confirm|alert)\((?=['"`])/.test(line) && !/^\s*(?:\/\/|\*)/.test(line)) fail(`${f}:${i + 1} 標準の窓を使っている（shell/ask.js の ask・tell にする）`);
    // 窓の板: 覆いの次に開く板（続く4行の中）に paper があるか
    if (/className="[^"]*(?:fx-modal|fixed inset-0)[^"]*"/.test(line) && !/md:hidden|is-paper|bg-transparent/.test(line)) {
      const board = lines.slice(i + 1, i + 5).filter((l) => /className=/.test(l)).join('\n');
      if (!/[" `](?:paper|book)[ "]/.test(board) && !/BookStage/.test(text)) fail(`${f}:${i + 1} 窓の板に paper が付いていない`);
    }
  });
}
if (!/confirm-rise paper/.test(readFileSync(join(SRC, 'components/ConfirmBar.jsx'), 'utf8'))) fail('確認の帯（ConfirmBar）に paper が付いていない');
if (colors < 200) fail(`字の色を ${colors} しか見つけられない（探し方が壊れている）`);
if (failed) { console.error(`solo-paper-check FAIL（${failed}件）`); process.exit(1); }
console.log(`solo-paper-check PASS（字の色 ${colors} か所・${files.length}ファイル）`);
