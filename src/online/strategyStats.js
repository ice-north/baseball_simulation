// ============================================================
// 作戦別成績（B2）。その試合で敷いていた方針（打撃・投球・走塁・守備）ごとに、
// 自球団の今季の試合をまとめる。
//
// ⚠ 先方回答（2026-11-16）「余裕があれば」B2。守備シフト・前進守備・打撃方針は能力が直接変わる作りだが、
//    効いたかどうかが見えなかった。
// ⚠ 記録は試合の箱（`records.seasons[年].games[id]`）に方針の印 `strategy` を1つ足すだけ
//    （球団ごとに標準と違う方針だけ。標準だけの試合は `{}`）。印の無い試合（この版より前）は数えない。
// ⚠ **自球団だけ**見せる（人の球団の采配は出さない。`teamStaffView` と同じ線引き）。
// ⚠ 見せるだけ。試合の数字・乱数には触らない。
// ⚠ 確かさ（先方 Issue #30 の B）: 1試合の得失点差に誤差の幅（平均の標準誤差の2倍）を付け、方針ごとに標準の方針と比べた
//    ひとことを `note` に出す。幅より小さい差は「まだはっきりしない（あと○試合ほど）」と書く（編成会議の「もしもの作戦」と
//    同じ書き方。1試合ごとの点差はぶれが大きいので、数試合の差を「効いた」と言わない）。
// ============================================================
import { STRATEGY_FIELDS, STRATEGY_DEFAULTS } from './tactics.js';
import { gamesPerTeam } from './pyramidLeague.js';

/** 方針の項目の並び（画面の表の順） */
export const STRATEGY_STAT_FIELDS = ['batting', 'baseRunning', 'pitching', 'defense'];
/** その項目が攻め（自球団の打撃を見る）か守り（相手の打撃を見る）か */
export const STRATEGY_STAT_SIDE = { batting: 'offense', baseRunning: 'offense', pitching: 'defense', defense: 'defense' };

/** 試合の箱に残す印（標準と違う方針だけ） */
export function strategyMark(strategy) {
  const out = {};
  for (const key of STRATEGY_STAT_FIELDS) {
    const v = strategy?.[key];
    if (v && v !== STRATEGY_DEFAULTS[key] && STRATEGY_FIELDS[key][1][v]) out[key] = v;
  }
  return out;
}

const n = (v) => (Number.isFinite(v) ? v : 0);
const sumBatting = (rows) => {
  const t = { pa: 0, ab: 0, h: 0, hr: 0, bb: 0, so: 0, sb: 0 };
  for (const r of rows || []) {
    const b = r.batting || {};
    t.pa += n(b.plateAppearances);
    t.ab += n(b.atBats);
    t.h += n(b.hits);
    t.hr += n(b.homeruns);
    t.bb += n(b.walks) + n(b.hitByPitch);
    t.so += n(b.strikeouts);
    t.sb += n(b.stolenBases);
  }
  return t;
};
const rate3 = (num, den) => (den > 0 ? (num / den).toFixed(3).replace(/^0/, '') : '-');
const perGame = (v, g) => (g > 0 ? (v / g).toFixed(1) : '-');

/**
 * 作戦別成績。`games`: 今季の試合の箱。戻り値は項目ごとの行（使った方針だけ。試合の多い順）。
 * 行の `cells` は画面にそのまま並べる文字（PC・スマホWeb・アプリで同じ）。
 * @returns {{ games: number, fields: { key: string, label: string, side: string, rows: object[] }[] } | null}
 */
export function strategyStats(games, teamName) {
  const acc = {};
  let counted = 0;
  for (const g of Object.values(games || {})) {
    if (!g?.strategy || !g.teams?.[teamName]) continue;
    if (g.homeScore == null || g.awayScore == null) continue;
    counted += 1;
    const home = g.home === teamName;
    const opp = home ? g.away : g.home;
    const runs = home ? g.homeScore : g.awayScore;
    const allowed = home ? g.awayScore : g.homeScore;
    const own = sumBatting(g.teams[teamName]);
    const theirs = sumBatting(g.teams[opp]);
    const mark = g.strategy[teamName] || {};
    for (const key of STRATEGY_STAT_FIELDS) {
      const value = mark[key] || STRATEGY_DEFAULTS[key];
      const a = ((acc[key] ||= {})[value] ||= { games: 0, wins: 0, losses: 0, draws: 0, runs: 0, allowed: 0, diffSq: 0, own: sumBatting([]), opp: sumBatting([]) });
      a.games += 1;
      a.diffSq += (runs - allowed) ** 2;
      if (runs > allowed) a.wins += 1;
      else if (runs < allowed) a.losses += 1;
      else a.draws += 1;
      a.runs += runs;
      a.allowed += allowed;
      for (const k of Object.keys(a.own)) {
        a.own[k] += own[k];
        a.opp[k] += theirs[k];
      }
    }
  }
  if (!counted) return null;
  const fields = STRATEGY_STAT_FIELDS.map((key) => {
    const [label, options] = STRATEGY_FIELDS[key];
    const side = STRATEGY_STAT_SIDE[key];
    const rows = Object.entries(acc[key] || {})
      .map(([value, a]) => {
        const b = side === 'offense' ? a.own : a.opp;
        return {
          value,
          label: options[value] || value,
          games: a.games,
          record: `${a.wins}勝${a.losses}敗${a.draws ? `${a.draws}分` : ''}`,
          runs: perGame(a.runs, a.games),
          allowed: perGame(a.allowed, a.games),
          avg: rate3(b.h, b.ab),
          obp: rate3(b.h + b.bb, b.pa),
          homeruns: b.hr,
          strikeouts: perGame(b.so, a.games),
          stolenBases: a.own.sb,
          ...diffOf(a),
        };
      })
      .sort((x, y) => y.games - x.games || x.value.localeCompare(y.value))
      // 画面にそのまま並べる文字（列は `columns`）。アプリはこれだけを読む
      .map((r) => ({ ...r, cells: STRATEGY_STAT_COLUMNS[side].map(([k]) => String(r[k])) }));
    const note = strategyNote(key, rows, Math.max(0, gamesPerTeam() - counted));
    // 分散はひとことを作るためだけ（ビュー・要約には載せない）
    return { key, label, side, columns: STRATEGY_STAT_COLUMNS[side].map(([, l]) => l), rows: rows.map(({ diffVar: _v, ...r }) => r), note };
  });
  return { games: counted, fields };
}

