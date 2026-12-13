// 新しい見た目「動きで見る」（`src/online/look/playMotion.js`・`motionDefense.js`・`motionCamera.js`・`motionPose.js`）の検査。
//   node tools/sim-harness/online-motion-check.mjs
//
// 見ること:
//   - 作った場面で、走者の行き先の割り当て（押し出し・併殺・犠飛・本塁打）が野球として正しい
//   - 本物の試合の全打席で、軌跡に NaN が無く時間が戻らない、走者が前の走者を追い越さない、
//     1打席が長すぎない。記録と合う割り当てが見つかる打席が 99% 以上
//   - しぐさ・できごと・文字の時間が場面の中にある。点が入る回数が記録と合う
//   - 守備の持ち場: 送球の先には受ける野手が居る、アウトを取った塁に野手が居る、逸れに備える野手は
//     塁の向こう側に立つ、野手は瞬間移動せずグラウンドの外へ出ない、動きが落ち着いた時に重ならない
//   - 作った場面の総当たり（めったに出ない組み合わせ）でも、落ちずに動きが作れる
//   - カメラが世界の絵からはみ出さず、生きている球がいつも窓の中にある
//   - どの時間でも、全員の姿勢（体の点）が数になる
import assert from 'node:assert/strict';
import { assignRunners, motionOf, basesBeforeOf, sample, PITCH_RELEASE, PITCH_FORMS, CONTACT, slicedBow, foulOf, foulMotionOf, FOUL_LENGTH, at as fieldAt } from '../../src/online/look/playMotion.js';
import { liveScenes } from '../../src/online/look/playByPlay.js';
import { cameraTrack, cameraAt, poisAt, ballInView, replayTrack, replayWindow, WORLD_W, WORLD_H, VIEW_W, VIEW_H, FIGURE_M, figureM } from '../../src/online/look/motionCamera.js';
import { replayReasonOf, callOf, clutchOf, homerNumberOf, finalSummaryOf, finePlay } from '../../src/online/look/playCall.js';
import { situationalBefore, situationalAt, rispText, vsText } from '../../src/online/look/situational.js';
import { actorsAt, batterBoxOf, greetersAt, GREETERS, mobAt, mobCenter, MOB, holderAt } from '../../src/online/look/motionPose.js';
import { makeStage, CONFETTI, freezeCamera } from '../../src/online/look/motionPaint.js';
import { withHomerCaption, withWalkOff, withFinePlay, WALK_OFF_HOLD, closeCallOf, playClock, FREEZE_HOLD, CLOSE_GAP } from '../../src/online/look/motionShow.js';
import { skeleton } from '../../src/online/look/motionFigure.js';
import { BASES, FIELDER_HOME, inGround, shadowAt, SHADOW } from '../../src/online/look/motionField.js';
import { sampleOnlineLeague } from './lib/sampleOnlineGames.mjs';
import { pitcherCardDue, PITCH_MILESTONE, inningBreakOf, liveBoard, changeTeamOf, tacticIndexes, sureChange, ownChange, highlightScenes } from '../../src/online/look/liveBoard.js';
import { reliefMotionOf, RELIEF_LENGTH } from '../../src/online/look/motionRelief.js';
import { highlightIndexes } from '../../src/online/look/playByPlay.js';
import { otherGamesOf, otherScoresAt, OTHER_GAMES_MAX } from '../../src/online/look/otherGames.js';

const targets = (args) => assignRunners(args)?.map((r) => `${r.start}>${r.target}`).join(' ');

// ① 作った場面
// 満塁で四球: 全員1つ進み、三塁走者が還る
assert.equal(targets({ code: '四', before: 7, after: 7, runs: 1, outs: 0, batter: true }), '3>4 2>3 1>2 0>1');
// 一塁で二ゴロ併殺: 一塁走者と打者がアウト
assert.equal(targets({ code: '併', before: 1, after: 0, runs: 0, outs: 2, batter: true, batted: { la: 2 } }), '1>out 0>out');
// 三塁で犠飛: 打者アウト、三塁走者が還る
assert.equal(targets({ code: '凡', before: 4, after: 0, runs: 1, outs: 1, batter: true, batted: { la: 35 } }), '3>4 0>out');
// 一・二塁で本塁打: 3人還る
assert.equal(targets({ code: '本', before: 3, after: 0, runs: 3, outs: 0, batter: true, batted: { la: 30 } }), '2>4 1>4 0>4');
// 一塁で二塁打、走者は三塁で止まる
assert.equal(targets({ code: '二', before: 1, after: 6, runs: 0, outs: 0, batter: true, batted: { la: 15 } }), '1>3 0>2');
// 盗塁死（打者なし）
assert.equal(targets({ code: '刺', before: 1, after: 0, runs: 0, outs: 1, batter: false }), '1>out');
// 一塁で二塁打、一塁走者が刺される: 本塁を狙って刺される（シミュの積極進塁と同じ塁）。走者はその塁まで来ている
{
  const m = motionOf(
    { code: '二', runs: 0, outsBefore: 0, outs: 1, basesAfter: 2, batter: { id: 1, name: 'x' }, batted: { pos: 7, dir: -42, dist: 78, la: 7 }, offense: 'home' },
    1,
  );
  const out = m.events.find((e) => e.kind === 'out');
  assert.equal(out?.base, 4, '二塁打で刺された一塁走者の塁');
  const runner = m.runners.find((r) => r.start === 1);
  const [x, y] = sample(runner.track, out.t + 0.3);
  assert.ok(Math.hypot(x, y) < 1.5, '刺された走者が、刺された塁まで来ていない');
  assert.deepEqual(m.marks.map((k) => k.text), ['ツーベース', 'アウト']);
}
// 打球の記録の無い犠打（サーバーはバントに打球を書かない）: 四球の絵にせず、転がして打者が一塁へ走る
{
  const m = motionOf({ code: '犠', runs: 0, outsBefore: 0, outs: 1, basesAfter: 2, batter: { id: 1, name: 'x' }, batted: null, offense: 'home' }, 1);
  assert.ok(!m.marks.some((k) => k.text === '四球'), 'バントが四球の絵になる');
  const batter = m.runners.find((r) => r.start === 0);
  assert.ok(batter.track.length > 1, 'バントの打者が打席から動かない');
  assert.ok(m.events.some((e) => e.kind === 'out'), 'バントの打者のアウトが出ない');
}
// 一塁でショートゴロ、後も一塁: 一塁走者が二塁で刺され、打者は一塁に生きる（野手選択）。走者が塁に残る読みはしない
assert.equal(targets({ code: '凡', before: 1, after: 1, runs: 0, outs: 1, batter: true, batted: { la: -5 } }), '1>out 0>1');
// 一・二塁でゴロ、後は一・三塁: 一塁走者が二塁で刺される
assert.equal(targets({ code: '凡', before: 3, after: 5, runs: 0, outs: 1, batter: true, batted: { la: -5 } }), '2>3 1>out 0>1');

// ①' 守備の持ち場（作った場面）
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const made = (scene, before = 0) => motionOf({ runs: 0, outsBefore: 0, outs: 0, basesAfter: 0, batter: { id: 1, name: 'x' }, offense: 'home', inning: 1, half: 'b', ...scene }, before);
{
  // 走者なしのショートゴロ: 一塁手が塁で受け、捕手が打者を追って一塁の後ろへ、右翼手も詰める
  const m = made({ code: '凡', outs: 1, batted: { pos: 6, dir: -10, dist: 34, la: -8 } });
  assert.deepEqual(m.throws.map((t) => [t.by, t.who, t.base]), [[6, 3, 1]], 'ショートゴロの送球');
  assert.ok(m.backups.some((b) => b.n === 2 && b.base === 1), '走者なしのゴロで捕手が一塁の後ろへ回らない');
  assert.ok(dist(sample(m.fielders[2], m.settle), FIELDER_HOME[2]) > 8, '捕手が本塁から動いていない');
  assert.ok(m.fielders[9].length > 1 && m.roles[4] === 'cover' && dist(sample(m.fielders[4], m.settle), BASES[2]) < 1, '二塁手が二塁に入っていない');
  // 走者が居れば捕手は本塁を空けない
  const on = made({ code: '凡', outs: 1, basesAfter: 4, batted: { pos: 6, dir: -10, dist: 34, la: -8 } }, 4);
  assert.ok(dist(sample(on.fielders[2], on.settle), FIELDER_HOME[2]) < 3, '三塁に走者が居るのに捕手が本塁を空けた');
}
{
  // 一塁手が塁から離れて捕ったゴロ: 投手が一塁へ入って受ける
  const m = made({ code: '凡', outs: 1, batted: { pos: 3, dir: 28, dist: 40, la: -5 } });
  assert.deepEqual(m.throws.map((t) => [t.by, t.who, t.base]), [[3, 1, 1]], '一塁手のゴロは投手が一塁へ');
}
{
  // 送りバント（打球の記録が無い）: 転がる球を拾い、一塁へ入った二塁手へ。四球の文字を出さない
  const m = made({ code: '犠', outs: 1, basesAfter: 2, batted: null }, 1);
  assert.ok(m.main && m.batter.bunt, 'バントの打球が無い');
  assert.deepEqual(m.throws.map((t) => [t.who, t.base]), [[4, 1]], 'バントは二塁手が一塁へ入る');
  assert.deepEqual(m.marks.map((k) => k.text), ['アウト']);
  assert.ok(dist(sample(m.fielders[6], m.settle), BASES[2]) < 1, 'バントで遊撃手が二塁に入っていない');
  // バント安打とバントの小フライ
  assert.deepEqual(made({ code: '安', basesAfter: 3, batted: null }, 1).marks.map((k) => k.text), ['バントヒット']);
  const pop = made({ code: '凡', outs: 1, basesAfter: 1, batted: null }, 1);
  assert.ok(pop.events.some((e) => e.kind === 'catch') && pop.marks[0].text === 'アウト', 'バントの小フライ');
  // バントの失策（打球の記録の無い失策）: 四球の絵にせず、転がして打者が一塁に生きる
  const err = made({ code: '失', basesAfter: 3, batted: null }, 1);
  assert.ok(err.main && err.batter.bunt && !err.guessed, 'バントの失策の打球が無い');
  assert.ok(err.marks.some((k) => k.text === 'エラー') && !err.marks.some((k) => k.text === '四球'), 'バントの失策の文字');
  assert.equal(err.runners.find((r) => r.start === 0).target, 1, 'バントの失策で打者が一塁に生きない');
}
{
  // 二塁走者が還るセンター前: 一塁手が返球の間に立ち、二塁手が一塁、遊撃手が二塁。投手は本塁の後ろ
  const m = made({ code: '安', runs: 1, basesAfter: 1, batted: { pos: 8, dir: -6, dist: 59, la: 16 } }, 2);
  assert.equal(m.roles[3], 'cut', '本塁への返球の間に一塁手が立っていない');
  assert.ok(dist(sample(m.fielders[4], m.settle), BASES[1]) < 1 && dist(sample(m.fielders[6], m.settle), BASES[2]) < 1, '一塁・二塁が空いた');
  const home = m.throws.find((t) => t.base === 4);
  assert.ok(home && home.who === 2, '本塁への返球が無い');
  assert.ok(m.backups.some((b) => b.n === 1 && b.base === 4), '投手が本塁の後ろへ回っていない');
  assert.ok(home.end > m.runners.find((r) => r.start === 2).homeAt, '生還した走者より先に返球が着いた');
}
{
  // 長打は中継を挟む（外野手 → 中継 → 塁）
  const m = made({ code: '二', basesAfter: 2, batted: { pos: 8, dir: 2, dist: 99, la: 24 } });
  assert.deepEqual(m.throws.map((t) => [t.by, t.who, t.base]), [[8, 4, null], [4, 6, 2]], '長打の中継');
  assert.ok(m.throws[1].end > m.runners[0].track[m.runners[0].track.length - 1][0], '二塁打の打者より先に返球が着いた');
}
{
  // 外野フライ: 捕ったら中継へ返す。チェンジなら返さず、守備が引き上げはじめる
  const fly = { code: '凡', batted: { pos: 8, dir: 0, dist: 77, la: 44 } };
  const m = made({ ...fly, outs: 1 });
  assert.deepEqual(m.throws.map((t) => [t.by, t.base]), [[8, null]], '外野フライの後の返球');
  const last = made({ ...fly, outsBefore: 2, outs: 3 });
  assert.equal(last.throws.length, 0, 'チェンジなのに返球した');
  assert.ok(dist(sample(last.fielders[4], last.duration), sample(last.fielders[4], last.settle)) > 2, 'チェンジで守備が引き上げない');
}
{
  // 併殺くずれ: 二塁で刺した後、一塁へ転送するが打者が先
  const m = made({ code: '凡', outs: 1, basesAfter: 1, batted: { pos: 6, dir: -17, dist: 28, la: -30 } }, 1);
  assert.deepEqual(m.throws.map((t) => [t.by, t.who, t.base]), [[6, 4, 2], [4, 3, 1]], '併殺くずれの送球');
  assert.ok(m.throws[1].end > m.runners.find((r) => r.start === 0).track.find((p) => dist(p.slice(1), BASES[1]) < 0.01)[0], '生きた打者より先に送球が着いた');
}
{
  // 盗塁死: 二塁手が入り、中堅手が前へ詰める。暴投: 投手が本塁へ入る
  const cs = made({ code: '刺', outs: 1, batter: null, batted: null }, 1);
  assert.deepEqual(cs.throws.map((t) => [t.by, t.who, t.base]), [[2, 4, 2]], '盗塁死の送球');
  assert.ok(cs.backups.some((b) => b.n === 8), '盗塁で中堅手が二塁の後ろへ詰めない');
  const wp = made({ code: '走', runs: 1, basesAfter: 0, batter: null, batted: null }, 4);
  assert.deepEqual(wp.throws.map((t) => [t.by, t.who, t.base]), [[2, 1, 4]], '暴投で投手が本塁へ入らない');
}

