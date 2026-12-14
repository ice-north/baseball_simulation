// ============================================================
// 手続きの画面（セット選び・キャンプ・契約更改・トライアウト・年度更新。PC とスマホWeb）。
//
// `LeaguePanels.jsx` から分けた（監査26。使う側は前と同じく `LeaguePanels.jsx` から読める）。
// 中身は3つ: 提出の状態の管理（下書き・土台の提出・標準案の取り直し。`PhasePanel` の前半）、
// ストーブリーグの帯と操作（`StoveSteps`・`StoveActions`）、描く所（任せた手続き・PC・スマホ）。
// 文（決まり・確認・ボタンの名前）は `../phaseTexts.js`。
// ============================================================
import React, { useContext, useEffect, useRef, useState } from 'react';
import SeasonFlow from '../SeasonFlow.jsx';
import YearSummary from '../YearSummary.jsx';
import ProDraftResult from '../ProDraftResult.jsx';
import { useDraftState, phaseDraftName } from '../Drafts.jsx';
import { teamLabel } from '../gameText.js';
import { api, POS } from '../api.js';
import { PHASE_LABELS, sameEditState, ROSTER_LIMIT, ROSTER_STANDARD } from '../shared.js';
import { PlayerStatsButton } from '../PlayerPerformance.jsx';
import { Page } from '../Page.jsx';
import TryoutPlanner from '../TryoutPlanner.jsx';
import AgeOutlook from '../AgeOutlook.jsx';
import { fillsAutomatically, plannedPicks, signTotal } from '../tryoutPlan.js';
import PackSelect, { TeamIdentity } from '../PackSelect.jsx';
import { phaseStatusLabel } from '../notices.js';
import { phaseTexts, STOVE_STEPS } from '../phaseTexts.js';
import { ReadContext } from '../useRead.js';
import CampPlanner from '../CampPlanner.jsx';
import ContractPlanner, { staffMoveLines } from '../ContractPlanner.jsx';
// ⚠ `LeaguePanels.jsx` はこのファイルを読み直して出している（輪になる）。`formatDeadline` を使うのは
//    描くときだけなので読み込みの順には依らない（`SeasonFlow.jsx`・`CampPlanner.jsx` も同じ読み方）
import { formatDeadline } from '../LeaguePanels.jsx';

/** セットの構成の書き方（`PackSelect` のカードと同じ） */
const PACK_GROUPS = [
  ['pitcher', '投'],
  ['catcher', '捕'],
  ['infield', '内'],
  ['outfield', '外'],
];
/**
 * スマホの手続きで「この内容」を見せる（変えるのは下のボタンで開く編集。`PhasePanel`）。
 * ⚠ 以前は「初期メンバー: セット3」「退団予定 3人」「5人を獲得する希望リスト（119候補）」の
 *    1行だけで、どんなセットか・誰を出すのか・誰を取るのかを見ないまま「この内容で決定」を
 *    押せた（u1 高4）。選手の名前は押すと能力が見られる（`PlayerStatsButton`）
 * ⚠ トライアウトは希望順の上からではなく**実際に取る顔ぶれ**（`plannedPicks`。PCの
 *    「獲得予定」とサーバーと同じ決め方）
 */
