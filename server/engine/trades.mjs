// トレード（人の申し込みと返事・CPUの判断・CPU同士とCPUからの提案・成立）。入口は `server/leagueEngine.mjs`。
import '../engine-bootstrap.mjs';
import { TEAMS_DATA } from '../../src/teams-data.js';
import { SEASON_PHASES } from '../../src/season/seasonManager.js';
import {
  tradeShortfall,
  cpuTradeDecision,
  MAX_OPEN_TRADES,
  assertTradeAllowed,
  shortfallText,
  canRespond,
  canCounter,
} from '../../src/online/trades.js';
import { tradeJudgeForLeague } from '../tradeJudge.mjs';
import { rosterRoles } from '../../src/online/tradeThoughts.js';
import { givingTradeValues, tradeStrengthGap, squadStrength } from '../../src/online/tradeSearch.js';
import {
  dateKey as cpuDateKey,
  CPU_TRADE_LAST_MONTH,
  dayRoll,
  CPU_TRADE_EVERY,
  pickTradeMover,
  planCpuTrade,
  partnerOrder,
  CPU_OFFER_EVERY,
  liveOfferMemo,
  CPU_OFFER_MIN_HUMAN_GAIN,
  CPU_OFFER_VALUE_FLOOR,
  rememberOffer,
  offerPitch,
  offerExpiry,
  CPU_OFFER_DAYS,
} from '../cpuTrades.mjs';
import { teamLabelIn, pushInbox, recordTransaction, moveOf, pruneTrades } from '../social.mjs';
import { TRADE_NOTE_MAX, cleanText } from '../../src/online/social.js';
import { requireOnline } from '../../src/online/shared.js';
import { tradeFactorFor, staffOf, effectiveStaffModes } from '../coachEngine.mjs';
import { tradeEagerness } from '../../src/online/teamPolicy.js';
import { refreshTeamPlan } from './roster.mjs';
import { memberTeam, assertNoPendingPack, hasPendingPack } from './shared.mjs';

/**
 * CPU球団 `to` の返事（`cpuTradeDecision`）。提案のときと、CPUの逆提案を受けるときに使う。
 */
export function cpuDecisionFor(league, fromTeam, to, offerIds, wantIds, judge = tradeJudgeForLeague(league), { addCounter = false } = {}) {
  const theirs = TEAMS_DATA[to];
  // ⚠ CPU球団の監督の見る目（育成なら若手を高く、勝負なら主力の年齢を高く）
  const factor = tradeFactorFor(league, to);
  const decision = cpuDecisionCore(league, fromTeam, to, offerIds, wantIds, judge, theirs, factor, addCounter);
  // 受けなかったときの値段の内訳（要望 #12 案C）。事情を抜いた値段は監督の見る目こみ（判断と同じ物差し）
  const base = (players, ids) =>
    players
      .filter((p) => ids.includes(p.id))
      .reduce((a, p) => a + Math.max(1, judge.valueOf(p) * factor(p)), 0);
  // ⚠ 片側が空の提案には出さない（「あと100%」のような意味のない数字になる）
  if (offerIds.length && wantIds.length) decision.shortfall = tradeShortfall({
    gain: decision.gain,
    loss: decision.loss,
    gainBase: base(fromTeam.players, offerIds),
    lossBase: base(theirs.players, wantIds),
  });
  return decision;
}

/**
 * 案B（要望 #12）で足してもらう候補: 提案した側の、名簿から推定した主力でない選手（`rosterRoles`）。
 * ⚠ 人の球団は自分で打順・ローテ・抑えを組む。推定の一番手と実際の起用が違うと、いま先発させている
 *    選手が「控え」に見えて足す候補に入るので、実際の起用（打順・先発ローテ・抑え）に居る選手も除く
 *    （2026-11-29 監査）
 */
export function counterAddPool(team) {
  const roles = rosterRoles(team.players);
  const inUse = new Set([
    ...(team.lineupSettings?.battingOrder || []).map((e) => e.playerId),
    ...(team.pitchingRotation?.starters || []),
    team.pitchingRotation?.closer,
  ]);
  return team.players.filter((p) => p.isActive !== false && roles.get(p.id) !== 'main' && !inUse.has(p.id));
}

