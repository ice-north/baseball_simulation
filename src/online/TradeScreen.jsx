import { useMemo, useState, useRef, useEffect } from 'react';
import { TransactionsPage } from './SocialPages.jsx';
import { Page } from './Page.jsx';
import { ReinforcePanel } from './trade/ReinforcePanel.jsx';
import { TradeCard } from './trade/TradeCards.jsx';
import { TradeComposer } from './trade/TradeComposer.jsx';
import { useTierOf, TierContext } from './trade/TradeOdds.jsx';
import { TradeResult, offerResultText } from './trade/TradeResult.jsx';
import { useLeagueRosters } from './trade/tradeRosters.js';
export { MobileTradeReplies } from './trade/TradeCards.jsx';

/** ストーブリーグの間の知らせ（サーバーの断りの文 `server/engine/trades.mjs` と同じ言い方。アプリの TradeScreen.kt も同じ文） */
export const STOVE_TRADE_NOTE =
  'ストーブリーグ（契約更改とトライアウト）の間はトレードできません。締め切りの後にまた提案できます。';

export default function TradeScreen({
  view,
  busy,
  run,
  command,
  tradeSeed = null,
  // 受け取った種を使い終えた合図（親が種を消す。⚠ 消さないと、あとでトレードを開くたびに古い相手・選手で作り直された）
  onSeedUsed,
}) {
  // ⚠ **全球団を相手に出す**（CPUも含む）。参加者の球団は「相手の返事待ち」に
  //    なり、CPU球団は押した瞬間に答えが返る。
  // ⚠ **人の球団を先に並べる**。交渉の相手として考えるのはまず人で、
  //    CPU11球団に埋もれると探すことになる
  // ⚠ 名簿が同じ間は同じ Set にする（補強から探すの候補を数え直さないため）
  const humans = useMemo(
    () => new Set((view.members || []).map((m) => m.teamName)),
    [view.members],
  );
  const others = (view.teamNames || []).filter(
    (name) => name !== view.teamName,
  );
  const partners = [
    ...others.filter((name) => humans.has(name)),
    ...others.filter((name) => !humans.has(name)),
  ];
  // ⚠ **ストーブリーグ（契約更改とトライアウト。`phase.stove`）の間はトレードできない**（サーバーの `assertNotStove`）。
  //    以前は提案を最後まで組めて、送ったときに初めて断られた（監査26）。先に上で知らせて、提案のボタンを止める
  const stoveNote = view.phase?.stove ? STOVE_TRADE_NOTE : '';
  const trades = view.trades || [];
  const waiting = trades.filter((t) => t.myTurn);
  const sent = trades.filter((t) => !t.myTurn);
  // 届いた提案への返事の結果（成立・断るとカードごと消えるので、ページの上に残す）
  const [answered, setAnswered] = useState(null);
  const league = useLeagueRosters(view);
  const tierOf = useTierOf(league);
  // 補強から探す・選手の詳細から始めた提案（相手・出す・もらう）。⚠ `n` が変わったら
  // 提案の欄を作り直す（途中まで選んでいた中身は捨てる。押したのは新しく考え直す合図）
  const [seed, setSeed] = useState(tradeSeed);
  const composer = useRef(null);
  const start = (next) => {
    setSeed({ n: Date.now(), give: [], get: [], ...next });
    setAnswered(null);
  };
  useEffect(() => {
    if (!tradeSeed) return;
    setSeed(tradeSeed);
    onSeedUsed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tradeSeed]);
  useEffect(() => {
    if (seed)
      composer.current?.scrollIntoView?.({
        behavior: 'smooth',
        block: 'start',
      });
  }, [seed]);
  // リーグ全体のトレード履歴（取引の記録をトレードだけに絞って出す）
  const [history, setHistory] = useState(false);
  const card = (t) => (
    <TradeCard
      key={t.id}
      view={view}
      trade={t}
      busy={busy}
      run={run}
      command={command}
      onResult={setAnswered}
    />
  );
  if (history)
    return (
      <TransactionsPage
        view={view}
        kind="trade"
        back={
          <button type="button" onClick={() => setHistory(false)}>
            トレードに戻る
          </button>
        }
      />
    );
  return (
    <TierContext.Provider value={tierOf}>
      <Page
        title="トレード"
        sub="ほかの球団と選手を交換します。CPU球団はその場で答え、参加者の球団は相手が受けた時点で成立します。CPU球団から提案が届くこともあり、CPU球団どうしでも交換します。"
        actions={
          <button type="button" onClick={() => setHistory(true)}>
            トレード履歴（リーグ全体）
          </button>
        }
      >
        {stoveNote && (
          <div role="status" className="online-edit-notice">
            <p>{stoveNote}</p>
          </div>
        )}
        <TradeResult result={answered} />
        {partners.length > 0 && (
          <ReinforcePanel
            view={view}
            league={league}
            humans={humans}
            busy={busy}
            onStart={start}
          />
        )}
        {waiting.length > 0 && (
          <>
            <h2 className="online-trade-heading">返事が必要な提案</h2>
            {waiting.map(card)}
          </>
        )}
        {sent.length > 0 && (
          <>
            <h2 className="online-trade-heading">相手の返事待ち</h2>
            {sent.map(card)}
          </>
        )}
        <section className="online-card" ref={composer}>
          <h2>新しく提案する</h2>
          {partners.length ? (
            <>
              <p className="online-muted">
                表の行を押して、出す選手（自球団）ともらう選手（相手）を選びます。
                右の交換案に、交換のあと両球団の人数と構成がどうなるかが出ます。
                相手が受けるとその場で選手が入れ替わり、逆提案が返ってきたら
                こんどはあなたが受けるか断るかを選びます（逆提案は1回だけ）。
                <strong>CPU球団はその場で答えます</strong>
                （受ける・逆提案・断るのどれか）。
              </p>
              <TradeComposer
                key={seed?.n ?? 0}
                view={view}
                partners={partners}
                humans={humans}
                league={league}
                initialPartner={seed?.partner}
                initialGive={seed?.give || []}
                initialGet={seed?.get || []}
                initialGroup={seed?.group}
                submitLabel="この内容で提案する"
                confirmLabel="提案を送る"
                blocked={stoveNote}
                busy={busy}
                onSubmit={async (to, give, get, players) => {
                  let text = '';
                  const outcome = await run(async () => {
                    text = await command(
                      'tradeOffer',
                      { to, offer: give, want: get, ...(players.note ? { note: players.note } : {}) },
                      {
                        message: (after, before) =>
                          offerResultText({
                            to,
                            give: players.give,
                            get: players.get,
                            before,
                            after,
                          }),
                      },
                    );
                    players.reset();
                  });
                  setAnswered(null);
                  // ⚠ 断られたときは理由（サーバーの文）を交換案の下にも出す。
                  //    上の赤い帯はページの先頭にあり、表を下へ送っていると見えない
                  return outcome.ok
                    ? { ok: true, text }
                    : { ok: false, text: outcome.error };
                }}
              />
            </>
          ) : (
            <p>トレードの相手になる球団がありません。</p>
          )}
        </section>
        <section className="online-card">
          <h2>解雇と獲得</h2>
          <p>
            <strong>解雇</strong>は土曜の「契約更改」、
            <strong>選手の獲得</strong>は土曜の「トライアウト」で行います。
          </p>
        </section>
      </Page>
    </TierContext.Provider>
  );
}
