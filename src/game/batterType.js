// ============================================================
// 打者の狙い方（野村克也の4分類） - batterType.js
//
//   A型 直球対応・理想型   直球に重点を置きつつ変化球にも対応する。天才打者向け
//   B型 コース特化型       内角か外角か、打つコースを絞って待つ
//   C型 方向決定型         引っ張りか流しか、打つ方向を決めて待つ
//   D型 球種ヤマ張り型     ストレートか変化球かにヤマを張る。読んで生き残る型
//
// 【型は生まれつきの個性（2026-12-07 から）】
// ⚠ いしだ 2026-12-07「打者タイプは能力によって変わらない。その人の個性とします」
//    「Aが10％、B～Dは30％ずつ」。生まれたときにくじで決め（`assignBatterType`。能力とは関係ない）、
//    `batting.batterType` に持つ。能力が伸びても変わらない。
// ⚠ くじは選手の名前と id から決まる（`Math.random` を引かない）。引くと、選手を作るときの乱数の並びが
//    ずれて、種から作り直す初期セットの中身が入れ替わる（`online-pack-check`）。
// ⚠ 前からいる選手（型を持たない）は、移行のときに**その時点の能力で決まる型**で固定する
//    （`batterTypeByAbility`。前の決め方。オンライン版26・一人用 2.19.0 の段）。型を持たない選手は
//    この決め方のまま動く（一人用の作り付けの選手など）。
//
// 【既存の読みモデルにそのまま乗る】
// 段階7で「球種とコースを別々に張り、当たった数でタイミング窓が変わる」
// (+2=×1.50 / +1=×1.30 / -1=×0.84) という土台ができている。
// 4分類は**その土台の「何を張るか」を変えるだけ**で表現できる。
// ============================================================

import { getZoneProfile } from './batterZone.js';

export const BATTER_TYPE_LABEL = { A: 'A型 直球対応', B: 'B型 コース狙い', C: 'C型 方向決め', D: 'D型 ヤマ張り' };
export const BATTER_TYPE_NOTE = {
  A: '直球に重点を置きつつ変化球にも対応する。打率が高く三振が少ないが、早打ちで四球と長打が少ない。高めの直球に強く、低めに落ちる変化球に泳ぐ',
  B: '内角か外角か、得意な方に絞って待つ。四球が多い代わりに見逃し三振が多い。低めのボール球は追わないが、低めいっぱいに手が出ない',
  C: '引っ張りか流しか、打つ方向が決まっている（その人の癖）。長打が多い代わりに三振が多く打率が低い。低めをすくって長打にし、高めの速い直球は打ち上げる',
  D: '球種にヤマを張る。当たれば長打、外せば凡退と当たり外れが大きい。高めに浮いた変化球（抜け球）を逃さない',
}

/** 生まれたときの型の割合（いしだ 2026-12-07「Aが10％、B～Dは30％ずつ」） */
export const BATTER_TYPE_SHARE = { A: 0.10, B: 0.30, C: 0.30, D: 0.30 };
const TYPES = ['A', 'B', 'C', 'D'];
const isType = (t) => TYPES.includes(t);

/** 選手の型（持っていればそれ。前からいて持たない選手は能力から決まる前の型） */
export function getBatterType(player) {
  const own = player?.batting?.batterType;
  return isType(own) ? own : batterTypeByAbility(player);
}

