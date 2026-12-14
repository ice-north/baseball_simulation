// ============================================================
// 「動きで見る」・打席速報の情報欄（いつも出しておくカウント・投手・打者・走者）。
// 先方 Issue #15「カウントや投手の成績、打者の成績を常に表示」「ランナーの名前も表示」。
//
// ⚠ 中身は `liveScenes`（`playByPlay.js`）の場面の並びだけから作る（記録は足さない。
//    カウントだけは記録の10個目を `playByPlay.js` が読む）。
// ⚠ **画面だけのものではない**。投手交代の見つけ方（`change.kind === 'pitcher'`）は、サーバーが試合を記録する
//    ときの「継投の後の失点」（`box.relief`。`src/online/tacticSeason.js` の `reliefOf` ← `server/recordedStats.mjs`）と、
//    試合の分かれ目（`src/online/turningPoints.js`）も読む。投手交代の見つけ方を変えると、保存する数が変わる
// ⚠ 投手・打者の成績は「この試合の、その打席まで」を場面から数える。失点は投げている間に入った点
//    （引き継いだ走者の点も含む。自責点ではない）。
// ⚠ 走者の名前は、場面ごとの走者の割り当て（`runnerMovesOf`。「動きで見る」の絵と同じ）でたどる。
//    割り当てが合わない場面の後は、塁に残った人だけ名前を引き継ぎ、新しく塁に来た人は名前なし（null）。
// ⚠ 画面は Web だけ（アプリの打席速報には無い）。
// ============================================================
import { basesBeforeOf, runnerMovesOf } from './playMotion.js';
import { highlightIndexes } from './playByPlay.js';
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

// `pitches` はこの試合の球数（打席ごとの球数の記録が無い行が1つでもあれば null）
const emptyPitcher = () => ({ outs: 0, faced: 0, hits: 0, strikeouts: 0, walks: 0, runs: 0, ks: [], pitches: 0 });
const emptyBatter = () => ({ pa: 0, atBats: 0, hits: 0, homers: 0, rbi: 0 });

/** 走者（`{ id, name }`）を塁に並べた形 `[null, 一塁, 二塁, 三塁]`。塁の和 `mask` に合わない人は落とす */
const fitBases = (occ, mask) => [null, ...[1, 2, 3].map((b) => (mask & (1 << (b - 1)) ? occ[b] ?? null : null))];

/**
 * 場面ごとの情報欄の中身。
 * @returns `[{ change, changes, before, after }]`（`before` は打席の前、`after` はその場面の後）。
 *   `changes` はその場面の頭の交代の全部（投手交代・代打の順。無ければ空）。`change` はその1つ目（無ければ null）で、
 *   投手交代と代打が同じ打席に重なったら投手交代（⚠ `reliefOf`・継投の場面は `change` を読む。
 *   監査26 より前は `change` だけで、重なった打席の代打が落ちていた。試合の分かれ目の文 `turningPoints.js` は `changes` を読む）。
 *   `change` はその場面の頭の交代（`{ kind: 'pitcher', from, to }` 投手交代・`{ kind: 'pinch', to, sure }` 代打）か null。
 *   代打の `sure` は、試合の記録の代打の印（`batter.pinch`。2026-12-13 から）で分かった本物の代打か。印の無い古い試合は
 *   打順の巡りからの見立て（守備固め・代走で入った人の最初の打席も入る）で `sure: false`。
 *   `before`・`after` はどちらも
 *   `{ pitcher: { outs, faced, hits, strikeouts, walks, runs, ks: ['swinging' | 'looking'] } | null, batter: { pa, atBats, hits, homers, rbi } | null,
 *      runners: [null, 一塁, 二塁, 三塁] }`（走者は `{ id, name }` か、居ない・分からないとき null）
 */
