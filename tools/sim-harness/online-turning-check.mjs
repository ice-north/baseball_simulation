// 試合の分かれ目（先方 Issue #30 の B）の検査: 勝つ見込みの表がもっともらしいこと、
// 分かれ目が勝つ見込みの動きの大きい順に選ばれ、打席の順に並ぶこと、古い試合で落ちないこと。
import assert from 'node:assert/strict';
import { homeWinChance } from '../../src/online/winExpectancy.js';
import { RUNS_AFTER } from '../../src/online/winTable.js';
import { turningPointsOf, winChanceLine, TURN_MIN, TURN_MAX } from '../../src/online/turningPoints.js';
import { sampleOnlineLeague } from './lib/sampleOnlineGames.mjs';
import { liveBoard } from '../../src/online/look/liveBoard.js';
import { projectGameInfo } from '../../server/projection.mjs';

// 表: 24の場面、どれも割合の和がほぼ1。走者が多いほど・アウトが少ないほど点が入りやすい
assert.equal(RUNS_AFTER.length, 24);
const mean = (row) => row.reduce((a, p, r) => a + p * r, 0);
for (const row of RUNS_AFTER) assert.ok(Math.abs(row.reduce((a, b) => a + b, 0) - 1) < 0.02, `割合の和が1でない ${row}`);
for (let o = 0; o < 3; o++) assert.ok(mean(RUNS_AFTER[o * 8 + 7]) > mean(RUNS_AFTER[o * 8]), `${o}アウト: 満塁より走者なしのほうが点が入る`);
for (let b = 0; b < 8; b++) assert.ok(mean(RUNS_AFTER[b]) > mean(RUNS_AFTER[16 + b]), `塁${b}: 2アウトのほうが点が入る`);

// 勝つ見込み: 試合の頭は五分に近い・点差が大きいほど高い・9回裏2死走者なしで1点負けはほぼ負け
const start = homeWinChance({ inning: 1, half: 't', outs: 0, bases: 0, diff: 0 });
assert.ok(start > 0.42 && start < 0.6, `試合の頭の見込み ${start}`);
let prev = -1;
for (let d = -5; d <= 5; d++) {
  const w = homeWinChance({ inning: 5, half: 't', outs: 0, bases: 0, diff: d });
  assert.ok(w > prev, `点差 ${d} で見込みが上がらない`);
  prev = w;
}
assert.ok(homeWinChance({ inning: 9, half: 'b', outs: 2, bases: 0, diff: -1 }) < 0.12);
assert.ok(homeWinChance({ inning: 9, half: 't', outs: 2, bases: 0, diff: 3 }) > 0.95);
assert.ok(homeWinChance({ inning: 9, half: 'b', outs: 0, bases: 7, diff: 0 }) > 0.8, '9回裏無死満塁の同点');
// 12回裏2死走者なしの同点: 1点でも入ればサヨナラ、入らなければ引き分け（半分）
{
  const score = 1 - RUNS_AFTER[16][0];
  const w = homeWinChance({ inning: 12, half: 'b', outs: 2, bases: 0, diff: 0 });
  assert.ok(Math.abs(w - (score + (1 - score) * 0.5)) < 1e-9, `12回裏の同点 ${w}`);
}
// 9回表の終わりで本拠地が勝っていれば裏はやらない（2死走者なしで1点勝ち越し ＝ 相手が点を取れなければ勝ち）
{
  const w = homeWinChance({ inning: 9, half: 't', outs: 2, bases: 0, diff: 1 });
  assert.ok(w > 1 - (1 - RUNS_AFTER[16][0]) - 1e-9, `9回表2死の1点勝ち越し ${w}`);
}

