// ============================================================
// 途中参加した人の初期メンバー選択（セット選び・いまの選手で続ける）。
// `LeaguePanels.jsx` から分けた（使う側は前と同じく `LeaguePanels.jsx` から読める）。
// ============================================================
import React, { useState } from 'react';
import { Page } from '../Page.jsx';
import PackSelect, { TeamIdentity } from '../PackSelect.jsx';
import { packWaiting, packLateText } from '../notices.js';
import { formatDeadline } from './deadline.js';

/**
 * 途中参加した人の初期メンバー選択。
 *
 * ⚠ **リーグ全体の手続きではない**。締め切りも全員の決定も関係しないので、
 *    選んだ時点で保存する（`pack` 命令）。
 * ⚠ 名簿に入るのは**今季の試合が終わった時**（開幕前なら最初の試合の前）。それまで球団はCPUが動かす。
 *    画面にそう書くこと——書かないと「選んだのに選手が変わらない」と見える。
 */
/**
 * 途中参加した人の選んだセットが名簿に入る時の文（「11/9(月) 0:00 から」「今季の試合が終わった後から」）。
 * ⚠ 前は「キャンプが終わった後の開幕から」。いまはシーズンが終わればすぐ入り、ストーブリーグから自分で決める（2026-12-12）
 */
export function packStartText(waiting) {
  if (waiting?.seasonEnd) return '今季の試合が終わった後（ストーブリーグ）から';
  if (!waiting?.joinsAt) return '次の進行から';
  return `${formatDeadline(waiting.joinsAt)} から${waiting.estimated ? '（予定）' : ''}`;
}

/**
 * 途中参加した人が、セットを使わずに**いまの名簿（引き継いだ選手）のまま**自分の球団にする（`pack` の `keep`）。
 * ⚠ いしだ 2026-12-12: 2年目の開幕前に参加し、そのシーズンを引き継いだ選手と戦った人が、契約更改で
 *    「いまいる選手たちの更改」をしたかった。押すとすぐ自分の球団になり、開いている手続きを自分で決める
 */
function KeepRoster({ busy, run, command }) {
  const [asking, setAsking] = useState(false);
  return (
    <section className="online-card online-keep-roster" aria-label="いまの選手で続ける">
      <h3>いまの選手で続ける</h3>
      <p className="online-muted">
        {'セットを使わず、いま名簿にいる選手（引き継いだ選手）をそのままあなたの球団にします。' +
          '押すとすぐあなたの球団になり、開いている手続き（契約更改など）をあなたが決めます。セットは選べなくなります。'}
      </p>
      <div className="online-actions">
        {asking ? (
          <>
            <button
              className="online-primary"
              disabled={busy}
              onClick={() => run(() => command('pack', { keep: true }))}
            >
              いまの選手で続ける（取り消せません）
            </button>
            <button disabled={busy} onClick={() => setAsking(false)}>
              やめる
            </button>
          </>
        ) : (
          <button disabled={busy} onClick={() => setAsking(true)}>
            いまの選手で続ける
          </button>
        )}
      </div>
    </section>
  );
}

