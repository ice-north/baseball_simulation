import React, { useState, useMemo, useEffect } from 'react';
import TutorialHint from './TutorialHint.jsx';
import { ScreenShell } from './GameUIComponents.jsx';
import { TEAMS_DATA } from '../teams-data.js';
import { remainingHeadToHead } from '../season/magicNumber.js';
import { formatDate } from '../season/seasonManager.js';
import { getScheduleByDate } from '../season/scheduleGenerator.js';
import { getModeCapabilities } from '../game/modeCapabilities.js';
import PreGameModal from './dateProgress/PreGameModal.jsx';
import NewspaperModal, { buildNewspaperData, buildTeamPageData } from './dateProgress/Newspaper.jsx';
import { KoshienNoticeModal, PhaseTransitionModal } from './dateProgress/Modals.jsx';
import { useKeyAction } from './useKeyAction.js';
import { useAfterPaint, useLatest } from './shell/afterPaint.js';
// 日程画面の中身は場面ごとに dateProgress/ に分けてある。
//   日を進める処理: useDayAdvance.js（イベント判定は dayEvents.js）
//   次の試合まで: autoAdvance.js / 1週間・1か月: bulkAdvance.js（前の日に止まる判定は bulkStops.js、得点の流れは DayTicker.jsx） / 開発用の早送り: devFastForward.jsx / スキップした試合の結果: MatchReel.jsx（まとめは season/dayStory.js）
//   左列: CalendarCard.jsx（中身は calendarMonth.js）・TodaysGames.jsx・PlayerRankings.jsx
//   右列: UniversityTournaments.jsx・CorporateTournamentTabs.jsx・LeagueStandings.jsx・NewsPanels.jsx（中身は newsFeed.js）・OtherWorlds.jsx
//   窓: TournamentMatchModal.jsx・PreGameModal.jsx・Newspaper.jsx・Modals.jsx
import { getStartingPitcher } from './dateProgress/gameInfo.js';
import { useDayAdvance, useResetStaleIndependentSchedules } from './dateProgress/useDayAdvance.js';
import { useAutoAdvance } from './dateProgress/autoAdvance.js';
import { useBulkAdvance } from './dateProgress/bulkAdvance.js';
import { useDevFastForward, DevAdvancePanel } from './dateProgress/devFastForward.jsx';
import { MatchReel } from './dateProgress/MatchReel.jsx';
import { TournamentExit } from './dateProgress/TournamentExit.jsx';
import { tournamentExit } from '../season/dayStory.js';
import { finalSeniors } from '../season/sendOffs.js';
import { SeasonMoments } from './dateProgress/SeasonMoments.jsx';
import HomeHud from './dateProgress/HomeHud.jsx';
import { useTournamentPanels, useTournamentAutoCollapse } from './dateProgress/tournamentPanels.js';
import { useCalendarMonth, DAY_NAMES } from './dateProgress/calendarMonth.js';
import { findTodaysTournamentMatches } from './dateProgress/todaysTournamentMatches.js';
import { useNewsFeed } from './dateProgress/newsFeed.js';
import CalendarCard from './dateProgress/CalendarCard.jsx';
import TodaysGames from './dateProgress/TodaysGames.jsx';
import PlayerRankings from './dateProgress/PlayerRankings.jsx';
import UniversityTournaments from './dateProgress/UniversityTournaments.jsx';
import CorporateTournamentTabs from './dateProgress/CorporateTournamentTabs.jsx';
import LeagueStandings from './dateProgress/LeagueStandings.jsx';
import NewsPanels, { AttentionNotes } from './dateProgress/NewsPanels.jsx';
import OtherWorlds from './dateProgress/OtherWorlds.jsx';
import TournamentMatchModal from './dateProgress/TournamentMatchModal.jsx';

// ⚠ フックを呼ぶ順番は、元の1つの関数だったときの effect の順番
//    （スキップの結果 → 采配後の再開 → 次の試合まで → 開発用の早送り → 1週間・1か月 → 独立リーグの日程の直し
//    → 大会が終わったら畳む → キー操作）に合わせてある。並べ替えないこと
const HOME_TABS = [['table', '順位'], ['news', 'ニュース'], ['leaders', '個人成績'], ['worlds', 'ほかの球界']];

