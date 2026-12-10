import React from 'react';
import { useTradeStart } from './tradeStart.js';

// ============================================================
// 編成会議（自球団。PC のチーム分析、スマホWeb の選手）。もしもの作戦とトレード調査。
// ⚠ 文はサーバーが作る（`server/staffReport.mjs`）。アプリ（`TeamAnalysisScreen.kt` の StaffReportCard）と同じ並び。
// ⚠ トレード案は「トレード画面で開く」で、相手と選手を入れたトレードの画面へ移るだけ（送るのは人）。
//    窓口（`useTradeStart`）が無いところ（スマホWeb）ではボタンを出さない。
// ⚠ 作戦は「方針・采配へ」で開くだけ。勝手に替えない
// ============================================================

/** 今季の采配の成績の注（アプリの `PlayersScreen.kt` の StaffReportCard と同じ文） */
const TACTICS_NOTE = '代打と継投の結果を、CPU球団の平均と並べています。継投は、回の頭で代えたときも回の途中で代えたときも、代えた後にその回で取られた点（前の投手が残した走者の得点も入る）で数えます。守備固めは記録に無いので数えていません。今季に球団を移った選手の代打も数えていません。';

export default function StaffReport({ report, open }) {
  const startTrade = useTradeStart();
  if (!report) return null;
  return (
    <section className="online-card online-diagnosis online-staff-report" aria-label="編成会議">
      <h2>編成会議（{report.games}試合の時点）</h2>
      <p className="online-muted">
        スタッフが{report.every}試合ごとに、裏で作戦を替えた試合を戦わせて比べ、調べた時点でCPU球団が受けるトレードを探しています（その後の試合で変わることがあります）。
        本物の試合・成績には何も残りません。
      </p>
      <h3>もしもの作戦</h3>
      <div className="online-news-list">
        {report.whatIf.map((row) => (
          <article key={row.key}>
            <span>{row.text}</span>
          </article>
        ))}
        {!report.whatIf.length && (
          <article>
            <span>まだ試していません。</span>
          </article>
        )}
      </div>
      {open && report.whatIf.length > 0 && (
        <p>
          <button onClick={() => open('tactics')}>方針・采配へ</button>
        </p>
      )}
      {report.tactics?.length > 0 && (
        <>
          <h3>今季の采配の成績</h3>
          <div className="online-news-list" data-testid="staff-tactics">
            {report.tactics.map((row) => (
              <article key={row.key}>
                <span>{row.text}</span>
              </article>
            ))}
          </div>
          <p className="online-muted">{TACTICS_NOTE}</p>
        </>
      )}
      <h3>トレード調査</h3>
      <div className="online-news-list">
        {report.trades.map((t) => (
          <article key={`${t.to}:${t.get.map((p) => p.id).join(',')}`}>
            <span>{t.text}</span>
            {startTrade && (
              <button
                onClick={() =>
                  startTrade(t.to, t.get[0], {
                    give: t.give.map((p) => p.id),
                    get: t.get.map((p) => p.id),
                  })
                }
              >
                トレード画面で開く
              </button>
            )}
          </article>
        ))}
        {!report.trades.length && (
          <article>
            <span>いまCPU球団が受けて、こちらの戦力が上がる交換は見つかりませんでした。</span>
          </article>
        )}
      </div>
    </section>
  );
}
