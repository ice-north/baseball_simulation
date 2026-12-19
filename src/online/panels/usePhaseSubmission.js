// ============================================================
// 手続きの画面（`PhasePanel`）の提出の状態: 下書き・未保存の印・土台の提出・標準案の取り直し・
// 指導者に任せた手続きの指導者の案・送信と読み直し。
//
// `PhasePanel.jsx` の前半から分けた（描く所は `PhasePanel.jsx` に残す）。
// ⚠ 下書きの名前（`phaseDraftName`）と保存の形は前と同じ。変えると端末に残った下書きが読めなくなる
// ============================================================
import { useContext, useEffect, useRef, useState } from 'react';
import { useDraftState, phaseDraftName } from '../Drafts.jsx';
import { api } from '../api.js';
import { sameEditState } from '../shared.js';
import { ReadContext } from '../useRead.js';

/** 標準案を取る間に手続きが替わったときの文 */
const PHASE_CHANGED = '手続きが更新されました。最新状態を確認してください';

/**
 * 手続きの提出の状態と操作。
 * @returns 案（`plan`）・未保存か（`dirty`）・誤り・任せた手続きの指導者の案（`coachPlan`）と、
 *   送る（`submit`）・保存案に戻す（`resetSubmission`）・標準案に戻す（`resetToDefaults`）・編集（`edit`）
 */
export function usePhaseSubmission({ view, auth, run, command, mobile }) {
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
              setError(PHASE_CHANGED);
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
  // この手続きの標準案を取り直す（取る間に手続きが替わっていたら断る）
  const loadThisPhaseDefaults = async () => {
    const defaults = await loadDefaults();
    if (defaults.phaseId !== phase.id) throw new Error(PHASE_CHANGED);
    return defaults;
  };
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
        if (!next) next = (await loadThisPhaseDefaults()).plan;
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
        const defaults = await loadThisPhaseDefaults();
        setPlan(structuredClone(defaults.plan));
        setDirty(!!phase.submission);
      } catch (error) {
        setError(error.message);
        throw error;
      }
    });
  // 編集の部品（セット・トライアウト・契約更改）が中身を変えたとき。未保存の印を付けて案を差し替える
  const edit = (next) => {
    setDirty(true);
    setPlan(next);
  };
  return {
    plan,
    dirty,
    planRevision,
    error,
    needsPlan,
    delegated,
    coachPlan,
    submissionChanged,
    submit,
    resetSubmission,
    resetToDefaults,
    edit,
  };
}