// 合わない記録は null（動かさずに置く）
assert.equal(assignRunners({ code: '安', before: 0, after: 7, runs: 0, outs: 0, batter: true }), null);

// ② 本物の試合
const { league: sampleLeague, games } = sampleOnlineLeague(24, 'motion');
let scenes = 0;
let matched = 0;
let ballChecks = 0;
let ballLost = 0;
let pitchChecks = 0;
let replays = 0;
let replayChecks = 0;
let replayLost = 0;
let clutches = 0;
let throwCount = 0;
let backupCount = 0;
let batted = 0;
let movers = 0;
for (const game of games) {
  const list = liveScenes(game);
  list.forEach((scene, i) => {
    scenes++;
    const m = motionOf(scene, basesBeforeOf(list, i));
    if (!m.guessed) matched++;
    const where = `${game.date} ${game.away}-${game.home} ${scene.inning}${scene.half} ${scene.code}`;
    assert.ok(m.duration > 0.5 && m.duration < 25, `1打席が長すぎる・短すぎる（${m.duration.toFixed(1)}秒）: ${where}`);
    for (const tr of [m.ball, ...m.fielders.filter(Boolean), ...m.umpires, ...m.runners.map((r) => r.track)]) {
      for (let k = 1; k < tr.length; k++) assert.ok(tr[k][0] >= tr[k - 1][0], `軌跡の時間が戻る: ${where}`);
      for (const row of tr) assert.ok(row.every(Number.isFinite), `軌跡に数でない値: ${where}`);
    }
    // しぐさ・できごと・文字
    for (const a of m.acts) {
      assert.ok(Number.isFinite(a.t) && a.t >= 0 && a.t <= m.duration, `しぐさの時間が場面の外: ${where} ${a.kind}`);
      assert.ok(a.until == null || a.until >= a.t, `しぐさの終わりが始まりより前: ${where} ${a.kind}`);
      assert.ok(a.who >= 1 && a.who <= 9, `しぐさの野手の番号: ${where} ${a.kind}`);
    }
    for (const e of [...m.events, ...m.marks]) assert.ok(Number.isFinite(e.t) && e.t >= 0 && e.t <= m.duration, `できごとの時間が場面の外: ${where} ${e.kind || e.text}`);
    if (!m.guessed) assert.equal(m.scoreTimes.length, scene.runs, `点が入る回数が記録と違う: ${where}`);
    // 「四球」の文字は四球の打席だけ（打球の無いバントが四球の絵になっていた）
    if (scene.code !== '四') assert.ok(!m.marks.some((k) => k.text === '四球'), `四球でない打席に「四球」: ${where}`);
    // 守備の持ち場
    for (const th of m.throws) {
      throwCount++;
      assert.ok(th.t0 >= 0 && th.end > th.t0 && th.end <= m.duration, `送球の時間: ${where}`);
      assert.ok(dist(sample(m.fielders[th.by], th.t0), th.from) < 1.5, `投げる野手がそこに居ない: ${where} ${th.by}`);
      // 逸れた送球（失策）は受けられない
      if (!th.wild) assert.ok(dist(sample(m.fielders[th.who], th.end), th.to) < 1.5, `送球の先に受ける野手が居ない: ${where} ${th.who} 塁${th.base}`);
    }
    for (const e of m.events) {
      if (e.kind !== 'out' || !e.base) continue;
      const near = Math.min(...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => dist(sample(m.fielders[n], e.t), BASES[e.base % 4])));
      assert.ok(near < 1.6, `アウトを取った塁に野手が居ない: ${where} 塁${e.base}`);
    }
    for (const b of m.backups) {
      backupCount++;
      const base = BASES[b.base % 4];
      // 送球の線の先（塁の向こう側）に立つ
      assert.ok((b.to[0] - base[0]) * (base[0] - b.from[0]) + (b.to[1] - base[1]) * (base[1] - b.from[1]) > 0, `逸れに備える野手が塁の手前に居る: ${where} ${b.n}`);
    }
    for (let n = 1; n <= 9; n++) {
      const tr = m.fielders[n];
      for (let k = 1; k < tr.length; k++) {
        const d = dist(tr[k].slice(1), tr[k - 1].slice(1));
        assert.ok(d < 0.3 || d / Math.max(tr[k][0] - tr[k - 1][0], 1e-6) < 11, `野手が速すぎる（瞬間移動）: ${where} ${n}`);
      }
      for (let t = 0; t <= m.duration; t += 0.5) {
        const p = sample(tr, t);
        assert.ok(dist(p, inGround(p, 0.5)) < 0.05, `野手がグラウンドの外: ${where} ${n}`);
      }
    }
    for (let a = 1; a <= 9; a++)
      for (let b = a + 1; b <= 9; b++)
        assert.ok(dist(sample(m.fielders[a], m.settle), sample(m.fielders[b], m.settle)) > 1, `野手が重なる: ${where} ${a}・${b}`);
    if (scene.batted && scene.code !== '本') {
      batted++;
      movers += m.fielders.filter((tr) => tr && dist(sample(tr, m.settle), tr[0].slice(1)) > 0.5).length;
    }
    // カメラ
    const track = cameraTrack(m);
    for (const row of track) {
      assert.ok(row.every(Number.isFinite), `カメラに数でない値: ${where}`);
      const [, x, y, zoom] = row;
      assert.ok(zoom >= 1 - 1e-9 && zoom <= 2.8 + 1e-9, `カメラの倍率: ${where} ${zoom}`);
      const hw = VIEW_W / 2 / zoom;
      const hh = VIEW_H / 2 / zoom;
      assert.ok(x >= hw - 1e-6 && x <= WORLD_W - hw + 1e-6 && y >= hh - 1e-6 && y <= WORLD_H - hh + 1e-6, `カメラが絵の外: ${where}`);
    }
    // カメラの寄り・引きは同じ速さで、1コマで急に変えない（先方 Issue #21）
    for (let k = 1; k < track.length; k++)
      assert.ok(Math.abs(Math.log(track[k][3] / track[k - 1][3])) <= 0.0501, `カメラの倍率が急に変わる: ${where} ${track[k][0].toFixed(2)}`);
    // 球審は打者の反対側に立つ（同じ側だと本塁の後ろから見て打者・捕手・球審が重なる。先方 Issue #21）
    if (m.batter) assert.ok(m.umpires[0][0][1] * batterBoxOf(m)[0] < 0, `球審が打者と同じ側: ${where}`);
    // 投球の場面（打つまで）は守る9人が足から頭まで窓に収まる（先方 Issue #21）
    for (let t = 0; t < CONTACT; t += 0.1) {
      const cam = cameraAt(track, t);
      for (let f = 1; f <= 9; f++) {
        const [fx, fy] = sample(m.fielders[f], t);
        assert.ok(ballInView(cam, [fx, fy, 0]) && ballInView(cam, [fx, fy, figureM(fy)]), `投球の場面で野手 ${f} が窓の外: ${where} ${t.toFixed(1)}`);
      }
      pitchChecks++;
    }
    for (let t = 0; t <= m.duration; t += 0.1) {
      const { ball } = poisAt(m, t);
      if (ball) {
        ballChecks++;
        if (!ballInView(cameraAt(track, t), ball)) ballLost++;
      }
    }
    // リプレイ（要望 #17 の6）: 区間が場面の中・カメラが絵の内・球が窓から出ない
    const reason = replayReasonOf(scene, m);
    if (reason) {
      replays++;
      const [from, to] = replayWindow(m);
      assert.ok(from >= 0 && to > from && to <= m.duration + 1e-9, `リプレイの区間: ${where}`);
      const rt = replayTrack(m);
      for (const [, x, y, zoom] of rt) {
        assert.ok([x, y, zoom].every(Number.isFinite) && zoom >= 1 - 1e-9 && zoom <= 2.8 + 1e-9, `リプレイのカメラ: ${where}`);
        const hw = VIEW_W / 2 / zoom;
        const hh = VIEW_H / 2 / zoom;
        assert.ok(x >= hw - 1e-6 && x <= WORLD_W - hw + 1e-6 && y >= hh - 1e-6 && y <= WORLD_H - hh + 1e-6, `リプレイのカメラが絵の外: ${where}`);
      }
      const homer = m.events.find((e) => e.kind === 'homer');
      for (let t = Math.max(from, 1.3); t <= to; t += 0.1) {
        if (homer && t >= homer.t) break;
        const ball = sample(m.ball, t);
        replayChecks++;
        if (!ballInView(cameraAt(rt, t), ball)) replayLost++;
      }
    }
    // 実況の一言は打席のある場面に必ず出る（走塁だけの行は無し）
    if (scene.batter && !['走', '刺'].includes(scene.code) && (scene.batted || !['凡', '併'].includes(scene.code)))
      assert.ok(callOf(scene), `実況の一言が無い: ${where}`);
    if (clutchOf(scene, basesBeforeOf(list, i))) clutches++;
    // 姿勢
    for (let t = 0; t <= m.duration; t += 0.3) {
      for (const a of actorsAt(m, t, { offenseHome: scene.offense === 'home' })) {
        assert.ok(a.pos.slice(0, 2).every(Number.isFinite), `人の位置が数でない: ${where} ${a.key}`);
        const body = skeleton(a.pose);
        for (const key of ['hip', 'sh', 'head', 'handA', 'handB', 'footA', 'footB'])
          assert.ok(body[key].every(Number.isFinite), `姿勢が数でない: ${where} ${a.key} ${a.pose.kind} ${key}`);
      }
    }
    // 走者どうしが同じ所に重ならない（行き先が違うのに）
    const safe = m.runners.filter((r) => r.target !== 'out' && r.track.length > 2);
    for (let t = 0; t < m.duration; t += 0.25) {
      for (const a of safe)
        for (const b of safe) {
          if (a.start <= b.start) continue;
          if (a.homeAt != null && t >= a.homeAt) continue;
          const [ax, ay] = sample(a.track, t);
          const [bx, by] = sample(b.track, t);
          assert.ok(!(Math.hypot(ax - bx, ay - by) < 0.01 && t > 0.5 && a.target !== b.target), `走者が重なる: ${where}`);
        }
    }
  });
}
// ③ 作った場面の総当たり: 本物の試合にめったに出ない組み合わせ（満塁のバント・三塁手の前の併殺など）でも、
//    落ちずに動きが作れ、送球の先に受ける野手が居る
const SWEEP_OUTS = { 安: [0, 1], 二: [0, 1], 三: [0, 1], 犠: [1], 四: [0], 死: [0], 振: [1], 凡: [1], 併: [2], 失: [0, 1], 本: [0], 走: [0], 刺: [1] };
const SWEEP_DIR = [0, 0, 0, 30, 14, -30, -14, -28, 0, 28];
let swept = 0;
for (const [code, outsList] of Object.entries(SWEEP_OUTS))
  for (let before = 0; before < 8; before++)
    for (let after = 0; after < 8; after++)
      for (const runs of [0, 1])
        for (const rowOuts of outsList)
          for (const outsBefore of [0, 2]) {
            if (outsBefore + rowOuts > 3 || (code === '走' && !runs)) continue;
            const noBall = ['四', '死', '振', '走', '刺'].includes(code);
            const balls = noBall
              ? [null]
              : [null, ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((pos) => (pos <= 6 ? [[30, -8], [22, 50]] : [[58, 4], [84, 30]]).map(([far, la]) => ({ pos, dir: SWEEP_DIR[pos], dist: far, la })))];
            for (const ball of balls) {
              const outs = outsBefore + rowOuts;
              const scene = { code, runs, outsBefore, outs, basesAfter: outs >= 3 ? 0 : after, batted: ball, batter: code === '走' || code === '刺' ? null : { id: 1, name: 'x' }, offense: swept % 2 ? 'home' : 'away', inning: 1 + (swept % 9), half: swept % 2 ? 'b' : 't' };
              const where = `総当たり ${code} 前${before} 後${after} 点${runs} 死${outsBefore}→${outs} ${JSON.stringify(ball)}`;
              const m = motionOf(scene, before);
              if (m.guessed) continue;
              swept++;
              assert.ok(m.duration > 0.5 && m.duration < 30, `長さ: ${where}`);
              for (const tr of [m.ball, ...m.fielders.filter(Boolean), ...m.umpires, ...m.runners.map((r) => r.track)]) {
                for (let k = 1; k < tr.length; k++) assert.ok(tr[k][0] >= tr[k - 1][0], `軌跡の時間が戻る: ${where}`);
                for (const row of tr) assert.ok(row.every(Number.isFinite), `軌跡に数でない値: ${where}`);
              }
              for (const a of m.acts) assert.ok(a.t >= 0 && a.t <= m.duration, `しぐさの時間が場面の外: ${where} ${a.kind}`);
              for (const th of m.throws) {
                assert.ok(dist(sample(m.fielders[th.by], th.t0), th.from) < 1.5, `投げる野手がそこに居ない: ${where} ${th.by}`);
                if (!th.wild) assert.ok(dist(sample(m.fielders[th.who], th.end), th.to) < 1.5, `送球の先に受ける野手が居ない: ${where} ${th.who} 塁${th.base}`);
              }
              for (let n = 1; n <= 9; n++)
                for (let t = 0; t <= m.duration; t += 0.5) {
                  const p = sample(m.fielders[n], t);
                  assert.ok(dist(p, inGround(p, 0.5)) < 0.05, `野手がグラウンドの外: ${where} ${n}`);
                }
            }
          }