function cpuDecisionCore(league, fromTeam, to, offerIds, wantIds, judge, theirs, factor, addCounter) {
  // 案B（要望 #12）で足してもらう候補（`counterAddPool`）。⚠ 人の提案への最初の返事だけ（逆提案は1回だけ）
  const addPool = addCounter ? counterAddPool(fromTeam) : null;
  // ⚠ 値段は**画面に出すものと同じ関数**（`tradeJudge`。素質・いまの力・成績・
  //    その球団の事情）。ここだけ変えると、見込みメーターが「受けるはず」と
  //    出したのに断られる
  // ⚠ `judge` は名簿が変わっていない間だけ使い回せる（球団の事情を名簿ごとに覚える）。
  //    1日のCPUトレード（`runCpuTrades`）は1回作って渡し、交換が成立したら作り直す
  // ⚠ 検査（`human-trade-probe`・`online-trade-check`）もこの関数で判断させる（値段の式を写さない）
  return cpuTradeDecision({
    // 受け取る選手（こちらが出す選手）は、相手の事情を抜いた値段で見る。
    valueOf: (player) => judge.valueOf(player) * factor(player),
    // ⚠ **その球団で出番があるかを乗せる**（いしだ 2026-11-24「トレードは…選手に活躍の場を
    //    与える場にすべきです。もっとも得点が高いのは、余剰戦力が相手チームでレギュラーに
    //    なれる場合です」）。持ち場の一番になれるなら満額（+`PLAYING_TIME_BONUS`＝50%）、
    //    控え止まりなら上乗せ0。画面の見込みメーター（`TradeScreen.jsx`）とアプリも同じ関数
    //    （`givingTradeValues`）。何人か受け取るときは1人ずつ順に足した分だけを数える
    //    ⚠ **出す選手（`want`）を抜いた名簿で測ること**。1対1は同じ持ち場の交換になりやすく、
    //       抜く前の名簿で測ると「いま居る主力（これから出す本人）に勝てないから控え止まり」と
    //       判定され、上乗せが入るべき交換にほとんど入らなかった。逆提案は差し替えた顔ぶれで測り直す
    giveValuesOf: (players, want) =>
      givingTradeValues(
        (theirs.players || []).filter((p) => !(want || []).includes(p.id)),
        players,
        (player) => judge.valueOf(player) * factor(player),
      ),
    // 自分が出す選手は、その球団の事情こみ（抜けると穴が空く選手ほど高い）
    valueOfOwn: (player) => judge.valueOf(player, to) * factor(player),
    // まとめて出すときは、まとめて抜けた穴で値段を付ける（`needFactors`）。
    // ⚠ 穴は**交換の後の名簿**（もらう選手が入った後）で測る（要望 #12 案A）。画面の見込みメーターと
    //    アプリも同じ（`setTradeValues` に出す選手を渡す）
    lossOf: (players, inIds = offerIds) =>
      judge
        .setValuesOf(players, to, fromTeam.players.filter((p) => inIds.includes(p.id)))
        .map((v, i) => v * factor(players[i])),
    addPool,
    fromPlayers: fromTeam.players,
    toPlayers: theirs.players,
    offerIds,
    wantIds,
    // ⚠ 交換で開く戦力の差（画面の見込みメーターも同じ式で出す。`tradeSearch.js`）
    strengthGap: (give, get) =>
      tradeStrengthGap(fromTeam.players, theirs.players, give, get),
  });
}

/**
 * お知らせに添える交換の中身（受け取る人から見た「出す・来る」）。`side` は受け取る人の側（'from' か 'to'）。
 * ⚠ 名前は**動く前の名簿**から引く（成立の後に引くと、移った選手が見つからない）。
 *    以前のお知らせは「〜とのトレードが成立しました」だけで、誰が動いたのかは取引の記録を開くまで分からなかった
 */
function dealNamesText(trade, side, { done = false } = {}) {
  const names = (team, ids) =>
    (ids || [])
      .map((id) => TEAMS_DATA[team]?.players.find((p) => p.id === id)?.name)
      .filter(Boolean)
      .join('・');
  const fromGives = names(trade.fromTeam, trade.offer);
  const toGives = names(trade.toTeam, trade.want);
  const [gives, gets] = side === 'from' ? [fromGives, toGives] : [toGives, fromGives];
  const parts = [
    `${done ? '出した' : '出す'}: ${gives || 'なし'}`,
    `${done ? '来た' : '来る'}: ${gets || 'なし'}`,
  ];
  return `（${parts.join('／')}）`;
}

