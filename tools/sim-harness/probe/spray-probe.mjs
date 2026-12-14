// 打球の向きと高さを、来た球のコース・高さ・緩急ごとに数える（一人用の説明書の「投球コースが打球を決める」の表の元）。
//
//   node tools/sim-harness/probe/spray-probe.mjs                 # 8球団×110試合×種4つ（約15秒）
//   node tools/sim-harness/probe/spray-probe.mjs --seeds 2 --games 60
//
// 数え方（説明書の表はこの数え方の値。変えたら表も測り直す）:
//   - 自然に生まれた名簿（`buildLeague`）で自動の試合を回し、フェアの打球（安打・アウト・本塁打）を全部数える。
//     バントとファウルは入らない。種は固定（`withSeededRandom`）なので、同じコードなら同じ数が出る
//   - 向きは三分割: 打者から見て 引っ張り（15°より引っ張り側）／センター（±15°）／流し（15°より逆側）。
//     ⚠ 左右の半面で数えると別の数になる（docs/archive/CLAUDE-full.md「引っ張り率は定義で数字が変わる」）
//   - コースは打者から見た列（0〜4。`batterType.js` の `band` と同じ）: 内角＝3・4 ／ 真ん中＝2 ／ 外角＝0・1
//   - 高さは行（0〜4）: 高め＝0・1 ／ 真ん中＝2 ／ 低め＝3・4
//   - 打球の種類は打出し角度: ゴロ 10°未満 ／ ライナー 10〜25° ／ フライ 25〜50° ／ ポップ 50°以上（`simulation-logic.js` の守備判定の境）
//   - 安打率は 安打÷フェアの打球（本塁打を入れる。失策で生きた打球は安打に数えない）
//   - 緩急は打席の中の前の球との球速の差: 速球→遅球＝8km/h以上遅い ／ 遅球→速球＝8km/h以上速い（初球は数えない）
import '../lib/bootstrap.mjs';
import { SRC } from '../lib/bootstrap.mjs';

const { withSeededRandom } = await import(SRC + '/game/rng.js');
const { getBatterType, cSideOf } = await import(SRC + '/game/batterType.js');
const { buildLeague, runSeason, TEAMS_DATA } = await import('../lib/league.mjs');

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? Number(process.argv[i + 1]) : fallback;
};
const SEEDS = arg('--seeds', 4);
const GAMES = arg('--games', 110);
const TEAMS = arg('--teams', 8);

const tally = () => ({ n: 0, pull: 0, center: 0, oppo: 0, ground: 0, liner: 0, fly: 0, pop: 0, angle: 0, hits: 0 });
const HITS = new Set(['single', 'double', 'triple', 'homerun']);
const groups = {};
const add = (key, b) => {
  const t = (groups[key] ??= tally());
  t.n++;
  t[b.side]++;
  t[b.kind]++;
  t.angle += b.launchAngle;
  if (b.hit) t.hits++;
};

for (let seed = 1; seed <= SEEDS; seed++) {
  withSeededRandom(seed * 7919, () => {
    const names = buildLeague(TEAMS);
    const players = new Map();
    for (const name of names) for (const p of TEAMS_DATA[name].players) players.set(p.id, p);
    // 打席の中の球（最後の2球を見る）。打席が終わったら空にする
    let pitches = [];
    const observer = {
      pitchDetail: (d) => { pitches.push(d); },
      plateAppearance: (pa) => {
        const batted = pa.result?.batted;
        const last = pitches[pitches.length - 1];
        const prev = pitches[pitches.length - 2];
        pitches = [];
        if (!batted || !last) return;
        const batter = players.get(pa.batterId);
        const bats = batter?.batting?.bats;
        // 打席の向き（`calculateBattedBallPhysics` と同じ決め方。右＝+1。スイッチは投手の逆）
        const batSide = bats === 'left' ? -1 : bats === 'switch' ? (pa.throws === 'left' ? 1 : -1) : 1;
        const toward = batted.direction * batSide; // 負＝引っ張り・正＝流し
        const la = batted.launchAngle;
        const b = {
          side: toward < -15 ? 'pull' : toward > 15 ? 'oppo' : 'center',
          kind: la < 10 ? 'ground' : la < 25 ? 'liner' : la < 50 ? 'fly' : 'pop',
          launchAngle: la,
          // 安打（失策で生きた打球は安打に数えない）
          hit: HITS.has(pa.result.type) && !pa.result.isError,
        };
        add('全体', b);
        add({ ground: '種類 ゴロ', liner: '種類 ライナー', fly: '種類 フライ（本塁打込み）', pop: '種類 ポップ' }[b.kind], b);
        add(last.col >= 3 ? 'コース 内角' : last.col === 2 ? 'コース 真ん中' : 'コース 外角', b);
        add(last.row <= 1 ? '高さ 高め' : last.row === 2 ? '高さ 真ん中' : '高さ 低め', b);
        if (prev) {
          const diff = last.velocity - prev.velocity;
          add(diff <= -8 ? '緩急 速球→遅球' : diff >= 8 ? '緩急 遅球→速球' : '緩急 ほぼ同じ速さ', b);
        }
        const type = getBatterType(batter);
        add(type === 'C' ? (cSideOf(batter) > 0 ? '打者 C型（引っ張り型）' : '打者 C型（流し型）') : '打者 C型のほか', b);
      },
    };
    runSeason(names, GAMES, { observer });
  });
}

const pct = (a, n) => (n ? `${(a / n * 100).toFixed(1)}%` : '—');
console.log(`打球の向きと高さ（${TEAMS}球団×${GAMES}試合×種${SEEDS}つ・フェアの打球 ${groups['全体']?.n ?? 0}個）`);
console.table(Object.fromEntries(Object.keys(groups).sort().map((key) => {
  const t = groups[key];
  return [key, {
    打球: t.n, 引っ張り: pct(t.pull, t.n), センター: pct(t.center, t.n), 流し: pct(t.oppo, t.n),
    ゴロ: pct(t.ground, t.n), ライナー: pct(t.liner, t.n), フライ: pct(t.fly, t.n), ポップ: pct(t.pop, t.n),
    // 説明書の「フライ率」はポップも入れた 25°以上
    '25°以上': pct(t.fly + t.pop, t.n),
    平均の角度: (t.angle / t.n).toFixed(1),
    安打率: (t.hits / t.n).toFixed(3).replace(/^0/, ''),
  }];
})));