// 球は世界の絵の上へ出ることがある（高い飛球）。窓から出るのは全体の 0.5% まで
assert.ok(ballLost / ballChecks <= 0.005, `球が窓から出る（${ballLost} / ${ballChecks}）`);
// 打球が飛んだら、ほとんどの野手がどこかへ動く（持ち場の決まりが抜けたら気づく）
assert.ok(movers / batted >= 7, `打球に動く野手が少ない（1打球あたり ${(movers / batted).toFixed(1)}人）`);
const rate = matched / scenes;
assert.ok(rate >= 0.99, `記録と合う走者の割り当てが少ない（${(rate * 100).toFixed(1)}%）`);
// --- 利き手（2026-12-01 いしだ「打者全員が右打席、投手全員が左投げになっています」）--------------
//     打席の左右は打者の `bats`（両打ちは投手の逆）、投げる手は打席ごとの投手の `throws`。
//     投手は先発から交代の順に、相手にした打者の数（battersFaced）ずつ打席に当てる
{
  const game = {
    away: 'A',
    home: 'H',
    teams: {
      A: [
        { id: 1, name: '右打', batting: {} },
        { id: 2, name: '左打', bats: 'left', batting: {} },
        { id: 3, name: '両打', bats: 'switch', batting: {} },
      ],
      H: [
        { id: 10, name: '右先発', pitching: { inningsPitched: 2, battersFaced: 2 } },
        { id: 11, name: '左救援', throws: 'left', pitching: { inningsPitched: 1, battersFaced: 2 } },
        { id: 12, name: '打者', batting: {} },
      ],
    },
    pitcherChanges: [{ team: 'H', out: '右先発', in: '左救援', inning: 1, isTop: true }],
    plays: { '1t': [[0, '振', 0, 1, 0], [1, '振', 0, 1, 0], [2, '安', 0, 0, 1], [0, '振', 0, 1, 1]], '1b': [[2, '振', 0, 1, 0]] },
  };
  const scenes = liveScenes(game);
  assert.deepEqual(scenes.map((s) => s.pitcherThrows), ['R', 'R', 'L', 'L', 'R'], '打席ごとの投げる手が交代の順と打者の数に合わない');
  // 両打ちは投手の逆（左投手なので右打席）
  assert.deepEqual(scenes.map((s) => s.batterBats), ['R', 'L', 'R', 'R', 'R'], '打席の左右が利き手に合わない');
  // 左打者は一塁側に立ち、打席の姿勢だけ左右を返す。右投手は投げる形を返す（人形は左投げで作ってある）
  const left = motionOf(scenes[1], 0);
  const pose = (m, t, key) => actorsAt(m, t).find((a) => a.key === key);
  const batterOf = (m, t) => actorsAt(m, t).find((a) => a.kit === 'off' && a.pose?.kind === 'bat');
  assert.ok(batterOf(left, 0.2)?.pos[0] > 0 && batterOf(left, 0.2)?.pose.mirror, '左打者が一塁側に立たない・左右を返していない');
  const right = motionOf(scenes[0], 0);
  assert.ok(batterOf(right, 0.2)?.pos[0] < 0 && !batterOf(right, 0.2)?.pose.mirror, '右打者が三塁側に立たない');
  assert.equal(pose(right, 0.2, 'f1')?.pose.mirror, true, '右投手の投げる形を返していない');
  assert.equal(pose(motionOf(scenes[2], 0), 0.2, 'f1')?.pose.mirror, false, '左投手の投げる形を返している');
  // 記録に利き手の無い古い試合は右打者・右投手
  const old = liveScenes({ away: 'A', home: 'H', teams: { A: [{ id: 1, name: 'x' }] }, plays: { '1t': [[0, '振', 0, 1, 0]] } });
  assert.deepEqual([old[0].batterBats, old[0].pitcherThrows], ['R', 'R']);
}