/**
 * トレードを提案する。相手は**CPU球団でもよい**。
 *
 * ⚠ **CPU球団はその場で答える**。返事を待つ相手が居ないので、提案した瞬間に
 *    受ける／逆提案／断るのどれかが決まる（`cpuTradeDecision`）。
 *    以前は参加者の球団だけを相手にしていたが、1人で遊んでいる間は
 *    トレードがまったく使えなかった。
 * ⚠ **断ったときは記録を残さないこと**。断られた提案が一覧に残ると、
 *    同じものを押し直せてしまう。理由をそのまま返して画面に出す。
 * ⚠ 抱えられる提案の数に上限を置く（`MAX_OPEN_TRADES`）。無制限だと
 *    相手の画面を埋められる。
 * ⚠ **人が出す提案に時間の期限は無い**。消えるのは返事（受ける・断る）・提案した側の取り下げ（`reject`）と、
 *    成り立たなくなったとき（選手が移籍・退団した、オーナーが替わった）・年度更新（`pruneTrades`）。
 *    人の提案の画面の注記に「期限」と書かないこと（再監査 A4）。
 *    ⚠ 期限があるのは**CPUから人の球団への提案だけ**（`CPU_OFFER_DAYS` 日。`runCpuTrades` が取り下げる）。年度更新で消えるのは、能力も年齢も
 *    変わった後に古い条件で成立させないため（いしだ承認の改善案 A1）。
 * ⚠ ひとこと（`note`）は人の球団宛てのときだけ残す。CPU球団はその場で答えるので読む人が居ない。
 */
/** ⚠ **ストーブリーグ（`phase.stove`）の間はトレードしない**（いしだ 2026-12-12。取れる人数が動くため） */
const assertNotStove = (league) =>
  requireOnline(!league.phase?.stove, 'ストーブリーグの間はトレードできません', 409);

export function openTrade(league, userId, { to, offer, want, note }, now) {
  assertNotStove(league);
  league.trades = league.trades || [];
  const mine = memberTeam(league, userId);
  requireOnline(
    (league.season.settings.teamNames || []).includes(to),
    '相手の球団が見つかりません',
    409,
  );
  requireOnline(to !== mine.member.teamName, '自分の球団とはトレードできません');
  // ⚠ 参加者が居なければCPU球団。`to`（相手のuserId）は null で持つ
  const partner = (league.members || []).find((m) => m.teamName === to);
  const theirs = TEAMS_DATA[to];
  requireOnline(theirs, '相手の球団が見つかりません', 409);
  // ⚠ 相手はCPU球団のこともある（`partner` は null）。球団名で確かめる
  assertNoPendingPack(league, [mine.member.teamName, to]);
  requireOnline(
    league.trades.filter((t) => t.from === userId).length < MAX_OPEN_TRADES,
    `出せる提案は同時に${MAX_OPEN_TRADES}件までです`,
    409,
  );
  const offerIds = (offer || []).map(Number);
  const wantIds = (want || []).map(Number);
  assertTradeAllowed(mine.team, theirs, offerIds, wantIds);
  const message = tradeNote(note);
  const id = `trade-${(league.tradeSeq = (league.tradeSeq || 0) + 1)}`;
  const trade = {
    id,
    from: userId,
    fromTeam: mine.member.teamName,
    to: partner ? partner.userId : null,
    toTeam: to,
    offer: offerIds,
    want: wantIds,
    // ⚠ 手番を持っている側だけが返事をする。両方が同時に受けられると二重に成立する
    turn: 'to',
    countered: false,
    createdAt: now,
    updatedAt: now,
    ...(partner && message ? { note: message } : {}),
  };
  if (partner) {
    league.trades.push(trade);
    // 相手（人）に知らせる。⚠ 以前は CPU からの提案だけがお知らせに載り、人からの提案は
    //    左メニューの数字でしか分からなかった（返事の期限が無いぶん、気づかないと放っておかれる）
    pushInbox(
      league,
      partner.userId,
      {
        type: 'tradeOffered',
        tradeId: id,
        text: `${teamLabelIn(league, mine.member.teamName)}からトレードの提案が届きました${dealNamesText(trade, 'to')}`,
      },
      now,
    );
    return { id, status: 'offered' };
  }
  // --- CPU球団はその場で答える
  const decision = cpuDecisionFor(league, mine.team, to, offerIds, wantIds, undefined, { addCounter: true });
  if (decision.action === 'accept') {
    applyTrade(league, trade, now);
    return { id, status: 'accepted' };
  }
  if (decision.action === 'counter') {
    // ⚠ 逆提案も**提案した側から見た形**で持つ（`offer` は `fromTeam` が出す）
    trade.want = decision.want;
    // 案B: もらう選手はそのままで、出す選手を1人足してもらう形（`decision.offer`）
    if (decision.offer) trade.offer = decision.offer;
    // 元の形で何が足りなかったか（要望 #12 案C）。逆提案のひとことの欄に出す
    const why = shortfallText(decision.shortfall);
    if (why) trade.replyNote = `元の形では${why}`;
    assertTradeAllowed(mine.team, theirs, trade.offer, trade.want);
    trade.countered = true;
    trade.turn = 'from';
    trade.updatedAt = now;
    league.trades.push(trade);
    return { id, status: 'countered' };
  }
  // ⚠ 断られたら**何も残さない**。`requireOnline` で画面に理由を出す
  requireOnline(
    decision.reason !== 'lopsided',
    `${teamLabelIn(league, to)} は、この交換ではそちらの戦力ばかり上がるので応じませんでした。もらう選手を見直してください`,
    409,
    'trade',
  );
  const why = shortfallText(decision.shortfall);
  requireOnline(
    false,
    `${teamLabelIn(league, to)} はこの内容では応じませんでした。${why ? `${why}。` : ''}出す選手を足すか、もらう選手を見直してください`,
    409,
    'trade',
  );
}

