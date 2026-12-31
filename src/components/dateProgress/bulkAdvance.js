// 「1週間」「1か月」: 1日進行（`handleProgressDate(1)`）を繰り返す。自分のリーグ戦は「試合スキップ」と同じ計算で消化する。
// ⚠ 日付を差し替えない（`autoAdvance.js` の注意）。当日に止まる条件は `handleProgressDate` が正本で、
//    ここで足すのは「大事な日の前の日」（`bulkStops.js`）と、止まった理由の言葉だけ。
import { useEffect, useMemo, useRef, useState } from 'react';
import { advanceDate, compareDates, getDaysInMonth } from '../../season/seasonManager.js';
import { digestOf, rankOf } from '../../season/dayStory.js';
import { useLatest } from '../shell/afterPaint.js';
import { stopBefore } from './bulkStops.js';

const SPANS = { week: { label: '1週間' }, month: { label: '1か月' } };
// 得点が1枚流れてから次の日までの間隔（ミリ秒）。計算の速い端末でも読める長さ。計算の長い端末と試合の無い日は、画面を描く分だけ空ける
const GAME_MS = 260;
const PAINT_MS = 50;
const daysBetween = (a, b) => Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86400000);

export function useBulkAdvance({
  seasonData, userTeamName, rows, nextUserGame, isSimulating, isGeneratingTournament, handleProgressDate, handleGameChoice,
  showGameChoiceModal, setShowGameChoiceModal, showTournamentMatchModal, pendingPhaseEvent, koshienNotice, showNewspaper, crownOpen,
}) {
  const [run, setRun] = useState(null);       // { label, from, until, rank }
  const [report, setReport] = useState(null); // 止まった後のまとめ。日が進んだら出さない
  const [tick, setTick] = useState(0);
  const tried = useRef(null);
  const begunAt = useRef(0); // 前の日の計算を始めた時刻
  const stopping = useRef(false); // 計算の途中で「止める」を押した
  const oldCrown = useRef(false); // 押す前から優勝の帯が出ていた（日が進めば閉じる。そこでは止めない）
  const seen = useRef(0); // もう流した試合の数
  const today = seasonData.currentDate;

  const startBulk = (span) => {
    if (isSimulating || run) return;
    tried.current = null;
    begunAt.current = 0;
    stopping.current = false;
    seen.current = 0;
    oldCrown.current = crownOpen;
    const days = span === 'week' ? 7 : getDaysInMonth(today.year, today.month);
    setReport(null);
    setRun({ label: SPANS[span].label, from: today, until: advanceDate(today, days), rank: rankOf(rows, userTeamName) });
  };
  const finish = (title, text = '') => {
    setReport({ ...run, at: today, title, text });
    setRun(null);
  };

  const step = useLatest(() => {
    if (!run) return;
    if (pendingPhaseEvent) return finish(`${pendingPhaseEvent.label}の日です`, pendingPhaseEvent.desc);
    if (showTournamentMatchModal) return finish('大会の試合の日です', '采配するか、おまかせにするかを選べます。');
    if (koshienNotice) return finish('夏の高校野球の結果が届きました', '活躍した選手は、スカウトやドラフトにつながります。');
    if (!crownOpen) oldCrown.current = false;
    if (crownOpen && !oldCrown.current) return finish('リーグの優勝が決まりました');
    if (showNewspaper) return finish('ここで止めました');
    if (stopping.current) { setShowGameChoiceModal(false); return finish('ここで止めました'); }
    if (showGameChoiceModal) {
      if (nextUserGame?.playoffRound) return finish('プレーオフの試合の日です', '采配するか、スキップするかを選べます。');
      return handleGameChoice('skip', { quiet: true });
    }
    if (compareDates(today, run.until) >= 0) return finish(`${run.label}進みました`);
    const ahead = compareDates(today, run.from) > 0 && stopBefore(seasonData, userTeamName, nextUserGame);
    if (ahead) return finish(ahead.title, ahead.text);
    // 引き止められて窓も出ていない（スタメンを組めない。知らせの窓は出ている）
    const key = `${today.year}-${today.month}-${today.day}`;
    if (tried.current === key) return finish('スタメンを組めませんでした', '編成で打順を設定してください。');
    tried.current = key;
    // 引き止められた。窓が開いたなら上で扱う
    if (!handleProgressDate(1)) setTick((t) => t + 1);
    return undefined;
  });

  const shown = run || (report && compareDates(report.at, today) === 0 ? report : null);
  const digest = useMemo(() => shown && digestOf(seasonData.schedule, userTeamName, shown.from, today),
    [shown, seasonData.schedule, userTeamName, today]);

  const played = digest ? digest.games.length : 0;

  useEffect(() => {
    // 大会の組み合わせを作っている間は待つ（待たずに進めると、後から入る古い日付の状態で上書きされる）
    if (!run || isSimulating || isGeneratingTournament) return undefined;
    // 1コマ描いてから次の日へ。待っている間に止められたら取り消す（StrictMode の2回実行も、1回目はここで消える）
    let timer = 0;
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => {
        begunAt.current = performance.now();
        seen.current = played;
        step();
      }, played > seen.current ? Math.max(PAINT_MS, GAME_MS - (performance.now() - begunAt.current)) : PAINT_MS);
    });
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [run, tick, isSimulating, isGeneratingTournament, today, played, showGameChoiceModal, showTournamentMatchModal,
    pendingPhaseEvent, koshienNotice, crownOpen, showNewspaper, step]);

  return {
    running: !!run,
    left: run ? daysBetween(today, run.until) : 0,
    // 上の帯に出すもの（無ければ null）。`stop` は止まった理由
    view: shown && { ...digest, rankBefore: shown.rank, rank: rankOf(rows, userTeamName), stop: run ? null : { title: report.title, text: report.text } },
    startBulk,
    stopBulk: () => {
      if (!run) return;
      if (isSimulating) { stopping.current = true; return; } // その日の計算が終わったところで止まる
      setShowGameChoiceModal(false); // スキップする直前だった試合の窓を、止めた後に出さない
      finish('ここで止めました');
    },
    closeReport: () => setReport(null),
  };
}