export function liveBoard(scenes) {
  const pitchers = new Map();
  const batters = new Map();
  let occ = [null, null, null, null];
  // 守る側ごとの、前の場面の投手（交代のテロップ）。攻める側ごとの打順の巡り（代打のテロップ）
  const lastPitcher = {};
  const lineup = { home: { turn: 0, slots: [], seen: new Set() }, away: { turn: 0, slots: [], seen: new Set() } };
  return scenes.map((scene, i) => {
    const defense = scene.offense === 'home' ? 'away' : 'home';
    // 投手交代: 同じ守る側の前の場面と投手が違う（試合の頭の先発は交代にしない）
    const pk0 = pitcherKey(scene);
    const changes = [];
    if (pk0 && lastPitcher[defense] && lastPitcher[defense].key !== pk0)
      changes.push({ kind: 'pitcher', from: lastPitcher[defense].pitcher, to: scene.pitcher });
    if (pk0) lastPitcher[defense] = { key: pk0, pitcher: scene.pitcher };
    // 代打: 試合の記録に代打の印があれば（`batter.pinch` が true・false）、印の付いた人の最初の打席だけ。
    // ⚠ 以前はどの試合も打順の巡りから見立てていて、守備固め・残った代走・投手と一緒に代わった野手の最初の打席も
    //    「代打」と出ていた（監査26。見本の18試合で見立て 66 に対し本物の代打は 45）。
    // 印の無い古い試合（null）だけ、打順の巡りで、その打順に前と違う選手が初めて立ったら代打と見立てる（`sure: false`）。
    // ⚠ 打席が終わらなかった打者（盗塁死で3アウトなど）は次の回の頭にもう一度立つので、前の打順と同じ人なら巡りを戻す
    if (hasBatterOf(scene) && scene.batter) {
      const L = lineup[scene.offense];
      const id = batterKey(scene);
      const prev = L.slots[(L.turn + 8) % 9];
      if (L.turn > 0 && prev === id) L.turn -= 1;
      const slot = L.turn % 9;
      const known = scene.batter.pinch != null;
      // ⚠ 見立てでは、代わった投手が打席に立つのは代打にしない（守備位置が投手の人は除く）
      const guessed = !!L.slots[slot] && L.slots[slot] !== id && scene.batter.position !== 'pitcher';
      if (!L.seen.has(id) && (known ? scene.batter.pinch === true : guessed))
        changes.push({ kind: 'pinch', to: scene.batter, sure: known });
      L.slots[slot] = id;
      L.seen.add(id);
      L.turn += 1;
    }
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
      if (hasBatterOf(scene)) p1.pitches = p1.pitches == null || scene.pitches == null ? null : p1.pitches + scene.pitches;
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
      change: changes[0] || null,
      changes,
      before: { pitcher: p0, batter: b0, runners: runnersBefore },
      after: { pitcher: p1, batter: b1, runners: occ },
    };
  });
}

/** 投球回（アウトの数 → 「5回1/3」） */
export const inningsText = (outs) => `${Math.floor(outs / 3)}${['', '⅓', '⅔'][outs % 3]}回`;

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

const HIT_SET = HIT_CODES;
/**
 * その場面までのラインスコア（チェンジのたびにはさむ表）。
 * @returns `{ innings, away: [点…], home: [点…], hits: { away, home }, errors: { away, home }, runs: { away, home } }`
 *   （その回まで。裏がまだの回は home の欄が null、試合の最後まで見て裏の無い回は 'X'）。失策は記号「失」の行を守る側に数える
 */
export function lineScoreUpTo(scenes, upto) {
  const away = [];
  const home = [];
  const hits = { away: 0, home: 0 };
  const errors = { away: 0, home: 0 };
  const runs = { away: 0, home: 0 };
  let innings = 0;
  for (let i = 0; i <= upto && i < scenes.length; i++) {
    const s = scenes[i];
    innings = Math.max(innings, s.inning);
    const list = s.offense === 'home' ? home : away;
    while (list.length < s.inning) list.push(0);
    while (away.length < s.inning) away.push(0);
    list[s.inning - 1] += s.runs || 0;
    runs[s.offense] += s.runs || 0;
    if (HIT_SET.has(s.code)) hits[s.offense] += 1;
    if (s.code === '失') errors[s.offense === 'home' ? 'away' : 'home'] += 1;
  }
  // 試合の最後まで見て裏の無い回は 'X'（9回裏が要らなかった試合）
  const over = scenes.length > 0 && upto >= scenes.length - 1;
  const homeRow = Array.from({ length: innings }, (_, k) => (k < home.length ? home[k] : over ? 'X' : null));
  return { innings, away, home: homeRow, hits, errors, runs };
}