/**
 * トレードに返事をする。`action` は `accept` / `counter` / `reject`。
 *
 * ⚠ **成立のときに中身をもう一度確かめる**。提案から返事までの間に、選手が
 *    別のトレードで移っていることがある。提案のときに見ただけだと、居ない
 *    選手を動かして名簿が壊れる。
 * ⚠ 逆提案は**最初の返事のときだけ**（`canCounter`）。投げ返しが続くと終わらない。
 * ⚠ 断るのは**どちらの側からでも**できる（取り下げも兼ねる）。
 */
export function respondTrade(league, userId, { tradeId, action, offer, want, note }, now) {
  if (action !== 'decline') assertNotStove(league);
  league.trades = league.trades || [];
  const trade = league.trades.find((t) => t.id === tradeId);
  requireOnline(trade, 'そのトレードはもうありません', 409);
  requireOnline(
    trade.from === userId || trade.to === userId,
    'このトレードの当事者ではありません',
    403,
  );
  const drop = () => {
    league.trades = league.trades.filter((t) => t.id !== tradeId);
  };
  // 相手（人）に知らせる。⚠ 文はここで作る（PC とアプリが同じ文を出す）
  const mine = trade.from === userId;
  const otherId = mine ? trade.to : trade.from;
  const myLabel = teamLabelIn(league, mine ? trade.fromTeam : trade.toTeam);
  const tell = (type, text) =>
    otherId && pushInbox(league, otherId, { type, tradeId: trade.id, text }, now);
  // 知らせを受け取る人の側（中身の「出す・来る」をその人から見て書く）
  const otherSide = mine ? 'to' : 'from';
  if (action === 'reject') {
    drop();
    // ⚠ 断るのはどちらの側からでもできる。提案した側が引いたのなら「取り下げ」
    if (mine) tell('tradeWithdrawn', `${myLabel}がトレードの提案を取り下げました${dealNamesText(trade, otherSide)}`);
    else tell('tradeRejected', `${myLabel}がトレードの提案を断りました${dealNamesText(trade, otherSide)}`);
    return { status: 'rejected' };
  }
  requireOnline(canRespond(trade, userId), 'いまは相手の返事待ちです', 409);
  const fromTeam = TEAMS_DATA[trade.fromTeam];
  const toTeam = TEAMS_DATA[trade.toTeam];
  requireOnline(fromTeam && toTeam, '球団が見つかりません', 409);

  if (action === 'counter') {
    requireOnline(
      canCounter(trade, userId),
      '逆提案は1回までです。受けるか断るかを選んでください',
      409,
    );
    // ⚠ 逆提案も**提案した側から見た形**で持つ（`offer` は `fromTeam` が出す）。
    //    向きを変えると、成立のときにどちらが誰を出すのか分からなくなる
    const offerIds = (offer || []).map(Number);
    const wantIds = (want || []).map(Number);
    assertTradeAllowed(fromTeam, toTeam, offerIds, wantIds);
    trade.offer = offerIds;
    trade.want = wantIds;
    trade.countered = true;
    trade.turn = 'from';
    trade.updatedAt = now;
    // ⚠ **CPUからの提案への逆提案は、CPUがその場で答える**（返事を待つ人が居ない）。判断は人の提案と
    //    同じ `cpuDecisionFor`（人の球団が「出す・もらう」側として見る）。受ければ成立、受けなければ断る
    if (trade.from === null) {
      assertNoPendingPack(league, [trade.fromTeam, trade.toTeam]);
      const answer = cpuDecisionFor(league, toTeam, trade.fromTeam, trade.want, trade.offer);
      // ⚠ 応じないときは例外で返す（命令ごと取り消されるので、元の提案がそのまま残る）
      requireOnline(
        answer.action === 'accept',
        `${teamLabelIn(league, trade.fromTeam)} はこの逆提案には応じませんでした。元の提案のまま受けるか、断ってください`,
        409,
        'trade',
      );
      drop();
      applyTrade(league, trade, now);
      return { status: 'accepted' };
    }
    const reply = tradeNote(note);
    if (reply) trade.replyNote = reply;
    else delete trade.replyNote;
    tell('tradeCountered', `${myLabel}からトレードの逆提案が届きました${dealNamesText(trade, otherSide)}`);
    return { status: 'countered' };
  }

  requireOnline(action === 'accept', 'トレードの操作が不正です');
  // ⚠ **CPUの逆提案を受けるときは、いまの名簿でもう一度CPUに判断させる**。提案に期限は無く、
  //    逆提案を取っておいて別のトレードや成長で名簿を変えてから受けると、戦力の開きの線
  //    （`STRENGTH_GAP_LIMIT`）や値段を回り込めた（監査 2026-11-14）。
  //    応じなくなったら成立させない（提案は残すので、断って出し直してもらう）
  // ⚠ CPUからの提案を受けるときも、いまの名簿でもう一度CPUに判断させる（同じ理由）。
  //    人の球団（`toTeam`）が出す・もらう側として見る
  // `human` は人の球団、`cpu` はCPU球団の名前、`give`・`get` は人の球団が出す・もらう選手
  const rejudge = (human, cpu, give, get, message) => {
    assertNoPendingPack(league, [trade.fromTeam, trade.toTeam]);
    assertTradeAllowed(fromTeam, toTeam, trade.offer, trade.want);
    const again = cpuDecisionFor(league, human, cpu, give, get);
    requireOnline(again.action === 'accept', message, 409, 'trade');
  };
  if (trade.to === null)
    rejudge(
      fromTeam,
      trade.toTeam,
      trade.offer,
      trade.want,
      `${teamLabelIn(league, trade.toTeam)} は、名簿や選手の力が変わったので、この逆提案ではもう応じません。断ってから出し直してください`,
    );
  if (trade.from === null)
    rejudge(
      toTeam,
      trade.fromTeam,
      trade.want,
      trade.offer,
      `${teamLabelIn(league, trade.fromTeam)} は、名簿や選手の力が変わったので、この提案をもう続けません。断って閉じてください`,
    );
  drop();
  // ⚠ 名前は動く前に引く
  const acceptedDeal = dealNamesText(trade, otherSide, { done: true });
  applyTrade(league, trade, now);
  tell('tradeAccepted', `${myLabel}とのトレードが成立しました${acceptedDeal}`);
  return { status: 'accepted' };
}

