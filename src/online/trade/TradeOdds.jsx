// トレード画面（PC）の値段の段・相手の考え・CPUの見込みのメーター。入口は `src/online/TradeScreen.jsx`。
import { createContext, useMemo, useContext } from 'react';
import { teamShort } from '../gameText.js';
import { tradeShortfall, shortfallText } from '../trades.js';
import { teamThoughts, thoughtsText, factorText } from '../tradeThoughts.js';
import {
  valueTiers,
  givingTradeValues,
  setTradeValues,
  tradeStrengthGap,
  tradeOdds,
  tradeRatio,
  tradeOddsBounds,
  TRADE_ODDS,
} from '../tradeSearch.js';

/**
 * 値段の段（高・中・低）。⚠ 段の境目は**リーグ全員**の値段で引く（表に出ている人だけで
 * 引くと、相手を変えるたびに同じ選手の段が変わる）。自球団の選手はビューに値段が無いので、
 * 球団の読み込みから id で引く。
 */
export const TierContext = createContext(() => null);

export function useTierOf(league) {
  return useMemo(() => {
    const values = new Map();
    for (const data of Object.values(league.teams))
      for (const p of data.roster || [])
        if (Number.isFinite(p.tradeValue)) values.set(p.id, p.tradeValue);
    const tier = valueTiers([...values.values()]);
    const valueOf = (player) => player?.tradeValue ?? values.get(player?.id);
    return Object.assign((player) => tier(valueOf(player)), { valueOf });
  }, [league.teams]);
}

export function ValueTier({ player }) {
  const tierOf = useContext(TierContext);
  const tier = tierOf(player);
  return tier ? (
    <span
      className={`online-trade-value is-${{ 高: 'high', 中: 'mid', 低: 'low' }[tier]}`}
    >
      {tier}
    </span>
  ) : (
    '—'
  );
}

const ODDS_HELP =
  'CPU球団は「受け取る選手の値段の合計が、出す選手の値段の合計の上乗せ分以上」なら受けます。' +
  '値段は素質（ドラフトと同じ見立て。若いほど高い）といまの持ち場での力を半々で見て、今季の成績で上下します。' +
  '相手が出す選手は、抜けると穴が空く主力ほど高くなります（控えが厚い持ち場なら上乗せはありません。何人かまとめてもらうと、まとめて空く穴で見ます）。' +
  'さらに、その選手が相手の球団で**持ち場の一番になれる**なら値段が上がります（控え止まりなら上がりません）。' +
  'トレードは活躍の場を与える場でもあるので、余っている選手が相手でレギュラーになれる形がいちばん通りやすくなります。' +
  'そこに監督の見る目（若手を高く見る・主力を高く見る など）が1人ずつかかるので、' +
  '境目の近くは「相手の監督しだい」です。足りないときは、あと少し（1割以内）なら、もらう選手はそのままで控えを1人足してほしいという逆提案が来ます。それより足りなければ、同じ持ち場（投手・捕手・内野・外野）の安い選手に替えた逆提案が来るか、断られます。' +
  'また、値段が釣り合っていても、交換のあとのスタメン・ローテ・中継ぎの力がそちらばかり上がる交換は断ります（弱い2人で強い1人を取る形など）。';

/**
 * 相手（CPU球団）の考えていること。⚠ 参加者の球団には出さない（人の考えは測れない）。
 *
 * ⚠ いしだ 2026-11-13「外野が欲しいのに内野を提案されたり。相手の考えていることを
 *    表示するのはどうでしょう？例えば、外野が足りない、投手が余ってるなど、そして
 *    総合点と余剰、不足、成績などから判断する」。
 * ⚠ **CPUが実際に使っている仕掛けだけを出すこと**（式は `tradeThoughts.js`）。
 *    弱い持ち場＝戦力の開き（`gapLimit`）で通りやすくなるところ、
 *    余り＝出し渋りの上乗せ（`needOf`）が乗らない選手。
 * ⚠ 相手を含む全球団の名簿が要る（順位を出すため）。読めた球団の中での順位で、
 *    読み込み中はその旨を出す（`ReinforcePanel` と同じ扱い）。
 */
