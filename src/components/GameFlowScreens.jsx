import { tell } from './shell/ask.js';
import React from 'react';
import { RANK_LABELS } from '../utils/constants.js';
import SelectShell from './select/SelectShell.jsx';
import Appointment, { APPOINTMENT_MS } from './select/Appointment.jsx';
import Briefing, { BriefingFirst } from './select/Briefing.jsx';
import { Roll } from './motion/Roll.jsx';
import TeamSelectCard from './select/TeamSelectCard.jsx';
import { TEAMS_DATA, initializeAllPitchingRotations } from '../teams-data.js';
import { applyChosenNames } from '../names/nameBook.js';
import { applyChosenRanks } from '../names/teamRanks.js';
import TeamNamesScreen from './names/TeamNamesScreen.jsx';
import TeamLogosScreen from './names/TeamLogosScreen.jsx';
import { createSeasonData } from '../season/seasonManager.js';
import { generateOptimalLineup, generatePitchingRotation, generateAllTeamsLineup } from '../game/lineupGenerator.js';
import { openSoloSeason } from '../season/soloSeasonSteps.js';
import { initializeCorporateGame, initializeParallelWorldForIndependent, ensureUserIndependentLeagueTagged } from '../corporate/corporateInit.js';
import { INDEPENDENT_LEAGUES } from '../corporate/independentLeagueData.js';
import { initializeWorld, WORLD_DATA } from '../corporate/worldData.js';
import { clearUniversityPool, clearHighSchoolPool } from '../state/schoolPools.js';
import { UNIVERSITY_REGIONS } from '../university/universityTeamsData.js';
import { initializeUniversityGame, getUniversityLeagueSchedule, getUniversityLeagueStandings } from '../university/universityInit.js';

let selectedIndependentLeague = null;
// 就任の1枚（`select/Appointment.jsx`）に出す名前
let appointed = null;

import StartScreen from './StartScreen.jsx';
import ManualScreen from './ManualScreen.jsx';
import NewGameRegulationsScreen from './NewGameRegulationsScreen.jsx';
import TryoutScreen from './TryoutScreen.jsx';
import CampScreen from './CampScreen.jsx';
import SandboxSetupScreen from './SandboxSetupScreen.jsx';
import UniversityTeamSelectScreen from './UniversitySelectScreen.jsx';
import { ModeSelectScreen, CorporateTeamSelectScreen } from './CorporateSelectScreen.jsx';
import CorporateTeamsScreen from './names/CorporateTeamsScreen.jsx';
import { withoutTryoutDraft } from '../season/tryoutDraftState.js';

// 名前とランクを、この端末のエディットで選んだものにする（別の保存を開いた後でも）
const applyChosen = () => { applyChosenNames(); applyChosenRanks(); };