// ④ 投げ方（要望 #20）: 4つの投げ方×左右の投げる手で、姿勢が数になる・球が窓から出ない・手を離れる高さの順・
//    手を離れる瞬間の球と手の先が近い。記録に投げ方が無い古い試合はスリークォーターと同じ動き
{
  const FORMS = ['overhand', 'threeQuarter', 'sidearm', 'submarine'];
  const base = { inning: 1, half: 't', offense: 'away', team: 'A', batter: { id: 1, name: 'x' }, outsBefore: 0, outs: 0, runs: 0, basesAfter: 1, batted: { pos: 8, dir: 4, dist: 70, la: 12 }, code: '安', scoreBefore: { away: 0, home: 0 }, score: { away: 0, home: 0 }, batterBats: 'R' };
  const heights = [];
  for (const form of FORMS)
    for (const throws of ['L', 'R'])
      for (const code of ['安', '振', '四']) {
        const scene = { ...base, code, batted: code === '安' ? base.batted : null, basesAfter: code === '振' ? 0 : 1, outs: code === '振' ? 1 : 0, pitcherThrows: throws, pitcherForm: form };
        const m = motionOf(scene, 0);
        const where = `${form} ${throws} ${code}`;
        assert.equal(m.form, form, `動きに投げ方が載らない: ${where}`);
        const at = m.ball.find((r) => r[0] >= PITCH_RELEASE - 0.02);
        if (code === '安' && throws === 'L') heights.push(at[3]);
        assert.ok(Math.abs(at[3] - PITCH_FORMS[form].z) < 1e-9, `手を離れる高さが表と違う: ${where}`);
        const track = cameraTrack(m);
        for (let t = 0; t <= m.duration; t += 0.05) {
          const { ball } = poisAt(m, t);
          if (ball) assert.ok(ballInView(cameraAt(track, t), ball), `球が窓の外: ${where} ${t.toFixed(2)}`);
          for (const a of actorsAt(m, t, { offenseHome: false })) {
            const body = skeleton(a.pose);
            for (const key of ['hip', 'sh', 'head', 'handA', 'handB', 'footA', 'footB'])
              assert.ok(body[key].every(Number.isFinite), `姿勢が数でない: ${where} ${a.key} ${key}`);
          }
        }
        // 手を離れる瞬間の投げる手の先（人形は左投げの形。右投げは描くときに左右を返す）と球
        const pitcher = actorsAt(m, PITCH_RELEASE - 0.02, { offenseHome: false }).find((a) => a.pose.kind === 'pitch');
        const hand = skeleton(pitcher.pose).handB;
        // 人形の x は投げる手の側が +（右投げは描くときに返す）。球の横は投げる手の側へ `side`
        assert.ok(Math.abs(at[1] - (throws === 'L' ? 1 : -1) * PITCH_FORMS[form].side) < 1e-9, `手を離れる横の位置が表と違う: ${where}`);
        assert.ok(Math.abs(hand[1] * FIGURE_M - at[3]) < 0.25 && Math.abs(hand[0] * FIGURE_M - PITCH_FORMS[form].side) < 0.25, `手の先と球がずれる: ${where} 手${hand.map((v) => (v * FIGURE_M).toFixed(2))} 球${at[3].toFixed(2)}`);
      }
  for (let k = 1; k < heights.length; k++) assert.ok(heights[k - 1] > heights[k], `手を離れる高さの順がオーバー > スリークォーター > サイド > アンダーでない: ${heights}`);
  // 記録に投げ方が無い古い試合はスリークォーター
  const old = motionOf({ ...base, pitcherThrows: 'R' }, 0);
  const tq = motionOf({ ...base, pitcherThrows: 'R', pitcherForm: 'threeQuarter' }, 0);
  assert.deepEqual(old.ball, tq.ball);
  assert.equal(old.form, 'threeQuarter');
  // 記録の短い印から場面へ
  const recorded = liveScenes({ away: 'A', home: 'H', teams: { A: [{ id: 1, name: 'x' }], H: [{ id: 2, name: 'p', form: 'UN', pitching: { inningsPitched: 1, battersFaced: 1 } }] }, plays: { '1t': [[0, '振', 0, 1, 0]] } });
  assert.equal(recorded[0].pitcherForm, 'submarine');
  const unrecorded = liveScenes({ away: 'A', home: 'H', teams: { A: [{ id: 1, name: 'x' }], H: [{ id: 2, name: 'p', pitching: { inningsPitched: 1, battersFaced: 1 } }] }, plays: { '1t': [[0, '振', 0, 1, 0]] } });
  assert.equal(unrecorded[0].pitcherForm, 'threeQuarter');
  console.log(`  投げ方: 手を離れる高さ ${heights.map((h) => h.toFixed(1)).join(' > ')}`);
}

// ⑤ 中継らしく（先方 Issue #28）
{
  const base = { inning: 3, half: 't', offense: 'away', team: 'A', batter: { id: 1, name: 'x' }, outsBefore: 0, outs: 0, runs: 0, basesAfter: 2, code: '二', scoreBefore: { away: 0, home: 0 }, score: { away: 0, home: 0 }, batterBats: 'R', pitcherThrows: 'R' };
  // ライン際の打球は途中でセンター寄りへふくらんで、記録どおりの点に落ちる。ゴロ・センター寄りは曲げない
  let curved = 0;
  for (const dir of [-42, -33, -27, 27, 33, 42])
    for (const [code, la, dist, outs, after] of [['二', 22, 85, 0, 2], ['凡', 34, 80, 1, 0], ['本', 30, 118, 0, 0]]) {
      const scene = { ...base, code, outs, basesAfter: after, runs: code === '本' ? 1 : 0, batted: { pos: dir < 0 ? 7 : 9, dir, dist, la } };
      const m = motionOf(scene, 0);
      const bow = slicedBow(dir, dist, la);
      assert.ok(bow, `ライン際の打球が曲がらない: ${dir} ${code}`);
      // 打った時から落ちる（捕る）時まで: 端は記録の向き、途中はセンター寄り
      const flight = m.ball.filter((r) => r[0] >= CONTACT);
      const mid = flight[Math.floor(flight.length / 4)];
      const angleOf = (r) => (Math.atan2(r[1], r[2]) * 180) / Math.PI;
      assert.ok(Math.abs(angleOf(mid)) < Math.abs(dir) - 0.5, `ライン際の打球が途中でセンター寄りにふくらまない: ${dir} ${code} ${angleOf(mid).toFixed(1)}`);
      const want = code === '本' ? null : fieldAt(dir, code === '凡' ? Math.min(dist, 100) : dist);
      if (want && code === '二') assert.ok(flight.some((r) => Math.hypot(r[1] - want[0], r[2] - want[1]) < 1e-6), `曲がった打球が記録の点に落ちない: ${dir} ${code}`);
      const track = cameraTrack(m);
      for (let t = 0; t <= m.duration; t += 0.05) {
        const { ball } = poisAt(m, t);
        if (ball) assert.ok(ballInView(cameraAt(track, t), ball), `曲がる打球が窓の外: ${dir} ${code} ${t.toFixed(2)}`);
      }
      curved++;
    }
  for (const [dir, la] of [[-30, 5], [10, 30], [-20, 25]]) assert.equal(slicedBow(dir, 80, la), null, `曲げない打球が曲がる: ${dir} ${la}`);
  // 切れるファウル: ファウルのあった打席だけ（球数 − ボール − ストライク − 1 > 0）。いつもファウルゾーンに落ちる・
  // 長さは上限まで・塁審がファウルの合図・姿勢が数・球が窓から出ない。同じ場面はいつも同じ
  assert.equal(foulOf({ ...base, count: { balls: 1, strikes: 2 }, pitches: 4 }), null, 'ファウルの無い打席に切れるファウルが出る');
  assert.equal(foulOf({ ...base, count: { balls: 1, strikes: 2 } }), null, '球数の無い古い打席に切れるファウルが出る');
  let fouls = 0;
  const sides = new Set();
  for (let k = 0; k < 40; k++) {
    const scene = { ...base, inning: 1 + (k % 9), outsBefore: k % 3, batter: { id: k, name: `打者${k}` }, batterBats: k % 2 ? 'L' : 'R', pitcherForm: ['overhand', 'sidearm', 'submarine'][k % 3], count: { balls: k % 4, strikes: 2 }, pitches: (k % 4) + 4 + (k % 3), batted: { pos: 8, dir: 3, dist: 70, la: 15 } };
    const f = foulOf(scene);
    assert.ok(f && Math.abs(f.dir) > 45, `切れるファウルがフェアに落ちる: ${JSON.stringify(f)}`);
    assert.deepEqual(foulOf(scene), f, '同じ場面で切れるファウルが変わる');
    sides.add(Math.sign(f.dir));
    const m = foulMotionOf(scene, k % 8);
    assert.ok(m.duration <= FOUL_LENGTH + 1e-9, `切れるファウルが長い: ${m.duration}`);
    const bounce = m.events.find((e) => e.kind === 'bounce');
    const angle = (Math.atan2(bounce.x, bounce.y) * 180) / Math.PI;
    assert.ok(Math.abs(angle) > 45, `切れるファウルの落ちる所がフェア: ${angle.toFixed(1)}`);
    // 途中はラインの内側（フェア）を飛ぶ＝切れていく
    const flight = m.ball.filter((r) => r[0] > CONTACT && r[0] < bounce.t);
    assert.ok(flight.some((r) => Math.abs((Math.atan2(r[1], r[2]) * 180) / Math.PI) < 45), '切れるファウルが最初からファウルゾーンを飛ぶ');
    const call = m.events.find((e) => e.kind === 'foul');
    assert.ok(call && call.base === (f.dir < 0 ? 3 : 1), 'ファウルの合図をする塁審が線と合わない');
    const track = cameraTrack(m);
    let called = false;
    for (let t = 0; t <= m.duration; t += 0.05) {
      const { ball } = poisAt(m, t);
      if (ball) assert.ok(ballInView(cameraAt(track, t), ball), `切れるファウルの球が窓の外: ${t.toFixed(2)}`);
      for (const a of actorsAt(m, t, { offenseHome: false })) {
        if (a.pose.kind === 'call-foul') called = true;
        const body = skeleton(a.pose);
        for (const key of ['hip', 'sh', 'head', 'handA', 'handB', 'footA', 'footB']) assert.ok(body[key].every(Number.isFinite), `切れるファウルの姿勢が数でない: ${a.key} ${key}`);
      }
    }
    assert.ok(called, '塁審がファウルの合図をしない');
    fouls++;
  }
  assert.equal(sides.size, 2, '切れるファウルが片方の線にしか飛ばない');
  // 投球フォームの段: どの投げ方・左右でも、どの時も姿勢が数。足を高く上げ（膝を胸まで）、大きく踏み出し、投げ終わりに軸足が前へ
  for (const form of ['overhand', 'threeQuarter', 'sidearm', 'submarine']) {
    let lift = 0;
    let stride = 0;
    let through = 0;
    for (let t = 0; t <= PITCH_RELEASE + 0.5; t += 0.01) {
      const body = skeleton({ kind: 'pitch', t, face: [0, 1], form });
      for (const key of ['hip', 'sh', 'head', 'handA', 'handB', 'footA', 'footB']) assert.ok(body[key].every(Number.isFinite), `投球の姿勢が数でない: ${form} ${t.toFixed(2)} ${key}`);
      lift = Math.max(lift, body.footA[1]);
      stride = Math.min(stride, body.footA[0]);
      through = Math.min(through, body.footB[0]);
    }
    assert.ok(lift >= 0.3, `足が高く上がらない: ${form} ${lift.toFixed(2)}`);
    assert.ok(stride <= -0.2, `踏み出しが小さい: ${form} ${stride.toFixed(2)}`);
    assert.ok(through <= -0.1, `投げ終わりに軸足が前に出ない: ${form} ${through.toFixed(2)}`);
  }
  console.log(`  中継らしく: 曲がる打球 ${curved}・切れるファウル ${fouls}（両方の線）・投球フォームの段 4`);
}