export function ThoughtsPanel({ partner, theirRoster, league }) {
  const others = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(league?.teams || {})
          .filter(([name]) => name !== partner)
          .map(([name, data]) => [name, data.roster || []]),
      ),
    [league?.teams, partner],
  );
  const thoughts = useMemo(
    () => (theirRoster ? teamThoughts(theirRoster, others) : null),
    [theirRoster, others],
  );
  const expected = Math.max(0, (league?.total || 0) - 1);
  const loaded = Object.keys(others).length;
  // 読めなかった球団は待たない（`useLeagueWeak` と同じ）
  const pending = loaded + (league?.failed || 0) < expected;
  if (!thoughts) return null;
  // ⚠ **1球団も読めていないうちは順位を出さない**（比べる相手が居ないと
  //    どの持ち場も1位になり、「弱い持ち場は無い」と嘘が出る）
  if (!loaded)
    return (
      <section className="online-trade-thoughts" aria-label="相手の考えていること">
        <h4>相手の考えていること</h4>
        <p className="online-muted">各球団の名簿を読んでいます…</p>
      </section>
    );
  const easy = thoughts.spares.filter((g) => g.spare > 0).slice(0, 2);
  const hold = thoughts.spares.slice().sort((a, b) => b.hurt - a.hurt)[0];
  return (
    <section className="online-trade-thoughts" aria-label="相手の考えていること">
      <h4>相手の考えていること</h4>
      <p>{thoughtsText(thoughts, teamShort(partner))}</p>
      <dl className="online-trade-thoughts-list">
        <dt>弱い持ち場</dt>
        <dd>
          {thoughts.weak.length
            ? thoughts.weak
                .map((w) => `${w.slot.label}${w.rank}位`)
                .join(' · ')
            : '無い'}
        </dd>
        <dt>出しやすい</dt>
        <dd>
          {easy.length
            ? easy.map((g) => `${g.label}${g.spare}人`).join(' · ')
            : '無い（どの選手も出し渋る）'}
        </dd>
        <dt>出し渋る</dt>
        <dd>
          {hold?.hurt
            ? `${hold.label}（主力が抜けると値段に${factorText(hold.factor)}）`
            : '無い'}
        </dd>
      </dl>
      <p className="online-muted">
        順位は{thoughts.teams}球団の中で、持ち場ごとの一番手の力を比べたものです。
        {pending && ` 名簿を読んでいます（${loaded}/${expected}）。`}
      </p>
    </section>
  );
}

/**
 * CPU球団が受けそうかの目安（3段のメーター）。⚠ 参加者の球団には出さない（人が決める）。
 * メーターの横軸は「出す値段 ÷ もらう値段」。境目はサーバーの決まり（`team.trade`）から引く。
 */
/**
 * CPUの見込みの中身（メーターと「相手へのメリット」の札で同じものを使う）。
 * `null` … 片側が空（目安を出さない）／ `{ pending: true }` … 値段を読んでいる
 */
export function cpuOutlook({ rule, give, get, valueOf, roster, myRoster }) {
  if (!rule || !get.length || !give.length) return null;
  // ⚠ 出す選手は**その球団で出番があるかを乗せた値段**で見る（サーバーの `cpuDecisionFor` と
  //    同じ。いしだ 2026-11-24「もっとも得点が高いのは、余剰戦力が相手チームでレギュラーに
  //    なれる場合です」）。掛けないと、メーターが「足りない」と出したのに受けられる
  // ⚠ **もらう選手を抜いた名簿で測る**（サーバーと同じ）。何人か出すときは1人ずつ順に足した分だけ
  //    （`givingTradeValues`。サーバー・アプリと同じ関数）
  const gotIds = new Set(get.map((p) => p.id));
  const giveValues = (
    roster
      ? givingTradeValues(
          roster.filter((p) => !gotIds.has(p.id)),
          give,
          valueOf,
        )
      : give.map(valueOf)
  ).filter(Number.isFinite);
  // ⚠ もらう選手は、相手の名簿から抜けた穴の上乗せで引く（サーバーの `setValuesOf` と同じ式）。
  //    穴は**交換の後の名簿**（こちらの出す選手が入った後）で測る（要望 #12 案A）。
  //    事情を抜いた値段（`tradeBase`）が無ければ1人ずつの値段
  const getValues = (
    roster && get.every((p) => Number.isFinite(p.tradeBase))
      ? setTradeValues(roster, get, (p) => p.tradeBase, give)
      : get.map(valueOf)
  ).filter(Number.isFinite);
  if (giveValues.length < give.length || getValues.length < get.length)
    return { pending: true };
  // ⚠ 戦力の開きはサーバーと同じ式（`tradeStrengthGap`）。値段より先に見る（釣り合っても断るため）
  const gap =
    rule.gapLimit != null && roster && myRoster
      ? tradeStrengthGap(
          myRoster,
          roster,
          give.map((p) => p.id),
          get.map((p) => p.id),
        )
      : null;
  const lopsided = gap != null && gap > rule.gapLimit;
  const odds = lopsided ? 'lopsided' : tradeOdds(giveValues, getValues, rule);
  const ratio = tradeRatio(giveValues, getValues);
  const [low, high] = tradeOddsBounds(rule);
  // 値段の内訳（要望 #12 案C。サーバーが断る・逆提案のときに出す文と同じ式 `tradeShortfall`）。
  // 事情を抜いた値段: 出す選手は素の値段、もらう選手は `tradeBase`（無ければ事情こみの値段のまま）
  const sum = (list) => list.reduce((a, v) => a + Math.max(1, v), 0);
  const shortfall = tradeShortfall({
    gain: sum(giveValues),
    loss: sum(getValues),
    gainBase: sum(give.map(valueOf).filter(Number.isFinite)),
    lossBase: sum(get.map((p) => (Number.isFinite(p.tradeBase) ? p.tradeBase : valueOf(p))).filter(Number.isFinite)),
    margin: rule.margin,
  });
  return { odds, ratio, gap, lopsided, low, high, shortfall };
}