export function PendingPackPanel({ view, busy, run, command, mobile, setTab }) {
  // 選び終えた後に「セットを選び直す」を押したか
  const [choosing, setChoosing] = useState(false);
  const pending = view.pendingPack;
  if (!pending) return null;
  const waiting = packWaiting(view);
  // ⚠ **選び終えたら「参加の準備ができました」に切り替える**。以前は選んだ後も
  //    セットの一覧がそのまま残り、変わるのは上の一文と「保存しました」だけだった。
  //    いしだが実際に「決めた後も画面がそのまま」と止まったと思った。
  //    選び直しはキャンプまでできるので、一覧は「セットを選び直す」で開く
  if (waiting && !choosing) {
    const body = (
      <>
        <dl className="online-join-ready">
          <div>
            <dt>初期メンバー</dt>
            <dd>
              「{waiting.packName}」
              {waiting.feature && <small>{waiting.feature}</small>}
            </dd>
          </div>
          <div>
            <dt>あなたの球団になる日</dt>
            <dd>{packStartText(waiting)}</dd>
          </div>
        </dl>
        {/* ⚠ 日本語の文は JSX の中で改行しない（改行が空白になって「それまでは 引き継いだ」と出る） */}
        {/* ⚠ ストーブリーグ・キャンプがもう開いているときは「契約更改・トライアウト…はあなたが決めます」と言わない（`packLateText`） */}
        {waiting.lateText && (
          <p>
            <strong>{waiting.lateText}</strong>
          </p>
        )}
        <p className="online-muted">
          {waiting.lateText
            ? 'それまでは引き継いだ選手でCPUが戦い、トレードもできません。セットは名簿に入るまで選び直せます。'
            : '選んだ24人は、今季の試合が終わった時点（開幕前に参加したときは最初の試合の前）で名簿に入り、' +
              '契約更改・トライアウト・キャンプはあなたが決めます。それまでは引き継いだ選手でCPUが戦い、' +
              'トレードもできません。セットは名簿に入るまで選び直せます。'}
        </p>
        <TeamIdentity view={view} busy={busy} run={run} command={command} />
        <div className="online-actions">
          {setTab && (
            <button className="online-primary" onClick={() => setTab('today')}>
              ホームへ
            </button>
          )}
          <button disabled={busy} onClick={() => setChoosing(true)}>
            セットを選び直す
          </button>
        </div>
      </>
    );
    if (!mobile)
      return (
        <Page title="初期メンバー選択" sub="参加の準備ができました。">
          <section className="online-card online-decision">{body}</section>
          <KeepRoster busy={busy} run={run} command={command} />
        </Page>
      );
    return (
      <>
        <section className="online-card online-decision">
          <h2>参加の準備ができました</h2>
          {body}
        </section>
        <KeepRoster busy={busy} run={run} command={command} />
      </>
    );
  }
  const chosen = pending.packs.find((p) => p.id === pending.chosen);
  const status = chosen
    ? `いま選んでいるのは「${chosen.name}」です。名簿に入るまでは何度でも選び直せます。`
    : 'まだ選んでいません。決めずに名簿に入る時を迎えると、1つ目のセットになります。';
  const startText = packStartText({ joinsAt: pending.joinsAt, seasonEnd: pending.seasonEnd, estimated: !pending.joinsInCamp });
  const lateText = packLateText(pending);
  const body = (
    <>
      {/* ⚠ PCは「20セットから1つ選びます」をセットの一覧の説明に任せる（2回出さない） */}
      {/* ⚠ ストーブリーグ・キャンプがもう開いているときは、その年の手続きに間に合わないと先に書く
          （「契約更改・トライアウト・キャンプはあなたが決めます」とは言わない。`packLateText`） */}
      {lateText ? (
        <p>
          {mobile && '20セットから1つ選びます。'}
          <strong>{lateText}</strong>
          {`${startText}あなたの球団になります。それまでは引き継いだ選手でCPUが戦います。`}
        </p>
      ) : (
        <p>
          {mobile && '20セットから1つ選びます。'}
          {'選んだ24人は'}
          <strong>今季の試合が終わった時点（開幕前に参加したときは最初の試合の前）で名簿に入り</strong>
          {`、${startText}あなたの球団になります。` +
            '契約更改・トライアウト・キャンプはあなたが決めます。それまでは引き継いだ選手でCPUが戦います。'}
        </p>
      )}
      {mobile && <p className="online-muted">{status}</p>}
      {waiting && (
        <div className="online-actions">
          <button disabled={busy} onClick={() => setChoosing(false)}>
            選び直さずに戻る
          </button>
        </div>
      )}
      <PackSelect
        packs={pending.packs}
        part="pendingPacks"
        plan={{ packId: pending.chosen }}
        busy={busy}
        view={view}
        run={run}
        command={command}
        onChange={(next) =>
          run(async () => {
            await command('pack', { packId: next.packId });
            setChoosing(false);
          })
        }
      />
    </>
  );
  // ⚠ PCはほかのページと同じ枠（見出し・補足はページの上）
  if (!mobile)
    return (
      <Page title="初期メンバー選択" sub={status}>
        <section className="online-card online-decision">{body}</section>
        <KeepRoster busy={busy} run={run} command={command} />
      </Page>
    );
  return (
    <>
      <section className="online-card online-decision">
        <h2>初期メンバー選択</h2>
        {body}
      </section>
      <KeepRoster busy={busy} run={run} command={command} />
    </>
  );
}