/** 打球のデータ（本塁打・長打だけ。「飛距離 128m　打球角度 28°」）。打球の記録が無ければ '' */
export function battedText(scene) {
  if (!scene?.batted || !['本', '二', '三'].includes(scene.code)) return '';
  return `飛距離 ${Math.round(scene.batted.dist)}m　打球角度 ${Math.round(scene.batted.la)}°`;
}

// ---- 「動きで見る」の半透明の枠（テレビ中継風。先方 Issue #28） ----
/** 投手の枠を出す球数の節目 */
export const PITCH_MILESTONE = 25;
/**
 * その場面の頭で投手の枠を出すか: 投手が代わった・登板して最初の打者・球数が節目（25球ごと）を越えた。
 * 打者の居ない場面（盗塁など）は出さない
 */
export function pitcherCardDue(scenes, board, i) {
  const s = scenes[i];
  if (!s?.pitcher || !hasBatterOf(s) || !board[i]) return false;
  if (board[i].change?.kind === 'pitcher') return true;
  const p = board[i].before.pitcher;
  if (!p || (!p.faced && !p.outs)) return true;
  const key = pitcherKey(s);
  for (let j = i - 1; j >= 0; j--) {
    if (pitcherKey(scenes[j]) !== key || !hasBatterOf(scenes[j])) continue;
    const a = board[j].before.pitcher?.pitches;
    const b = p.pitches;
    return Number.isFinite(a) && Number.isFinite(b) && Math.floor(b / PITCH_MILESTONE) > Math.floor(a / PITCH_MILESTONE);
  }
  // この投手が打者に投げるのは初めて（代わった直後の場面が盗塁死などで、打者の居ない場面に交代の印が付いた）
  return true;
}
/** 投手の今日の成績（「5回⅓ 87球 被安打6 奪三振4 2失点」）。登板したばかりなら「この打者から登板」 */
export function pitcherTodayText(p) {
  if (!p) return '';
  if (!p.faced && !p.outs) return 'この打者から登板';
  return [inningsText(p.outs), p.pitches ? `${p.pitches}球` : '', `被安打${p.hits}`, `奪三振${p.strikeouts}`, `${p.runs}失点`].filter(Boolean).join(' ');
}
/**
 * 打球が枠の側へ飛ぶか（枠を先に消す）。打者の枠は左下・投手の枠は右下なので、左（三塁側）へ飛ぶ打球は打者の枠、
 * 右（一塁側）へ飛ぶ打球は投手の枠を、打った時に消す
 */
export function cardInTheWay(scene, side) {
  const dir = scene?.batted?.dir;
  if (!Number.isFinite(dir)) return false;
  return side === 'left' ? dir < -12 : dir > 12;
}

// ---- 回の変わり目の投手のまとめ（「動きで見る」の中継の小物。先方 Issue #28 の4段目） ----
const halfName = (half) => (half === 'b' ? '裏' : '表');
/**
 * 半回の頭の場面で、前の半回を投げ終えた投手のまとめ。半回の頭でなければ null。
 * `{ pitcher, defense: 'home' | 'away', head: '3回表を終えて', today: 今日の成績（`board` の after）, half: 'この回 三者凡退' }`。
 * 「この回」はその投手が投げた分だけ（回の途中で代わった投手は、代わってからの分）
 */
