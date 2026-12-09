// アプリの共通部（Kotlin の SlotLines.kt）に写した、オンラインの記録の見せ方が Web 版と同じ答えを出すかの
// 検査用に、期待値を書き出す（先方 Issue #29）。
//   node mobile/tools/expect-records.mjs > mobile/shared/src/jvmTest/resources/records-expected.json
// CI は `--check`（Web 版だけ直したときに気づく）。答え合わせは `RecordsWebTest`。
import { emitExpected } from './expected.mjs';
import { slotLinesOf, SLOT_NOTE } from '../../src/online/playerInfo.js';

// 打順・守備位置ごとの試合数（選手の期間の `slots`）: 多い順・同じ数の並び・0 や範囲外の打順・指名打者・片方だけ・無い
const slotCases = [
  { order: { 1: 3, 2: 1 }, pos: { third: 3 } },
  { order: { 3: 2, 1: 2, 9: 5 }, pos: { right: 2, catcher: 2, dh: 4, first: 2 } },
  { order: { 0: 4, 10: 1, 4: 0, 5: 1 }, pos: { short: 0, center: 1 } },
  { order: { 7: 2 } },
  { pos: { dh: 1, left: 1 } },
  { order: {}, pos: {} },
  {},
  null,
];
const slots = slotCases.map((s) => ({ slots: s, lines: slotLinesOf(s) }));

emitExpected(JSON.stringify({ slots, slotNote: SLOT_NOTE }), {
  script: 'expect-records.mjs',
  file: 'records-expected.json',
  also: 'アプリの共通部（SlotLines.kt）も揃えること',
});
