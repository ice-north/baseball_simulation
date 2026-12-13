// 試合の分かれ目（先方 Issue #30 の B）の検査: 勝つ見込みの表がもっともらしいこと、
// 分かれ目が勝つ見込みの動きの大きい順に選ばれ、打席の順に並ぶこと、古い試合で落ちないこと。
// 采配の印（継投・代打）の読み方が「あなたの采配」と同じこと（監査26）: 重なった打席は両方、見立ての代打には付けない。
import { turningArticle } from '../../src/online/paper/paper.js';
import assert from 'node:assert/strict';
import { homeWinChance } from '../../src/online/winExpectancy.js';
import { RUNS_AFTER } from '../../src/online/winTable.js';
import { turningPointsOf, winChanceLine, TURN_MIN, TURN_MAX } from '../../src/online/turningPoints.js';
import { sampleOnlineLeague } from './lib/sampleOnlineGames.mjs';
import { liveBoard, sureChange } from '../../src/online/look/liveBoard.js';
import { liveScenes } from '../../src/online/look/playByPlay.js';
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
  // 采配の印は、その打席の頭に代打・投手交代があったときだけ（重なった打席は両方。`changes`）
  const board = liveBoard(scenes);
  const marked = new Set();
  line.forEach((_, i) => {
    const s = scenes[i];
    for (const c of board[i]?.changes || [])
      if (s.batter?.name && s.code !== '走' && s.code !== '刺') marked.add(`${s.inning}${s.half}:${s.batter.name}:${c.kind}`);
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
    // 新聞の2面が読む采配の種類は、文の印と同じ（重なった打席は継投が先で、`tactics` に両方）
    const mark = t.text.match(/^\d+回(表|裏) \S+ (代打 |継投（)/)?.[2];
    assert.equal(t.tactic, mark === '代打 ' ? 'pinch' : mark ? 'pitcher' : undefined, `采配の種類が文の印と違う: ${t.text}`);
    assert.deepEqual(t.tactics, /継投（[^）]*）、代打 /.test(t.text) ? ['pitcher', 'pinch'] : undefined, `重なった采配の種類が文の印と違う: ${t.text}`);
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

// 采配の印の読み方（監査26）。分かれ目に選ばれる打席だけでは重なった打席にめったに当たらないので、
// 下限と上限を外して全打席の文を作り、情報欄（`liveBoard` の `changes`・`sureChange`）と突き合わせる
const ALL = { min: 0, max: Infinity };
const WHERE = String.raw`^\d+回(?:表|裏) \d死\S+ `;
let both = 0;
let pinchOnly = 0;
let reliefOnly = 0;
let guessed = 0;
for (const game of games) {
  const scenes = liveScenes(game);
  const board = liveBoard(scenes);
  const all = turningPointsOf(game, ALL);
  assert.equal(all.length, scenes.length, '全打席の文が打席の数と合わない');
  // 決まりの値で呼んだ分は、全打席の文の中の同じ文（選び方だけが違う）
  for (const t of turningPointsOf(game) || []) assert.ok(all.some((x) => x.text === t.text && x.tactic === t.tactic), `載せる分かれ目の文が全打席の文と違う: ${t.text}`);
  all.forEach((t, i) => {
    const s = scenes[i];
    const batted = !!s.batter?.name && s.code !== '走' && s.code !== '刺';
    const sure = batted ? board[i].changes.filter(sureChange) : [];
    const relief = sure.find((c) => c.kind === 'pitcher' && c.to?.name);
    const pinch = sure.find((c) => c.kind === 'pinch');
    const name = batted ? s.batter.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
    if (relief && pinch) {
      // 重なった打席: 「継投（前→後）、代打 打者の…」と両方
      both++;
      assert.match(t.text, new RegExp(`${WHERE}継投（[^）]*→[^）]+）、代打 ${name}の`), `重なった打席に継投と代打の両方が付かない: ${t.text}`);
      assert.ok(t.text.includes(`継投（${relief.from?.name || ''}→${relief.to.name}）`), `継投の投手の名前が違う: ${t.text}`);
      assert.equal(t.tactic, 'pitcher');
      assert.deepEqual(t.tactics, ['pitcher', 'pinch']);
    } else if (pinch) {
      // ふつうの代打（前と同じ文）
      pinchOnly++;
      assert.match(t.text, new RegExp(`${WHERE}代打 ${name}の`), `代打の打席の文: ${t.text}`);
      assert.ok(!t.text.includes('継投（'));
      assert.equal(t.tactic, 'pinch');
      assert.equal(t.tactics, undefined);
    } else if (relief) {
      // ふつうの継投（前と同じ文）
      reliefOnly++;
      assert.match(t.text, new RegExp(`${WHERE}継投（[^）]*→[^）]+）、${name}の`), `継投の打席の文: ${t.text}`);
      assert.ok(!t.text.includes('代打 '));
      assert.equal(t.tactic, 'pitcher');
      assert.equal(t.tactics, undefined);
    } else {
      // 采配の無い打席（前と同じ文）
      assert.ok(!/代打 |継投（/.test(t.text), `采配の無い打席に印が付いた: ${t.text}`);
      assert.equal(t.tactic, undefined);
      assert.equal(t.tactics, undefined);
      if (batted) assert.match(t.text, new RegExp(`${WHERE}${name}の`), `采配の無い打席の文: ${t.text}`);
    }
  });
  // 代打の印の無い古い試合（`ph` が無い）: 代打は打順の巡りからの見立て（`sure: false`）なので「代打」と付けない。継投はそのまま
  const old = { ...game, ph: undefined };
  const oldScenes = liveScenes(old);
  const oldBoard = liveBoard(oldScenes);
  const oldAll = turningPointsOf(old, ALL);
  oldAll.forEach((t, i) => {
    const s = oldScenes[i];
    const batted = !!s.batter?.name && s.code !== '走' && s.code !== '刺';
    const changes = batted ? oldBoard[i].changes : [];
    if (changes.some((c) => c.kind === 'pinch')) {
      guessed++;
      assert.ok(changes.every((c) => c.kind !== 'pinch' || c.sure === false), '前提: 古い試合の代打は見立て');
    }
    assert.ok(!t.text.includes('代打 '), `古い試合の見立ての代打に「代打」と付いた: ${t.text}`);
    assert.notEqual(t.tactic, 'pinch', `古い試合の見立ての代打が采配の種類に入った: ${t.text}`);
    assert.equal(t.tactics, undefined);
    const relief = changes.find((c) => c.kind === 'pitcher' && c.to?.name);
    assert.equal(t.tactic, relief ? 'pitcher' : undefined, `古い試合の継投の印: ${t.text}`);
    assert.equal(t.text.includes('継投（'), !!relief);
  });
  for (const t of turningPointsOf(old) || []) assert.ok(!t.text.includes('代打 '), `古い試合の分かれ目に「代打」と付いた: ${t.text}`);
}
assert.ok(both > 0, '継投と代打が重なった打席が見本に1つも無い（検査が空回りしている）');
assert.ok(pinchOnly > 0 && reliefOnly > 0 && guessed > 0, `見本に代打 ${pinchOnly}・継投 ${reliefOnly}・古い試合の見立ての代打 ${guessed}`);
assert.ok(shown >= games.length * 0.8, `分かれ目のある試合が少ない（${shown}/${games.length}）`);

// 古い試合（打席の記録が無い）は null で落ちない
assert.equal(turningPointsOf({ ...games[0], plays: undefined }), null);
assert.equal(turningPointsOf({ ...games[0], plays: {} }), null);

// 試合の詳細の読みに載る（保存はしない）
const member = league.members[0].userId;
const info = projectGameInfo({ league }, member, games[0].gameId, league.season.year);
assert.deepEqual(info.turningPoints, turningPointsOf(games[0]));
assert.equal(league.records.seasons[league.season.year].games[games[0].gameId].turningPoints, undefined, '分かれ目が保存に入った');

// 新聞の2面の「分かれ目」: 自球団・相手の采配と上がり下がりの見出しと本文（アプリの TurningArticleTest と同じ表）
for (const [half, team, tactic, before, after, title, body] of [
  ['b', 'A', 'pinch', 40, 70, '代打策が流れを変えた', '7回 テスト。甲の勝つ見込みは40%から70%へ上がった。ベンチの采配が試合を動かした。'],
  ['b', 'A', 'pinch', 70, 40, '代打策、裏目に', '7回 テスト。甲の勝つ見込みは70%から40%へ下がった。ベンチの采配は実らなかった。'],
  ['t', 'A', 'pinch', 30, 60, '相手の代打策をしのぐ', '7回 テスト。甲の勝つ見込みは30%から60%へ上がった。'],
  ['t', 'B', 'pinch', 30, 60, '相手の代打策に屈する', '7回 テスト。甲の勝つ見込みは70%から40%へ下がった。'],
  ['t', 'A', 'pitcher', 50, 20, '継投、裏目に', '7回 テスト。甲の勝つ見込みは50%から20%へ下がった。ベンチの采配は実らなかった。'],
  ['b', 'B', 'pitcher', 50, 20, '相手の継投を打ち崩す', '7回 テスト。甲の勝つ見込みは50%から80%へ上がった。'],
  ['t', 'A', null, 60, 90, '7回表、流れを引き寄せる', '7回 テスト。甲の勝つ見込みは60%から90%へ上がった。'],
  // 継投と代打が重なった打席（`tactics`）: 自球団の采配のほうで書く（攻める側なら代打策・守る側なら継投）
  ['b', 'A', 'both', 40, 70, '代打策が流れを変えた', '7回 テスト。甲の勝つ見込みは40%から70%へ上がった。ベンチの采配が試合を動かした。'],
  ['t', 'A', 'both', 50, 20, '継投、裏目に', '7回 テスト。甲の勝つ見込みは50%から20%へ下がった。ベンチの采配は実らなかった。'],
  ['b', 'B', 'both', 45, 80, '代打策、裏目に', '7回 テスト。甲の勝つ見込みは55%から20%へ下がった。ベンチの采配は実らなかった。'],
]) {
  const mark = tactic === 'both' ? { tactic: 'pitcher', tactics: ['pitcher', 'pinch'] } : tactic ? { tactic } : {};
  const g = { home: 'A', away: 'B', turningPoints: [{ inning: 7, half, team, before, after, text: '7回 テスト', ...mark }] };
  const a = turningArticle(g, 'A', '甲');
  assert.equal(a.title, title, `分かれ目の見出し ${half} ${team} ${tactic}`);
  assert.equal(a.body, body, `分かれ目の本文 ${half} ${team} ${tactic}`);
}
assert.equal(turningArticle({ home: 'A' }, 'A', '甲'), null);

console.log(`online-turning-check PASS（${games.length}試合のうち分かれ目あり ${shown}・采配の印 ${tactics}・全打席の文で 継投と代打の重なり ${both}・代打 ${pinchOnly}・継投 ${reliefOnly}・古い試合の見立ての代打 ${guessed}（「代打」と付けない）・試合の頭の本拠地の見込み ${(start * 100).toFixed(1)}%）`);