export function inningBreakOf(scenes, board, i) {
  const s = scenes[i];
  const prev = scenes[i - 1];
  if (!s || !prev || (s.inning === prev.inning && s.half === prev.half)) return null;
  const today = board[i - 1]?.after?.pitcher;
  const key = pitcherKey(prev);
  if (!key || !today) return null;
  let runs = 0;
  let hits = 0;
  let faced = 0;
  let all = true;
  // 三者凡退は、3人に投げて3つの場面がどれも1つずつアウト（出塁してから盗塁死・併殺は入らない）
  let clean = true;
  for (let j = i - 1; j >= 0 && scenes[j].inning === prev.inning && scenes[j].half === prev.half; j--) {
    if (pitcherKey(scenes[j]) !== key) {
      all = false;
      continue;
    }
    runs += scenes[j].runs || 0;
    if (!hasBatterOf(scenes[j]) || (scenes[j].outs || 0) - (scenes[j].outsBefore || 0) !== 1) clean = false;
    if (!hasBatterOf(scenes[j])) continue;
    faced += 1;
    if (HIT_CODES.has(scenes[j].code)) hits += 1;
  }
  const half = all && clean && faced === 3 && runs === 0 ? 'この回 三者凡退' : `この回 ${hits ? `被安打${hits} ` : ''}${runs ? `${runs}失点` : '無失点'}`;
  return {
    pitcher: prev.pitcher,
    defense: prev.offense === 'home' ? 'away' : 'home',
    head: `${prev.inning}回${halfName(prev.half)}を終えて`,
    today,
    half,
  };
}

/**
 * 交代をした球団（先方 Issue #30 の C）。代打は攻める側・投手交代は守る側。交代の無い場面は null
 */
export function changeTeamOf(game, scene, change) {
  if (!change || !scene) return null;
  const offense = scene.offense === 'home' ? game?.home : game?.away;
  const defense = scene.offense === 'home' ? game?.away : game?.home;
  return change.kind === 'pinch' ? offense : change.kind === 'pitcher' ? defense : null;
}

/** 采配として数えてよい交代か。見立ての代打（`sure: false`。代打の印の無い古い試合）は数えない（監査26） */
export const sureChange = (change) => !!change && (change.kind !== 'pinch' || change.sure === true);

/** その交代が `ownTeam` の采配か（「あなたの采配」の印）。見立ての代打には付けない */
export const ownChange = (game, scene, change, ownTeam) =>
  !!ownTeam && sureChange(change) && changeTeamOf(game, scene, change) === ownTeam;

/**
 * 「見どころだけ」に足す采配の場面（代打・継投のあった打席）の番号。自球団の試合なら自球団の采配だけ、
 * ほかの試合なら両方の采配（先方 Issue #30 の C）。見立ての代打（古い試合）は足さない。
 * 投手交代と代打が重なった打席は、どちらかが当てはまれば足す（`changes`）
 */
export function tacticIndexes(game, scenes, board, ownTeam = null) {
  const mine = ownTeam && (game?.home === ownTeam || game?.away === ownTeam);
  return scenes.flatMap((s, i) => {
    const teams = (board[i]?.changes || []).filter(sureChange).map((change) => changeTeamOf(game, s, change));
    return teams.some((team) => team && (!mine || team === ownTeam)) ? [i] : [];
  });
}

/**
 * 「見どころだけ」の場面の番号（点の入った打席・長打など `highlightIndexes` に、采配の場面を足す）。
 * ⚠ 采配の場面を足すのは「動きで見る」（`motion`）だけ。打席速報（動かない図）は結果だけを出していて交代の
 *    テロップ・枠が出ないので、足すと、ただの凡打がわけも分からず見どころに並ぶ（監査26）
 */
export function highlightScenes(game, scenes, board, { ownTeam = null, motion = false } = {}) {
  const tactics = motion ? tacticIndexes(game, scenes, board, ownTeam) : [];
  return [...new Set([...highlightIndexes(scenes), ...tactics])].sort((a, b) => a - b);
}