const round2 = (v) => Math.round(v * 100) / 100;
const signed = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
/** 1試合の得失点差の平均と、その誤差の幅（平均の標準誤差の2倍。2試合未満は幅を出さない） */
function diffOf(a) {
  const mean = (a.runs - a.allowed) / a.games;
  const variance = a.games > 1 ? Math.max(0, (a.diffSq - a.games * mean * mean) / (a.games - 1)) : null;
  const margin = variance == null ? null : 2 * Math.sqrt(variance / a.games);
  return {
    diffMean: round2(mean),
    diffVar: variance,
    diffMargin: margin == null ? null : round2(margin),
    diff: margin == null ? signed(mean) : `${signed(mean)} ±${margin.toFixed(2)}`,
  };
}
/** 比べるのに要る試合数（方針ごと）。少ない試合の差は、たまたまでも幅を越えやすい */
export const NOTE_MIN_GAMES = 8;
/**
 * 方針ごとの確かさのひとこと（PC・スマホWeb・アプリは並べるだけ）。標準の方針と、ほかの方針の1試合の得失点差を比べる。
 * ⚠ 差の幅は2つの平均の差の標準誤差の2倍。幅より小さい差を「良かった」と言わない。幅を越えても、相手や時期の違いは混ざる。
 * ⚠ 「あと○試合」は、その方針だけを続けて、いまの差とぶれのまま幅を越えるまでの試合数（標準の側の試合は増えない前提）。
 *    今季の残り（`remaining`）より多いなら「今季のうちにははっきりしそうにない」と書く。
 */
export function strategyNote(key, rows, remaining = Infinity) {
  const [, options] = STRATEGY_FIELDS[key];
  const base = rows.find((r) => r.value === STRATEGY_DEFAULTS[key]);
  const others = rows.filter((r) => r.value !== STRATEGY_DEFAULTS[key]);
  const baseLabel = options[STRATEGY_DEFAULTS[key]];
  if (!others.length) return `今季はずっと「${baseLabel}」で、比べる方針がありません。`;
  if (!base) return `今季は「${baseLabel}」で戦った試合が無く、比べられません。`;
  if (base.games < NOTE_MIN_GAMES)
    return `「${baseLabel}」で戦った試合がまだ${base.games}試合で、比べられません（それぞれ${NOTE_MIN_GAMES}試合から比べます）。`;
  const lines = others.map((r) => {
    if (r.games < NOTE_MIN_GAMES) return `「${r.label}」はまだ${r.games}試合で、比べられません（${NOTE_MIN_GAMES}試合から比べます）。`;
    const delta = r.diffMean - base.diffMean;
    const vb = base.diffVar / base.games;
    const margin = 2 * Math.sqrt(vb + r.diffVar / r.games);
    const head = `「${r.label}」（${r.games}試合）は「${baseLabel}」（${base.games}試合）より1試合の得失点差が${signed(delta)}`;
    if (margin > 0 && Math.abs(delta) > margin) return `${head}。ぶれ（±${margin.toFixed(2)}）より大きな差です（相手や時期の違いも混ざります）。`;
    // この方針だけを m 試合足したとき 2√(vb + vr/(nr+m)) < |delta| になる m
    const room = (delta * delta) / 4 - vb;
    const more = room > 0 ? Math.ceil(r.diffVar / room - r.games) : Infinity;
    const when =
      more > remaining || !Number.isFinite(more)
        ? '差が小さく、今季のうちにははっきりしそうにありません'
        : `この方針をあと${Math.max(1, more)}試合ほど続けると、はっきりしそうです`;
    return `${head}ですが、ぶれ（±${margin.toFixed(2)}）の中で、まだはっきりしません（${when}）。`;
  });
  return lines.join('');
}

/** 表の列（攻め: 自球団の打撃、守り: 相手の打撃）。PC・スマホWeb・アプリで同じ見出し */
export const STRATEGY_STAT_COLUMNS = {
  offense: [
    ['games', '試合'], ['record', '勝敗'], ['diff', '得失点差/試合'], ['runs', '得点/試合'], ['avg', '打率'], ['obp', '出塁率'], ['homeruns', '本塁打'], ['stolenBases', '盗塁'],
  ],
  defense: [
    ['games', '試合'], ['record', '勝敗'], ['diff', '得失点差/試合'], ['allowed', '失点/試合'], ['avg', '被打率'], ['obp', '被出塁率'], ['homeruns', '被本塁打'], ['strikeouts', '奪三振/試合'],
  ],
};
