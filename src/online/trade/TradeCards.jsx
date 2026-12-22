// トレード画面の届いた提案・出した提案の札と、スマホの返事の一覧。入口は `src/online/TradeScreen.jsx`。
import { useState } from 'react';
import { teamLabel } from '../gameText.js';
import { kindOf } from '../playerColumns.js';
import { DealList, dealProblems, TradeComposer } from './TradeComposer.jsx';
import { respondResultText, DealConfirm, TradeResult } from './TradeResult.jsx';
import { usePartnerRoster, useLeagueRosters } from './tradeRosters.js';
import { useTierOf, TierContext } from './TradeOdds.jsx';
import { MeritPanel, NO_OTHERS, Impact, TradeTable } from './TradeTable.jsx';

/** 提案の中身（id と名前）を、名簿の選手（能力・成績つき）に引き当てる */
function dealPlayers(view, theirRoster, giveEntries, getEntries) {
  const found = (entries, roster) =>
    entries.map((e) => roster?.find((p) => p.id === e.id)).filter(Boolean);
  return {
    give: found(giveEntries, view.roster || []),
    get: found(getEntries, theirRoster),
    // ⚠ 居ない選手（別のトレードで移った）は**消さずに出す**。黙って減ると
    //    「出したはずの選手が提案から消えた」ように見える
    gone: [...giveEntries, ...getEntries].filter((e) => e.gone),
  };
}

/** 別のトレードで移った選手の知らせ（PC・スマホ） */
function GoneNote({ gone }) {
  if (!gone.length) return null;
  return (
    <p role="alert">
      {gone.map((e) => e.name).join('・')}
      は別のトレードで移っています。受けても成立しません。
    </p>
  );
}

/**
 * スマホの返事で見せる提案の中身。PCの表（10列ほど）は幅に入らないので、
 * 交換案の欄と同じ形（`DealList`）で出す・もらう選手を縦に並べ、交換のあとの名簿を添える
 */
function MobileDeal({ view, partner, theirRoster, theirError, giveEntries, getEntries }) {
  const { give, get, gone } = dealPlayers(view, theirRoster, giveEntries, getEntries);
  return (
    <>
      <div className="online-trade-deal online-trade-mobile-deal">
        <DealList side="give" players={give} detail emptyText="出す選手はいません" />
        {theirRoster ? (
          <DealList side="get" players={get} detail emptyText="もらう選手はいません" />
        ) : (
          <p className="online-muted">
            {theirError ? `相手の名簿を読めませんでした（${theirError}）` : '相手の名簿を読んでいます…'}
          </p>
        )}
      </div>
      <GoneNote gone={gone} />
      <MeritPanel
        partner={partner}
        theirRoster={theirRoster}
        give={give}
        getIds={get.map((p) => p.id)}
        others={NO_OTHERS}
      />
      <Impact
        view={view}
        partner={partner}
        theirRoster={theirRoster}
        giveIds={give.map((p) => p.id)}
        getIds={get.map((p) => p.id)}
      />
    </>
  );
}

/** 届いた提案・出した提案の中身。出す選手ともらう選手を同じ列の表で */
function TradeCompare({ view, partner, theirRoster, theirError, giveEntries, getEntries }) {
  const { give, get, gone } = dealPlayers(view, theirRoster, giveEntries, getEntries);
  const kinds = ['pitcher', 'fielder'].filter((kind) =>
    [...give, ...get].some((p) => kindOf(p) === kind),
  );
  return (
    <>
      {!theirRoster && (
        <p className="online-muted">
          {theirError ? `相手の名簿を読めませんでした（${theirError}）` : '相手の名簿を読んでいます…'}
        </p>
      )}
      {theirRoster && (
        <div className="online-lineup-scroll">
          {kinds.map((kind) => (
            <TradeTable
              key={kind}
              kind={kind}
              // ⚠ 空の側は出さない（「投手はもらいません」の行が並ぶと読みにくい）
              sections={[
                {
                  key: 'give',
                  side: 'give',
                  label: '出す選手',
                  title: `出す（${teamLabel(view.teamName)}）`,
                  team: view.teamName,
                  players: give.filter((p) => kindOf(p) === kind),
                  lineup: view.lineup,
                },
                {
                  key: 'get',
                  side: 'get',
                  label: 'もらう選手',
                  title: `もらう（${teamLabel(partner)}）`,
                  team: partner,
                  players: get.filter((p) => kindOf(p) === kind),
                },
              ].filter((section) => section.players.length)}
            />
          ))}
        </div>
      )}
      <GoneNote gone={gone} />
      <MeritPanel
        partner={partner}
        theirRoster={theirRoster}
        give={give}
        getIds={get.map((p) => p.id)}
        others={NO_OTHERS}
      />
      <Impact
        view={view}
        partner={partner}
        theirRoster={theirRoster}
        giveIds={give.map((p) => p.id)}
        getIds={get.map((p) => p.id)}
      />
    </>
  );
}

