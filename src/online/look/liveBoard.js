// ============================================================
// 「動きで見る」・打席速報の情報欄（いつも出しておくカウント・投手・打者・走者）。
// 先方 Issue #15「カウントや投手の成績、打者の成績を常に表示」「ランナーの名前も表示」。
//
// ⚠ **表示専用**。中身は `liveScenes`（`playByPlay.js`）の場面の並びだけから作る（記録は足さない。
//    カウントだけは記録の10個目を `playByPlay.js` が読む）。
// ⚠ 投手・打者の成績は「この試合の、その打席まで」を場面から数える。失点は投げている間に入った点
//    （引き継いだ走者の点も含む。自責点ではない）。
// ⚠ 走者の名前は、場面ごとの走者の割り当て（`runnerMovesOf`。「動きで見る」の絵と同じ）でたどる。
//    割り当てが合わない場面の後は、塁に残った人だけ名前を引き継ぎ、新しく塁に来た人は名前なし（null）。
// ⚠ Web だけ（アプリの打席速報には無い）。
// ============================================================
import { basesBeforeOf, runnerMovesOf } from './playMotion.js';
import { eraValue, formatRate } from '../../utils/pitchingRates.js';
import { POS_FULL } from '../api.js';

const HIT_CODES = new Set(['安', '二', '三', '本']);
const NOT_AT_BAT = new Set(['四', '死', '犠']);
/** 打者の打点にならない記号（失策・併殺の間の点） */
const NO_RBI = new Set(['失', '併']);

const hasBatterOf = (scene) => scene.code !== '走' && scene.code !== '刺';
const sacFly = (scene) => scene.code === '凡' && scene.runs > 0 && !!scene.batted && scene.batted.la >= 25;

const pitcherKey = (scene) => (scene.pitcher ? `${scene.offense}:${scene.pitcher.id ?? scene.pitcher.name}` : null);
const batterKey = (scene) => (scene.batter ? `${scene.offense}:${scene.batter.id ?? scene.batter.name}` : null);

const emptyPitcher = () => ({ outs: 0, faced: 0, hits: 0, strikeouts: 0, walks: 0, runs: 0, ks: [] });
const emptyBatter = () => ({ pa: 0, atBats: 0, hits: 0, homers: 0, rbi: 0 });

/** 走者（`{ id, name }`）を塁に並べた形 `[null, 一塁, 二塁, 三塁]`。塁の和 `mask` に合わない人は落とす */
const fitBases = (occ, mask) => [null, ...[1, 2, 3].map((b) => (mask & (1 << (b - 1)) ? occ[b] ?? null : null))];

/**
 * 場面ごとの情報欄の中身。
 * @returns `[{ before, after }]`（`before` は打席の前、`after` はその場面の後）。どちらも
 *   `{ pitcher: { outs, faced, hits, strikeouts, walks, runs, ks: ['swinging' | 'looking'] } | null, batter: { pa, atBats, hits, homers, rbi } | null,
 *      runners: [null, 一塁, 二塁, 三塁] }`（走者は `{ id, name }` か、居ない・分からないとき null）
 */
