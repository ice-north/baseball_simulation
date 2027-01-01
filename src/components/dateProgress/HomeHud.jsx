// 日程画面の一番上の帯: 日を進めるボタン・今日の日付・次の試合・自分の順位。
// 下へ送っても上に残るので、「次に何があるか」と「進める」がいつも見える。
import { TEAMS_DATA } from '../../teams-data.js';
import { shownSeason } from '../../season/shownStats.js';
import { formatEra } from '../../utils/pitchingRates.js';
import { StandingHeadline } from './StandingHeadline.jsx';
import { DayTicker } from './DayTicker.jsx';
import { getStartingPitcher } from './gameInfo.js';
import { toneVars, versusTones } from '../../season/teamTone.js';
import '../shell/soloShell.css';
import '../motion/home.css';

const DOW = ['日', '月', '火', '水', '木', '金', '土'];
const dowOf = (d) => new Date(d.year, d.month - 1, d.day).getDay();

const Side = ({ team, own, tone }) => {
  // 大会で、別の組の勝者を待っているとき
  if (!team) return <div className="hud-side" style={{ '--team': '#2b4a68', '--on-team': '#f4f1e8' }}><strong>相手待ち</strong><span>別の組の勝者</span></div>;
  const starter = TEAMS_DATA[team] ? getStartingPitcher(team) : null;
  const p = starter && shownSeason(starter)?.pitching;
  return (
    <div className={`hud-side${own ? ' is-own' : ''}${team.length > 6 ? ' is-long' : ''}`} style={{ ...toneVars(tone), '--len': team.length }}>
      <strong title={team}>{team}</strong>
      <span>{starter ? <>先発予定 <b>{starter.name}</b>{p?.games > 0 && <i>{p.wins || 0}勝{p.losses || 0}敗 {formatEra(p)}</i>}</> : '先発未定'}</span>
    </div>
  );
};

export default function HomeHud({ seasonData, userTeamName, rows, fixture, isSimulating, autoAdvanceLeft, startAutoAdvance, pressed, onAdvance, bulk }) {
  const d = seasonData.currentDate;
  const dow = dowOf(d);
  const running = autoAdvanceLeft > 0 || bulk.running;
  const days = fixture ? fixture.days : -1;
  const [awayTone, homeTone] = fixture ? versusTones(fixture.away || '', fixture.home, userTeamName) : [];
  // まとめて進めている間は得点を流し、止まったら理由とまとめを出す。まだ試合が無いうちは、いつもの「次の試合」のまま
  const ticker = bulk.view && (bulk.view.stop || bulk.view.games.length > 0);
  const nextText = fixture && (days === 0 ? `今日は${fixture.label}の試合があります。`
    : `次の試合は${fixture.date.month}月${fixture.date.day}日（${DOW[dowOf(fixture.date)]}）、${fixture.label}です。`);
  return (
    <section className={`home-hud${running ? ' is-running' : ''}`} aria-label="今日と次の試合">
      {/* 進めるボタンは左メニュー「日程進行」のすぐ隣に置く（いしだ 2026-12-24。右の端にあって、押しに行くのが遠かった） */}
      <div className="hud-actions">
        {bulk.running ? (
          <button type="button" className="hud-go is-stop" data-while-busy onClick={bulk.stopBulk} title="今日で止める（Space か Esc キーでも止まります）">
            止める<small>残り{bulk.left}日</small>
          </button>
        ) : (
          <button type="button" className="hud-go" data-quiet aria-busy={pressed} onClick={onAdvance} disabled={isSimulating || running}
            title="1日進める（Space か Enter キーでも進みます）">
            {/* 残りは「試合日まで」で数える（`autoAdvanceLeft` は試合日に呼ぶ1回分を含む） */}
            {autoAdvanceLeft > 1 ? `進行中… 残り${autoAdvanceLeft - 1}日` : running ? '進行中…' : '1日進める'}
            {!running && <kbd aria-hidden="true">Space</kbd>}
          </button>
        )}
        <button type="button" className="hud-skip" onClick={startAutoAdvance} disabled={isSimulating || running || days < 1}
          title={days === 0 ? '今日が試合の日です（「1日進める」で試合へ）' : days < 0 ? '次の試合が予定されていません' : `${days}日進めて、次の試合の前で止まります`}>
          次の<br className="md:hidden" />試合まで
        </button>
        <div className="hud-bulk">
          {[['week', '1週間'], ['month', '1か月']].map(([span, label]) => (
            <button key={span} type="button" onClick={() => bulk.startBulk(span)} disabled={isSimulating || running || pressed}
              title={`${label}まとめて進める。自分の試合はスキップし、大会やドラフトなどの前の日で止まります`}>{label}</button>
          ))}
        </div>
      </div>
      <div className="hud-date">
        <span>{d.year}年</span>
        <b key={d.day}>{d.month}<i>/</i>{d.day}</b>
        <span className={dow === 0 ? 'is-sun' : dow === 6 ? 'is-sat' : ''}>{DOW[dow]}曜日</span>
      </div>
      <div className={`hud-next${days === 0 ? ' is-today' : ''}`}>
        {ticker ? <DayTicker view={bulk.view} userTeamName={userTeamName} next={nextText} onClose={bulk.closeReport} /> : fixture ? (
          <div key={`${fixture.date.month}/${fixture.date.day}`} className="hud-match">
            <p>
              <em>{days === 0 ? '今日の試合' : `次の試合まで${days}日`}</em>
              {days > 0 && <span>{fixture.date.month}月{fixture.date.day}日（{DOW[dowOf(fixture.date)]}）</span>}
              <span>{fixture.label}</span>
            </p>
            <div className="hud-versus">
              <Side team={fixture.away} own={fixture.away === userTeamName} tone={awayTone} />
              <i aria-hidden="true">VS</i>
              <Side team={fixture.home} own={fixture.home === userTeamName} tone={homeTone} />
            </div>
          </div>
        ) : <p className="hud-none">この先に決まっている試合はありません</p>}
      </div>
      {rows && <StandingHeadline seasonData={seasonData} rows={rows} userTeamName={userTeamName} />}
    </section>
  );
}