export function TradeCard({ view, trade, busy, run, command, onResult, mobile = false }) {
  const [countering, setCountering] = useState(false);
  // 「この内容で成立させる」の確認を開いているか
  const [accepting, setAccepting] = useState(false);
  // 「断る」の確認を開いているか（スマホだけ。下の注）
  const [rejecting, setRejecting] = useState(false);
  const partner = trade.mine ? trade.toTeam : trade.fromTeam;
  // ⚠ ストーブリーグの間は受ける・逆提案をサーバーが断る（`assertNotStove`）。断るのは通る
  const stove = !!view.phase?.stove;
  // ⚠ **自分から見た向きに直すこと**。`trade.offer` はいつも「提案した側
  //    （`fromTeam`）が出す選手」なので、提案を受けた側から見ると相手の選手
  const giveEntries = trade.mine ? trade.offer : trade.want;
  const getEntries = trade.mine ? trade.want : trade.offer;
  const theirs = usePartnerRoster(view, partner);
  // 返事を送り、結果の文をページの上に出す（成立・断ると、このカードは消える）
  // ⚠ **スマホは共通の帯（トースト）を出さない**。結果は「トレードの返事」の枠の文
  //    （`TradeResult`）に出していて、帯がそのすぐ上に浮いて同じ文が2つ重なっていた。
  //    枠の文は次の操作まで残るので、すぐ消える帯の方をやめる。PCは帯が右下・文がページの
  //    上と離れていて、下の方のカードで返事をしたときは帯でしか見えないので残す
  const respond = async (action, payload, players = {}) => {
    let text = '';
    const outcome = await run(async () => {
      text = await command(
        'tradeRespond',
        { tradeId: trade.id, action, ...payload },
        {
          message: () =>
            respondResultText({
              action,
              trade,
              partner,
              give: players.give || [],
              get: players.get || [],
            }),
          toast: !mobile,
        },
      );
    });
    setAccepting(false);
    setRejecting(false);
    onResult?.(outcome.ok ? { ok: true, text } : { ok: false, text: outcome.error });
    return outcome;
  };
  const stale = [...trade.offer, ...trade.want].some((p) => p.gone);
  const problems = dealProblems(
    view.roster || [],
    theirs.roster,
    giveEntries.filter((e) => !e.gone).map((e) => e.id),
    getEntries.filter((e) => !e.gone).map((e) => e.id),
  );
  return (
    <section className="online-card online-trade-card" data-trade={trade.id}>
      <div className="online-card-heading">
        <h3>
          {/* ⚠ 逆提案が返ってきたら**そう書く**。「へ提案中」のままだと、
              自分の返事待ちなのに相手を待っているように読める */}
          {trade.mine
            ? trade.countered
              ? `${teamLabel(trade.toTeam)} からの逆提案`
              : `${teamLabel(trade.toTeam)} へ提案中`
            : `${teamLabel(trade.fromTeam)} からの提案`}
        </h3>
        <small className={trade.myTurn ? 'online-own-text' : 'online-muted'}>
          {trade.myTurn ? 'あなたの返事待ち' : '相手の返事待ち'}
          {trade.countered && '（逆提案あり）'}
          {/* CPU球団からの提案は期限つき（過ぎると取り下げ）。逆提案にはその場で答える */}
          {trade.fromCpu &&
            `（CPU球団からの提案${trade.expires ? `・${trade.expires.month}月${trade.expires.day}日まで` : ''}）`}
        </small>
      </div>
      <TradeNotes trade={trade} />
      {!countering &&
        (mobile ? (
          <MobileDeal
            view={view}
            partner={partner}
            theirRoster={theirs.roster}
            theirError={theirs.error}
            giveEntries={giveEntries}
            getEntries={getEntries}
          />
        ) : (
          <TradeCompare
            view={view}
            partner={partner}
            theirRoster={theirs.roster}
            theirError={theirs.error}
            giveEntries={giveEntries}
            getEntries={getEntries}
          />
        ))}
      {trade.myTurn && !countering && accepting && !(stale || problems.length > 0) && (
        <DealConfirm
          give={giveEntries}
          get={getEntries}
          note="成立させると、すぐに選手が入れ替わります。取り消せません。"
          confirmLabel="成立させる"
          busy={busy}
          onConfirm={() =>
            respond('accept', {}, { give: giveEntries, get: getEntries })
          }
          onBack={() => setAccepting(false)}
        />
      )}
      {/* ⚠ **スマホでは「断る」にも確認を挟む**（アプリと同じ）。指の届く所に「成立させる」と
          並んでいて押し違えやすく、断った提案は消えて戻せない。PCはそのまま（表の下で押し違えにくい） */}
      {mobile && rejecting && (
        <div className="online-trade-confirm" role="group" aria-label="断る前の確認">
          <p className="online-trade-confirm-head">提案を断りますか？</p>
          <p>この提案は消えます。</p>
          <div className="online-actions">
            <button disabled={busy} onClick={() => respond('reject')}>
              断る
            </button>
            <button type="button" disabled={busy} onClick={() => setRejecting(false)}>
              戻る
            </button>
          </div>
        </div>
      )}
      {trade.myTurn && !countering && !rejecting && !(accepting && !(stale || problems.length > 0)) && (
        <div className="online-actions">
          <button
            className="online-primary"
            disabled={busy || stove || stale || problems.length > 0}
            onClick={() => setAccepting(true)}
          >
            この内容で成立させる
          </button>
          {/* ⚠ 逆提案は1回だけ。2回目の返事では出さない。
              スマホWebは受ける・断るだけ（逆提案の表は幅に入らない。PCかアプリで） */}
          {trade.canCounter && !mobile && (
            <button disabled={busy || stove} onClick={() => setCountering(true)}>
              逆提案する
            </button>
          )}
          <button
            disabled={busy}
            onClick={() => (mobile ? setRejecting(true) : respond('reject'))}
          >
            断る
          </button>
          {stove && <p className="online-muted">ストーブリーグの間は受けられません（断るのはできます）。</p>}
        </div>
      )}
      {trade.myTurn && countering && (
        <>
          <p className="online-muted">
            中身を作り替えて返します。
            <strong>逆提案はこの1回だけ</strong>
            で、相手が受けなければこの提案は消えます。
          </p>
          <TradeComposer
            view={view}
            partners={[partner]}
            lockedPartner={partner}
            initialGive={giveEntries.filter((e) => !e.gone).map((e) => e.id)}
            initialGet={getEntries.filter((e) => !e.gone).map((e) => e.id)}
            submitLabel="この内容で返す"
            confirmLabel="逆提案を送る"
            busy={busy}
            onCancel={() => setCountering(false)}
            onSubmit={async (_, give, get, extra) => {
              const outcome = await respond('counter', {
                // ⚠ `offer` はいつも**提案した側**が出す選手。向きを変えない
                offer: trade.mine ? give : get,
                want: trade.mine ? get : give,
                ...(extra?.note ? { note: extra.note } : {}),
              });
              if (outcome.ok) setCountering(false);
              // 結果（失敗の理由も）はページの上（`onResult`）に出している
              return null;
            }}
          />
        </>
      )}
      {!trade.myTurn && (
        <div className="online-actions">
          <button disabled={busy} onClick={() => respond('reject')}>
            {trade.mine ? '取り下げる' : '断る'}
          </button>
        </div>
      )}
    </section>
  );
}

