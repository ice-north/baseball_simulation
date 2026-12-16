// ============================================================
// スマホ版の「打順」カード。
// `LeaguePanels.jsx` から分けた（使う側は前と同じく `LeaguePanels.jsx` から読める）。
// ============================================================
import React, { useEffect, useState } from 'react';
import MobileTactics from '../MobileTactics.jsx';
import TapLineup, { useTapLineup } from '../TapLineup.jsx';
import { rebaseLineupParts, LINEUP_BOARD_KEYS, TACTICS_EDITOR_KEYS } from '../lineupBridge.js';
import { roleFor } from '../tactics.js';
import { useDraftState } from '../Drafts.jsx';

/**
 * スマホ版の「打順」カード（打順・守備・控えの2タップの表＋采配の入口）。
 *
 * ⚠ **スマホ専用**。PCの打順・先発・投手の役割はスタメン設定・投手起用（PC専用の表）、
 *    方針と自動采配は `DesktopTactics` で決める。以前はPCもここを使っていて、
 *    同じものがコンボボックス版と一人用の画面の移植の2通りで編集できていた。
 * ⚠ 打順の編集は2タップの表（`TapLineup.jsx`）、方針・采配は下書き（`lineup.plan`。
 *    PCの「方針・采配」と同じ入れ物）。保存は**まとめて1回**送る（どちらの「保存」でも
 *    両方を送る）。それぞれ自分の項目だけを最新の編成に載せる（`rebaseLineupParts`）ので、
 *    PCや別の端末で保存されたほかの項目を古い値に戻さない。
 */
export function LineupPanel({
  view,
  busy,
  run,
  command,
  onShowRoster,
  hidden = false,
}) {
  const [plan, setPlan] = useDraftState('lineup.plan', () =>
    structuredClone(view.lineup),
  );
  const [dirty, setDirty] = useDraftState('lineup.dirty', false);
  const [baseLineup, setBaseLineup] = useDraftState('lineup.base', () =>
    structuredClone(view.lineup),
  );
  const tap = useTapLineup(view);
  const [showTactics, setShowTactics] = useState(false);
  const [saveError, setSaveError] = useState('');
  const save = () =>
    run(async () => {
      setSaveError('');
      try {
        const parts = [];
        if (tap.dirty)
          parts.push({
            keys: LINEUP_BOARD_KEYS,
            plan: tap.plan,
            base: tap.baseLineup,
          });
        if (dirty)
          parts.push({ keys: TACTICS_EDITOR_KEYS, plan, base: baseLineup });
        await command('lineup', rebaseLineupParts(parts, view.lineup));
        setDirty(false);
        if (tap.dirty) tap.markSaved();
      } catch (error) {
        setSaveError(error.message);
        throw error;
      }
    });
  const discard = () => {
    tap.discard();
    setPlan(structuredClone(view.lineup));
    setBaseLineup(structuredClone(view.lineup));
    setDirty(false);
    setSaveError('');
  };
  useEffect(() => {
    if (!dirty) {
      setPlan(structuredClone(view.lineup));
      setBaseLineup(structuredClone(view.lineup));
    }
  }, [view.lineup, dirty, setPlan, setBaseLineup]);
  const change = (next) => {
    if (next.starters && next.starters !== plan.starters && next.pitcherRoles) {
      next = {
        ...next,
        pitcherRoles: Object.fromEntries(
          Object.entries(next.pitcherRoles).map(([id, role]) => [
            id,
            roleFor(
              role,
              next.starters.some((x) => String(x) === id),
            ),
          ]),
        ),
      };
    }
    setPlan(next);
    setDirty(true);
  };
  return (
    <section className="online-card online-lineup-card" hidden={hidden}>
      <div className="online-card-heading">
        <div>
          <h2>打順</h2>
          <p className="online-muted">次の試合から反映</p>
        </div>
        <button onClick={() => setShowTactics(true)}>方針・采配</button>
        {onShowRoster && (
          <button
            onClick={onShowRoster}
            aria-label="投手・控えを含む選手成績 →"
          >
            選手成績
          </button>
        )}
      </div>
      <TapLineup
        view={view}
        tap={tap}
        busy={busy}
        otherDirty={dirty}
        saveError={saveError}
        onSave={save}
        onDiscard={discard}
      />
      {showTactics && (
        <MobileTactics
          view={view}
          plan={plan}
          change={change}
          busy={busy}
          dirty={dirty || tap.dirty}
          save={save}
          error={saveError}
          close={() => setShowTactics(false)}
        />
      )}
    </section>
  );
}