// ③ 状況の数字（得点圏打率・この投手との対戦）と、今季N号・試合終了のまとめ（要望 #17 の3段目）
{
  // 作った2試合: 1試合目に x が p から 安打・三振（2死二塁で）、2試合目の前は 2打数1安打・得点圏 1打数0安打
  const box = (bats) => ({
    A: [{ id: 1, key: 'A:1', name: 'x', battingOrder: 1, seasonHomeruns: bats }],
    H: [{ id: 2, key: 'H:2', name: 'p', pitching: { inningsPitched: 3, battersFaced: 9 } }],
  });
  const g1 = { gameId: 1, date: { year: 2026, month: 4, day: 1 }, away: 'A', home: 'H', teams: box(0), plays: { '1t': [[0, '安', 0, 0, 2], [0, '振', 0, 1, 2]] } };
  const g2 = { gameId: 2, date: { year: 2026, month: 4, day: 2 }, away: 'A', home: 'H', teams: box(2), plays: { '1t': [[0, '本', 1, 0, 0], [0, '安', 0, 0, 1], [0, '本', 2, 0, 0]] } };
  const base = situationalBefore({ 1: g1, 2: g2 }, g2);
  assert.deepEqual(base.vs['A:1|H:2'], [1, 2, 2]);
  assert.deepEqual(base.risp['A:1'], [0, 1, 1]);
  const s2 = liveScenes(g2);
  // この試合の打席も足す（3打席目は 3打数2安打。前が一塁なので得点圏ではない）
  assert.deepEqual(situationalAt(base, s2, 2), { risp: null, vs: [3, 4, 4] });
  assert.equal(vsText('p', situationalAt(base, s2, 2).vs), '対 p 4打数3安打');
  assert.equal(rispText([7, 20, 22]), '得点圏 .350（20打数7安打）');
  assert.equal(vsText('p', [0, 0, 0]), '対 p 今季初対戦');
  // 後の試合は数えない
  assert.equal(situationalBefore({ 1: g1, 2: g2 }, g1).vs['A:1|H:2'], undefined);
  // 今季N号: 記録はその試合の後の本数（2本目が2号、1本目が1号）
  assert.deepEqual([homerNumberOf(s2, 0), homerNumberOf(s2, 1), homerNumberOf(s2, 2)], [1, null, 2]);
  const sum = finalSummaryOf({ ...g2, decisions: { winningPitcher: { name: 'w' } } }, s2);
  assert.equal(sum.winner, 'A');
  assert.deepEqual(sum.rows.map((r) => r.label), ['勝', '本塁打']);
  assert.equal(sum.rows[1].text, 'x 1号（A）、x 2号（A）');

  // 本物の試合: 最後の日の試合の後まで数えた得点圏の打席を、記録の得点圏（`splits.batting.risp`）と照らす。
  // ⚠ 打席の途中の盗塁・暴投で得点圏に進んだ打席は塁の記録に残らないので、少なく数えることはある（多くは数えない）
  const map = Object.fromEntries(games.map((g) => [g.gameId, g]));
  const day = (g) => g.date.month * 100 + g.date.day;
  const lastDay = Math.max(...games.map(day));
  const players = sampleLeague.records.seasons[sampleLeague.season.year].players;
  let same = 0;
  let checked = 0;
  for (const g of games.filter((x) => day(x) === lastDay)) {
    const after = situationalBefore(map, { ...g, gameId: 1e9, date: { ...g.date, day: g.date.day + 1 } });
    for (const [key, v] of Object.entries(after.risp)) {
      const r = players[key]?.splits?.batting?.risp || {};
      checked++;
      assert.ok(v[2] <= (r.pa || 0) && v[0] <= (r.hits || 0), `得点圏の打席を多く数えた ${key} ${v} / ${r.pa}`);
      if (v[0] === (r.hits || 0) && v[1] === (r.atBats || 0) && v[2] === (r.pa || 0)) same++;
    }
  }
  assert.ok(checked > 50 && same / checked >= 0.8, `得点圏の数が記録と合わない ${same} / ${checked}`);
  console.log(`  状況の数字: 得点圏が記録と同じ ${same} / ${checked}人`);
}

// リプレイは見どころだけ（多すぎると試合が進まない）、球を見失わない。勝負所の帯は1試合に数回まで
assert.ok(replays > 0 && replays / games.length <= 6, `リプレイの数 ${replays} / ${games.length}試合`);
assert.ok(replayLost / Math.max(1, replayChecks) < 0.03, `リプレイで球が窓の外 ${replayLost} / ${replayChecks}`);
assert.ok(clutches > 0 && clutches / games.length <= 8, `勝負所の数 ${clutches} / ${games.length}試合`);
// ⑥ 投手の枠（Issue #28）: 代わった直後の場面が盗塁死（打者の居ない場面）でも、次の打者で枠を出す。球数の節目でも出す
{
  const sc = (code, id, pitches = 4) => ({ code, offense: 'a', pitcher: { id }, batter: code === '刺' ? null : { id: 'b' }, pitches });
  const bp = (faced, outs, pitches, change) => ({ before: { pitcher: { faced, outs, pitches } }, change });
  const scenes = [sc('安', 'p1'), sc('刺', 'p2'), sc('飛', 'p2'), sc('飛', 'p2')];
  const board = [bp(0, 0, 0), bp(0, 0, 0, { kind: 'pitcher' }), bp(0, 1, 0), bp(1, 2, PITCH_MILESTONE - 2)];
  assert.equal(pitcherCardDue(scenes, board, 0), true, '試合の頭の投手の枠が出ない');
  assert.equal(pitcherCardDue(scenes, board, 1), false, '打者の居ない場面に投手の枠が出る');
  assert.equal(pitcherCardDue(scenes, board, 2), true, '盗塁死の後に代わった投手の枠が出ない');
  assert.equal(pitcherCardDue(scenes, board, 3), false, '節目を越えていないのに投手の枠が出る');
  board[3].before.pitcher.pitches = PITCH_MILESTONE + 1;
  assert.equal(pitcherCardDue(scenes, board, 3), true, '球数の節目で投手の枠が出ない');
}

// ⑦ 本塁打の演出（Issue #28 の4段目）: 出迎えの3人が本塁のそばで打者を迎える（窓の中）・紙吹雪は本塁打だけで数を絞る・
//    大きな文字の下に今季何号と飛距離
let greeted = 0;
{
  const base = { inning: 5, half: 'b', offense: 'home', team: 'H', batter: { id: 1, name: 'x' }, outsBefore: 1, outs: 1, basesAfter: 0, scoreBefore: { away: 0, home: 0 }, score: { away: 0, home: 1 }, batterBats: 'R', pitcherThrows: 'R' };
  for (const offense of ['home', 'away'])
    for (const [dir, dist, before, runs] of [[-38, 112, 0, 1], [0, 135, 3, 3], [30, 121, 7, 4]]) {
      const scene = { ...base, offense, code: '本', runs, batted: { pos: 8, dir, dist, la: 30 } };
      const m = motionOf(scene, before);
      const homer = m.events.find((e) => e.kind === 'homer');
      const batter = m.runners.find((r) => r.start === 0);
      assert.ok(homer && batter?.homeAt != null, `本塁打の動きに入る時・本塁を踏む時が無い: ${dir}`);
      const info = { offenseHome: offense === 'home' };
      assert.equal(greetersAt(m, homer.t + 0.4, info).length, 0, '入る前から出迎えが出ている');
      const at = greetersAt(m, batter.homeAt, info);
      assert.equal(at.length, GREETERS, `本塁を踏む時に出迎えが ${at.length} 人`);
      const cam = cameraAt(cameraTrack(m), batter.homeAt);
      for (const g of at) {
        assert.equal(g.pose.kind, 'cheer', `本塁を踏む時に出迎えが手を上げていない: ${g.pose.kind}`);
        assert.ok(Math.hypot(g.pos[0], g.pos[1]) < 6, `出迎えが本塁から遠い: ${g.pos}`);
        assert.ok(ballInView(cam, [g.pos[0], g.pos[1], 0]), `出迎えが窓の外: ${offense} ${dir} ${g.pos}`);
        const body = skeleton(g.pose);
        for (const key of ['hip', 'sh', 'head', 'handA', 'handB']) assert.ok(body[key].every(Number.isFinite), `出迎えの姿勢が数でない ${key}`);
      }
      assert.ok(actorsAt(m, batter.homeAt, info).filter((a) => a.key.startsWith('g')).length === GREETERS, 'actorsAt に出迎えが入っていない');
      greeted++;
      // 号数と飛距離
      const note = withHomerCaption(m, scene, 12).marks.find((x) => x.tone === 'homer').note;
      assert.equal(note, `今季12号　飛距離${dist}m`, `本塁打の下の行: ${note}`);
      assert.equal(withHomerCaption(m, scene, null).marks.find((x) => x.tone === 'homer').note, `飛距離${dist}m`, '号数の無い試合に号が出る');
      const stage = makeStage({ scene, before, home: { c1: '#123456', c2: '#abcdef' }, away: { c1: '#654321', c2: '#fedcba' }, names: { home: 'H', away: 'A' }, homerNo: 3 });
      assert.equal(stage.confetti.length, CONFETTI, '本塁打の紙吹雪の数');
      assert.ok(stage.confetti.every((c) => c.t >= homer.t && c.x >= 0 && c.x <= VIEW_W), '紙吹雪が入る前に出る・窓の外から出る');
    }
  const single = { ...base, code: '安', runs: 0, basesAfter: 1, batted: { pos: 8, dir: 0, dist: 70, la: 10 } };
  const plain = motionOf(single, 0);
  assert.equal(greetersAt(plain, plain.duration, { offenseHome: true }).length, 0, '本塁打でないのに出迎えが出る');
  assert.equal(makeStage({ scene: single, before: 0, home: { c1: '#123456', c2: '#abcdef' }, away: { c1: '#654321', c2: '#fedcba' }, names: {} }).confetti.length, 0, '本塁打でないのに紙吹雪');
}