// 本物の試合
const { league, games } = sampleOnlineLeague(24, 'turning');
let shown = 0;
let tactics = 0;
for (const game of games) {
  const turns = turningPointsOf(game);
  const where = `${game.gameId} ${game.away}-${game.home}`;
  const { line, scenes } = winChanceLine(game);
  assert.equal(line.length, scenes.length);
  for (const w of line) assert.ok(w.before >= 0 && w.before <= 1 && w.after >= 0 && w.after <= 1);
  const swings = line.map((w) => Math.abs(w.after - w.before));
  if (!turns) {
    assert.ok(swings.every((s) => s < TURN_MIN), `大きく動いた打席があるのに分かれ目が無い: ${where}`);
    continue;
  }
  shown++;
  // 采配の印は、その打席の頭に代打・投手交代があったときだけ
  const board = liveBoard(scenes);
  const marked = new Set();
  line.forEach((_, i) => {
    const c = board[i]?.change;
    const s = scenes[i];
    if (c && s.batter?.name && s.code !== '走' && s.code !== '刺') marked.add(`${s.inning}${s.half}:${s.batter.name}:${c.kind}`);
  });
  for (const t of turns) {
    const m = t.text.match(/^\d+回(表|裏) \S+ (代打 |継投（)/);
    if (!m) continue;
    const inning = Number(t.text.match(/^(\d+)/)[1]);
    const half = t.text.includes('裏') ? 'b' : 't';
    assert.ok([...marked].some((k) => k.startsWith(`${inning}${half}:`) && k.endsWith(m[2] === '代打 ' ? ':pinch' : ':pitcher')), `采配の印に代打・継投が無い: ${t.text}`);
  }
  assert.ok(turns.length >= 1 && turns.length <= TURN_MAX);
  // いちばん大きく動いた打席は必ず入る
  const top = Math.max(...swings);
  const winner = game.homeScore >= game.awayScore ? game.home : game.away;
  for (const t of turns) {
    assert.match(t.text, /^\d+回(表|裏) \d死(走者なし|満塁|[一二三・]+塁) \S/, `分かれ目の文の形: ${t.text}`);
    assert.equal(t.team, winner, `勝った球団の見込みで書いていない: ${where}`);
    assert.ok(Number.isInteger(t.before) && Number.isInteger(t.after) && t.before >= 0 && t.after <= 100);
    assert.ok(Math.abs(t.after - t.before) >= TURN_MIN * 100 - 1, `動きが小さい分かれ目 ${t.before}→${t.after}`);
    if (/代打 |継投（/.test(t.text)) tactics++;
  }
  assert.ok(turns.some((t) => Math.abs(t.after - t.before) >= Math.round(top * 100) - 1), `いちばん大きく動いた打席が入っていない: ${where}`);
  // 打席の順（回が戻らない）
  for (let i = 1; i < turns.length; i++) {
    const a = turns[i - 1];
    const b = turns[i];
    assert.ok(a.inning < b.inning || (a.inning === b.inning && (a.half === b.half || a.half === 't')), `分かれ目が打席の順でない: ${where}`);
  }
  // 試合の最後は結果と同じ（勝った球団の見込みは 100%、引き分けは 50%）
  const last = line[line.length - 1].after;
  assert.equal(last, game.homeScore > game.awayScore ? 1 : game.homeScore < game.awayScore ? 0 : 0.5);
}
assert.ok(tactics > 0, '采配の印の付いた分かれ目が1つも無い');
assert.ok(shown >= games.length * 0.8, `分かれ目のある試合が少ない（${shown}/${games.length}）`);

// 古い試合（打席の記録が無い）は null で落ちない
assert.equal(turningPointsOf({ ...games[0], plays: undefined }), null);
assert.equal(turningPointsOf({ ...games[0], plays: {} }), null);

// 試合の詳細の読みに載る（保存はしない）
const member = league.members[0].userId;
const info = projectGameInfo({ league }, member, games[0].gameId, league.season.year);
assert.deepEqual(info.turningPoints, turningPointsOf(games[0]));
assert.equal(league.records.seasons[league.season.year].games[games[0].gameId].turningPoints, undefined, '分かれ目が保存に入った');

console.log(`online-turning-check PASS（${games.length}試合のうち分かれ目あり ${shown}・采配の印 ${tactics}・試合の頭の本拠地の見込み ${(start * 100).toFixed(1)}%）`);