const DateProgressContent = ({ seasonData, setSeasonData, onForceEvent, onSetupManagedGame, onOpenRoster, onOpen }) => {
  const [selectedMonth, setSelectedMonth] = useState(seasonData?.currentDate?.month || 4);
  const [isSimulating, setIsSimulating] = useState(false);
  const [showGameChoiceModal, setShowGameChoiceModal] = useState(false);  // 試合選択モーダル
  const [homeTab, setHomeTab] = useState('table'); // 右の切り替え
  const [rankingLeague, setRankingLeague] = useState('all');
  const panels = useTournamentPanels(seasonData);
  const [isGeneratingTournament, setIsGeneratingTournament] = useState(false); // 作っている大会の名前（文字）か false
  const [koshienNotice, setKoshienNotice] = useState(null);   // 夏の甲子園の結果ダイアログ
  const [crownOpen, setCrownOpen] = useState(false); // 優勝の帯が出ている（SeasonMoments が知らせる）
  const [skipNotice, setSkipNotice] = useState(null); // 結果を動きで見せる試合（スキップした自分の試合）
  const [watchTick, setWatchTick] = useState(0);              // 注目リスト更新の再描画トリガー
  const [showTournamentMatchModal, setShowTournamentMatchModal] = useState(null);
  const [scoutReportNotifications, setScoutReportNotifications] = useState([]);
  const [showNewspaper, setShowNewspaper] = useState(false);
  const [pendingPhaseEvent, setPendingPhaseEvent] = useState(null);
  const newspaperFameDateRef = React.useRef(null);

  const userTeamName = Object.keys(TEAMS_DATA || {})[0] || 'チームA';
  const modeCapabilities = getModeCapabilities(seasonData.settings);
  const isCorporate = modeCapabilities.corporate;
  const isUniversity = modeCapabilities.university;
  const currentPhase = seasonData.phase || 'off_season';
  const currentDate = seasonData.currentDate || { month: 4, day: 1, year: 1 };

  const standings = seasonData.standings || [];
  const leagueFormat = seasonData?.settings?.leagueFormat || 'single';
  const isTwoLeague = leagueFormat === 'two';
  const teamNamesList = seasonData?.settings?.teamNames || [];
  const leagueNamesList = seasonData?.settings?.leagueNames || ['リーグ1', 'リーグ2'];
  const halfTeams = Math.floor((seasonData?.settings?.teamsCount || 4) / 2);
  const league1Teams = isTwoLeague ? teamNamesList.slice(0, halfTeams) : [];
  const league2Teams = isTwoLeague ? teamNamesList.slice(halfTeams) : [];

  // 自分のリーグの順位表（2リーグ制は自分の側だけ）
  const ownLeagueRows = !isTwoLeague ? standings
    : standings.filter((r) => (league1Teams.includes(userTeamName) ? league1Teams : league2Teams).includes(r.team));

  const { handleProgressDate, executeSkipDay, handleGameChoice, startTournamentMatch } = useDayAdvance({
    seasonData, setSeasonData, onForceEvent, onSetupManagedGame,
    userTeamName, isUniversity, currentPhase, selectedMonth, setSelectedMonth,
    isSimulating, setIsSimulating, setShowGameChoiceModal, setShowTournamentMatchModal,
    setPendingPhaseEvent, setKoshienNotice, setIsGeneratingTournament,
    setSelectedRegionTab: panels.setSelectedRegionTab,
    setScoutReportNotifications, setSkipNotice,
  });

  const { nextUserGame, fixture, autoAdvanceLeft, startAutoAdvance } = useAutoAdvance({
    seasonData, userTeamName, isSimulating, handleProgressDate,
    modalOpen: !!(showGameChoiceModal || showTournamentMatchModal || pendingPhaseEvent || koshienNotice || showNewspaper),
  });

  // 人が押したときは、押した反応を1コマ描いてから進める（試合の計算で画面が固まる前に）。
  // 「次の試合まで」と早送りの繰り返しは、上のフックが `handleProgressDate` を直に呼ぶ
  const [pressed, afterPress] = useAfterPaint();
  const advanceNow = useLatest(() => handleProgressDate(1));
  const startAutoNow = useLatest(startAutoAdvance);
  const chooseNow = useLatest(handleGameChoice);
  const pressAdvance = () => afterPress(advanceNow);
  const pressChoice = (choice, opts) => {
    if (choice !== 'skip') { handleGameChoice(choice, opts); return; }
    setShowGameChoiceModal(false);
    afterPress(() => chooseNow(choice, opts));
  };

  const { devToolsEnabled, devLeft, setDevLeft, startDevAdvance } = useDevFastForward({
    seasonData, isSimulating, isGeneratingTournament, handleProgressDate, handleGameChoice,
    showGameChoiceModal, showTournamentMatchModal, pendingPhaseEvent, koshienNotice, setKoshienNotice,
  });

  const bulk = useBulkAdvance({
    seasonData, userTeamName, rows: isCorporate ? null : ownLeagueRows, nextUserGame, isSimulating, isGeneratingTournament,
    handleProgressDate, handleGameChoice, showGameChoiceModal, showTournamentMatchModal, pendingPhaseEvent, koshienNotice,
    showNewspaper, crownOpen, setShowGameChoiceModal,
  });

  useResetStaleIndependentSchedules(seasonData);
  useTournamentAutoCollapse(seasonData, panels);

  const { year, calendarCells, monthlyStats, calendarLabel } = useCalendarMonth({
    seasonData, selectedMonth, userTeamName, isCorporate, isUniversity,
  });

  const todaysGames = getScheduleByDate(seasonData.schedule, seasonData.currentDate);

  // ⚠ **「次の自チーム戦まであと何日」は撤去済み**（`nextUserGame`）。
  //    先頭の進行バーの中にあったが、バーごと撤去した。カレンダーは自チームの試合日を
  //    青、自チームのトーナメントを黄で塗っているので、**同じことが絵で分かる**。
  //    ⚠ データを作る `useMemo` も併せて消してある——描画されない state を残さない。

  // ⚠ **「昨日の結果」は撤去済み**（日程進行が縦に長くなりすぎたため）。
  //    `simulateScheduledGamesOnDate` の戻り値が一度も描画されていなかったのを直した機能で、
  //    データは `seasonData.results`（リーグ戦）＋ 各ブラケットの日付走査
  //    （トーナメント。社会人はリーグ戦を持たないのでこちらが本体）で作っていた。
  //    ⚠ **宣言だけ残さないこと**——描画されない state はこの作品が繰り返し踏んだ defect。
  //    復活させるなら git 履歴から戻し、**縦を増やさない置き方**にすること
  //    （⚠ かつてここに「進行バーの中に1行」と書いてあったが、**その進行バーも撤去した**。
  //    折りたたみか、カレンダーの「本日の試合」欄に畳むことになる）。

  // 今日のトーナメント試合を取得（「本日の対戦」欄に表示するため）
  const todaysTournamentMatches = useMemo(() => findTodaysTournamentMatches(seasonData, userTeamName),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seasonData.toshitaikou, seasonData.nihonSenshuken, seasonData.clubSenshuken, seasonData.regionalTournament, seasonData.currentDate, userTeamName]);

  // ⚠ **「本日の自チームの予定」は撤去済み**（`todaysUserMatch`）。進行バーの中にあったが、
  //    下の「本日の試合」欄が同じ内容をカードで出しており**二重だった**。
  //    ⚠ データを作る `useMemo` も併せて消してある——描画されない state を残さない。

  const totalGames = seasonData?.settings?.gamesPerSeason || 60;
  // 順位表の「M」用。残りの直接対決の数（日程が変わった時だけ数え直す）
  const headToHeadLeft = useMemo(() => remainingHeadToHead(seasonData?.schedule), [seasonData?.schedule]);

  const { newsFeed, attentionNotes } = useNewsFeed({
    seasonData, userTeamName, scoutReportNotifications, nextUserGame, isUniversity,
  });

  // キー操作: Space / Enter で「1日進める」（ボタンを押すのと同じ。UI点検 S4）。
  // この画面の窓（試合前・大会の試合・フェーズ移行・甲子園の結果・スポーツ新聞）が開いている間と、
  // 進めている途中（次の試合まで・開発用の早送り）は効かない
  const keyBlocked = pressed || isSimulating || autoAdvanceLeft > 0 || bulk.running || devLeft > 0 || isGeneratingTournament
    || showGameChoiceModal || !!showTournamentMatchModal || !!pendingPhaseEvent || !!koshienNotice || showNewspaper;
  // 結果の帯（MatchReel）が出ている間も、最初の1回は帯を閉じるのに使う
  const reelBlocked = pressed || isSimulating || devLeft > 0 || showGameChoiceModal || !!showTournamentMatchModal
    || !!pendingPhaseEvent || !!koshienNotice || showNewspaper;
  const reelOpen = skipNotice != null && !reelBlocked;
  // 出ている間に窓が開いたら、そこで終わりにする（窓を閉じた後に頭からやり直さない）
  useEffect(() => (reelOpen ? () => setSkipNotice(n => (n === skipNotice ? null : n)) : undefined), [reelOpen, skipNotice]);
  // 負けて大会が終わったときは、結果の帯の代わりに静かな1枚を出す
  const cupExit = useMemo(() => (skipNotice?.tournament ? tournamentExit(skipNotice.tournament, userTeamName) : null),
    [skipNotice, userTeamName]);
  useKeyAction((e) => {
    if (e.key !== ' ' && e.key !== 'Enter') return false;
    pressAdvance();
    return 'quiet';   // 音は鳴らさない（ボタンの data-quiet と同じ）
  }, !keyBlocked && !reelOpen && !crownOpen);
  useKeyAction((e) => {
    if (e.key !== ' ' && e.key !== 'Enter' && e.key !== 'Escape') return false;
    bulk.stopBulk();
    return true;
  }, bulk.running);

  // スポーツ新聞モーダル用のデータ生成
  // 紙面のデータ作りと描画は dateProgress/Newspaper.jsx へ抽出した（合計409行）
  const newspaperData = useMemo(
    () => (showNewspaper ? buildNewspaperData(seasonData, userTeamName, newspaperFameDateRef) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showNewspaper, seasonData.results?.length, seasonData.currentDate?.day]);
  // 1面（自チーム）の材料。読むだけなので開いている間だけ作る
  const newspaperTeamData = useMemo(
    () => (showNewspaper ? buildTeamPageData(seasonData, userTeamName, getStartingPitcher) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showNewspaper, seasonData.schedule, seasonData.standings, seasonData.currentDate?.day]);

  // ユーザーチームの成績取得
  if (isGeneratingTournament) {
    return (
      <div className="p-3 min-h-screen flex items-center justify-center" data-testid="tournament-generating">
        <div className="text-center">
          {/* isGeneratingTournament は作っている大会の名前（dayEvents.js が渡す。false で閉じる）。
              画面検査（lib/singleplayer.mjs の devIdle）は data-testid でこの画面を待つ */}
          <div className="text-ink text-xl font-bold mb-2">{typeof isGeneratingTournament === 'string' ? isGeneratingTournament : '大会'}を準備中...</div>
          <div className="text-ink-sub text-sm">トーナメントの組み合わせを作っています</div>
          <div className="load-line mt-4 w-48 mx-auto" aria-hidden="true" />
        </div>
      </div>
    );
  }

  return (
    <ScreenShell width="panel">
      <TutorialHint id="dateprogress-intro" title="シーズンの進め方">
        ここが基本画面です。<b className="text-cyan-200">「1日進める」</b>で1日進み、試合が自動で消化されて順位表・成績が更新されます。<b className="text-cyan-200">「次の試合まで」</b>を押すと、自分の試合の直前まで1日ずつまとめて進みます。<b className="text-cyan-200">「1週間」「1か月」</b>は、自分の試合もスキップしながら進み、大会やドラフトなどの前の日で止まります。自分の試合は采配してプレイすることもできます。「メニュー」から編成・チーム・成績などへ移動できます。
      </TutorialHint>

      {/* 一番上の帯（進めるボタン・日付・次の試合・順位）→ 左に暦と今日の対戦、右は切り替え。
          ⚠ 縦に並べ続けない: 前は順位・ニュース・個人成績・ほかの球界を全部縦に積み、読むのに長く送っていた。
          足すものは右の切り替えの中へ。すぐ手を打てる「気になる所」だけは暦の下に出したままにする */}
      <HomeHud
        seasonData={seasonData}
        userTeamName={userTeamName}
        rows={isCorporate ? null : ownLeagueRows}
        fixture={fixture}
        isSimulating={isSimulating}
        autoAdvanceLeft={autoAdvanceLeft}
        startAutoAdvance={() => afterPress(startAutoNow)}
        pressed={pressed}
        onAdvance={pressAdvance}
        bulk={bulk}
      />
      <div className={`home-body paper${reelOpen ? ' day-veil' : ''}`}>
        <div>
          <CalendarCard
            seasonData={seasonData}
            selectedMonth={selectedMonth}
            setSelectedMonth={setSelectedMonth}
            dayNames={DAY_NAMES}
            monthlyStats={monthlyStats}
            calendarCells={calendarCells}
            calendarLabel={calendarLabel}
            userTeamName={userTeamName}
            isTwoLeague={isTwoLeague}
            league1Teams={league1Teams}
            league2Teams={league2Teams}
          />

          <AttentionNotes notes={attentionNotes} onOpenRoster={onOpenRoster} onOpen={onOpen} />

          {/* 本日の対戦（無い日は出さない。次の試合は上の帯に出る） */}
          {todaysGames.length + todaysTournamentMatches.length > 0 && <TodaysGames
            seasonData={seasonData}
            userTeamName={userTeamName}
            todaysGames={todaysGames}
            todaysTournamentMatches={todaysTournamentMatches}
            isTwoLeague={isTwoLeague}
            league1Teams={league1Teams}
            league2Teams={league2Teams}
            setShowTournamentMatchModal={setShowTournamentMatchModal}
          />}
        </div>

        <div>
          <div className="home-tabs" role="tablist" aria-label="球界の情報">
            {HOME_TABS.map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={homeTab === id} onClick={() => setHomeTab(id)}>
                {id === 'table' && isCorporate ? '大会' : label}
              </button>
            ))}
          </div>
          <div key={homeTab} className="home-panel" role="tabpanel">
          {homeTab === 'table' && <>
          {/* 大学モード: トーナメント表示（順位表は共通のものを使用） */}
          {seasonData.settings?.universityMode && (
            <UniversityTournaments
              seasonData={seasonData}
              userTeamName={userTeamName}
              showUcTournament={panels.showUcTournament}
              setShowUcTournament={panels.setShowUcTournament}
              showMjTournament={panels.showMjTournament}
              setShowMjTournament={panels.setShowMjTournament}
            />
          )}
          {isCorporate ? (
            <CorporateTournamentTabs
              seasonData={seasonData}
              userTeamName={userTeamName}
              activeTournamentTab={panels.activeTournamentTab}
              setActiveTournamentTab={panels.setActiveTournamentTab}
              selectedRegionTab={panels.selectedRegionTab}
              setSelectedRegionTab={panels.setSelectedRegionTab}
              selectedBracketTab={panels.selectedBracketTab}
              setSelectedBracketTab={panels.setSelectedBracketTab}
              selectedRtRegionTab={panels.selectedRtRegionTab}
              setSelectedRtRegionTab={panels.setSelectedRtRegionTab}
            />
          ) : (
            <LeagueStandings
              seasonData={seasonData}
              currentDate={currentDate}
              standings={standings}
              userTeamName={userTeamName}
              totalGames={totalGames}
              headToHeadLeft={headToHeadLeft}
              isTwoLeague={isTwoLeague}
              league1Teams={league1Teams}
              league2Teams={league2Teams}
              leagueNamesList={leagueNamesList}
              uniStandingsTab={panels.uniStandingsTab}
              setUniStandingsTab={panels.setUniStandingsTab}
            />
          )}

          </>}

          {homeTab === 'news' && <NewsPanels
            seasonData={seasonData}
            newsFeed={newsFeed}
            setShowNewspaper={setShowNewspaper}
          />}

          {homeTab === 'leaders' && <PlayerRankings
            seasonData={seasonData}
            userTeamName={userTeamName}
            isTwoLeague={isTwoLeague}
            league1Teams={league1Teams}
            league2Teams={league2Teams}
            leagueNamesList={leagueNamesList}
            rankingLeague={rankingLeague}
            setRankingLeague={setRankingLeague}
          />}

          {/* 独立リーグ・大学リーグ・社会人の大会。自分のモードのものだけ開き、ほかは「ほかの球界」に畳む */}
          {homeTab === 'worlds' && <OtherWorlds
            seasonData={seasonData}
            userTeamName={userTeamName}
            modeCapabilities={modeCapabilities}
            isCorporate={isCorporate}
            isUniversity={isUniversity}
            showOtherLeagues={panels.showOtherLeagues}
            setShowOtherLeagues={panels.setShowOtherLeagues}
            showUniversityLeagues={panels.showUniversityLeagues}
            setShowUniversityLeagues={panels.setShowUniversityLeagues}
            expandedUniLeagues={panels.expandedUniLeagues}
            setExpandedUniLeagues={panels.setExpandedUniLeagues}
            showCorporateTournaments={panels.showCorporateTournaments}
            setShowCorporateTournaments={panels.setShowCorporateTournaments}
            expandedCorpTournaments={panels.expandedCorpTournaments}
            setExpandedCorpTournaments={panels.setExpandedCorpTournaments}
            uniRtRegionTab={panels.uniRtRegionTab}
            setUniRtRegionTab={panels.setUniRtRegionTab}
            showOtherWorlds={panels.showOtherWorlds}
            setShowOtherWorlds={panels.setShowOtherWorlds}
          />}
          </div>
        </div>
      </div>

      {/* トーナメント試合モーダル */}
      {showTournamentMatchModal && (
        <TournamentMatchModal
          showTournamentMatchModal={showTournamentMatchModal}
          setShowTournamentMatchModal={setShowTournamentMatchModal}
          seasonData={seasonData}
          setSeasonData={setSeasonData}
          userTeamName={userTeamName}
          startTournamentMatch={startTournamentMatch}
          setSkipNotice={setSkipNotice}
          executeSkipDay={executeSkipDay}
          afterPress={afterPress}
        />
      )}

      {/* スポーツ新聞モーダル */}
      {showNewspaper && newspaperData && (
        <NewspaperModal data={newspaperData} teamData={newspaperTeamData} seasonData={seasonData} onClose={() => setShowNewspaper(false)} />
      )}

      {/* スキップした試合の結果（8秒で消える。早送りの間と窓が開いている間は出さない） */}
      {reelOpen && cupExit && (
        <TournamentExit
          key={skipNotice.gameId}
          exit={cupExit}
          match={skipNotice.tournament.match}
          ownTeam={userTeamName}
          seniors={skipNotice.tournament.lastForSeniors
            ? finalSeniors(TEAMS_DATA[userTeamName], seasonData.universityNpbDrafted, userTeamName) : []}
          onClose={() => setSkipNotice(null)}
        />
      )}
      {reelOpen && !cupExit && (
        <MatchReel
          key={skipNotice.gameId}
          seasonData={seasonData}
          rows={ownLeagueRows}
          userTeamName={userTeamName}
          gameId={skipNotice.gameId}
          orderBefore={skipNotice.orderBefore}
          tournament={skipNotice.tournament}
          onClose={() => setSkipNotice(null)}
        />
      )}

      {/* 開幕の帯と、リーグの優勝が決まったときの動き（自分の試合の結果を見せた後） */}
      <SeasonMoments seasonData={seasonData} rows={ownLeagueRows} userTeamName={userTeamName}
        hidden={reelBlocked || reelOpen} busy={isSimulating || autoAdvanceLeft > 0 || bulk.running} skip={devLeft > 0} quick={bulk.running} onCrownOpen={setCrownOpen} />

      {/* 試合選択モーダル */}
      {showGameChoiceModal && !(bulk.running && !nextUserGame?.playoffRound) && <PreGameModal
        seasonData={seasonData}
        userTeamName={userTeamName}
        formatDate={formatDate}
        getStartingPitcher={getStartingPitcher}
        handleGameChoice={pressChoice}
        setShowGameChoiceModal={setShowGameChoiceModal}
      />}

      {/* 夏の甲子園の結果。操作はできないが、ここで見た選手がスカウト・ドラフトに繋がる */}
      <KoshienNoticeModal
        notice={koshienNotice}
        year={year}
        gameYear={seasonData?.settings?.year || 1}
        watchTick={watchTick}
        onClose={() => setKoshienNotice(null)}
        onWatchChange={() => setWatchTick(t => t + 1)} />
      {/* フェーズ移行確認モーダル */}
      <PhaseTransitionModal
        event={pendingPhaseEvent}
        onClose={() => setPendingPhaseEvent(null)}
        onProceed={(evt) => {
          setPendingPhaseEvent(null);
          if (onForceEvent) onForceEvent(evt);
        }} />
      {devToolsEnabled && (
        <DevAdvancePanel devLeft={devLeft} setDevLeft={setDevLeft} startDevAdvance={startDevAdvance} isSimulating={isSimulating} />
      )}
    </ScreenShell>
  );
};

const DateProgressScreen = (props) => props.seasonData
  ? <DateProgressContent {...props} />
  : <div className="p-8 text-white">読み込み中...</div>;

export default DateProgressScreen;
