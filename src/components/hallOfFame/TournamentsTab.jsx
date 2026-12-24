// 球団史の「大会」タブ。入口は `src/components/HallOfFameScreen.jsx`。

import { Blank, TeamPlate } from '../motion/BookStage.jsx';
import { cupShort } from '../../season/cupNames.js';

const Line = ({ title, children }) => <div className="cup-line"><dt>{title}</dt><dd>{children}</dd></div>;

const Cup = ({ title, cup }) => cup ? (
  <Line title={title}>
    {cup.champion ? <><TeamPlate name={cup.champion}><small>優勝</small></TeamPlate>{cup.runnerUp && <small>準優勝: {cup.runnerUp}</small>}</> : <small>開催中</small>}
  </Line>
) : null;

export default function TournamentsTab({ seasonData }) {
  const history = seasonData?.tournamentHistory || [];
  const currentYear = seasonData?.year;
  const isCorporate = seasonData?.settings?.corporateMode;
  const isUniversity = seasonData?.settings?.universityMode;
  const allRecords = [...history];

  // 今シーズンの進行中データを追加
  const rt = seasonData?.regionalTournament;
  const td = seasonData?.toshitaikou;
  const ns = seasonData?.nihonSenshuken;
  const cs = seasonData?.clubSenshuken;
  const uc = seasonData?.universityChampionship;
  const mj = seasonData?.meijiJingu;
  const fa = seasonData?.frozenAwards;

  const hasCorporateCurrent = isCorporate && (rt?.generated || td?.generated || ns?.generated || cs?.generated);
  const hasUniversityCurrent = isUniversity && (uc?.phase || mj?.phase);
  const hasIndependentCurrent = !isCorporate && !isUniversity && fa?.champion;

  if (hasCorporateCurrent || hasUniversityCurrent || hasIndependentCurrent) {
    const cur = { year: currentYear, calendarYear: seasonData?.currentDate?.year, isCurrent: true };
    if (hasCorporateCurrent) {
      if (rt?.phase === 'done' && rt.brackets) {
        cur.regional = {};
        Object.entries(rt.brackets).forEach(([rid, region]) => {
          cur.regional[rid] = { regionName: region.regionName, champion: region.champion };
        });
      }
      if (td?.generated) cur.toshitaikou = { champion: td.champion, runnerUp: td.runnerUp };
      if (ns?.generated) cur.senshuken = { champion: ns.champion, runnerUp: ns.runnerUp };
      if (cs?.generated) cur.club = { champion: cs.champion, runnerUp: cs.runnerUp };
    }
    if (hasUniversityCurrent) {
      if (uc?.phase) cur.universityChampionship = { champion: uc.champion, runnerUp: uc.runnerUp };
      if (mj?.phase) cur.meijiJingu = { champion: mj.champion, runnerUp: mj.runnerUp };
    }
    if (hasIndependentCurrent) {
      cur.leagueChampion = fa.champion;
    }
    allRecords.push(cur);
  }

  const sorted = [...allRecords].sort((a, b) => (b.year || 0) - (a.year || 0));
  if (sorted.length === 0) return <Blank title="まだ大会記録がありません">シーズン終了後に大会結果がここに記録されます</Blank>;
  return sorted.map((rec, ri) => (
    <section key={ri} className="bg-surface-2 cup-year">
      <header>
        <span className="year-tag">{rec.year}<small>年目</small></span>
        {rec.calendarYear && <small>{rec.calendarYear}年</small>}
        {rec.isCurrent && <span className="is-now">今季</span>}
      </header>
      <dl>
        {!Object.keys(rec).some(k => !['year', 'calendarYear', 'isCurrent'].includes(k) && rec[k]) && <Line title="今季の大会"><small>まだ結果が出ていません</small></Line>}
        {/* 独立リーグ */}
        {rec.leagueChampion && <Line title="リーグ優勝"><TeamPlate name={rec.leagueChampion} /></Line>}
        {rec.playoffChampion && <Line title="プレーオフ優勝"><TeamPlate name={rec.playoffChampion} /></Line>}
        {/* 大学・社会人の全国大会 */}
        <Cup title={cupShort('uniSpring')} cup={rec.universityChampionship} />
        <Cup title={cupShort('uniAutumn')} cup={rec.meijiJingu} />
        <Cup title={cupShort('toshi')} cup={rec.toshitaikou} />
        <Cup title={cupShort('nihon')} cup={rec.senshuken} />
        <Cup title={cupShort('club')} cup={rec.club} />
        {/* 社会人: 地域トーナメント・都市対抗の予選 */}
        {rec.regional && (
          <Line title="地域トーナメント">
            {Object.values(rec.regional).map((r, i) => <small key={i}>{r.regionName}: <b>{r.champion || '未決定'}</b></small>)}
          </Line>
        )}
        {rec.toshitaikouQualifiers && (
          <details>
            <summary>{cupShort('toshi')} 地区予選の結果</summary>
            <Line title="代表">
              {Object.values(rec.toshitaikouQualifiers).map((q, i) => <small key={i}>{q.regionName}: <b>{q.qualifiedTeams?.join('、') || '-'}</b></small>)}
            </Line>
          </details>
        )}
      </dl>
    </section>
  ));
}