/** 選手の id と名前から決まる数（FNV-1a）。型のくじと C型の癖が使う。⚠ 式を変えると、いまいる選手の癖が入れ替わる */
function playerHash(tag, player) {
  const key = `${tag}:${player?.id ?? ''}:${player?.name ?? ''}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** 名前と id から決まるくじ（0〜1）。`Math.random` は引かない */
const batterTypeDraw = (player) => (playerHash('batterType', player) % 100000) / 100000;

/**
 * 生まれた選手に型を付ける（持っていれば触らない）。くじは `BATTER_TYPE_SHARE` の割合。
 * 選手を作るところ（`playerFactory.js`・`schoolPool/highSchoolPlayers.js`）で呼ぶ
 */
export function assignBatterType(player) {
  if (!player?.batting || isType(player.batting.batterType)) return false;
  let r = batterTypeDraw(player);
  for (const t of TYPES) {
    if (r < BATTER_TYPE_SHARE[t]) {
      player.batting.batterType = t;
      return true;
    }
    r -= BATTER_TYPE_SHARE[t];
  }
  player.batting.batterType = 'D';
  return true;
}

/** 前からいる選手の型をいまの能力で固定する（保存の移行の段だけが呼ぶ。持っていれば触らない） */
export function freezeBatterType(player) {
  if (!player?.batting || isType(player.batting.batterType)) return false;
  player.batting.batterType = batterTypeByAbility(player);
  return true;
}

/**
 * 能力から決まる型（2026-12-07 までの決め方。いまは型を持たない選手と移行だけが使う）。
 * ミートが突出していればA、あとは選球眼／パワーの相対的な強みで決まる。どれも平凡なら D型。
 */
export function batterTypeByAbility(player) {
  const b = player?.batting;
  if (!b) return 'D';
  const meet = b.meet ?? 50, eye = b.eye ?? 50, power = b.power ?? 50;
  // 天才型。直球を待ちながら変化球にも対応できるのはミートが突出した打者だけ
  if (meet >= 66) return 'A';
  const eyeEdge = eye - meet;      // ミートより選球眼が勝る＝コースを絞れる
  const powEdge = power - meet;    // ミートよりパワーが勝る＝方向を決めて振り抜く
  if (eyeEdge >= 2 && eyeEdge >= powEdge) return 'B';
  if (powEdge >= 2) return 'C';
  return 'D';
}

/**
 * カウント別に「張る」確率。追い込まれたら当てにいく。
 * A型は常に直球に備えているので、この確率は使わない。
 */
export function commitRateFor(type, { balls = 0, strikes = 0 } = {}) {
  if (type === 'A') return 1;
  // B型は「あらかじめ打つコースを絞り込む」型なので、追い込まれるまで常時絞る。
  // 30%程度にしていたときは +2 と -1 が相殺して型の個性が何も出なかった
  // （実測 OPS +0.006 ± 0.006）。絞る頻度そのものがB型の identity。
  if (type === 'B') return strikes >= 2 ? 0.18 : 0.72;
  return strikes >= 2 ? 0.10
    : balls > strikes ? 0.45
      : strikes > balls ? 0.18
        : 0.30;
}

const band = (v) => (v <= 1 ? -1 : v === 2 ? 0 : 1);   // -1=外角/高め, 0=真ん中, +1=内角/低め

// B型が「張っていない側」を見送る強さ。
// コースを絞るということは、逆のコースには手を出さないということ。
// これがB型の本体で、無いと +2/-1 が相殺して型として何の個性も出ない
// （実測 OPS +0.006 ± 0.006 で誤差内だった）。
// 見送るぶん四球が増え、見逃しストライクも増える。選球眼型の稼ぎ方になる。
const B_TAKE = 0.55;    // 逆のコースを振る確率の倍率
const B_ATTACK = 1.12;  // 張った側を振る確率の倍率

/**
 * AI打者の狙いを解決する。
 *
 * @returns {{level:number, dirBias:number, swingMult:number}}
 *   level     読みレベル（-1〜+2）。`calculatePhysicsContact` のタイミング窓に効く
 *   dirBias   C型が決めた打球方向（-1=流し / +1=引っ張り / 0=なし）
 *   swingMult スイング確率の倍率（B型が張っていない側を見送る）
 */
/**
 * B型が「どちら側を待つか」を打席の頭で決める（C型はその人の癖 `cSideOf` で決まっていて、ここは通らない。2026-12-08 から）。
 *
 * 【得意な側で待つだけでは弱い】
 * 捕手は弱点を突いてくるので、得意な側で待ち続けると**構造的に常に逆を向く**。
 * B型の効果が +0.007 と小さかった根本原因がこれ。
 * 現実の打者は「来る球」を読んで待つ側を切り替える。
 *
 * 選球眼が高いほど「捕手が突いてくる側（＝自分の弱点側）」を読み当てる。
 * 弱点側で待って来れば、弱点の打撃補正は受けたままでも準備は出来ている
 * （「分かっていれば打てる」）。
 *
 * **打席ごとに1回だけ決める**。1球ごとに引き直すと、打者が毎球
 * 気を変えていることになって不自然（配球メモリ `sequence` に保持する）。
 */
export function chooseWaitSide(sequence, player, batterEye = 50) {
  if (sequence && sequence.waitSide !== undefined) return sequence.waitSide;
  const profile = getZoneProfile(player);
  const strong = (profile.inside ?? 0) > 0 ? -1 : 1;   // 内角に弱ければ外角が得意
  const readRate = Math.max(0.10, Math.min(0.70, 0.30 + (batterEye - 50) / 100 * 0.5));
  const side = Math.random() < readRate ? -strong : strong;
  if (sequence) sequence.waitSide = side;
  return side;
}

export function resolveAiBatterGuess({
  type, player, balls = 0, strikes = 0, isBreaking = false, col = 2, guessRight = false,
  sequence = null, batterEye = 50,
} = {}) {
  if (type === 'A') {
    // 直球に重点を置きつつ変化球にも対応する。**外し（負の値）が無いのが理想型**。
    // 生まれつき1割だけの型なので、希少な個性として素直に強くしてある（前はミート66以上が条件だった）。
    return { level: Math.min(2, (isBreaking ? 0 : 1) + (guessRight ? 1 : 0)), dirBias: 0, swingMult: 1 };
  }

  if (!(Math.random() < commitRateFor(type, { balls, strikes }))) {
    // 張らなかった打席は従来どおりの読み合い
    return { level: guessRight ? 1 : 0, dirBias: 0, swingMult: 1 };
  }

  if (type === 'D') {
    // 球種にヤマを張る。当たれば強く振れるが外せば泳ぐ
    // `guessed` … 型の長所と短所（`typeTraitsAt` の rightGuess / wrongGuess）が当たり外れで効く
    return { level: guessRight ? 2 : -1, dirBias: 0, swingMult: 1, guessed: true, guessRight };
  }

  // B型・C型は「コース」を張る。待つ側は打席の頭で決め、その打席は変えない。
  // ⚠ C型は打ち分けの癖（引っ張り／流し）がその人に決まっている（`cSideOf`。2026-12-08）。
  //    打席ごとに内外を入れ替えると、引っ張りと流しが打ち消し合って打球の向きに個性が出なかった
  //    （全員をC型にしても 引っ張り37.8%・流し10.5% で、ほかの型と同じだった）
  const wait = type === 'C' ? cSideOf(player) : chooseWaitSide(sequence, player, batterEye);
  const b = band(col);
  const hit = b === wait;
  const missed = b === -wait;

  if (type === 'C') {
    // 方向を決めて待つ。内角を待てば引っ張り、外角を待てば流し打ち。
    // 準備は出来るが読みの利得はB型より小さく、代わりに打球方向が寄る。
    return { level: hit ? 1 : missed ? -1 : 0, dirBias: wait, swingMult: 1 };
  }
  // B型: コースを絞り切る。張った側は強く振り、逆のコースは見送る。
  // 「絞る」＝手を出す範囲を狭めることなので、四球と見逃しが増える
  return {
    level: hit ? 2 : missed ? -1 : 0, dirBias: 0,
    swingMult: hit ? B_ATTACK : missed ? B_TAKE : 1,
  };
}

// ============================================================
// 型ごとの長所と短所（いしだ 2026-12-08「それぞれ一長一短があるようにしたい」）。
//
// ⚠ 型をくじで決めるようにしたら（2026-12-07）、同じ能力の打者を型だけ替えて比べると
//    A型が打率・長打・三振のすべてで1位、D型がすべてで最下位、C型（長打の型）は本塁打がいちばん少なかった
//    （全員を1つの型にそろえて能力50で70日: OPS A .667 / B .655 / C .625 / D .629）。
//    下の表で、長所と短所・高さの得手不得手を付け、4つの型の OPS をそろえる（測り方は `batter-type-check`）。
//
//   A 直球対応 … 打率が高く三振が少ない／早打ちで四球が少なく、長打も少ない。高めの直球に強く、低めに落ちる変化球に泳ぐ
//   B コース狙い … 四球が多い／見逃し三振が多い。低めのボール球を追わないが、低めいっぱいの球に手が出ない
//   C 方向決め … 長打が多い／三振が多く打率が低い。引っ張りか流しかはその人の癖（`cSideOf`）。
//                低めをすくって長打にするが、高めの速い直球は打ち上げる（角度 +8°。読みや当たりは変えない）
//   D ヤマ張り … 読みが当たると長打、外すと凡退（当たり外れが大きい）。高めに浮いた変化球（抜け球）を逃さない
//
// ⚠ どれも**乱数を引かない**（振る確率・読みの点・当たりの強さ・打球の角度を動かすだけ）。
// ⚠ 采配の試合で人が狙い球を張ったときも、ここ（打者の体質）は効く。読みの張り方（`resolveAiBatterGuess`）だけが人の指示に替わる
// ============================================================

/**
 * 型の数の表。`all` はいつも、ほかは場面が当たったときだけ足す。
 *   swing … 振る確率の倍率 / level … 読みの点に足す / meet・power … 当たりの強さに足す / angle … 打球の角度に足す（度）
 */
export const TYPE_TRAITS = {
  A: {
    all: { swing: 1.06, power: -5 },
    highFastball: { meet: 4 },
    lowBreaking: { swing: 1.15, level: -1 },
  },
  B: {
    all: {},
    lowBall: { swing: 0.9 },
    lowEdgeStrike: { swing: 0.9 },
  },
  C: {
    all: { meet: -5, power: 6 },
    low: { power: 2, angle: 4 },
    highFastball: { angle: 8 },
  },
  D: {
    all: {},
    rightGuess: { power: 3 },
    wrongGuess: { meet: -6 },
    highBreaking: { power: 4 },
  },
};
// ⚠ 実測（全員を1つの型にそろえ、ミート・パワー・選球眼50で1シーズン×種2つ、型ごとに約10万打席。2026-12-08）:
//              打率  出塁率 長打率  OPS  長打力 三振%  四球%  本塁打%
//    A 直球対応  .241  .324  .318  .642  .077  17.2  10.1  1.18
//    B コース狙い .225  .337  .315  .652  .090  21.7  13.4  1.47
//    C 方向決め  .222  .320  .328  .649  .106  21.6  11.7  2.00
//    D ヤマ張り  .229  .327  .318  .645  .089  20.7  11.8  1.49
//    くじの割合（1:3:3:3）で混ぜた OPS .648。直す前は A .667・B .655・C .625・D .629（打球の向きを直す前の測り方）。
// ⚠ **三振を増やす数は一人用の三振率を見て決める**。低めいっぱいの見逃し ×0.8・C型の高めの直球の読み −1 にしたら、
//    一人用の check:season の三振率が 25.1%（上限 23.5%）を越えた。いまの数で 23.2%。
//    数を変えたら同じ測り方で、4つの OPS の差が .010 前後に収まるか確かめること（1シーズン×種2つ。70日では ±.01 ぶれる）

const traitsOf = (type) => TYPE_TRAITS[type] || {};

const isSide = (v) => v === 1 || v === -1;
/** 名前と id から決まる癖（引っ張り7割） */
const cSideByHash = (player) => (playerHash('cSide', player) % 100 < 70 ? 1 : -1);

/**
 * C型の打ち分けの癖（+1 引っ張り / −1 流し）。選手が覚えていればそれ（`batting.cSide`）、無ければ名前と id から決まる。
 * ⚠ 前は毎回 id と名前から求めるだけだったので、試合をした後に id を振り直すと癖が引き直されて、引っ張り型が
 *    流し型に変わることがあった（監査26）。**id を振り直す所は、その前に `pinCSide` で覚えさせる**
 *    （いまは一人用のトレード `TradeScreen.jsx`）。覚えていない選手は今までどおり id と名前から決まる
 *    （足すだけの項目。保存の版は上げない。オンラインのビューは `batting` をそのまま載せるので、画面も同じ値を読む）。
 * ⚠ 生まれたとき（`assignBatterType`）に覚えさせないこと。世界を作るとき、企業・独立の選手は生まれた後に id を
 *    付け直すので、生まれたときの id で覚えるとC型の約17%（種 20261123 で 4743人のうち 822人）の癖が今と入れ替わり、
 *    固定の種の結果（`check:replay`）がオンラインで変わる。覚えさせるのは「試合をした後の振り直し」の前だけ
 */
export function cSideOf(player) {
  const own = player?.batting?.cSide;
  return isSide(own) ? own : cSideByHash(player);
}

/**
 * いまの癖を選手に覚えさせる（`batting.cSide`。持っていれば触らない）。**id や名前を変える前に呼ぶ**。
 * @returns 覚えさせたら true
 */
export function pinCSide(player) {
  if (!player?.batting || isSide(player.batting.cSide)) return false;
  player.batting.cSide = cSideByHash(player);
  return true;
}

/**
 * その1球に掛かる、型の長所と短所（高さ・球種・ゾーンの内外・読みの当たり外れで決まる）。
 * @param {{type:string, row:number, inZone:boolean, isBreaking:boolean, guessRight?:boolean, guessed?:boolean}} s
 * @returns {{swing:number, level:number, meet:number, power:number, angle:number}}
 */
export function typeTraitsAt({ type, row = 2, inZone = true, isBreaking = false, guessRight = false, guessed = false }) {
  const t = traitsOf(type);
  const out = { swing: 1, level: 0, meet: 0, power: 0, angle: 0 };
  const add = (x) => {
    if (!x) return;
    out.swing *= x.swing ?? 1;
    out.level += x.level ?? 0;
    out.meet += x.meet ?? 0;
    out.power += x.power ?? 0;
    out.angle += x.angle ?? 0;
  };
  const high = row <= 1;
  const low = row >= 3;
  add(t.all);
  if (high && !isBreaking) add(t.highFastball);
  if (high && isBreaking) add(t.highBreaking);
  if (low && isBreaking) add(t.lowBreaking);
  if (low) add(t.low);
  if (low && !inZone) add(t.lowBall);
  if (row === 3 && inZone) add(t.lowEdgeStrike);
  if (guessed) add(guessRight ? t.rightGuess : t.wrongGuess);
  return out;
}