// ⑧ サヨナラの演出（Issue #28 の4段目）: 決勝点の時に印が付く・ベンチから全員が出てベンチ前に集まる（窓の中）・
//    野手はうなだれる・「サヨナラ！」の大きな文字・決まった後も見せる。サヨナラでない場面には何も足さない
let walkOffs = 0;
const looks = { home: { c1: '#123456', c2: '#abcdef' }, away: { c1: '#654321', c2: '#fedcba' }, names: { home: 'H', away: 'A' } };
const checkWalkOff = (scene, before, where) => {
  const m = withWalkOff(motionOf(scene, before), scene);
  const w = m.walkOff;
  assert.ok(w && Number.isFinite(w.t) && w.side === (scene.offense === 'home' ? 1 : -1), `サヨナラの印が無い: ${where}`);
  assert.ok(m.scoreTimes.includes(w.t), `決勝点の時が点の入る時と合わない: ${where}`);
  assert.ok(m.duration >= w.t + WALK_OFF_HOLD - 1e-9, `決まった後を見せる長さが足りない: ${where}`);
  const mark = m.marks.find((x) => x.tone === 'walkoff');
  assert.ok(mark?.text === 'サヨナラ！' && mark.t > w.t, `「サヨナラ！」の文字が無い: ${where}`);
  assert.ok(!m.marks.some((x) => x.tone === 'run'), `サヨナラにタイムリーの帯も出る: ${where}`);
  const homer = m.events.find((e) => e.kind === 'homer');
  if (homer) {
    assert.ok(w.t > homer.t + 2.6, `サヨナラの本塁打で、球が入る所を映し終える前に決まる: ${where}`);
    assert.equal(w.t, m.runners.find((r) => r.start === 0)?.homeAt, `サヨナラの本塁打の決勝点が打者の生還でない: ${where}`);
  }
  assert.equal(mobAt(m, w.t - 1.5).length, 0, `決まる前から集まっている: ${where}`);
  assert.equal(greetersAt(m, m.duration, { offenseHome: true }).length, 0, `サヨナラで本塁打の出迎えも出る: ${where}`);
  const track = cameraTrack(m);
  const center = mobCenter(w.side);
  for (const t of [w.t + 1.6, m.duration]) {
    const mob = mobAt(m, t);
    assert.equal(mob.length, MOB, `集まる人が ${mob.length} 人: ${where}`);
    const cam = cameraAt(track, t);
    for (const g of mob) {
      assert.equal(g.pose.kind, 'cheer', `集まった人が手を上げていない（${g.pose.kind}）: ${where}`);
      assert.ok(Math.hypot(g.pos[0] - center[0], g.pos[1] - center[1]) < 2.2, `輪から離れている ${g.pos}: ${where}`);
      assert.ok(ballInView(cam, [g.pos[0], g.pos[1], 0]) && ballInView(cam, [g.pos[0], g.pos[1], figureM(g.pos[1])]), `集まる人が窓の外 ${g.pos}: ${where}`);
      const body = skeleton(g.pose);
      for (const key of ['hip', 'sh', 'head', 'handA', 'handB']) assert.ok(body[key].every(Number.isFinite), `集まる人の姿勢が数でない ${key}`);
    }
    const actors = actorsAt(m, t, { offenseHome: scene.offense === 'home' });
    assert.equal(actors.filter((a) => a.key.startsWith('w')).length, MOB, 'actorsAt に集まる人が入っていない');
  }
  // 止まった野手はうなだれる
  const end = actorsAt(m, m.duration, { offenseHome: scene.offense === 'home' }).filter((a) => a.role !== 'runner' && a.role !== 'coach' && a.kit !== 'ump' && a.kit !== 'off');
  assert.ok(end.some((a) => a.pose.kind === 'slump'), `決まった後に野手がうなだれない: ${where}`);
  const stage = makeStage({ scene, before, ...looks });
  assert.equal(stage.confetti.length, CONFETTI, `サヨナラの紙吹雪: ${where}`);
  assert.ok(stage.length >= stage.lead + w.t + WALK_OFF_HOLD - 1e-9, `流す長さにサヨナラの後が入っていない: ${where}`);
  walkOffs++;
};
{
  const base = { inning: 9, half: 'b', offense: 'home', team: 'H', batter: { id: 1, name: 'x' }, outsBefore: 1, outs: 1, batterBats: 'R', pitcherThrows: 'R' };
  const cases = [
    ['単打で三塁から', { code: '安', runs: 1, basesAfter: 1, scoreBefore: { away: 2, home: 2 }, score: { away: 2, home: 3 }, batted: { pos: 8, dir: 4, dist: 66, la: 12 } }, 4],
    ['二塁打で2点（1点差から）', { code: '二', runs: 2, basesAfter: 2, scoreBefore: { away: 3, home: 2 }, score: { away: 3, home: 4 }, batted: { pos: 7, dir: -30, dist: 88, la: 18 } }, 3],
    ['押し出し', { code: '四', runs: 1, basesAfter: 7, scoreBefore: { away: 1, home: 1 }, score: { away: 1, home: 2 }, batted: null }, 7],
    ['2ランの本塁打（1点差から）', { code: '本', runs: 2, basesAfter: 0, scoreBefore: { away: 3, home: 2 }, score: { away: 3, home: 4 }, batted: { pos: 8, dir: 10, dist: 128, la: 30 } }, 1],
    ['延長12回のスクイズ', { code: '犠', inning: 12, runs: 1, outs: 2, basesAfter: 0, scoreBefore: { away: 5, home: 5 }, score: { away: 5, home: 6 }, batted: null }, 4],
    ['同点で三塁走者ありの2ラン', { code: '本', runs: 2, basesAfter: 0, scoreBefore: { away: 2, home: 2 }, score: { away: 2, home: 4 }, batted: { pos: 8, dir: 0, dist: 128, la: 30 } }, 4],
    ['同点の満塁本塁打', { code: '本', runs: 4, basesAfter: 0, scoreBefore: { away: 2, home: 2 }, score: { away: 2, home: 6 }, batted: { pos: 8, dir: 0, dist: 128, la: 30 } }, 7],
    ['同点で二塁打2点', { code: '二', runs: 2, basesAfter: 2, scoreBefore: { away: 2, home: 2 }, score: { away: 2, home: 4 }, batted: { pos: 7, dir: -30, dist: 88, la: 18 } }, 6],
  ];
  for (const [name, row, before] of cases) checkWalkOff({ ...base, ...row }, before, name);
  // サヨナラでない場面（表・8回・同点に追いついただけ）は何も足さない
  const single = { ...base, code: '安', runs: 1, basesAfter: 1, batted: { pos: 8, dir: 4, dist: 66, la: 12 } };
  for (const [name, row] of [
    ['9回表', { half: 't', offense: 'away', scoreBefore: { away: 2, home: 2 }, score: { away: 3, home: 2 } }],
    ['8回裏', { inning: 8, scoreBefore: { away: 2, home: 2 }, score: { away: 2, home: 3 } }],
    ['同点止まり', { scoreBefore: { away: 3, home: 2 }, score: { away: 3, home: 3 } }],
  ]) {
    const scene = { ...single, ...row };
    const m = motionOf(scene, 4);
    assert.equal(withWalkOff(m, scene), m, `サヨナラでないのに印が付く: ${name}`);
    assert.equal(mobAt(m, m.duration).length, 0, `サヨナラでないのに集まる: ${name}`);
  }
  // 本物の試合のサヨナラも同じに
  for (const game of games) {
    const list = liveScenes(game);
    list.forEach((scene, i) => {
      if (scene.half !== 'b' || scene.inning < 9 || !scene.runs) return;
      const m = withWalkOff(motionOf(scene, basesBeforeOf(list, i)), scene);
      if (m.walkOff) checkWalkOff(scene, basesBeforeOf(list, i), `${game.date} ${game.away}-${game.home} ${scene.inning}${scene.half} ${scene.code}`);
    });
  }
}

// ⑨ 好守の演出（Issue #28 の4段目）: 全力で追って捕った外野フライは、飛びついて捕る形・芝のしぶき・「ファインプレー」の文字。
//    捕る時・場所は変えない。すぐ投げる野手は飛びつかない（文字だけ）。好守でない場面には何も足さない
let fines = 0;
let dives = 0;
for (const game of games) {
  const list = liveScenes(game);
  list.forEach((scene, i) => {
    const before = basesBeforeOf(list, i);
    const m = motionOf(scene, before);
    const where = `${game.date} ${game.away}-${game.home} ${scene.inning}${scene.half} ${scene.code}`;
    const f = withFinePlay(m, scene);
    if (!finePlay(scene, m)) {
      assert.equal(f, m, `好守でない場面に好守の飾りが付く: ${where}`);
      return;
    }
    fines++;
    const { fielder, t } = m.main;
    assert.ok(f.finePlay?.fielder === fielder && f.finePlay.t === t, `好守の印が無い: ${where}`);
    const mark = f.marks.find((x) => x.tone === 'fine');
    assert.ok(mark?.text === 'ファインプレー' && mark.t > t, `「ファインプレー」の文字が無い・捕る前に出る: ${where}`);
    assert.equal(f.duration, m.duration, `好守で動きの長さが変わる: ${where}`);
    assert.deepEqual(f.main, m.main, `好守で捕る時・場所が変わる: ${where}`);
    assert.ok(mark.t + 0.3 < f.duration, `「ファインプレー」が終わり際で見えない: ${where}`);
    if (!f.finePlay.dive) {
      assert.ok(f.acts.some((a) => a.who === fielder && a.kind === 'throw' && a.t < t + 1.3), `投げないのに飛びつかない: ${where}`);
      return;
    }
    dives++;
    const pose = actorsAt(f, t, { offenseHome: scene.offense === 'home' }).find((a) => a.key === `f${fielder}`)?.pose;
    assert.equal(pose?.kind, 'dive', `捕る時に飛びついていない（${pose?.kind}）: ${where}`);
    const body = skeleton(pose);
    for (const key of ['hip', 'sh', 'head', 'handA', 'handB']) assert.ok(body[key].every(Number.isFinite), `飛びつく姿勢が数でない ${key}`);
    assert.ok(sample(f.ball, t)[2] <= 0.5, `飛びついて捕る球が高い: ${where}`);
    assert.ok(holderAt(f, t - 0.05) !== fielder, `飛びつく野手が捕る前から球を持っている（球が消える）: ${where}`);
    // 倒れている間は動かない・最後に起き上がる（チェンジで地面を滑ってベンチへ向かっていた）
    const hold = f.finePlay.hold;
    assert.ok(hold >= 0.75 && hold <= 1.2 + 1e-9, `倒れている長さ ${hold}: ${where}`);
    for (let s = t; s <= t + hold; s += 0.05) {
      const a = actorsAt(f, s, { offenseHome: scene.offense === 'home' }).find((x) => x.key === `f${fielder}`);
      assert.equal(a.pose.kind, 'dive', `倒れている間に姿勢が変わる（${a.pose.kind}）: ${where}`);
      assert.ok(Math.hypot(a.pos[0] - m.main.at[0], a.pos[1] - m.main.at[1]) < 0.2, `倒れたまま動く ${s.toFixed(2)}: ${where}`);
    }
    const risen = actorsAt(f, t + hold, { offenseHome: scene.offense === 'home' }).find((x) => x.key === `f${fielder}`).pose;
    assert.ok(risen.up > 0.95, `起き上がらないまま立つ: ${where}`);
    assert.equal(holderAt(f, t + hold + 0.05), fielder, `起き上がった後に球が野手の手に無い（地面に残る）: ${where}`);
    const divot = f.events.find((e) => e.kind === 'divot');
    assert.ok(divot && divot.t > t && Math.hypot(divot.x - m.main.at[0], divot.y - m.main.at[1]) < 2, `芝のしぶきが無い・捕った所から遠い: ${where}`);
    assert.ok(ballInView(cameraAt(cameraTrack(f), t), [m.main.at[0], m.main.at[1], 0]), `飛びつく所が窓の外: ${where}`);
  });
}
assert.ok(fines >= 5 && dives >= 3, `好守の場面が少なすぎる（${fines}・飛びつき ${dives}）`);