// ゲームフロースタート画面群
const GameFlowScreens = ({
  gameFlowState,
  setGameFlowState,
  gameMode,
  setGameMode,
  seasonData,
  setSeasonData,
  allTeams,
  userTeamName,
  hasSaveData,
  saveSlots,
  saveGame,
  loadGame,
  loadAutosave,
  initializeNewGame,
  setScreenMode,
  setManagementView,
  setSelectedMonth,
  setLeagueConfig
}) => {
  // 新しいゲームの開幕（キャンプ・チーム設定の後）。背番号の画面から始める
  const enterFirstSeason = () => {
    setSelectedMonth(4);
    setManagementView('jersey');
    setScreenMode('management');
    setGameFlowState('season');
  };
  // ⚠ 新しいゲームは自チームの打順を推奨で組み直し、能力の記録は取らない（`soloSeasonSteps.js`）
  const openFirstSeason = (regional = null) => {
    const opening = openSoloSeason({ userTeamName, year: seasonData?.year, regional });
    setSeasonData(prev => ({ ...prev, ...opening }));
    enterFirstSeason();
  };

  // TITLE: スタート画面
  if (gameFlowState === 'title') {
    return <StartScreen
      onNewGame={() => { applyChosen(); setGameMode('normal'); setGameFlowState('newgame_mode_select'); }}
      onSandbox={() => { applyChosen(); setGameMode('sandbox'); setGameFlowState('sandbox_regulations'); }}
      onContinue={async (slotIndex) => {
        const result = await loadGame(slotIndex);
        if (!result?.success) tell('ロードできませんでした', result?.error);
        return result;
      }}
      onEdit={async (slotIndex) => {
        const result = await loadGame(slotIndex);
        if (result?.success) {
          setManagementView('edit');
        } else {
          tell('ロードできませんでした', result?.error);
        }
      }}
      onEditNames={() => { applyChosen(); setGameFlowState('edit_names'); }}
      onEditLogos={() => { applyChosen(); setGameFlowState('edit_logos'); }}
      onEditCorporateNames={() => { applyChosen(); setGameFlowState('edit_corporate_names'); }}
      onManual={() => setGameFlowState('manual')}
      onContinueAutosave={async (options) => {
        const result = await loadAutosave(options);
        if (!result?.success) tell('オートセーブをロードできませんでした', result?.error);
      }}
      hasSaveData={hasSaveData}
      saveSlots={saveSlots}
    />;
  }

  // MODE SELECT: 独立リーグ / 社会人野球 / 大学野球 選択
  if (gameFlowState === 'newgame_mode_select') {
    return <ModeSelectScreen
      onSelectIndependent={() => setGameFlowState('newgame_league_select')}
      onSelectCorporate={() => setGameFlowState('newgame_corporate_select')}
      onSelectUniversity={() => setGameFlowState('newgame_university_select')}
      onBack={() => setGameFlowState('title')}
    />;
  }

  // LEAGUE SELECT: どの独立リーグで遊ぶか選択
  if (gameFlowState === 'newgame_league_select') {
    const leagueList = [
      'shikoku',
      'bc',
      'kyushu',
      'hokkaido',
      'kansai',
    ];
    return (
      <SelectShell
        mode="independent"
        step={2}
        title="リーグ選択"
        sub="プレイするリーグを選んでください。他のリーグは平行世界として同時に進行します。"
        onBack={() => setGameFlowState('newgame_mode_select')}
      >
          <div className="pick-grid is-2">
            {leagueList.map((key) => {
              const leagueDef = INDEPENDENT_LEAGUES[key];
              return (
                <button key={key}
                  onClick={() => {
                    selectedIndependentLeague = key;
                    setGameFlowState('newgame_team_select');
                  }}
                  className="pick-card"
                >
                  <span className="pick-card-head"><strong>{leagueDef?.name}</strong></span>
                  <div className="pick-facts">
                    <span><span className="select-count"><Roll value={leagueDef?.teams?.length || 4} /></span>チーム</span>
                    <span><span className="select-count"><Roll value={leagueDef?.gamesPerSeason || 60} /></span>試合</span>
                    <span>{leagueDef?.leagueFormat === 'two' ? '2リーグ制' : '1リーグ制'}</span>
                  </div>
                  <div className="pick-names">
                    {leagueDef?.teams?.map((t) => <span key={t.id}>{t.abbreviation}</span>)}
                  </div>
                </button>
              );
            })}
            <button
              onClick={() => {
                selectedIndependentLeague = null;
                setGameFlowState('newgame_regulations');
              }}
              className="pick-card is-new"
            >
              <span className="pick-card-head"><strong>リーグ作成</strong></span>
              <div className="pick-facts"><span>チーム数・試合数・ルールを自由に設定。ほかの5リーグも並行して進みます</span></div>
            </button>
          </div>
      </SelectShell>
    );
  }

  // TEAM SELECT: 既存リーグのチーム選択
  if (gameFlowState === 'newgame_team_select') {
    const leagueDef = INDEPENDENT_LEAGUES[selectedIndependentLeague];
    const teams = leagueDef?.teams || [];
    return (
      <SelectShell
        mode="independent"
        step={3}
        title={leagueDef?.name}
        sub="監督を務めるチームを選んでください"
        onBack={() => setGameFlowState('newgame_league_select')}
      >
          <div className="pick-grid is-2">
            {teams.map((team) => (
              <TeamSelectCard key={team.id}
                name={team.name}
                rank={team.rank}
                note={[RANK_LABELS[team.rank], team.city].filter(Boolean).join('・')}
                onClick={() => {
                  const regulations = {
                    useDH: leagueDef.useDH || false,
                    gamesPerSeason: leagueDef.gamesPerSeason,
                    teamsCount: teams.length,
                    leagueFormat: leagueDef.leagueFormat || 'single',
                    leagueNames: leagueDef.leagueNames || null,
                    playoffFormat: leagueDef.playoffFormat || 'short',
                    maxExtraInnings: 12,
                    teamNames: teams.map(t => t.name),
                    teamAbbreviations: teams.map(t => t.abbreviation),
                    preset: selectedIndependentLeague,
                    selectedTeamIndex: teams.indexOf(team),
                  };
                  initializeNewGame(regulations);
                  appointed = { name: team.name, league: leagueDef.name };
                  setGameFlowState('independent_loading');
                  setTimeout(() => {
                    const teamNames = Object.keys(TEAMS_DATA).filter(name => {
                      const t = TEAMS_DATA[name];
                      return t && !t.corporateTeamId && !t.independentLeagueId;
                    });
                    initializeParallelWorldForIndependent(selectedIndependentLeague, teamNames);
                    // 自リーグを独立リーグの一員としてタグ付け（ランキング/トレード/注目度に含める）
                    ensureUserIndependentLeagueTagged(regulations.teamNames, selectedIndependentLeague);
                    setGameFlowState('newgame_tryout');
                  }, APPOINTMENT_MS);
                }}
              />
            ))}
          </div>
      </SelectShell>
    );
  }

  // CORPORATE: 地区・チーム選択
  if (gameFlowState === 'newgame_corporate_select') {
    return <CorporateTeamSelectScreen
      onSelect={(team) => {
        const isClubTeam = team.type === 'club';
        setGameMode('corporate');
        appointed = { name: team.displayName || team.name, league: `${isClubTeam ? 'クラブ' : '企業'}チーム・${team.city}` };
        setGameFlowState('corporate_loading');
        setTimeout(() => {
          const result = initializeCorporateGame(team);

          setLeagueConfig({
            format: 'tournament',
            teamsPerLeague: result.allTeamNames.length,
            leagues: [{ name: isClubTeam ? 'クラブ野球' : '社会人野球', teams: [result.userTeamName] }]
          });

          const newSeasonData = createSeasonData(1);
          newSeasonData.settings = {
            teamsCount: result.allTeamNames.length,
            teamNames: [result.userTeamName],
            teamAbbreviations: [result.userTeamName.slice(0, 3)],
            gamesPerSeason: 0,
            useDH: true,
            leagueFormat: 'tournament',
            corporateMode: true,
            clubMode: isClubTeam,
            corporateTeamId: team.id,
            allCorporateTeamNames: result.allTeamNames,
          };

          newSeasonData.schedule = [];
          newSeasonData.standings = [];
          setSeasonData(newSeasonData);

          if (isClubTeam) {
            // クラブチームはキャンプなし → 直接シーズンへ
            Object.assign(newSeasonData, openSoloSeason({
              userTeamName: result.userTeamName, year: newSeasonData.year, regional: { seeds: null },
            }));
            setSeasonData(newSeasonData);
            setGameFlowState('club_briefing');
          } else {
            setGameFlowState('corporate_camp');
          }
        }, APPOINTMENT_MS);
      }}
      onBack={() => setGameFlowState('newgame_mode_select')}
    />;
  }

  // CORPORATE: ローディング画面
  if (gameFlowState === 'corporate_loading') {
    return <Appointment {...appointed} mode="corporate" note="179チームの選手を生成しています" />;
  }

  // CORPORATE: クラブの就任の案内（キャンプが無いので、読んだら開幕の準備へ）
  if (gameFlowState === 'club_briefing') {
    return <Briefing teamName={userTeamName} mode="corporate" next="season" onNext={enterFirstSeason} />;
  }

  // CORPORATE: キャンプ
  if (gameFlowState === 'corporate_camp') {
    return <BriefingFirst key="camp" teamName={userTeamName} mode="corporate" next="camp"><CampScreen
      seasonData={seasonData}
      allTeams={allTeams}
      // 地域トーナメントをキャンプ終了時に生成（4/1開始時に組み合わせ確定済み）
      onComplete={() => openFirstSeason({ seeds: seasonData?.tournamentSeeds })}
    /></BriefingFirst>;
  }

  // UNIVERSITY: リーグ・チーム選択
  if (gameFlowState === 'newgame_university_select') {
    return <UniversityTeamSelectScreen
      onSelect={(team) => {
        setGameMode('university');
        appointed = { name: team.name, league: UNIVERSITY_REGIONS.find((r) => r.id === team.region)?.name };
        setGameFlowState('university_loading');
        setTimeout(() => {
          const result = initializeUniversityGame(team);

          setLeagueConfig({
            format: 'single',
            teamsPerLeague: result.allTeamNames.length,
            leagues: [{ name: result.leagueName, teams: result.allTeamNames }]
          });

          const newSeasonData = createSeasonData(1);
          newSeasonData.settings = {
            teamsCount: result.allTeamNames.length,
            teamNames: result.allTeamNames,
            teamAbbreviations: result.allTeamNames.map(n => n.slice(0, 3)),
            gamesPerSeason: 30,
            useDH: false,
            leagueFormat: 'single',
            universityMode: true,
            universityTeamId: team.id,
            universityRegion: team.region,
          };

          const uniSchedule = getUniversityLeagueSchedule(team.region);
          newSeasonData.schedule = uniSchedule;
          newSeasonData.standings = getUniversityLeagueStandings(team.region, result.allTeamNames);
          setSeasonData(newSeasonData);
          setGameFlowState('university_camp');
        }, APPOINTMENT_MS);
      }}
      onBack={() => setGameFlowState('newgame_mode_select')}
    />;
  }

  // UNIVERSITY: ローディング画面
  if (gameFlowState === 'university_loading') {
    return <Appointment {...appointed} mode="university" note="リーグのチームと、ほかの球界を生成しています" />;
  }

  // UNIVERSITY: キャンプ
  if (gameFlowState === 'university_camp') {
    return <BriefingFirst key="camp" teamName={userTeamName} mode="university" next="camp"><CampScreen
      seasonData={seasonData}
      allTeams={allTeams}
      onComplete={() => openFirstSeason()}
    /></BriefingFirst>;
  }

  // MANUAL: ゲーム辞典
  if (gameFlowState === 'manual') {
    return <ManualScreen onBack={() => setGameFlowState('title')} />;
  }

  // EDIT NAMES: チーム名（実名・オリジナル名・自分で付けた名前。セーブ不要）
  if (gameFlowState === 'edit_names') {
    return <TeamNamesScreen onBack={() => setGameFlowState('title')} />;
  }

  // EDIT LOGOS: 球団のロゴ（セーブ不要）
  if (gameFlowState === 'edit_logos') {
    return <TeamLogosScreen onBack={() => setGameFlowState('title')} />;
  }

  // EDIT CORPORATE NAMES: 社会人チーム名編集（セーブ不要）
  if (gameFlowState === 'edit_corporate_names') {
    return <CorporateTeamsScreen onBack={() => setGameFlowState('title')} />;
  }

  // NEW GAME: レギュレーション設定（カスタムリーグ専用）
  if (gameFlowState === 'newgame_regulations') {
    return <NewGameRegulationsScreen
      selectedLeague={null}
      onBack={() => setGameFlowState('newgame_league_select')}
      onComplete={(regulations) => {
        const presetKey = regulations.preset;
        initializeNewGame({ ...regulations, preset: presetKey });
        appointed = { kicker: 'リーグ発足', name: regulations.leagueNames?.[0] || '新しいリーグ', league: `${regulations.teamNames.length}チーム` };
        setGameFlowState('independent_loading');
        setTimeout(() => {
          const teamNames = Object.keys(TEAMS_DATA).filter(name => {
            const team = TEAMS_DATA[name];
            return team && !team.corporateTeamId && !team.independentLeagueId;
          });
          initializeParallelWorldForIndependent(presetKey || '__custom__', teamNames);
          ensureUserIndependentLeagueTagged(regulations.teamNames, presetKey || '__custom__');
          setGameFlowState('newgame_tryout');
        }, APPOINTMENT_MS);
      }}
    />;
  }

  // INDEPENDENT: ローディング画面（平行世界の生成）
  if (gameFlowState === 'independent_loading') {
    return <Appointment {...appointed} mode="independent" note="社会人179チームと独立リーグの選手を生成しています" />;
  }

  // NEW GAME: 初期トライアウト
  if (gameFlowState === 'newgame_tryout') {
    // 指名の途中から再開したとき（`skip`）は、案内を挟まない
    return <BriefingFirst key="tryout" skip={!!seasonData?.tryoutDraft} teamName={userTeamName} mode="independent" next="tryout"><TryoutScreen
      seasonData={seasonData}
      setSeasonData={setSeasonData}
      allTeams={allTeams}
      isInitialTryout={true}
      initializeAllPitchingRotations={initializeAllPitchingRotations}
      onSave={saveGame}
      saveSlots={saveSlots}
      onComplete={() => {
        // 途中の状態の写し（tryoutDraft）は終えたら外す（`tryoutDraftState.js`）
        setSeasonData(prev => withoutTryoutDraft(prev));
        setGameFlowState('newgame_camp');
      }}
    /></BriefingFirst>;
  }

  // NEW GAME: キャンプ
  if (gameFlowState === 'newgame_camp') {
    return <BriefingFirst key="camp" teamName={userTeamName} mode="independent" next="camp" drafted><CampScreen
      seasonData={seasonData}
      allTeams={allTeams}
      onComplete={() => openFirstSeason()}
    /></BriefingFirst>;
  }

  // SANDBOX: レギュレーション設定
  if (gameFlowState === 'sandbox_regulations') {
    return <NewGameRegulationsScreen
      submitLabel="設定完了 - チーム設定へ"
      onBack={() => setGameFlowState('title')}
      onComplete={(regulations) => {
        // ⚠ 箱庭は背景の世界を持たないが、前のゲームの WORLD_DATA・プールは消すこと
        //    （以前は何も戻さず、前のゲームの大会・監督履歴・高校生が残っていた）
        initializeWorld('sandbox');
        WORLD_DATA.initialized = false;
        clearUniversityPool();
        clearHighSchoolPool();
        initializeNewGame(regulations);
        setGameFlowState('sandbox_setup');
      }}
    />;
  }

  // SANDBOX: チーム設定画面
  if (gameFlowState === 'sandbox_setup') {
    return <SandboxSetupScreen
      allTeams={allTeams}
      generateOptimalLineup={generateOptimalLineup}
      generatePitchingRotation={generatePitchingRotation}
      generateAllTeamsLineup={() => generateAllTeamsLineup(allTeams)}
      onComplete={() => openFirstSeason()}
    />;
  }

  return null;
};

export default GameFlowScreens;