/** 提案と逆提案に添えたひとこと。誰の言葉かを前に書く */
function TradeNotes({ trade }) {
  if (!trade.note && !trade.replyNote) return null;
  const proposer = trade.mine ? 'あなた' : teamLabel(trade.fromTeam);
  const replier = trade.mine ? teamLabel(trade.toTeam) : 'あなた';
  return (
    <div className="online-trade-notes">
      {trade.note && (
        <blockquote>
          <small>{proposer}のひとこと</small>
          {trade.note}
        </blockquote>
      )}
      {trade.replyNote && (
        <blockquote>
          <small>{replier}のひとこと（逆提案）</small>
          {trade.replyNote}
        </blockquote>
      )}
    </div>
  );
}

/**
 * スマホWebのトレードの返事（届いた提案を受ける・断る。オーナーの判断1・案B ②）。
 * ⚠ 以前はホームに「PCかアプリで返事してください」と出すだけで、スマホWebだけの人は
 *    提案に答えられず、放っておくしかなかった（提案に期限は無く、返事か取り下げまで残る）。
 * ⚠ 返事はPCと同じ部品（`TradeCard`）・同じ命令（`tradeRespond`）・同じ確認（`DealConfirm`）。
 *    新しい提案と逆提案はPCかアプリのまま（選ぶ表が幅に入らない）
 */
export function MobileTradeReplies({ view, busy, run, command }) {
  const waiting = (view.trades || []).filter((t) => t.myTurn);
  // 返事の結果（成立・断るとカードごと消えるので、上に残す。PCと同じ）
  const [answered, setAnswered] = useState(null);
  // ⚠ 値段の段（高・中・低）はリーグ全員の値段で引く（PC の `TradeScreen` と同じ）。
  //    以前はスマホの返事にこの文脈が無く、どの選手も「値—」と出ていた
  const tierOf = useTierOf(useLeagueRosters(view));
  return (
    <TierContext.Provider value={tierOf}>
      <section className="online-card">
        <h2>トレードの返事</h2>
        <p className="online-muted">
          届いた提案を受けるか断るかを選びます。選手の名前を押すと、能力と今季の成績を見られます。
          新しい提案と逆提案はPCかアプリでできます。
        </p>
        <TradeResult result={answered} />
        {!waiting.length && <p>返事が必要な提案はありません。</p>}
      </section>
      {waiting.map((t) => (
        <TradeCard
          key={t.id}
          view={view}
          trade={t}
          busy={busy}
          run={run}
          command={command}
          onResult={setAnswered}
          mobile
        />
      ))}
    </TierContext.Provider>
  );
}