/**
 * CPU球団が自分から動くトレード。シーズン中（7月まで）の1日の終わりに呼ぶ。
 *   1. 期限の過ぎたCPUからの提案を取り下げる
 *   2. CPU同士の交換（平均 `CPU_TRADE_EVERY` 日に1回、1組）
 *   3. 人の球団への提案（球団ごとに平均 `CPU_OFFER_EVERY` 日に1回。未返事のCPUからの提案は1件まで）
 * ⚠ 受ける側の判断は人の提案と同じ `cpuDecisionFor`（値段の上乗せと戦力の開きの線）。
 *    人の球団への提案は「人がこれを出したら受ける」ものだけ（受けたときにもう一度同じ判断を通す）。
 * ⚠ 初期メンバーの入れ替え待ちの球団（`hasPendingPack`）は相手にしない。
 */
export function runCpuTrades(league, now) {
  const season = league.season;
  const { month } = season.currentDate || {};
  league.trades = league.trades || [];
  // 期限切れ（日付が期限を過ぎた）CPUからの提案
  const today = cpuDateKey(season.currentDate);
  const expired = league.trades.filter((t) => t.from === null && t.expires && today > t.expires);
  if (expired.length) {
    league.trades = league.trades.filter((t) => !expired.includes(t));
    for (const t of expired)
      pushInbox(
        league,
        t.to,
        {
          type: 'tradeWithdrawn',
          tradeId: t.id,
          text: `${teamLabelIn(league, t.fromTeam)}からのトレードの提案は、期限が過ぎたため取り下げられました`,
        },
        now,
      );
  }
  if (league.phase || season.phase !== SEASON_PHASES.REGULAR_SEASON || !(month <= CPU_TRADE_LAST_MONTH)) return;
  const names = (season.settings.teamNames || []).filter(
    (n) => TEAMS_DATA[n] && !hasPendingPack(league, n),
  );
  const humans = new Map((league.members || []).map((m) => [m.teamName, m.userId]));
  const cpus = names.filter((n) => !humans.has(n));
  // ⚠ トレードを監督に任せた人の球団（おるすばん中も。`effectiveStaffModes`）は、CPU同士の交換に
  //    CPU と同じ形で加わる（言い出す・受ける）。CPU からの提案も届き、監督が受ける（下の人の球団への提案）
  const staffTraders = names.filter((n) => {
    const member = humans.has(n) && (league.members || []).find((m) => m.teamName === n);
    return !!member && effectiveStaffModes(league, member).trade === 'delegate';
  });
  const traders = [...cpus, ...staffTraders];
  // 任された監督が受けてよい交換: 求められるのは人の余り（打順・ローテ・抑えに居ない、主力でない選手）だけで、
  // 受けた後に人の戦力が `CPU_OFFER_MIN_HUMAN_GAIN` 以上伸びるもの（CPU から人への提案と同じ線。
  // いしだ 2026-12-02「主力を求める提案は魅力がない」）。言い出す側の人の球団は、伸びる案しか言い出さない
  const staffSafe = (human, other, give, get) => {
    const mine = TEAMS_DATA[human].players;
    const pool = new Set(counterAddPool(TEAMS_DATA[human]).map((p) => p.id));
    if (!get.every((id) => pool.has(id))) return false;
    const next = [...mine.filter((p) => !get.includes(p.id)), ...TEAMS_DATA[other].players.filter((p) => give.includes(p.id))];
    return squadStrength(next) - squadStrength(mine) >= CPU_OFFER_MIN_HUMAN_GAIN;
  };
  // ⚠ 名簿の写しと値段の道具は**くじが当たってから**作り、交換が成立したら作り直す。
  //    以前は毎日（トレードの無い日も）作り、`cpuDecisionFor` の呼ぶたびにも作り直していた。
  //    また CPU同士の交換のあとも古い名簿（`applyTrade` は名簿の配列を差し替える）のまま
  //    人の球団への提案を組んでいたので、出て行った選手を出す提案を作れた
  let teams = null;
  let judge = null;
  const fresh = () => {
    if (!teams) {
      teams = Object.fromEntries(names.map((n) => [n, TEAMS_DATA[n].players]));
      judge = tradeJudgeForLeague(league);
    }
  };
  const allowed = (fromName, toName, give, get) => {
    try {
      assertTradeAllowed(TEAMS_DATA[fromName], TEAMS_DATA[toName], give, get);
      return true;
    } catch {
      return false;
    }
  };
  // --- CPU同士
  if (traders.length >= 2 && dayRoll(league, 'cpu-trade') < 1 / CPU_TRADE_EVERY) {
    // 言い出す球団は監督の編成の方針で選ばれやすさが違う（積極補強ほど言い出す。先方要望 #9）
    const from = pickTradeMover(league, traders, (name) => tradeEagerness(staffOf(league, name).manager));
    fresh();
    const plan = planCpuTrade({
      from,
      teams,
      partners: partnerOrder(league, from, traders, 'cpu'),
      valueOf: (p) => judge.valueOf(p),
      // 相手のCPUが、人の提案と同じ判断で受けるか
      // ⚠ 相手がトレードを任された人の球団なら、CPU から人への提案と同じ守り（`staffSafe`）も通す
      accept: (partner, give, get) =>
        allowed(from, partner, give, get) &&
        (!humans.has(partner) || staffSafe(partner, from, give, get)) &&
        cpuDecisionFor(league, TEAMS_DATA[from], partner, give, get, judge).action === 'accept',
    });
    if (plan) {
      const id = `trade-${(league.tradeSeq = (league.tradeSeq || 0) + 1)}`;
      const staff = [from, plan.partner].filter((n) => humans.has(n));
      const after = applyTrade(
        league,
        { id, from: null, fromTeam: from, to: null, toTeam: plan.partner, offer: plan.give, want: plan.get, turn: 'to', countered: false, ...(staff.length ? { staff } : {}) },
        now,
      );
      // 任せた人には、監督がまとめたことを知らせる
      for (const team of staff) {
        const other = team === from ? plan.partner : from;
        const gives = (team === from ? after.moving : after.coming).map((p) => p.name).join('・');
        const gets = (team === from ? after.coming : after.moving).map((p) => p.name).join('・');
        const away = league.members.find((m) => m.teamName === team)?.away;
        pushInbox(
          league,
          humans.get(team),
          { type: 'tradeAccepted', text: `${away ? 'おるすばんの間に、' : ''}監督が${teamLabelIn(league, other)}とのトレードをまとめました（出した: ${gives}／来た: ${gets}）` },
          now,
        );
      }
      // 名簿が変わったので、次に使うときに作り直す
      teams = null;
      judge = null;
    }
  }
  // --- 人の球団への提案
  for (const [teamName, userId] of humans) {
    if (!names.includes(teamName) || !cpus.length) continue;
    if (league.trades.some((t) => t.from === null && t.to === userId)) continue;
    if (dayRoll(league, `cpu-offer:${teamName}`) >= 1 / CPU_OFFER_EVERY) continue;
    // ⚠ 釣り合う案を持たない球団も多い（その日の名簿で3〜4割）ので、その日の順にCPUを見て
    //    最初に案が見つかった球団が言い出す（1回の判断は数十ミリ秒）
    const order = [...cpus].sort(
      (a, b) => dayRoll(league, `cpu-offer-from:${teamName}:${a}`) - dayRoll(league, `cpu-offer-from:${teamName}:${b}`),
    );
    fresh();
    let from = null;
    let plan = null;
    // ⚠ 人の同じ選手を続けて求めない。どのCPUからでも、求めてから `CPU_OFFER_MEMO_DAYS` 日は
    //    その選手を求める提案を出さない（以前は同じCPUだけを避けたので、別のCPUが人の同じ主力を
    //    続けて欲しがれた。判断7、いしだ 2026-11-20）。覚えは `league.cpuOfferMemo`（日付つき）
    const avoid = new Set(liveOfferMemo(league).filter((m) => m.team === teamName).map((m) => m.id));
    // ⚠ 求めるのは**人の余り**（打順・ローテ・抑えに居ない、名簿から見ても主力でない選手）だけ。
    //    人の主力を求める提案は、釣り合っていても受ける理由が無い（いしだ 2026-12-02「全然魅力的でない」。
    //    直前は人の値段順2〜4位を求める案が7件中5件）。余りなら人は痛くなく、CPUでは出番がある
    const wantPool = new Set(counterAddPool(TEAMS_DATA[teamName]).map((p) => p.id));
    for (const cpu of order) {
      plan = planCpuTrade({
        from: cpu,
        avoid,
        wantPool,
        minPartnerGain: CPU_OFFER_MIN_HUMAN_GAIN,
        teams,
        partners: [teamName],
        valueOf: (p) => judge.valueOf(p),
        // ⚠ 人の側から見ても釣り合う案だけ（戦力の開きを両向きに見る・値段が見合う）。
        //    以前は人の一番手を若い控え1人で取る案ばかり届いた（いしだ 2026-11-20）
        balanced: true,
        fair: (partner, give, get) => {
          const pick = (team, ids) => TEAMS_DATA[team].players.filter((p) => ids.includes(p.id));
          const offered = pick(cpu, give).reduce((a, p) => a + judge.valueOf(p), 0);
          // ⚠ 人の側の穴も交換の後の名簿で測る（CPUの返事と同じ。要望 #12 案A）
          const lost = judge
            .setValuesOf(pick(partner, get), partner, pick(cpu, give))
            .reduce((a, v) => a + v, 0);
          return offered >= lost * CPU_OFFER_VALUE_FLOOR;
        },
        // 人がこの内容で出したら、CPUが受けるか（受けたときも同じ判断を通す。`respondTrade`）
        accept: (partner, give, get) =>
          allowed(cpu, partner, give, get) &&
          cpuDecisionFor(league, TEAMS_DATA[partner], cpu, get, give, judge).action === 'accept',
      });
      if (plan) {
        from = cpu;
        break;
      }
    }
    if (!plan) continue;
    rememberOffer(league, teamName, plan.get);
    const pickIds = (team, ids) => ids.map((id) => TEAMS_DATA[team].players.find((p) => p.id === id)).filter(Boolean);
    const note = offerPitch({ give: pickIds(from, plan.give), get: pickIds(teamName, plan.get), need: plan.need, fills: plan.fills });
    const id = `trade-${(league.tradeSeq = (league.tradeSeq || 0) + 1)}`;
    league.trades.push({
      id,
      // ⚠ CPUからの提案は `from` が null（提案した人が居ない）。`offer` は CPU が出す選手
      from: null,
      fromTeam: from,
      to: userId,
      toTeam: teamName,
      offer: plan.give,
      want: plan.get,
      turn: 'to',
      countered: false,
      createdAt: now,
      updatedAt: now,
      expires: offerExpiry(season.currentDate),
      // なぜこの交換か（人の提案のひとことと同じ欄に出る）
      ...(note ? { note: note.slice(0, TRADE_NOTE_MAX) } : {}),
    });
    // ⚠ **おるすばん中は監督が答える**（いしだ 2026-12-03「おるすばんは、監督が最適と思う行動をしたらいい」）。
    //    CPUからの提案は、人の側の戦力が `CPU_OFFER_MIN_HUMAN_GAIN` 以上伸び、求めるのは人の余り
    //    （打順・ローテ・抑えに居ない選手）だけの案なので、監督は受ける。受けるときは人が押したのと
    //    同じ道（`respondTrade`。いまの名簿でCPUにもう一度判断させる）を通す。応じなくなっていたら、
    //    提案はそのまま残す（期限で取り下げられる）。以前は誰も答えず、期限で消えるだけだった
    //    トレードを任された監督（「任せる」。`staffTraders`）も同じく受ける
    const member = league.members.find((m) => m.userId === userId);
    if (member?.away || staffTraders.includes(teamName)) {
      const gets = pickIds(from, plan.give).map((p) => p.name).join('・');
      const gives = pickIds(teamName, plan.get).map((p) => p.name).join('・');
      let accepted = false;
      try {
        accepted = respondTrade(league, userId, { tradeId: id, action: 'accept' }, now)?.status === 'accepted';
      } catch {
        accepted = false;
      }
      if (accepted) {
        pushInbox(
          league,
          userId,
          {
            type: 'tradeAccepted',
            text: `${member?.away ? 'おるすばんの間に、' : ''}監督が${teamLabelIn(league, from)}からのトレードの提案を受けました（出した: ${gives}／来た: ${gets}）`,
          },
          now,
        );
        teams = null;
        judge = null;
        continue;
      }
    }
    pushInbox(
      league,
      userId,
      { type: 'tradeOffered', tradeId: id, text: `${teamLabelIn(league, from)}からトレードの提案が届きました（${CPU_OFFER_DAYS}日以内に返事を）` },
      now,
    );
  }
}

