// 高校3年生の進路（NPBドラフト・大学のランク別の枠・社会人／独立／引退への振り分け）。入口は `src/season/universityPool.js`。
import { UNIVERSITY_TEAMS } from '../../university/universityTeamsData.js';
import { buildToolNorms, toolProfile } from '../../game/scoutTools.js';
import { highSchoolPool } from '../../state/schoolPools.js';
import { evaluatePlayerPotential } from './highSchoolPlayers.js';

// ============================================================
// ランク別進路振り分け（NPBドラフト後に実行）
// S→A→B→C→D の順に良い選手から各ランクの大学・社会人・独立に配分
// ============================================================

// 各ランクの受け入れ割合（高校生全体に対する比率）
// 大学は各ランクのチーム数×1チームあたり受け入れ数で算出
const UNI_PER_TEAM = { S: 15, A: 13, B: 11, C: 9, D: 7 };

const RANK_CORP_RATIO = { S: 0.10, A: 0.08, B: 0.06, C: 0.04, D: 0.03 };

const RANK_IND_RATIO  = { S: 0.05, A: 0.04, B: 0.04, C: 0.03, D: 0.03 };

export function getUniversitySlotsByRank() {
  const teamCounts = {};
  UNIVERSITY_TEAMS.forEach(t => { teamCounts[t.rank] = (teamCounts[t.rank] || 0) + 1; });
  const slots = {};
  for (const rank of ['S', 'A', 'B', 'C', 'D']) {
    slots[rank] = (teamCounts[rank] || 0) * (UNI_PER_TEAM[rank] || 7);
  }
  return slots;
}

/**
 * NPBドラフトで高校生プールから有力選手を除去
 * 高校生は18歳なので年齢ボーナス+25ptがつく
 * @returns {{ drafted: Array, remaining: Array }}
 */
export function processHighSchoolNPBDraft() {
  const NPB_TEAMS = [
    '読売ジャイアンツ', '阪神タイガース', '横浜DeNAベイスターズ',
    '広島東洋カープ', '中日ドラゴンズ', 'ヤクルトスワローズ',
    'オリックス・バファローズ', 'ソフトバンクホークス', '西武ライオンズ',
    '楽天ゴールデンイーグルス', '千葉ロッテマリーンズ', '日本ハムファイターズ'
  ];

  // 高校生用の閾値（社会人/大学よりやや低い → 将来性重視）
  const HS_PITCHER_THRESHOLD = 200;
  const HS_FIELDER_THRESHOLD = 230;
  const DRAFT_ROUND_LABELS = ['育成指名', 'ドラフト6位', 'ドラフト5位', 'ドラフト4位', 'ドラフト3位', 'ドラフト2位', 'ドラフト1位'];

  const drafted = [];
  const remaining = [];

  highSchoolPool.players.forEach(player => {
    const score = evaluatePlayerPotential(player);
    const isPitcher = player.position === 'pitcher';
    const threshold = isPitcher ? HS_PITCHER_THRESHOLD : HS_FIELDER_THRESHOLD;

    // 成長力が高い選手は追加評価
    const gpBonus = Math.max(0, (player.growthPotential - 1.0) * 40);
    const totalScore = score + gpBonus;

    if (totalScore >= threshold) {
      const npbTeam = NPB_TEAMS[Math.floor(Math.random() * NPB_TEAMS.length)];
      const overThreshold = totalScore - threshold;
      const roundIndex = Math.min(Math.floor(overThreshold / 10), DRAFT_ROUND_LABELS.length - 1);
      drafted.push({
        player,
        npbTeam,
        draftRound: DRAFT_ROUND_LABELS[Math.max(0, roundIndex)],
        position: player.position,
        age: player.age,
        name: player.name,
        playerId: player.id,
        score: totalScore,
        source: 'highschool'
      });
    } else {
      remaining.push(player);
    }
  });

  highSchoolPool.players = remaining;
  return { drafted, remaining };
}

