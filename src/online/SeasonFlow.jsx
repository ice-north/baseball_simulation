import React from 'react';
import { SEASON_STEPS, turnOfDate } from './shared.js';
import { formatDeadline } from './LeaguePanels.jsx';

// ============================================================
// 1年の流れの帯（シーズン → プレーオフ → 契約更改 → トライアウト →
// 年度更新 → キャンプ → 開幕）。いまの段階を光らせ、その下に
// 「いま何をするか」と時刻を1〜2行で出す。
//
// ⚠ いしだ指摘: シーズン後の流れ・いまの段階・何をすればいいかが分からない。
//    段階はサーバーが決める（`view.stage`、`seasonStage`）。画面で日付から
//    推し量らないこと（スマホ・アプリと食い違う）。
// ⚠ 初期メンバー選択（`pack_select`）の間は出さない。リーグの最初の1回だけで、
//    その画面に流れの説明がある。
// ============================================================

/** いまの段階の説明文（1行目: 段階と時刻、2行目: やること） */
export function stageLines(view) {
  const stage = view?.stage;
  const step = SEASON_STEPS.find((s) => s.key === stage?.key);
  if (!step) return null;
  const next =
    view.nextAdvanceAt && formatDeadline(view.nextAdvanceAt);
  let head;
  if (stage.open) {
    head = view.phase?.deadline
      ? `いまは${step.label}（締め切り ${formatDeadline(view.phase.deadline)}）`
      : `いまは${step.label}`;
  } else if (step.key === 'opening') {
    head = next ? `${next} に開幕します` : 'まもなく開幕します';
  } else {
    // ⚠ 手続きの合間。次の進行で開く（最大45分）。何も無いように見せない
    head = next
      ? `次の進行（${next}）で${step.label}${step.key === 'year_end' ? 'が行われ、キャンプが開きます' : 'が開きます'}`
      : `まもなく${step.label}が始まります`;
  }
  return { step, head, todo: step.todo };
}

export default function SeasonFlow({ view, compact = false }) {
  const stage = view?.stage;
  if (!stage || stage.key === 'pack_select') return null;
  const index = SEASON_STEPS.findIndex((s) => s.key === stage.key);
  if (index < 0) return null;
  const lines = stageLines(view);
  return (
    <section
      className={`online-card online-season-flow${compact ? ' is-compact' : ''}`}
      aria-label="1年の流れ"
    >
      <ol className="online-season-steps">
        {SEASON_STEPS.map((s, i) => {
          // ⚠ スマホ幅（compact）では前後だけ出す。7つ並べると、いまの段階が
          //    右端の外に隠れていた（キャンプ・開幕が見えない）
          if (compact && (i < index - 1 || i > index + 2)) return null;
          const state =
            i < index
              ? 'done'
              : i === index
                ? stage.open
                  ? 'now'
                  : 'next'
                : 'later';
          return (
            <li
              key={s.key}
              data-state={state}
              aria-current={i === index ? 'step' : undefined}
            >
              <b>{s.label}</b>
              <small>{s.when}</small>
            </li>
          );
        })}
      </ol>
      {lines && (
        <p className="online-season-now">
          <strong>{lines.head}</strong>
          <span>{lines.todo}</span>
        </p>
      )}
    </section>
  );
}

// 自分で決める手続き（1年の流れのうち）
const DECIDE_STEPS = ['contract', 'tryout', 'camp'];
/**
 * 決定待ちの手続きが無いときに、**次に決める手続きとその時間を大きく**出す（P2 2026-11-25）。
 * ⚠ 以前は「現在、決定待ちの手続きはありません」の1行だけで、画面のほとんどがキャンプ結果の
 *    表だった。次に何をいつ決めるのかが、帯（`SeasonFlow`）の小さな字を読まないと分からなかった。
 * ⚠ 時刻は帯と同じ曜日の枠（`SEASON_STEPS` の `when`）で書く。日付を画面で推し量らない
 *    （段階はサーバーが決める。検証モードは時計が違う）
 */
// 次に決める手続き（無ければ null）。`NextProcedure` が出るかどうかもこれで決める
const nextProcedureOf = (view) => {
  const stage = view?.stage;
  const index = SEASON_STEPS.findIndex((s) => s.key === stage?.key);
  if (index < 0) return null;
  // いまの段階が開いている（シーズン中など）なら次の段階から、開く前ならその段階から探す
  return (
    [...SEASON_STEPS.slice(stage.open ? index + 1 : index), ...SEASON_STEPS].find((s) =>
      DECIDE_STEPS.includes(s.key),
    ) || null
  );
};
export const nextProcedureShown = (view) => !!nextProcedureOf(view);

export function NextProcedure({ view }) {
  const stage = view?.stage;
  const next = nextProcedureOf(view);
  if (!next) return null;
  const turn =
    stage.key === 'season' ? turnOfDate(view.currentDate, view.seasonTurns) : null;
  // ⚠ `currentDate` は**これから行う**ターン（LeagueBoard の直近の試合も now - 1 までを済んだ回とする）。
  //    残りはそのターンも数える（以前は1少なく、最終ターンの前に「残り0ターン」と出た。監査16）
  const left = turn && view.seasonTurns ? view.seasonTurns - turn + 1 : null;
  const lines = stageLines(view);
  return (
    <section className="online-card online-next-procedure" aria-label="次の手続き">
      <small>次に決める手続き</small>
      <p>
        <strong>{next.label}</strong>
        <b>{next.when}</b>
      </p>
      <span>
        {stage.key === 'season'
          ? `${left != null ? `シーズンは残り${left}ターン。` : ''}シーズンとプレーオフが終わると開きます。`
          : lines?.head}
      </span>
    </section>
  );
}

/** 週末の予定を出すのはシーズンの残りがこのターン数以下から（1日＝32ターンなので、金曜のうち） */
const WEEKEND_PLAN_TURNS = 32;
/**
 * 週末の予定（いしだ 2026-12-12「画面を見やすく」案6）。シーズンの終わりの日（金曜）からストーブリーグが
 * 開くまで、ホームに「土 0:00〜24:00 契約更改とトライアウト／日 キャンプ／月 0:00 開幕」を出す。
 * ⚠ 時刻の文は `SEASON_STEPS` と同じ所から作る（2か所に書かない）
 */
export function WeekendPlan({ view }) {
  const stage = view?.stage;
  if (!stage) return null;
  const turn = stage.key === 'season' ? turnOfDate(view.currentDate, view.seasonTurns) : null;
  const left = turn && view.seasonTurns ? view.seasonTurns - turn + 1 : null;
  const soon =
    stage.key === 'postseason' || (stage.key === 'season' && left != null && left <= WEEKEND_PLAN_TURNS);
  if (!soon) return null;
  const step = (key) => SEASON_STEPS.find((s) => s.key === key);
  return (
    <section className="online-card online-weekend-plan" aria-label="週末の予定">
      <h2>週末の予定</h2>
      <ul>
        <li>
          <b>土 0:00〜24:00</b> 契約更改とトライアウト（契約更改を確定するとすぐトライアウト。リストは締め切りまで何度でも出し直せます）
        </li>
        <li>
          <b>{step('camp')?.when}</b> キャンプ（4クール）
        </li>
        <li>
          <b>{step('opening')?.when}</b> 開幕
        </li>
      </ul>
    </section>
  );
}