// ⑩ きわどい判定（Issue #28 の4段目「走塁」）: 本塁と盗塁を刺す送球で、滑りこみと球がほぼ同時なら一瞬止める。
//    止めるのは流す時計だけで、動きの時間は変えない。止める時は結果（「アウト」・点）が出る前。止めている間も塁と走者は窓の中
let closeCalls = 0;
let closeOuts = 0;
for (const game of games) {
  const list = liveScenes(game);
  list.forEach((scene, i) => {
    const before = basesBeforeOf(list, i);
    const m = motionOf(scene, before);
    const where = `${game.date} ${game.away}-${game.home} ${scene.inning}${scene.half} ${scene.code}`;
    const call = closeCallOf(m, scene);
    const stage = makeStage({ scene, before, ...looks });
    if (!call) {
      assert.equal(stage.freeze, null, `きわどくないのに止める: ${where}`);
      assert.ok(Math.abs(stage.length - (stage.lead + stage.motion.duration)) < 1e-9, `止めないのに流す長さが変わる: ${where}`);
      return;
    }
    closeCalls++;
    if (call.out) closeOuts++;
    assert.ok(call.base === 4 || scene.code === '刺', `本塁でも盗塁でもない所で止める（${call.base}）: ${where}`);
    const th = m.throws.find((x) => x.base === call.base && Math.hypot(x.to[0] - call.x, x.to[1] - call.y) < 1e-9);
    assert.ok(th, `止める塁に送球が無い: ${where}`);
    assert.ok(call.t > CONTACT && call.t < m.duration, `止める時が動きの外 ${call.t}: ${where}`);
    // 結果が出る前に止める
    const after = (x) => x > call.t;
    assert.ok(after(th.end) || !call.out, `止める前に球が着く（タッチが始まる）: ${where}`);
    if (call.out) {
      assert.ok(m.marks.filter((x) => x.tone === 'out' && x.t >= th.end - 1e-9).every((x) => after(x.t)), `止める前に「アウト」が出る: ${where}`);
      assert.ok(m.events.filter((e) => e.kind === 'out' && e.t >= th.end - 1e-9).every((e) => after(e.t)), `止める前に審判がアウトのしぐさを始める: ${where}`);
    } else {
      const runner = m.runners.find((r) => r.slide && Math.abs(r.slide[1] - th.end) <= CLOSE_GAP + 1e-9 && r.outAt == null);
      assert.ok(runner && after(runner.slide[1]), `止める前に走者が着く（審判がセーフのしぐさを始める）: ${where}`);
      assert.ok(m.scoreTimes.filter((x) => Math.abs(x - call.t) < CLOSE_GAP + 0.1).every(after), `止める前に点が入る: ${where}`);
    }
    // 流す時計: 止めている間は同じ時、前後はつながる・長さは止める分だけ伸びる
    const f = stage.freeze;
    assert.ok(f && Math.abs(f.at - (stage.lead + call.t)) < 1e-9 && f.hold === FREEZE_HOLD, `止める印が合わない: ${where}`);
    assert.ok(Math.abs(stage.length - (stage.lead + stage.motion.duration + FREEZE_HOLD)) < 1e-9, `流す長さに止める分が入っていない: ${where}`);
    assert.equal(playClock(stage, f.at - 0.01).frozen, null);
    assert.equal(playClock(stage, f.at + FREEZE_HOLD / 2).t, f.at);
    assert.ok(Math.abs(playClock(stage, f.at + FREEZE_HOLD + 0.2).t - (f.at + 0.2)) < 1e-9, `止めた後の時がずれる: ${where}`);
    assert.equal(playClock(stage, f.at + FREEZE_HOLD / 2, true).frozen, null, `リプレイでも止める: ${where}`);
    const track = cameraTrack(stage.motion);
    for (const k of [0, 0.3, 0.6, 0.9, 1]) {
      const cam = freezeCamera(cameraAt(track, call.t), f.call, k);
      assert.ok(ballInView(cam, [call.x, call.y, 0]) && ballInView(cam, [call.x, call.y, 2]), `止めて寄ると塁が窓の外: ${where}`);
      assert.ok(ballInView(cam, sample(stage.motion.ball, call.t)), `止めて寄ると球が窓の外: ${where}`);
    }
    assert.deepEqual(freezeCamera(cameraAt(track, call.t), f.call, 1), cameraAt(track, call.t), `止め終わりにカメラが戻っていない: ${where}`);
  });
}
assert.ok(closeCalls >= 10 && closeOuts >= 3 && closeCalls - closeOuts >= 3, `きわどい判定が少なすぎる（${closeCalls}・アウト ${closeOuts}）`);
assert.ok(closeCalls <= games.length * 4, `きわどい判定で止める回数が多すぎる（${closeCalls} / ${games.length}試合）`);

// ⑪ 球場の空気（Issue #28 の4段目）: 影は人も打球も同じ向き（本塁の方）へ。高い打球ほど影が遠く、地面の球は真下
assert.ok(SHADOW[1] < 0 && Math.hypot(...SHADOW) < 0.6, `影の向きが本塁の方でない・長すぎる ${SHADOW}`);
assert.deepEqual(shadowAt(10, 50, 0), [10, 50], '地面の球の影が真下でない');
assert.deepEqual(shadowAt(10, 50, -1), [10, 50], '地面より下の影がずれる');
{
  const low = shadowAt(0, 80, 5);
  const high = shadowAt(0, 80, 30);
  assert.ok(Math.hypot(high[0], high[1] - 80) > Math.hypot(low[0], low[1] - 80), '高い打球の影が近い');
  // 外野の高い飛球の影も球場の中（本塁の後ろへ抜けない）
  let shadowOut = 0;
  for (const game of games.slice(0, 6)) {
    const list = liveScenes(game);
    list.forEach((scene, i) => {
      const m = motionOf(scene, basesBeforeOf(list, i));
      for (const b of m.ball) if (shadowAt(b[1], b[2], b[3])[1] < -20) shadowOut++;
    });
  }
  assert.equal(shadowOut, 0, `打球の影が本塁の後ろへ抜ける ${shadowOut}`);
}
// ⑫ 中継の小物（Issue #28 の4段目）: 回の変わり目のまとめは半回の頭だけ・前の半回の投手。他球場は同じ日のほかの試合だけ
let breaks = 0;
let perfects = 0;
let tickers = 0;
for (const game of games) {
  const list = liveScenes(game);
  const board = liveBoard(list);
  list.forEach((scene, i) => {
    const brk = inningBreakOf(list, board, i);
    const head = i > 0 && (list[i - 1].inning !== scene.inning || list[i - 1].half !== scene.half);
    if (!head) return assert.equal(brk, null, `半回の途中で回の変わり目のまとめが出る: ${game.date?.month}/${game.date?.day} ${i}`);
    if (!brk) return;
    breaks++;
    const prev = list[i - 1];
    assert.equal(brk.head, `${prev.inning}回${prev.half === 'b' ? '裏' : '表'}を終えて`);
    assert.equal(brk.pitcher, prev.pitcher, '前の半回を投げ終えた投手でない');
    assert.equal(brk.defense, prev.offense === 'home' ? 'away' : 'home');
    assert.ok(brk.today && brk.today.outs >= 1, `投げ終えた投手のアウトが無い ${JSON.stringify(brk.today)}`);
    assert.match(brk.half, /^この回 (三者凡退|(被安打\d+ )?(\d+失点|無失点))$/);
    if (brk.half === 'この回 三者凡退') {
      perfects++;
      const half = list.filter((x) => x.inning === prev.inning && x.half === prev.half);
      assert.ok(half.length === 3 && half.every((x) => (x.outs || 0) - (x.outsBefore || 0) === 1), `出塁があったのに三者凡退: ${half.map((x) => x.code).join(',')}`);
    }
  });
  const others = otherGamesOf(games, game);
  if (!others) continue;
  tickers++;
  assert.ok(others.length <= OTHER_GAMES_MAX);
  for (const o of others) {
    assert.notEqual(String(o.gameId), String(game.gameId), '他球場に見ている試合が入る');
    const g = games.find((x) => String(x.gameId) === String(o.gameId));
    assert.deepEqual([g.date.year, g.date.month, g.date.day], [game.date.year, game.date.month, game.date.day], '他球場に別の日の試合が入る');
  }
  assert.deepEqual(otherScoresAt(others, { inning: 1 }), [], '1回から他球場の点が出る');
  const at3 = otherScoresAt(others, { inning: 3 });
  const o = others[0];
  assert.equal(at3[0].awayRuns, (o.lineScore.away[0] || 0) + (o.lineScore.away[1] || 0));
  assert.equal(at3[0].label, '2回終了');
  assert.equal(otherScoresAt(others, { inning: 30 })[0].label, '終了');
  // 今季の結果の並びの形（回ごとの得点が `result.lineScore`）も読む
  const asResults = games.map((g) => ({ gameId: g.gameId, date: g.date, home: g.home, away: g.away, result: { lineScore: g.lineScore } }));
  assert.equal(otherGamesOf(asResults, game)?.length, others.length, '今季の結果の並びから他球場を読めない');
  // 同じ試合が2回入っても1つだけ
  assert.equal(otherGamesOf([...games, ...games], game).length, others.length, '他球場に同じ試合が2回入る');
}
assert.ok(breaks > games.length * 10 && perfects > 0, `回の変わり目のまとめが少なすぎる（${breaks}・三者凡退 ${perfects}）`);
assert.ok(tickers > 0, '他球場の試合のある日が無い');