/**
 * ランク別に進路を振り分け（NPBドラフト後に実行）
 * @param {number} enrollYear - 大学入学年度
 * @returns {{ university: Object, corporate: Array, independent: Array, retired: Array }}
 *   university: { S: [...], A: [...], ... } ランク別に分類
 */

// ============================================================
// ⚠ 進路の振り分けは「群ごとに順位を付けてから」帯を切る
//
// `evaluatePlayerPotential` は**投手の評価点が野手より低く出る既知の偏り**を持つ
// （`npbDraft` の節）。1本の順位表を作って上から帯で切ると、その偏りが
// **そのまま進路の構成比になる**。実測で高校生プールは投手50.6%なのに
// **大学プールは19.2%**しか無く、高校の投手の半分が「引退」へ落ちていた。
//
// 群（投手/野手）ごとに順位を付け、母集団の比率どおりに交互へ並べ直す。
// **群の中の順位は完全に保たれる**ので「良い選手ほど良い進路」は変わらず、
// **どの帯を切っても投手の割合が母集団と同じ**になる。
//
// ⚠ 倍率や加点でスケールを揃えようとしないこと——ドラフト評価で2度失敗している。
// ⚠ トライアウトは別経路で既に是正済み（`TRYOUT_OVERDRAW` + `balanceByPosition`）。
//    そちらへこの関数を持ち込むと二重に効く。
// ⚠ **大学推薦スカウトの候補の帯も同じ順位表を切っている**ので、そちらからも呼ぶ
//    （`universityScout.js` の `discoverCandidatesFromPool`）。**同じ並べ替えを書き写さないこと**。
export function balanceRankByPosition(scored) {
  const P = scored.filter(e => e.player?.position === 'pitcher');
  const F = scored.filter(e => e.player?.position !== 'pitcher');
  if (P.length === 0 || F.length === 0) return scored;
  const total = P.length + F.length;
  const out = [];
  let pi = 0, fi = 0;
  for (let k = 0; k < total; k++) {
    const wantP = (k + 1) * P.length / total;   // ここまでに出ているべき投手の数
    if (pi < P.length && (fi >= F.length || pi < wantP)) out.push(P[pi++]);
    else out.push(F[fi++]);
  }
  return out;
}