export function liveBoard(scenes) {
  const pitchers = new Map();
  const batters = new Map();
  let occ = [null, null, null, null];
  return scenes.map((scene, i) => {
    const before = basesBeforeOf(scenes, i);
    // 半回の頭は走者なし。前の場面と塁が合わなければ、合う人だけ残す
    occ = before === 0 ? [null, null, null, null] : fitBases(occ, before);
    const pk = pitcherKey(scene);
    const bk = hasBatterOf(scene) ? batterKey(scene) : null;
    const p0 = pk ? { ...(pitchers.get(pk) || emptyPitcher()) } : null;
    if (p0) p0.ks = [...p0.ks];
    const b0 = bk ? { ...(batters.get(bk) || emptyBatter()) } : null;
    const runnersBefore = occ;

    // 走者を動かす
    const batter = scene.batter ? { id: scene.batter.id, name: scene.batter.name } : null;
    const after = scene.outs >= 3 ? 0 : scene.basesAfter;
    let next;
    if (after === 0) next = [null, null, null, null];
    else {
      const { assigned } = runnerMovesOf(scene, before);
      if (assigned) {
        next = [null, null, null, null];
        for (const { start, target } of assigned) {
          if (typeof target === 'number' && target >= 1 && target <= 3) next[target] = start === 0 ? batter : occ[start];
        }
      } else {
        // 割り当てが合わない: 同じ塁に残った人だけ引き継ぐ（記録の無い行は前のまま）
        next = after == null ? occ : fitBases(occ, after);
      }
    }
    occ = next;

    // 投手の成績
    let p1 = null;
    if (pk) {
      p1 = { ...p0 };
      p1.outs += Math.max(0, (scene.outs || 0) - (scene.outsBefore || 0));
      p1.runs += scene.runs || 0;
      if (hasBatterOf(scene)) {
        p1.faced += 1;
        if (HIT_CODES.has(scene.code)) p1.hits += 1;
        if (scene.code === '振') {
          p1.strikeouts += 1;
          // K ボード: 空振りは K、見逃しは逆 K（振ったかの記録が無い古い試合は K）
          p1.ks = [...p1.ks, scene.swung === false ? 'looking' : 'swinging'];
        }
        if (scene.code === '四' || scene.code === '死') p1.walks += 1;
      }
      pitchers.set(pk, p1);
    }
    // 打者の成績
    let b1 = null;
    if (bk) {
      b1 = { ...b0 };
      b1.pa += 1;
      if (!NOT_AT_BAT.has(scene.code) && !sacFly(scene)) b1.atBats += 1;
      if (HIT_CODES.has(scene.code)) b1.hits += 1;
      if (scene.code === '本') b1.homers += 1;
      if (!NO_RBI.has(scene.code)) b1.rbi += scene.runs || 0;
      batters.set(bk, b1);
    }
    return {
      before: { pitcher: p0, batter: b0, runners: runnersBefore },
      after: { pitcher: p1, batter: b1, runners: occ },
    };
  });
}

/** 投球回（アウトの数 → 「5回1/3」） */
export const inningsText = (outs) => `${Math.floor(outs / 3)}${['', '⅓', '⅔'][outs % 3]}回`;

/** 投手のこの試合の成績の1行 */
export function pitcherLine(p) {
  if (!p) return '';
  if (!p.faced && !p.outs) return 'この打者から登板';
  return `${inningsText(p.outs)}　被安打${p.hits}　奪三振${p.strikeouts}　四死球${p.walks}　失点${p.runs}`;
}

/** 打者のこの試合の成績の1行（打席の前なら「第3打席」を付ける） */
export function batterLine(b, upcoming) {
  if (!b) return '';
  const nth = upcoming ? `第${b.pa + 1}打席` : '';
  if (!b.pa) return nth;
  const extra = [b.homers ? `${b.homers}本塁打` : '', b.rbi ? `${b.rbi}打点` : ''].filter(Boolean).join(' ');
  return [nth, `${b.atBats}打数${b.hits}安打`, extra].filter(Boolean).join('　');
}

/** 試合前の今季の防御率（`[自責点, アウト]`）→「防2.85」。記録が無い・投げていなければ '' */
export function seasonEraText(season) {
  if (!Array.isArray(season)) return '';
  const era = eraValue(season[0], season[1]);
  return era == null ? '' : `防${formatRate(era)}`;
}

/** 試合前の今季の打撃（`[安打, 打数, 本塁打, 打点]`）→「.287 12本 45点」。記録が無ければ '' */
export function seasonBatText(season) {
  if (!Array.isArray(season)) return '';
  const [hits, atBats, homers, rbi] = season;
  const avg = atBats > 0 ? (hits / atBats).toFixed(3).replace(/^0/, '') : '-';
  return `${avg} ${homers}本 ${rbi}点`;
}

/** 打順と守備位置（「3番・中堅」）。打順が無い（途中で退いた）ときは守備位置だけ */
export function orderText(batter) {
  if (!batter) return '';
  const pos = POS_FULL[batter.position] || (batter.position === 'DH' ? '指名打者' : '');
  return [batter.order > 0 ? `${batter.order}番` : '', pos].filter(Boolean).join('・');
}