// ⑬ 采配（先方 Issue #30 の C）: 継投の場面は投手交代の打席だけ・頭に流す・代わった投手がマウンドへ着く・
//    姿勢が数になる・人が窓の中。采配の場面は「見どころだけ」に入り、自球団の試合では自球団の交代だけ
let reliefs = 0;
let tacticScenes = 0;
let surePinch = 0;
let guessedPinch = 0;
let bothChanges = 0;
let tacticOnly = 0;
for (const game of games) {
  const list = liveScenes(game);
  const board = liveBoard(list);
  list.forEach((scene, i) => {
    const change = board[i]?.change;
    const before = basesBeforeOf(list, i);
    const m = reliefMotionOf(scene, before, change);
    const stage = makeStage({ scene, before, home: { c1: '#123456', c2: '#ffffff' }, away: { c1: '#654321', c2: '#ffffff' }, change });
    if (change?.kind !== 'pitcher') {
      assert.equal(m, null, '投手交代でない打席に継投の場面');
      assert.equal(stage.relief, null);
      return;
    }
    reliefs++;
    assert.ok(m && stage.relief && stage.relief.length === RELIEF_LENGTH, '投手交代の打席に継投の場面が無い');
    assert.ok(Math.abs(stage.lead - (RELIEF_LENGTH + (stage.foul ? stage.foul.motion.duration : 0))) < 1e-9, '頭に流す長さが合わない');
    assert.ok(Math.abs(stage.length - (stage.lead + stage.motion.duration + (stage.freeze ? stage.freeze.hold : 0))) < 1e-9);
    const mound = FIELDER_HOME[1];
    const start = sample(m.fielders[1], 0);
    const end = sample(m.fielders[1], RELIEF_LENGTH);
    assert.ok(Math.hypot(start[0] - mound[0], start[1] - mound[1]) > 15, '代わった投手が初めからマウンドに居る');
    assert.ok(Math.hypot(end[0] - mound[0], end[1] - mound[1]) < 0.5, '代わった投手がマウンドに着かない');
    // 出てくるのは守る側のベンチの方（本拠地が守るなら一塁側）
    assert.equal(Math.sign(start[0]), scene.offense === 'home' ? -1 : 1);
    assert.match(m.marks[0].sub, new RegExp(`${change.to.name}$`));
    const cam0 = cameraAt(stage.relief.camera, 0);
    for (let t = 0; t <= RELIEF_LENGTH + 1e-9; t += 0.25) {
      const cam = cameraAt(stage.relief.camera, t);
      assert.deepEqual(cam, cam0, '継投の場面でカメラが動く');
      for (const a of actorsAt(m, t, { offenseHome: scene.offense === 'home' })) {
        assert.ok(a.pos.every(Number.isFinite), `継投の場面の人の場所が数でない: ${a.key}`);
        assert.ok(a.pose && typeof a.pose.kind === 'string' && !['pitch', 'bat', 'ready', 'ready-of', 'lead'].includes(a.pose.kind), `継投の場面で構えている: ${a.key} ${a.pose?.kind}`);
        if (a.key === 'f1' || a.key === 'f2') assert.ok(ballInView(cam, [a.pos[0], a.pos[1], 0]) && ballInView(cam, [a.pos[0], a.pos[1], figureM(a.pos[1])]), `継投の場面で ${a.key} が窓の外 ${t}`);
      }
      const [bx, by, bz] = sample(m.ball, t);
      assert.ok(ballInView(cam, [bx, by, bz]), '継投の場面で球が窓の外');
    }
  });
  // 采配の場面: 代打は攻める側・継投は守る側の球団。見どころだけに入る
  const own = game.home;
  const mineOnly = tacticIndexes(game, list, board, own);
  const all = tacticIndexes(game, list, board, null);
  for (const i of mineOnly) assert.ok(board[i].changes.some((c) => changeTeamOf(game, list[i], c) === own), '自球団の試合でほかの球団の采配が入る');
  assert.ok(mineOnly.length <= all.length);
  assert.equal(all.length, board.filter((b) => b.changes.some(sureChange)).length, 'ほかの試合で采配の場面が欠ける');
  for (const i of all) {
    const offense = list[i].offense === 'home' ? game.home : game.away;
    for (const c of board[i].changes) assert.equal(changeTeamOf(game, list[i], c) === offense, c.kind === 'pinch', `采配の球団の向き: ${c.kind}`);
  }
  // 監査26: 投手交代と代打が同じ打席に重なったら両方持つ（`changes`）。`change` は前と同じ1つ目（投手交代が先）
  board.forEach((b, i) => {
    assert.equal(b.change, b.changes[0] || null);
    assert.ok(b.changes.length <= 2 && new Set(b.changes.map((c) => c.kind)).size === b.changes.length);
    if (b.changes.length < 2) return;
    bothChanges += 1;
    assert.deepEqual(b.changes.map((c) => c.kind), ['pitcher', 'pinch']);
    // 守る側の継投と攻める側の代打: どちらの球団の試合として見ても「見どころだけ」に入り、印はそれぞれ自分の交代にだけ
    for (const team of [game.home, game.away]) {
      assert.ok(tacticIndexes(game, list, board, team).includes(i), '重なった打席が自球団の采配の場面に入らない');
      assert.equal(b.changes.filter((c) => ownChange(game, list[i], c, team)).length, 1, '重なった打席の「あなたの采配」が1つでない');
    }
  });
  tacticScenes += all.length;
  assert.ok(highlightIndexes(list).every((i) => i < list.length));
  // 監査26: 采配の場面を「見どころだけ」に足すのは「動きで見る」だけ（打席速報は交代のテロップが出ない）
  assert.deepEqual(highlightScenes(game, list, board, { ownTeam: own }), highlightIndexes(list), '打席速報の見どころに采配の場面が入る');
  assert.deepEqual(highlightScenes(game, list, board, { ownTeam: own, motion: true }), [...new Set([...highlightIndexes(list), ...mineOnly])].sort((a, b) => a - b));
  if (mineOnly.some((i) => !highlightIndexes(list).includes(i))) tacticOnly += 1;
  // 監査26: 代打の印は試合の記録の代打（`ph`）だけ。守備固め・代走で入った人の最初の打席に付けない
  assert.ok(Number.isInteger(game.ph), '試合の記録に代打の人数（ph）が無い');
  const flagged = Object.values(game.teams).flat().filter((p) => p.ph !== undefined);
  assert.ok(flagged.every((p) => p.ph === 1), '代打でない人に ph を書いている');
  assert.equal(flagged.length, game.ph);
  board.forEach((b, i) => {
    const pinch = b.changes.find((c) => c.kind === 'pinch');
    if (!pinch) return;
    assert.equal(pinch.sure, true);
    assert.equal(list[i].batter.pinch, true, '代打の記録の無い人に代打の印');
    surePinch += 1;
  });
  // 代打の記録の無い古い試合: 打順の巡りからの見立て（「代打」とは出す）。「あなたの采配」も付けず、見どころにも足さない
  const old = { ...game, ph: undefined, teams: Object.fromEntries(Object.entries(game.teams).map(([t, ps]) => [t, ps.map(({ ph: _ph, ...rest }) => rest)])) };
  const oldList = liveScenes(old);
  const oldBoard = liveBoard(oldList);
  const oldTactics = new Set(tacticIndexes(old, oldList, oldBoard, null));
  oldBoard.forEach((b, i) => {
    assert.equal(b.change?.kind === 'pitcher', board[i].change?.kind === 'pitcher', '代打の記録の有無で投手交代の見つけ方が変わる');
    const pinch = b.changes.find((c) => c.kind === 'pinch');
    if (!pinch) return;
    guessedPinch += 1;
    assert.equal(pinch.sure, false);
    assert.equal(oldTactics.has(i), b.change.kind === 'pitcher', '見立ての代打が見どころに入る');
    for (const team of [old.home, old.away]) assert.equal(ownChange(old, oldList[i], pinch, team), false, '見立ての代打に「あなたの采配」');
  });
  for (const i of all) for (const team of [game.home, game.away]) for (const c of board[i].changes)
    assert.equal(ownChange(game, list[i], c, team), changeTeamOf(game, list[i], c) === team);
}
// 代打の印の数は、選手の今季の記録の「代打の打席」（編成会議の「今季の采配の成績」が数える本物の代打）と同じ
{
  const season = sampleLeague.records.seasons[sampleLeague.season.year];
  const real = Object.values(season.players).reduce((n, p) => n + (p.splits?.batting?.pinch?.pa || 0), 0);
  assert.ok(real > 0, '見本の試合に代打が無い');
  assert.equal(surePinch, real, `代打の印 ${surePinch} が記録の代打の打席 ${real} と違う`);
  assert.ok(bothChanges > 0, '投手交代と代打の重なった打席が見本に無い');
  assert.ok(tacticOnly > 0, '采配だけで見どころに入る場面が見本に無い');
  assert.ok(guessedPinch > surePinch, '見立ての代打が本物より多くない（検査の前提が変わった）');
}
assert.ok(reliefs > games.length, `継投の場面が少なすぎる（${reliefs}）`);
assert.ok(tacticScenes > reliefs && surePinch > 0, '代打の場面が無い');

console.log(
  `online-motion-check PASS（継投の場面 ${reliefs}・采配の場面 ${tacticScenes}・回の変わり目 ${breaks}（三者凡退 ${perfects}）・他球場の帯 ${tickers}試合・きわどい判定 ${closeCalls}場面（アウト ${closeOuts}）・好守 ${fines}場面・飛びつき ${dives}・サヨナラ ${walkOffs}場面・本塁打の出迎え ${greeted}場面・投球の場面で9人が窓の中 ${pitchChecks}コマ・リプレイ ${replays}（球が窓の外 ${replayLost} / ${replayChecks}）・勝負所 ${clutches}・${games.length}試合・${scenes}場面・走者の割り当て ${(rate * 100).toFixed(2)}%・球が窓の外 ${ballLost} / ${ballChecks}・送球 ${throwCount}・逸れへの備え ${backupCount}・1打球に動く野手 ${(movers / batted).toFixed(1)}人・総当たり ${swept}場面）`,
);