export function distributeHighSchoolGraduates(enrollYear) {
  const players = highSchoolPool.players.filter(p => !p._universityReserved);
  if (players.length === 0) {
    return { university: {}, corporate: [], independent: [], retired: [] };
  }

  // 潜在能力でソート（降順）
  const scored = balanceRankByPosition(players.map(p => ({
    player: p,
    score: evaluatePlayerPotential(p)
  })).sort((a, b) => b.score - a.score));

  // === 進路は「水準」だけでなく「形」でも決まる（弱者の兵法）===
  // 総合能力に優れた選手は大学・社会人へ進んで万能を目指し、
  // 一芸型は独立・クラブへ進んでその武器を磨く。
  // ⚠ 物差しは候補プールそのものから作る（`scoutTools`。表を二重に作らない）。
  const toolNorms = buildToolNorms(players);
  const spikeCache = new Map();
  const spikeOf = (p) => {
    // `shape`（足切りなし）を使う。`spike` だと能力の低い一芸型が全員0になる
    if (!spikeCache.has(p.id)) spikeCache.set(p.id, toolProfile(p, toolNorms).shape || 0);
    return spikeCache.get(p.id);
  };

  // === 即戦力志望型 独立直行 ===
  // B〜C帯スコア範囲で成長力が高い選手が、大学4年待ちより独立リーグを選ぶ
  // (4年待てない即戦力志向 + 社会人S/Aには届かないがBには行きたくない層)
  const indImpatient = [];
  const skipIndices = new Set();
  const n = scored.length;
  const impatientLo = Math.floor(n * 0.18);  // B帯下位付近から
  const impatientHi = Math.floor(n * 0.58);  // C帯上位付近まで
  for (let i = impatientLo; i < impatientHi && indImpatient.length < 50; i++) {
    const { player: p } = scored[i];
    const gp = p.growthPotential || 1.0;
    if (gp < 1.05) continue;
    // 成長力が高いほど独立を選ぶ確率が上がる（gp1.05→3%, gp1.20→9%, gp1.35→15%）
    // 一芸型はさらに独立を選びやすい（大学で4年かけて万能を目指すより、
    // 試合に出て武器で勝負するほうが自分に向いていると分かっている）
    const prob = Math.min(0.30, (gp - 1.0) * 0.60 * (1 + spikeOf(p) * 0.5));
    if (Math.random() < prob) {
      p.age = Math.max(p.age || 18, 19);
      p.origin = 'independent_impatient';
      p._destinationRank = 'C';
      indImpatient.push(p);
      skipIndices.add(i);
    }
  }

  const remaining = skipIndices.size > 0 ? scored.filter((_, i) => !skipIndices.has(i)) : scored;
  const total = remaining.length;
  const university = { S: [], A: [], B: [], C: [], D: [] };
  const corporate = [];
  const independent = [...indImpatient];
  let cursor = 0;

  const uniSlots = getUniversitySlotsByRank();

  // ランクS→Dの順に上位から取っていく
  for (const rank of ['S', 'A', 'B', 'C', 'D']) {
    const uniCount = Math.min(uniSlots[rank] || 0, total - cursor);
    const corpRatio = RANK_CORP_RATIO[rank] || 0.25;
    const indRatio = RANK_IND_RATIO[rank] || 0.20;
    const corpCount = Math.floor(uniCount * corpRatio / (1 - corpRatio - indRatio));
    const indCount = Math.floor(uniCount * indRatio / (1 - corpRatio - indRatio));
    const slotCount = Math.min(uniCount + corpCount + indCount, total - cursor);
    // 同じランク帯（＝ほぼ同じ水準）の中では、**形**で進路が分かれる。
    // ⚠ 大学・社会人・独立をこの順に並べてはいけない。社会人と独立は枠が小さく
    //    隣り合うので、尖り順に切ると**社会人と独立がほぼ同じ集団になる**
    //    （実測 尖り 社会人2.34 対 独立2.28）。
    //    「総合力に優れるほど大学・社会人、一芸ほど独立」なので、
    //    **先に独立へ一芸型を抜いてから**、残りを従来どおり成績順に大学・社会人へ配る。
    const slice = remaining.slice(cursor, cursor + slotCount);
    cursor += slotCount;
    const bySpike = [...slice].sort((a, b) => spikeOf(b.player) - spikeOf(a.player));
    const toIndependent = new Set(bySpike.slice(0, indCount).map(e => e.player.id));
    const rest = slice.filter(e => !toIndependent.has(e.player.id));   // 成績順のまま

    for (const entry of bySpike.slice(0, indCount)) {
      const p = entry.player;
      p.age = Math.max(p.age || 18, 19);
      p.origin = 'independent_candidate';
      p._destinationRank = rank;
      independent.push(p);
    }
    rest.forEach((entry, i) => {
      const p = entry.player;
      p.age = Math.max(p.age || 18, 19);
      if (i < uniCount) {
        p._destinationRank = rank;
        university[rank].push(p);
      } else {
        p.origin = 'corporate_candidate';
        p._destinationRank = rank;
        corporate.push(p);
      }
    });
  }

  // 残り（どこにも入れなかった選手）は引退
  const retired = remaining.slice(cursor).map(s => s.player);

  // 高校生プールをクリア（推薦予約者は残す）
  const reserved = highSchoolPool.players.filter(p => p._universityReserved);
  highSchoolPool.players = reserved;

  return { university, corporate, independent, retired };
}
