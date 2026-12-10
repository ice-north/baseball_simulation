// 勝つ見込みの表の元（先方 Issue #30 の B「試合の分かれ目」）を、オンラインのリーグの試合から数え直す。
// 表: アウト（0〜2）× 塁（0〜7。一塁=1・二塁=2・三塁=4 の和）ごとに、その場面から半回の終わりまでに入る点の割合
//    （0点〜RUN_CAP点。RUN_CAP は「それ以上」をまとめる）。3アウトで終わらなかった半回（サヨナラ）は数えない。
//
// 使い方（1リーグ1年で約160試合・約2分。種を変えて並べて回し、合わせる）:
//   node tools/sim-harness/probe/win-table.mjs --raw <種> > a.json   … 数えた回数だけを書き出す
//   node tools/sim-harness/probe/win-table.mjs --merge a.json b.json … 合わせて割合にする（src/online/winTable.js の RUNS_AFTER）
import fs from 'node:fs';
import { liveScenes } from '../../../src/online/look/playByPlay.js';
import { basesBeforeOf } from '../../../src/online/look/playMotion.js';
import { sampleOnlineLeague } from '../lib/sampleOnlineGames.mjs';

const RUN_CAP = 8;
// 数の少ない場面（無死三塁など）は、同じ塁の場面をアウトにかかわらず合わせた割合へ寄せる（SHRINK 回ぶんの重み）
const SHRINK = 30;

function tallyOf(seed) {
  const { games } = sampleOnlineLeague(10000, seed);
  const tally = Array.from({ length: 24 }, () => new Array(RUN_CAP + 1).fill(0));
  for (const game of games) {
    const scenes = liveScenes(game);
    let start = 0;
    for (let i = 1; i <= scenes.length; i++) {
      const s = scenes[i];
      const p = scenes[i - 1];
      if (i < scenes.length && s.inning === p.inning && s.half === p.half) continue;
      const half = scenes.slice(start, i);
      if (half[half.length - 1].outs >= 3) {
        let rest = 0;
        for (let k = half.length - 1; k >= 0; k--) {
          rest += half[k].runs || 0;
          const outs = half[k].outsBefore || 0;
          if (outs > 2) continue;
          tally[outs * 8 + (basesBeforeOf(scenes, start + k) || 0)][Math.min(RUN_CAP, rest)]++;
        }
      }
      start = i;
    }
  }
  return { games: games.length, tally };
}

const [mode, ...rest] = process.argv.slice(2);
if (mode === '--raw') {
  console.log(JSON.stringify(tallyOf(rest[0] || 'win-table')));
} else if (mode === '--merge') {
  const parts = rest.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
  const tally = Array.from({ length: 24 }, (_, i) => new Array(RUN_CAP + 1).fill(0).map((_, r) => parts.reduce((a, p) => a + p.tally[i][r], 0)));
  const rows = tally.map((row, i) => {
    const b = i % 8;
    // 寄せる先: 同じ塁の場面をアウトにかかわらず合わせたもの（無死三塁 ← 一死三塁・二死三塁も合わせる。少なめに出る）
    const pool = new Array(RUN_CAP + 1).fill(0);
    for (let o = 0; o < 3; o++) tally[o * 8 + b].forEach((v, r) => (pool[r] += v));
    const pn = pool.reduce((a, v) => a + v, 0) || 1;
    const n = row.reduce((a, v) => a + v, 0);
    return row.map((v, r) => Math.round(((v + (SHRINK * pool[r]) / pn) / (n + SHRINK)) * 1000) / 1000);
  });
  console.error(`${parts.reduce((a, p) => a + p.games, 0)}試合`);
  console.error(tally.map((r, i) => `${Math.floor(i / 8)}アウト 塁${i % 8}: ${r.reduce((a, v) => a + v, 0)}`).join('\n'));
  console.log(JSON.stringify(rows));
} else {
  console.error('使い方は頭の説明を見る');
  process.exit(1);
}
