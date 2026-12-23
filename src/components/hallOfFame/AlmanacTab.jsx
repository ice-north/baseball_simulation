// 球団史の「年鑑」タブ（歴代タイトル・記録）。入口は `src/components/HallOfFameScreen.jsx`。
import SoloHonors from '../SoloHonors.jsx';
import { Blank, TeamPlate } from '../motion/BookStage.jsx';
import { teamTone } from '../../season/teamTone.js';
import { Place } from './Place.jsx';

export default function AlmanacTab({ TITLE_DEFS, almanac, seasonData }) {
  if (almanac.years.length === 0 && almanac.secondCareers.length === 0) {
    return <Blank title="まだ年鑑データがありません">シーズンを終えるごとに、その年のタイトルホルダーが記録されていきます</Blank>;
  }
  const honored = almanac.years.filter(h => h.awards?.honors || h.awards?.milestones);
  const most = Math.max(1, ...almanac.champRanking.map(c => c.n));
  return (
    <>
      {/* 歴代シーズン記録（各タイトルの最高値） */}
      <section className="bg-surface-2 p-4">
        <h2>歴代シーズン記録</h2>
        <ul className="record-grid">
          {TITLE_DEFS.map(def => {
            const b = almanac.bestSeason[def.key];
            return (
              <li key={def.key}>
                <span>{def.label}</span>
                <strong>{b ? b.display : '-'}</strong>
                {b && <><b>{b.name}</b><small>{b.team}・{b.year}年目</small></>}
              </li>
            );
          })}
        </ul>
      </section>

      {/* 球団別リーグ優勝回数 */}
      {almanac.champRanking.length > 0 && (
        <section className="bg-surface-2 p-4">
          <h2>球団別リーグ優勝回数</h2>
          <ul className="champ-bars">
            {almanac.champRanking.map(c => (
              <li key={c.team} style={{ '--c': teamTone(c.team).solid }}>
                <span className="truncate" title={c.team}>{c.team}</span>
                <i style={{ width: `${(100 * c.n) / most}%` }} />
                <b>{c.n}<small>回</small></b>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 通算タイトル数ランキング */}
      <section className="bg-surface-2 p-4">
        <h2>通算タイトル数</h2>
        {almanac.titleRanking.length === 0 ? <p className="book-note">記録はまだありません</p> : (
          <div className="book-scroll">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className="py-2 px-3 text-center w-14">順位</th>
                  <th className="py-2 px-3 text-left">選手</th>
                  <th className="py-2 px-3 text-center w-20">タイトル</th>
                  <th className="py-2 px-3 text-left">内訳</th>
                </tr>
              </thead>
              <tbody>
                {almanac.titleRanking.map((p, i) => (
                  <tr key={p.name + i} className="border-b border-gray-700/40">
                    <td className="py-1.5 px-3 text-center"><Place n={i + 1} /></td>
                    <td className="py-1.5 px-3 font-bold whitespace-nowrap">{p.name}<span className="text-gray-300 font-normal text-xs ml-2">{p.team}</span></td>
                    <td className="py-1.5 px-3 text-center whitespace-nowrap"><span className="place-n">{p.total}</span> 冠</td>
                    <td className="py-1.5 px-3">
                      {TITLE_DEFS.filter(d => p.byKey[d.key]).map(d => `${d.label}${p.byKey[d.key] > 1 ? `×${p.byKey[d.key]}` : ''}`).join('・')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 引退者のセカンドキャリア（監督・コーチ・スカウト） */}
      {almanac.secondCareers.length > 0 && (
        <section className="bg-surface-2 p-4">
          <h2>引退後の指導者</h2>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-8 text-sm">
            {almanac.secondCareers.map((sc, i) => (
              <li key={sc.name + i} className="flex flex-wrap items-baseline gap-x-3 py-1.5 border-b border-gray-700/40">
                <b>{sc.name}</b><span>{sc.title}</span>
                <span className="text-gray-300 text-xs ml-auto">{sc.team}・{sc.year}年目〜</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 歴代の年間表彰・節目の記録（E1。足す前の年は無い） */}
      {honored.length > 0 && (
        <section className="bg-surface-2 p-4">
          <h2>歴代の年間表彰</h2>
          {honored.map(h => (
            <div key={h.year} className="border-b border-gray-700/40 py-2">
              <span className="year-tag">{h.year}<small>年目</small></span>
              <SoloHonors awards={h.awards} userTeamName={seasonData?.settings?.teamNames?.[0] || null} compact />
            </div>
          ))}
        </section>
      )}

      {/* 歴代タイトルホルダー（年度別） */}
      <section className="bg-surface-2 p-4">
        <h2>歴代タイトルホルダー</h2>
        <div className="book-scroll">
          <table className="w-full text-sm whitespace-nowrap">
            <thead>
              <tr>
                <th className="py-2 px-3 text-center sticky left-0">年</th>
                <th className="py-2 px-3 text-left">優勝</th>
                {TITLE_DEFS.map(d => <th key={d.key} className="py-2 px-3 text-left">{d.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {almanac.years.map(h => {
                const champ = h.leagueChampion || h.standings?.[0]?.team;
                return (
                  <tr key={h.year} className="border-b border-gray-700/40">
                    <td className="py-1.5 px-3 text-center sticky left-0 bg-surface-2"><span className="place-n">{h.year}</span></td>
                    <td className="py-1.5 px-3">{champ ? <TeamPlate name={champ} /> : '-'}</td>
                    {TITLE_DEFS.map(d => {
                      const a = h.awards?.[d.key];
                      return <td key={d.key} className="py-1.5 px-3">{a && a.name ? <><b>{a.name}</b><span className="ml-1.5">{d.fmt(a[d.stat])}</span></> : '-'}</td>;
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