function MobilePlanContents({ phase, plan, view }) {
  let head;
  let note = '';
  let players = [];
  if (plan.packId !== undefined) {
    const pack = phase.packs?.find((p) => p.id === plan.packId);
    head = pack ? `初期メンバー「${pack.name}」` : '初期メンバー: 未選択';
    if (pack)
      note = [
        pack.feature,
        PACK_GROUPS.map(([key, label]) => `${label}${pack.counts?.[key] ?? 0}`).join(' '),
        pack.averageAge !== undefined && `平均${pack.averageAge}歳`,
        pack.twoWay !== undefined && `二刀流${pack.twoWay}`,
      ]
        .filter(Boolean)
        .join(' · ');
  } else if (plan.rankedIds) {
    players = plannedPicks(
      plan.rankedIds,
      phase.candidates || [],
      Math.min(plan.count, plan.rankedIds.length),
      view.roster,
    );
    // 獲得する人数（`signTotal`。決めていなければ標準の26人まで）
    const total = signTotal(
      plan,
      Math.max(0, ROSTER_LIMIT - view.roster.length),
      ROSTER_STANDARD - view.roster.length,
    );
    // ⚠ 人数を決めた提出（`total` がある）は交渉した人しか取らない。自動で埋めるのは
    //    標準案・古い提出だけ（`fillsAutomatically`。PCの `TryoutPlanner`・サーバーと同じ判定）
    const fills = fillsAutomatically(plan);
    const autoFill = fills ? Math.max(0, total - players.length) : 0;
    head = `獲得する人数 ${total}人`;
    note =
      !fills && plan.rankedIds.length < total
        ? `交渉した${players.length}人しか並んでいないので、獲得は多くても${players.length}人です（${total}人に届きません）。取られたときの控えも並べておくと繰り上がります。`
        : `交渉した${plan.rankedIds.length}人から${players.length}人${
            autoFill ? `＋自動で${autoFill}人` : ''
          }。他球団と重なったら下位が繰り上がります。`;
  } else if (plan.releaseIds) {
    const byId = new Map(view.roster.map((p) => [p.id, p]));
    players = plan.releaseIds.map((id) => byId.get(id)).filter(Boolean);
    head = `退団させる選手 ${plan.releaseIds.length}人`;
    if (!plan.releaseIds.length) note = '全員と来季も契約します。';
    // コーチ打診（`ContractPlanner` の「投手C」「野手C」）と指導者の異動。年度更新で動く順の文
    const staffLines = staffMoveLines(plan, view.staff?.seats, view.roster);
    if (staffLines.length)
      note = [note, `年度更新で: ${staffLines.join('。')}。`].filter(Boolean).join(' ');
  } else return <p>シーズンを締めて次年度へ進みます。</p>;
  return (
    <div className="online-phase-contents">
      <p>
        <strong>{head}</strong>
        {note && <small>{note}</small>}
      </p>
      {players.length > 0 && (
        <ul>
          {players.map((p) => (
            <li key={p.id}>
              <PlayerStatsButton player={p} panel="abilities" />
              <small>{`${POS[p.position] || ''} · ${p.age}歳`}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * ストーブリーグ（契約更改とトライアウトを1つに。土 0:00〜24:00）の手順の帯。いまの段を明るく出す
 * （いしだ 2026-12-12「画面を見やすく」案1）
 * ⚠ **締め切りの日時は PC では出さない**（`showDeadline` はスマホだけ）。PC は1年の流れの帯（`SeasonFlow`）と
 *    ページの見出しの下に出ていて、ここにも書くと同じ日時が1画面に3回並んだ（監査26。`phaseTexts.js` の頭の注意と同じ）
 */
function StoveSteps({ phase, showDeadline = false }) {
  return (
    <ol className="online-stove-steps" aria-label="ストーブリーグの手順">
      {STOVE_STEPS.map(([kind, label]) => (
        <li key={kind} aria-current={phase.kind === kind ? 'step' : undefined}>
          {label}
        </li>
      ))}
      {showDeadline && phase.deadline && (
        <li className="online-stove-deadline">締め切り {formatDeadline(phase.deadline)}</li>
      )}
    </ol>
  );
}

/**
 * ストーブリーグの PC の操作（見出しの右）。契約更改は「確定（取り消せません）」を1回確かめてから送る。
 * トライアウトは「このリストを出す」だけ（出すたびに有効。下書き・決定の取り消しは無い）
 */
function StoveActions({ phase, busy, dirty, onReset, onSubmit }) {
  const [asking, setAsking] = useState(false);
  if (!phase.oneShot)
    return (
      <>
        <button disabled={busy || !dirty} onClick={onReset}>
          変更を取り消す
        </button>
        <button className="online-primary" disabled={busy} onClick={() => onSubmit(true)}>
          {phase.submission ? 'このリストに出し直す' : 'このリストを出す'}
        </button>
      </>
    );
  if (asking)
    return (
      <>
        <span className="online-stove-confirm">確定するとその場で契約更改が済み、取り消せません。</span>
        <button disabled={busy} onClick={() => setAsking(false)}>
          戻る
        </button>
        <button
          className="online-primary"
          disabled={busy}
          onClick={() => {
            setAsking(false);
            onSubmit(true);
          }}
        >
          確定する
        </button>
      </>
    );
  return (
    <>
      <button disabled={busy || !dirty} onClick={onReset}>
        変更を取り消す
      </button>
      <button disabled={busy} onClick={() => onSubmit(false)}>
        下書きを保存
      </button>
      <button className="online-primary" disabled={busy} onClick={() => setAsking(true)}>
        確定する（取り消せません）
      </button>
    </>
  );
}

export function PhasePanel({ view, auth, busy, run, command, mobile, setTab }) {
  const phase = view.phase;
  const [plan, setPlan] = useDraftState(
    phaseDraftName(phase.id, 'plan'),
    phase.submission?.plan || null,
  );
  const [dirty, setDirty] = useDraftState(phaseDraftName(phase.id, 'dirty'), false);
  const [planRevision, setPlanRevision] = useState(null);
  const [baseSubmission, setBaseSubmission] = useDraftState(phaseDraftName(phase.id, 'base'), () =>
    structuredClone(phase.submission || null),
  );
  const [error, setError] = useState('');
  // スマホの「この内容で決定」の確認を開いているか（下の `mobile` の枝）
  const [confirming, setConfirming] = useState(false);
  // スマホでPCと同じ編集を開いているか（下の `mobile` の枝）
  const [editing, setEditing] = useState(false);
  // 初期メンバー選択で、いま中身を見ているセット（`PackSelect` の `onShow`）
  const [viewedPack, setViewedPack] = useState(null);
  // 標準案は覚えを通して読む（`readCache.js`。版が同じ間は取りに行かない）。
  // ⚠ 覚えた答えを編集で書き換えないよう、受け取った案は写してから使う
  const read = useContext(ReadContext);
  const loadDefaults = async () =>
    structuredClone(await (read ? read('defaults', {}) : api('defaults', auth)));
  // ⚠ **キャンプでは標準案を取りに行かない**。キャンプは1クールずつその場で実行する形で、
  //    提出する案が無い（`CampPlanner` は `view.phase.camp` を見る）。以前はスマホで手続きを
  //    開くたびに、使わない標準案を取りに行っていた（世界を読むので重い）
  const needsPlan = phase.kind !== 'camp';
  // ⚠ 標準案を出す人（任せ方）が変わったら取り直す。PCとスマホは画面を移ると作り直すので
  //    ふだんはそれで取り直すが、ほかの端末で任せ方を変えたときは開いたまま変わる
  const planBy = phase.planBy ? `${phase.planBy.mode}:${phase.planBy.by}` : 'self';
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  // ⚠ **指導者に任せた手続き（トライアウト・契約更改）は、指導者の案を読むだけで見せる**
  //    （再監査 B4）。サーバーは任せた手続きを提出があっても指導者の案で決める
  //    （`leagueEngine` の `resolvePhase`）。以前は編集・「この内容で決定」・確認がそのまま出て、
  //    「決定しました」と出るのに案は使われなかった。キャンプは `CampPlanner` が受け持つ
  //    （自分でクールを回すと任せ方は「意見を聞く」に戻る）ので、ここでは扱わない。
  // ⚠ 見せる案は**下書きとは別に持つ**（`coachPlan`）。任せる前に編集していた下書きは、
  //    「意見を聞く」に戻したときにそのまま続きから使えるよう残す
  const delegated = needsPlan && !!phase.delegated;
  const [coachPlan, setCoachPlan] = useState(null);
  useEffect(() => {
    let cancelled = false;
    if (needsPlan && (delegated || !phase.submission))
      loadDefaults()
        .then((d) => {
          if (!cancelled) {
            if (d.phaseId !== phase.id) {
              setError('手続きが更新されました。最新状態を確認してください');
              return;
            }
            setError('');
            if (delegated) {
              setCoachPlan(d.plan);
              return;
            }
            // ⚠ **編集していなければ、取り直した標準案で置き換える**。以前は一度下書きに入った
            //    案を残していて（`old || d.plan`）、手続きを開いたあとに任せ方を変えると
            //    （監督の案 → 自分で、など）前の人の案が「標準案です。」のまま残り、そのまま
            //    決定できた（再監査 B2）。提出が無く編集もしていない下書きは、前に取った標準案
            setPlan((old) => (old && dirtyRef.current ? old : d.plan));
            setPlanRevision(d.revision);
          }
        })
        .catch((e) => {
          if (!cancelled) setError(e.message);
        });
    return () => {
      cancelled = true;
    };
  }, [auth, phase.id, phase.submission, needsPlan, planBy, delegated]);
  const submissionChanged = !sameEditState(
    baseSubmission,
    phase.submission || null,
  );
  useEffect(() => {
    if (mobile && submissionChanged && !dirty) {
      setPlan(phase.submission ? structuredClone(phase.submission.plan) : null);
      setBaseSubmission(structuredClone(phase.submission || null));
    }
  }, [
    mobile,
    submissionChanged,
    phase.submission,
    dirty,
    setPlan,
    setBaseSubmission,
  ]);
  const submit = (ready) =>
    run(async () => {
      await command('submit', {
        phaseId: phase.id,
        plan,
        ready,
        baseSubmission,
      });
      setBaseSubmission({ plan: structuredClone(plan), ready });
      setDirty(false);
    });
  const resetSubmission = () =>
    run(async () => {
      setError('');
      try {
        let next = phase.submission?.plan;
        if (!next) {
          const defaults = await loadDefaults();
          if (defaults.phaseId !== phase.id)
            throw new Error(
              '手続きが更新されました。最新状態を確認してください',
            );
          next = defaults.plan;
        }
        setPlan(structuredClone(next));
        setBaseSubmission(structuredClone(phase.submission || null));
        setDirty(false);
      } catch (error) {
        setError(error.message);
        throw error;
      }
    });
  // 「標準案に戻す」（以前の「おすすめ順に戻す」）。⚠ **保存済みの下書きではなく、いつも標準案を取り直す**。
  //    以前は上の `resetSubmission`（保存案を読み直す）を流用しており、
  //    下書きを一度保存すると、押しても下書きに戻るだけで、おすすめ順には戻らなかった。
  //    保存済みの提出があるなら、戻した内容は未保存の編集として扱う
  const resetToDefaults = () =>
    run(async () => {
      setError('');
      try {
        const defaults = await loadDefaults();
        if (defaults.phaseId !== phase.id)
          throw new Error('手続きが更新されました。最新状態を確認してください');
        setPlan(structuredClone(defaults.plan));
        setDirty(!!phase.submission);
      } catch (error) {
        setError(error.message);
        throw error;
      }
    });
  // 決まり・見出しの下・確認・ボタンの名前は、手続きの形ごとに `phaseTexts.js` が決める
  // （ストーブリーグの契約更改の段／トライアウトの段／それ以外。アプリの `rulesText` の写し元もそこ）
  const texts = phaseTexts(phase, {
    mobile,
    othersReady: view.members.every((m) => m.teamName === view.teamName || m.ready || m.cpu),
  });
  const rulesText = texts.rules;
  // 標準案を出した指導者（「山田監督の案です」）と、キャンプでの指導者の入れ替え。
  // ⚠ 文はサーバーが作る（`projection.mjs` の `phasePlanBy`）
  // ⚠ **キャンプのぶんは出さない**。キャンプはPCではホームに出していて
  //    ここを通らないので、`CampPlanner` が自分で出す（スマホもそれを通る）。
  //    ここでも出すと、スマホだけ同じ文が2回並ぶ
  // ⚠ **出すのは、出ている案が指導者の案のままの間だけ**（変えていない・保存も決定も
  //    していない）。自分で入れ替えて決定したあとも「照屋監督の案です。変えてから決定
  //    できます」が残り、決定した中身が指導者の案に読めた（再監査 F18）
  const staffNote = phase.kind !== 'camp' &&
    phase.planBy &&
    !dirty &&
    !phase.submission && (
      <p className="online-staff-note">{phase.planBy.text}</p>
    );
  const readyList = (
    <ul className="online-ready">
      {view.members.map((m) => (
        <li key={m.teamName} data-ready={m.ready || undefined}>
          {/* ⚠ 参加者が付けた球団名を出す。`label` は作成時の呼び名のまま */}
          {teamLabel(m.teamName)} · {phaseStatusLabel(m)}
        </li>
      ))}
    </ul>
  );
  const alerts = (
    <>
      {error && (
        <div role="alert">
          <p>{error}</p>
          <button onClick={resetSubmission}>
            {phase.submission ? '保存案を読み直す' : '標準案を再取得'}
          </button>
        </div>
      )}
      {submissionChanged && (!mobile || dirty) && (
        <div role="alert" className="online-edit-notice">
          <p>
            別の操作で提出が更新されました。現在の入力を破棄して保存済みの内容を読み直せます。
          </p>
          <button onClick={resetSubmission}>最新の提出を読み直す</button>
        </div>
      )}
    </>
  );
  const staleNote = planRevision !== null &&
    planRevision !== view.revision &&
    !phase.submission && (
      <p className="online-muted">
        他の操作で更新がありました。提出時に現在の内容を再検証します。
      </p>
    );
  const editor = plan && (
    <>
      {/* ⚠ 初期メンバー選択。開幕前はこれだけで、希望リストは出さない */}
      {phase.packs && (
        <PackSelect
          packs={phase.packs}
          plan={plan}
          busy={busy}
          view={view}
          run={run}
          command={command}
          onShow={setViewedPack}
          onChange={(next) => {
            setDirty(true);
            setPlan(next);
          }}
        />
      )}
      {plan.rankedIds && (
        <TryoutPlanner
          plan={plan}
          candidates={phase.candidates}
          roster={view.roster}
          maxCount={Math.max(0, ROSTER_LIMIT - view.roster.length)}
          fillCount={Math.max(0, ROSTER_STANDARD - view.roster.length)}
          busy={busy}
          // ⚠ スマホは受験者を**表にしない**（320px に能力の列が入らない）
          mobile={mobile}
          onChange={(next) => {
            setDirty(true);
            setPlan(next);
          }}
          onReset={resetToDefaults}
          // ⚠ PCは年齢構成を受験者の表の横に固定する（P4。スマホは下のまま）
          aside={!mobile && <AgeOutlook outlook={view.ageOutlook} compact />}
        />
      )}
      {/* 年齢構成と3年後の見込み（若手を取るか即戦力か・誰を残すかの材料。`AgeOutlook.jsx`）。
          PCのトライアウトは受験者の表の横（上の `aside`）に出すので、ここでは出さない */}
      {((plan.rankedIds && mobile) || plan.releaseIds) && (
        <AgeOutlook outlook={view.ageOutlook} compact />
      )}
      {plan.releaseIds && (
        <ContractPlanner
          roster={view.roster}
          plan={plan}
          advice={phase.releaseAdvice || {}}
          staff={view.staff}
          onChange={(next) => {
            setDirty(true);
            setPlan(next);
          }}
        />
      )}
      {/* ⚠ キャンプはここに書かない。PCはホーム（`DesktopView` の `campHere`）に出していて
          この `editor`（PC専用）を通らない。スマホは下の `mobile` の枝で出す */}
      {phase.kind === 'offseason' && (
        <p>最終順位を保存し、次年度のキャンプへ進みます。決めることはありません（「この内容で決定」を押すと早く進みます）。</p>
      )}
    </>
  );

  // 初期メンバー選択で、選択中と違うセットを見ているときの添え書き（下の `mobile` の帯）
  const chosenPack =
    editing && phase.packs && plan?.packId && viewedPack && viewedPack !== plan.packId
      ? phase.packs.find((p) => p.id === plan.packId)
      : null;
  const chosenNote = chosenPack ? `決定するのは選択中の「${chosenPack.name}」です` : null;

  // スマホで編集を開くボタンの名前。編集できる手続きだけ（年度更新は決めることが無い）
  const mobileEditLabel = !plan
    ? null
    : phase.packs
      ? 'セットを見比べて選ぶ'
      : plan.releaseIds
        ? '退団させる選手を変える'
        : plan.rankedIds
          ? '獲得の希望を変える'
          : null;

  // 指導者に任せた手続き: 指導者の案を読むだけ。決定・下書き・編集は出さない（上の `delegated` の注）。
  // ⚠ 文はアプリ（ProceduresScreen）と同じ。自分で決めるときの入口は「指導者」のページ
  if (delegated) {
    const readyCount = view.members.filter((m) => m.ready).length;
    const body = (
      <>
        <div className="online-phase-delegated" role="status">
          <p>
            指導者に任せています。この手続きは指導者の案で決まります。自分で決めるなら「指導者」で任せ方を「意見を聞く」にしてください。
          </p>
          {setTab && (
            <button type="button" onClick={() => setTab('staff')}>
              指導者のページへ
            </button>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        {coachPlan ? (
          <>
            {phase.planBy?.by && (
              <p className="online-muted">{`${phase.planBy.by}の案`}</p>
            )}
            <MobilePlanContents phase={phase} plan={coachPlan} view={view} />
          </>
        ) : (
          !error && <p>指導者の案を準備しています…</p>
        )}
      </>
    );
    if (!mobile)
      return (
        <Page
          title={PHASE_LABELS[phase.kind]}
          sub={`${phase.deadline ? `締め切り ${formatDeadline(phase.deadline)} · ` : ''}決定済み ${readyCount}/${view.members.length}球団 · 指導者に任せています`}
        >
          <SeasonFlow view={view} />
          <section className="online-card online-phase-rules">
            {phase.stove && <StoveSteps phase={phase} />}
            <p>{rulesText}</p>
            {readyList}
          </section>
          <section className="online-card online-decision">{body}</section>
        </Page>
      );
    return (
      <section className="online-card online-decision">
        <SeasonFlow view={view} compact />
        <h2>{PHASE_LABELS[phase.kind]}</h2>
        {phase.stove && <StoveSteps phase={phase} showDeadline />}
        <p>{rulesText}</p>
        {readyList}
        {body}
      </section>
    );
  }

  if (!mobile) {
    // ⚠ PCは**ほかの編集ページと同じ形**: 見出しの右に操作、本文にカード。
    //    以前は決定・下書きの保存が一番下（長い一覧の後ろ）にあり、
    //    ページごとに保存の場所が違うという指摘を受けた
    const readyCount = view.members.filter((m) => m.ready).length;
    return (
      <Page
        title={PHASE_LABELS[phase.kind]}
        sticky
        sub={
          phase.stove
            ? `${phase.deadline ? `締め切り ${formatDeadline(phase.deadline)} · ` : ''}` +
              texts.stoveStatus +
              (dirty ? ' · 保存していない変更があります' : '')
            : `${phase.deadline ? `締め切り ${formatDeadline(phase.deadline)} · ` : ''}決定済み ${readyCount}/${view.members.length}球団` +
              (dirty ? ' · 保存していない変更があります' : phase.submission?.ready ? ' · あなたは決定済みです' : '')
        }
        actions={
          /* ⚠ **キャンプには決定の操作を出さない**（PCのキャンプはホームで、ここへは来ない。
             来ても出さない）。1クールずつその場で実行する形なので、提出して締め切りを
             待つものが無い。出すと「決定したのにクールが残っている」状態が作れてしまう */
          plan && phase.kind !== 'camp' && (
            phase.stove ? (
              <StoveActions
                phase={phase}
                busy={busy}
                dirty={dirty}
                onReset={resetSubmission}
                onSubmit={submit}
              />
            ) : (
            <>
              <button disabled={busy || !dirty} onClick={resetSubmission}>
                変更を取り消す
              </button>
              <button disabled={busy} onClick={() => submit(false)}>
                {phase.submission?.ready ? '決定を取り消す' : '下書きを保存'}
              </button>
              <button
                className="online-primary"
                disabled={busy}
                onClick={() => submit(true)}
              >
                この内容で決定
              </button>
            </>
            )
          )
        }
      >
        <fieldset className="online-form-fields online-phase" disabled={busy}>
          <SeasonFlow view={view} />
          {/* ⚠ **契約更改が、シーズンの160ターンが終わって最初に開く手続き**。
              その年のNPBドラフトの結果をここで出す（いしだ 2026-11-19）。
              0人の年（3割）も「指名なし」と出す（`whenEmpty`） */}
          {phase.kind === 'contract' && <ProDraftResult view={view} whenEmpty />}
          <section className="online-card online-phase-rules">
            {phase.stove && <StoveSteps phase={phase} />}
            <p>{rulesText}</p>
            {staffNote}
            {readyList}
            {alerts}
          </section>
          {editor && (
            <section className="online-card online-decision">
              {staleNote}
              {editor}
            </section>
          )}
          {!plan && !error && (
            <section className="online-card">
              <p>標準案を準備しています…</p>
            </section>
          )}
        </fieldset>
      </Page>
    );
  }

  return (
    <section className="online-card online-decision">
      <SeasonFlow view={view} compact />
      <fieldset className="online-form-fields" disabled={busy}>
        <h2>{PHASE_LABELS[phase.kind]}</h2>
        {/* ⚠ 2人固定だった頃の「両者」という書き方を残さない。
            いまは1〜12人で、締め切りが来れば未提出でも先へ進む */}
        {/* ⚠ 「決定後も出し直せる」のは**ほかに検討中の人がいる間だけ**。
            最後の1人が決定した瞬間に処理されるので、無条件には書かない */}
        {phase.stove && <StoveSteps phase={phase} showDeadline />}
        <p>{rulesText}</p>
        {staffNote}
        {readyList}
        {alerts}
        {/* ⚠ **キャンプは携帯でも回せるようにする**。表は23列あって携帯には
            入らないが、1クールずつ実行するのは携帯からでもできる必要がある
            （携帯だけの人は、出せないと4クールとも自動になる） */}
        {/* ⚠ 年が替わった直後は「その年のまとめ」だけ（いしだ 2026-11-18
            「キャンプの結果やオフの成長は要りません」） */}
        {phase.kind === 'contract' && <ProDraftResult view={view} whenEmpty />}
        {phase.kind === 'camp' && <YearSummary view={view} />}
        {phase.kind === 'camp' && (
          <CampPlanner
            view={view}
            busy={busy}
            run={run}
            command={command}
            compact
          />
        )}
        {plan && phase.kind !== 'camp' && (
          <>
            {/* ⚠ **中身はスマホでも変えられる**（PCと同じ部品・同じ `submit`）。以前は
                「変えるときはPCで」と書くだけで、スマホだけの人は標準案のまま決めるしかなかった。
                ふだんは決める中身（`MobilePlanContents`）を見せ、ボタンで編集に切り替える。
                編集の間は中身を隠す（編集の画面に同じ顔ぶれが出ている） */}
            {editing ? (
              <div className="online-phase-editor">
                <button
                  type="button"
                  className="online-phase-edit-toggle"
                  aria-expanded="true"
                  onClick={() => setEditing(false)}
                >
                  編集を閉じる
                </button>
                {editor}
              </div>
            ) : (
              <>
                <MobilePlanContents phase={phase} plan={plan} view={view} />
                {mobileEditLabel && (
                  <button
                    type="button"
                    className="online-phase-edit-toggle"
                    aria-expanded="false"
                    onClick={() => {
                      setConfirming(false);
                      setEditing(true);
                    }}
                  >
                    {mobileEditLabel}
                  </button>
                )}
                {/* ⚠ **初期メンバー選択では名前の欄を編集の外にも出す**（再監査 B5）。始める手順は
                    「セットを選ぶ → 球団名とプレイヤー名 → 決定」だが、欄はセットの一覧（編集）の
                    中にしか無く、標準のセットのまま決定すると名前を一度も見ずに終わっていた。
                    編集を開いている間は一覧の下（`PackSelect`）に出るので、ここでは出さない */}
                {phase.packs && (
                  <TeamIdentity view={view} busy={busy} run={run} command={command} />
                )}
              </>
            )}
            <p className="online-phase-status">
              {dirty
                ? '編集中の内容（未保存）です。'
                : phase.submission
                  ? '保存済みの内容です。'
                  : '標準案です。'}
              {dirty && (
                <button type="button" onClick={resetSubmission}>
                  変更を取り消す
                </button>
              )}
            </p>
            {staleNote}
            {/* ⚠ **決定の前に確認を1段挟む**（年度更新は決めることが無いので挟まない）。
                全員がそろった時点で処理され、そのあとは取り消せない。確認の文は下に固定した
                帯の中に出す（上の中身を見ながら決められるように） */}
            {confirming ? (
              <div
                className="online-actions online-phase-confirm"
                role="group"
                aria-label="決定の確認"
              >
                <p>{texts.confirm}</p>
                <button
                  className="online-primary"
                  disabled={busy}
                  onClick={() => {
                    setConfirming(false);
                    submit(true);
                  }}
                >
                  {texts.confirmButton}
                </button>
                <button disabled={busy} onClick={() => setConfirming(false)}>
                  戻る
                </button>
              </div>
            ) : (
              <div className="online-actions">
                {/* ⚠ **別のセットを見ている間は、決定するのが選択中のセットだと添える**（画面の
                    見回り F13）。セットの中身を見ながら下の「この内容で決定」を押すと、見ている
                    セットではなく選択中のセットで確認に進むので、押す前に分かるようにする */}
                {chosenNote && <p className="online-phase-chosen">{chosenNote}</p>}
                <button
                  className="online-primary"
                  disabled={busy}
                  onClick={() => {
                    if (phase.kind === 'offseason') return submit(true);
                    // ⚠ 確かめるときは**編集を閉じて中身を見せる**（何を決めるのかを見て押す）
                    setEditing(false);
                    setConfirming(true);
                  }}
                >
                  {texts.submitButton}
                </button>
                {/* ⚠ **PC・アプリと同じ2つ目のボタン**（決定前は「下書きを保存」）。編集できるのに
                    保存の手段が決定しか無いと、決めかねたまま離れた編集は締め切りで標準案に戻る */}
                {/* ⚠ ストーブリーグのトライアウトは出すたびに有効（下書き・決定の取り消しは無い） */}
                {(phase.submission?.ready || mobileEditLabel) && texts.keepsDraft && (
                  <button disabled={busy} onClick={() => submit(false)}>
                    {phase.submission?.ready ? '決定を取り消す' : '下書きを保存'}
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {needsPlan && !plan && !error && <p>標準案を準備しています…</p>}
      </fieldset>
    </section>
  );
}
