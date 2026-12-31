// トライアウトに出す高校生・大学4年生の候補と、指名された選手を母集団から外す処理。入口は `src/season/universityPool.js`。
import { nextSeasonPlayers } from '../proPicks.js';
import { UNIVERSITY_TEAMS } from '../../university/universityTeamsData.js';
import { TEAMS_DATA } from '../../teams-data.js';
import { highSchoolPool, universityPool } from '../../state/schoolPools.js';
import { WORLD_DATA } from '../../corporate/worldData.js';
import { evaluatePlayerPotential, currentAbilityScore } from './highSchoolPlayers.js';

// ============================================================
// 独立リーグ トライアウト供給（2年目以降）
// トライアウトはオフシーズンの振り分け前に行われるため、指名者は
// removeDraftedFromGraduatePools() でプールから除去して二重計上を防ぐ。
// 選手の一次供給元は高校生プール。大学4年生・FAは補助的に加える。
// ============================================================

const _cloneForTryout = (p) => JSON.parse(JSON.stringify(p));

const _shuffleInPlace = (arr) => {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

// 高校卒業予定選手を独立適性帯から抽出（クローンを返す）
// qualityBias(0-1): 高いほど上位帯から抽出（注目度の高いリーグは良い選手が集まる）
export function getHighSchoolTryoutCandidates(count, qualityBias = 0) {
  const pool = (highSchoolPool.players || []).filter(p => !p._universityReserved);
  if (pool.length === 0 || count <= 0) return [];
  const scored = pool.map(p => ({ p, s: evaluatePlayerPotential(p) })).sort((a, b) => b.s - a.s);
  // リーグの格・注目度(qualityBias)が「**どの層から来るか**」を決める。
  // ⚠ 帯は**ランクごとに明確に分離する**こと。旧値（bias 0で8〜60% / bias 1で2〜45%）は
  //    ほぼ重なっており、実測でDリーグとSリーグの受験者の質がほとんど同じだった
  //    （ミート平均 27.2 対 29.8）。能力の上限を撤廃した以上、リーグの格は
  //    この帯だけで表現される——ここが効かないと「昇格しても何も変わらない」になる。
  //    bias 0(D) → 上位30〜68% / 0.5(B) → 17〜44% / 1.0(S) → 5〜20%
  // エリートの最上位（NPB/大学S志望）は独立に来ないので start に下限を残す。
  const bias = Math.max(0, Math.min(1, qualityBias));
  const start = Math.floor(scored.length * (0.30 - 0.25 * bias));
  const end = Math.max(start + count, Math.floor(scored.length * (0.68 - 0.48 * bias)));
  const band = _shuffleInPlace(scored.slice(start, end));
  return band.slice(0, count).map(({ p }) => _asHighSchoolCandidate(p));
}

/** 高校生プールの選手を受験者の形にする（帯・逸材・素材型で共通） */
function _asHighSchoolCandidate(player, kind = 'band') {
  const c = _cloneForTryout(player);
  // 年末トライアウト時点では高校3年生=18歳。入団後の年次進行で翌キャンプに19歳になる。
  c.age = c.age || 18;
  c.origin = 'independent_candidate';
  c._tryoutSource = 'highschool';
  // どの枠で来たか（検査と、あとで画面に出すときの手がかり。獲得した選手にはそのまま残り、オンラインでは保存にも載る）
  if (kind !== 'band') c._tryoutKind = kind;
  c.isNewcomer = true;
  return c;
}

// ============================================================
// 高校生の「帯の外」から来る2つの枠（いしだ 2026-11-18
// 「高卒が軒並み大学生より弱い。一部強い高校生や、荒削りな素材型がいてほしい」）。
//
// 【なぜ必要か】受験者の高校生は評価順の帯（上位30〜68%）からしか引いていなかった。
// プールには強い選手も一芸の持ち主も居るのに、**どちらも帯より上**にいて来られない。
//   実測（12球団・3回ぶん）: 高卒が大学生の評価の中央値を超えるのは 力で4.7%、
//   大学生の最大を超えた高卒は 358人中0人。走か肩が80以上の高卒は1%（大学は6%）。
//   プール5000人では 走か肩80以上が48人居て、**36人が帯より上**（＝絶対に来ない）。
// ============================================================

/**
 * 逸材枠。プールの**最上位**から引く（大学・NPBではなく、すぐ試合に出られる道を選んだ高校生）。
 * ⚠ **人数で絞ること**（帯を広げない）。帯を上へ広げると高卒全体が強くなり、
 *    「9割は大学生のほうが強い」という釣り合いが崩れる（いしだ要望）。
 */
export function getHighSchoolEliteTryoutCandidates(count) {
  const pool = (highSchoolPool.players || []).filter(p => !p._universityReserved);
  if (pool.length === 0 || count <= 0) return [];
  // ⚠ ここだけ **いまの力**で並べる（`evaluatePlayerPotential` は伸びしろ・知名度・
  //    ゆらぎを混ぜるので、「最上位」を取っても画面では評価49の選手が混じる。実測で
  //    逸材枠の平均が大学生の中央値と並ぶだけだった）
  const scored = pool.map(p => ({ p, s: currentAbilityScore(p) })).sort((a, b) => b.s - a.s);
  // ⚠ プールが引く人数より少ないとき（予約で減った年など）に、無い選手を引かない
  const top = Math.min(scored.length, Math.max(count, Math.floor(scored.length * HS_ELITE_BAND)));
  // ⚠ 帯の中で**上へ寄せて引く**（一様だと帯の平均＝大学生の中央値あたりに固まり、
  //    「飛び抜けた高校生」が出ない）。u² なので半分はプールの上位1.5%から来て、
  //    ときどき最上位（大学生の最大を超える選手）が混じる。
  //    ⚠ 寄せ方を強めるのは良いが、**人数（`HS_ELITE_SHARE`）は増やさないこと**。
  //       増やすと高卒全体が強くなり、「9割は大学生のほうが強い」が崩れる
  const picked = new Set();
  const out = [];
  for (let guard = 0; out.length < count && guard < count * 50; guard += 1) {
    const i = Math.min(top - 1, Math.floor(top * Math.random() ** 2));
    if (picked.has(i)) continue;
    picked.add(i);
    out.push(_asHighSchoolCandidate(scored[i].p, 'elite'));
  }
  return out;
}

/** プールの上位何割から逸材枠を引くか。狭いほど「飛び抜けた高校生」が混じる */
const HS_ELITE_BAND = 0.06;

/**
 * 素材型とみなす一芸の強さ（プールの中での上位何割か）。
 * 実測の線: 上位1.5% は 走69・肩76・体68（プールの中央は 走35・肩43・体46）
 */
const HS_TOOL_BAND = 0.015;

/** 素材型は「総合では目立たない」人から。評価順の上位何割より下を見るか */
const HS_TOOL_MIN_RANK = 0.25;

/**
 * 素材（荒削りな強み）。体幹は体力（`bodyStamina`）で見る。
 * ⚠ **投手と野手で見るものを分ける**。投手の肩は画面にも出ないし、荒削りな投手は
 *    「球は速いが制球が無い」。野手の球速を見ても意味が無い
 */
const HS_TOOLS = [
  { key: 'speed', of: (p) => p.physical?.speed, pitcher: false },
  { key: 'arm', of: (p) => p.physical?.arm, pitcher: false },
  { key: 'velocity', of: (p) => p.pitching?.velocity, pitcher: true },
  { key: 'body-f', of: (p) => p.physical?.bodyStamina, pitcher: false },
  { key: 'body-p', of: (p) => p.physical?.bodyStamina, pitcher: true },
];

const _isPitcher = (p) => p.position === 'pitcher';

const _toolFits = (tool, p) => tool.pitcher === _isPitcher(p);

/** 素材型は伸びしろのある人から選ぶ（荒削りでも、育てば化ける見込みがあること） */
const HS_TOOL_MIN_GROWTH = 1.0;

/**
 * 素材型枠。走・肩・体幹のどれかがプールの上位 `HS_TOOL_BAND` に入る選手を、
 * **総合の評価は見ずに**引く（評価順では上位でない人だけ）。
 * ⚠ 一芸の線は**プールの中の相対**で引くこと。「80以上」のような決め打ちだと、
 *    体幹は実測で80以上が5000人中1人しか居らず、その枠が毎年空になる。
 */
export function getHighSchoolToolTryoutCandidates(count) {
  const pool = (highSchoolPool.players || []).filter(p => !p._universityReserved);
  if (pool.length === 0 || count <= 0) return [];
  const scored = pool.map(p => ({ p, s: evaluatePlayerPotential(p) })).sort((a, b) => b.s - a.s);
  // 評価順で上位すぎる人は逸材枠の仕事（ここは「強くはないが素材がある」人）
  const rankOf = new Map(scored.map(({ p }, i) => [p, i / scored.length]));
  // ⚠ 線は**同じ括りの中で**引く（投手の球速を野手ごみで並べない）
  const cut = {};
  for (const tool of HS_TOOLS) {
    const values = pool
      .filter((p) => _toolFits(tool, p))
      .map(tool.of)
      .filter((v) => typeof v === 'number')
      .sort((a, b) => b - a);
    cut[tool.key] = values.length
      ? values[Math.min(values.length - 1, Math.floor(values.length * HS_TOOL_BAND))]
      : Infinity;
  }
  // ⚠ **一芸ごとに順番に取る**。まとめて無作為に引くと、人数の多い括り（体力の
  //    ある投手）ばかりになり、「足の速い野手」「強肩の野手」が出てこない（実測で
  //    15人中11人が体力型の投手だった）
  // 伸びしろのある人を先に。足りなければ残りから埋める（枠を空けない）
  const order = (list) => [
    ..._shuffleInPlace(list.filter((p) => (p.growthPotential ?? 1) >= HS_TOOL_MIN_GROWTH)),
    ..._shuffleInPlace(list.filter((p) => (p.growthPotential ?? 1) < HS_TOOL_MIN_GROWTH)),
  ];
  const buckets = HS_TOOLS.map((tool) =>
    order(
      pool.filter(
        (p) =>
          (rankOf.get(p) ?? 1) >= HS_TOOL_MIN_RANK &&
          _toolFits(tool, p) &&
          (tool.of(p) ?? -1) >= cut[tool.key],
      ),
    ),
  );
  const taken = new Set();
  const out = [];
  for (let round = 0; out.length < count && round < 50; round += 1) {
    let moved = false;
    for (const bucket of buckets) {
      if (out.length >= count) break;
      while (bucket.length && taken.has(bucket[0])) bucket.shift();
      if (!bucket.length) continue;
      const player = bucket.shift();
      taken.add(player);
      out.push(_asHighSchoolCandidate(player, 'tool'));
      moved = true;
    }
    if (!moved) break;
  }
  return out;
}

// 卒業予定の大学4年生（NPB未指名）を抽出（クローンを返す）
// qualityBias(0-1): 高いほど上位帯から抽出
export function getUniversitySeniorTryoutCandidates(currentYear, count, qualityBias = 0) {
  if (count <= 0) return [];
  const seniors = [];
  // 名簿の4年生（大学生の実体はここ）。指名されたら `removeDraftedFromGraduatePools` が
  // `_srcUniTeam` を頼りに名簿から外す
  const userUniTeam = WORLD_DATA.universityLeague?.userTeam || null;
  for (const [teamName, team] of Object.entries(TEAMS_DATA)) {
    if (!team?.universityData || teamName === userUniTeam) continue;
    for (const p of nextSeasonPlayers(team)) {
      if ((p.universityYear || 0) >= 4 || (p.age || 18) >= 22) {
        seniors.push({ player: p, universityRank: team.universityData.rank,
          universityTeamId: team.universityTeamId, universityTeamName: teamName, _roster: true });
      }
    }
  }
  for (const enrollYear of Object.keys(universityPool)) {
    const cohort = universityPool[enrollYear];
    if (!cohort) continue;
    for (const entry of cohort) {
      const p = entry.player;
      if (p.proPick) continue;
      const yearsInUni = currentYear - entry.enrollYear;
      // 卒業予定の4年生のみ。3年生(21歳/在学2年)は対象外。
      // 4年生は在学3年目 or 22歳（高卒18→入学19→…→4年22）。
      if (yearsInUni >= 3 || (p.age || 18) >= 22) seniors.push(entry);
    }
  }
  if (seniors.length === 0) return [];
  const scored = seniors.map(e => ({ e, s: evaluatePlayerPotential(e.player) })).sort((a, b) => b.s - a.s);
  // エリート(社会人/NPB志望)上位は避け、リーグの格に応じた帯から
  // （高校生プールと同じ考え方。帯はランクごとに分離する）
  const bias = Math.max(0, Math.min(1, qualityBias));
  const start = Math.floor(scored.length * (0.28 - 0.24 * bias));
  const end = Math.max(start + count, Math.floor(scored.length * (0.75 - 0.45 * bias)));
  const band = _shuffleInPlace(scored.slice(start, end));
  return band.slice(0, count).map(({ e }) => {
    // 既存プールで所属大学が未設定（旧不具合で配属されなかった）の場合はランク相当の大学を補填
    if (!e.universityTeamName) {
      const rank = e.universityRank || 'C';
      const userUniTeam = WORLD_DATA.universityLeague?.userTeam || null;
      const pool = UNIVERSITY_TEAMS.filter(t => t.rank === rank && t.name !== userUniTeam);
      const team = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
      if (team) { e.universityTeamName = team.name; e.universityTeamId = team.id; }
    }
    const c = _cloneForTryout(e.player);
    if (e._roster) c._srcUniTeam = e.universityTeamName;
    if (e.universityRank) c.universityRank = e.universityRank;
    if (e.universityTeamName) { c.universityName = e.universityTeamName; c.universityTeamName = e.universityTeamName; }
    c.origin = 'university';
    c._tryoutSource = 'university';
    c.isNewcomer = true;
    return c;
  });
}

// トライアウトで指名された選手を高校生プール・大学プールから除去する
export function removeDraftedFromGraduatePools(draftedIds, draftedPlayers = []) {
  // 大学の名簿から来た4年生は、その大学の名簿から外す（id は名簿の中でだけ一意）
  for (const p of draftedPlayers) {
    if (!p?._srcUniTeam) continue;
    const team = TEAMS_DATA[p._srcUniTeam];
    if (team?.players) {
      const i = team.players.findIndex(x => x.id === p.id && x.name === p.name);
      if (i >= 0) team.players.splice(i, 1);
    }
    delete p._srcUniTeam;
  }
  if (!draftedIds || draftedIds.length === 0) return;
  const drafted = new Set(draftedIds);
  if (highSchoolPool.players?.length) {
    highSchoolPool.players = highSchoolPool.players.filter(p => !drafted.has(p.id));
  }
  for (const enrollYear of Object.keys(universityPool)) {
    const cohort = universityPool[enrollYear];
    if (!cohort) continue;
    const remaining = cohort.filter(entry => !drafted.has(entry.player?.id));
    if (remaining.length === 0) delete universityPool[enrollYear];
    else universityPool[enrollYear] = remaining;
  }
}