export function OddsMeter({ rule, give, get, valueOf, roster, myRoster }) {
  if (!rule) return null;
  const outlook = cpuOutlook({ rule, give, get, valueOf, roster, myRoster });
  if (!outlook) {
    return (
      <div className="online-trade-odds" aria-label="CPUの見込み">
        <p className="online-muted">
          出す選手ともらう選手を選ぶと、CPU球団が受けそうかの目安が出ます。
        </p>
      </div>
    );
  }
  if (outlook.pending) {
    return (
      <div className="online-trade-odds" aria-label="CPUの見込み">
        <p className="online-muted">値段を読んでいます…</p>
      </div>
    );
  }
  const { odds, ratio, gap, lopsided, low, high, shortfall } = outlook;
  const why = odds !== 'likely' && !lopsided ? shortfallText(shortfall) : '';
  // 横軸は 0 〜 境目の上の1.5倍。はみ出したら端に止める
  const max = high * 1.5;
  const at = (v) => `${Math.min(100, Math.max(0, (v / max) * 100))}%`;
  return (
    <div
      className="online-trade-odds"
      aria-label="CPUの見込み"
      data-odds={odds}
    >
      <p className="online-trade-odds-head">
        <span>CPUの見込み</span>
        <b className={`is-${odds}`}>{TRADE_ODDS[odds]}</b>
      </p>
      <div className="online-trade-odds-bar" aria-hidden="true">
        <span className="is-short" style={{ width: at(low) }} />
        <span
          className="is-depends"
          style={{ left: at(low), width: `calc(${at(high)} - ${at(low)})` }}
        />
        <span className="is-likely" style={{ left: at(high), right: 0 }} />
        <i style={{ left: at(ratio) }} />
      </div>
      <p className="online-trade-odds-note">
        釣り合い {Math.round(ratio * 100)}%（受けるには {Math.round(low * 100)}
        〜{Math.round(high * 100)}% が境目）
      </p>
      {why && (
        <p className="online-trade-odds-note is-short" data-shortfall>
          {why}
          {rule.eyeLimit > 0 && `（目安。監督の見る目で ±${Math.round(rule.eyeLimit * 100)}% 動きます）`}
        </p>
      )}
      {lopsided && (
        <p className="online-trade-odds-note is-lopsided">
          この交換でそちらの戦力が相手より {gap.toFixed(1)} 点多く上がるので、値段が釣り合ってもこの形では受けません（{rule.gapLimit} 点まで）。値段が足りないときは、別の選手での逆提案が来ることがあります。
        </p>
      )}
      {rule.eyeNote && <p className="online-trade-odds-note">{rule.eyeNote}</p>}
      <details className="online-trade-odds-help">
        <summary>CPUの判断のしかた</summary>
        <p>{ODDS_HELP}</p>
      </details>
    </div>
  );
}