/** トレードに添えるひとこと（空なら null）。⚠ 長すぎれば断る（黙って切ると違う文が届く） */
function tradeNote(note) {
  if (note == null) return null;
  const { text, tooLong } = cleanText(note, TRADE_NOTE_MAX);
  requireOnline(!tooLong, `ひとことは${TRADE_NOTE_MAX}字までです`);
  return text || null;
}

/**
 * トレードを成立させる（選手を入れ替えて、経歴とお知らせに残す）。
 *
 * ⚠ **人が受けたときとCPUが受けたときで同じ処理を通すこと**。2か所に書くと、
 *    片方だけ経歴を残し忘れる・打順を組み直し忘れる、ということが起きる。
 * ⚠ 成立の直前に**もう一度**中身を確かめる（`assertTradeAllowed` と
 *    `assertNoPendingPack`）。提案から返事までの間に、選手が別のトレードで
 *    移っていたり、相手が途中参加の入れ替え待ちになっていたりする。
 */
function applyTrade(league, trade, now) {
  const fromTeam = TEAMS_DATA[trade.fromTeam];
  const toTeam = TEAMS_DATA[trade.toTeam];
  requireOnline(fromTeam && toTeam, '球団が見つかりません', 409);
  assertNoPendingPack(league, [trade.fromTeam, trade.toTeam]);
  const after = assertTradeAllowed(fromTeam, toTeam, trade.offer, trade.want);
  fromTeam.players = after.from;
  toTeam.players = after.to;
  // ⚠ 移った選手の経歴に残す。あとから「どの年にどこへ行ったか」を辿れるように
  for (const [players, label] of [
    [after.moving, trade.toTeam],
    [after.coming, trade.fromTeam],
  ])
    for (const player of players)
      player.careerHistory = [
        ...(player.careerHistory || []),
        { type: 'trade', year: league.season.year, label },
      ];
  // ⚠ **打順と投手起用を組み直す**。出した選手が打順に残ると試合が組めない
  refreshTeamPlan(league, trade.fromTeam);
  refreshTeamPlan(league, trade.toTeam);
  // 取引の記録（年ごと・日付つき。お知らせは20件で消えるので、こちらに残す）
  recordTransaction(
    league,
    {
      kind: 'trade',
      teams: [trade.fromTeam, trade.toTeam],
      // 相手がCPU球団だったか（その場で答えた）。CPUからの提案（`from` が null）も含む
      //    ⚠ 両方とも任された人の球団（`staff` が2つ）なら CPU は居ない
      cpu: (!trade.to || !trade.from) && !(trade.staff?.length === 2),
      // CPU球団どうしの交換（`runCpuTrades`）
      ...(!trade.to && !trade.from && !trade.staff ? { cpuOnly: true } : {}),
      // トレードを任された監督がまとめた（人の球団。`runCpuTrades`）
      ...(trade.staff ? { staff: trade.staff } : {}),
      moves: [
        ...after.moving.map((p) => moveOf(p, trade.fromTeam, trade.toTeam)),
        ...after.coming.map((p) => moveOf(p, trade.toTeam, trade.fromTeam)),
      ],
    },
    now,
  );
  // ⚠ 動いた選手を含むほかの提案は成り立たない。残すと「（移籍済み）」のまま枠を埋める
  //    （この提案はもう一覧から外してある。`respondTrade` は先に外してから呼ぶ）
  pruneTrades(league, TEAMS_DATA, now);
  league.notices.unshift({
    type: 'trade',
    year: league.season.year,
    teams: [trade.fromTeam, trade.toTeam],
    picks: [
      ...after.moving.map((p) => ({
        round: '移籍',
        name: p.name,
        playerId: p.id,
        team: trade.toTeam,
      })),
      ...after.coming.map((p) => ({
        round: '移籍',
        name: p.name,
        playerId: p.id,
        team: trade.fromTeam,
      })),
    ],
  });
  return after;
}
