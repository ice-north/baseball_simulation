// ============================================================
// 監督移籍システム - src/game/managerTransfer.js
//
// 年度末に、プレイヤー（監督）が別カテゴリのチームへ移籍できるようにする。
// 大学 → 社会人 → 独立リーグ、のようにカテゴリを跨いだ監督キャリアを実現する。
//
// 【なぜ実現できるか】
// 本ゲームはどのモードで開始しても TEAMS_DATA に全カテゴリ（独立・社会人300・大学234）が
// 生成され、選手プール（高校生・大学・リリース）も共有された「1つの日本球界」になっている。
// モードの違いは実質「どのチームを操作し、どのカレンダー/スケジュールで進行するか」だけ。
// したがって移籍とは、操作対象チームと進行設定を差し替える操作に他ならない。
//
// 【差し替える4点】
//   1. leagueConfig（App.jsx が userTeamName = allTeams[0] として参照する）
//   2. seasonData.settings（カテゴリ別のカレンダー・対戦相手・試合数）
//   3. WORLD_DATA.mode / userLeagueId（+ 独立リーグは並行世界の入替）
//   4. gameMode（画面ルーティング）
// 例外: 大学モードで始めると、自分の地区の外の大学は名簿を持たない（在学生はプール）。
// 移籍先に選んだときに `openUniversityRegion` が、その地区の名簿を作る。
// ============================================================

import { TEAMS_DATA } from '../teams-data.js';
import { WORLD_DATA } from '../corporate/worldData.js';
import { INDEPENDENT_LEAGUES } from '../corporate/independentLeagueData.js';
import { UNIVERSITY_REGIONS, UNIVERSITY_TEAMS } from '../university/universityTeamsData.js';
import { openUniversityRegion } from '../university/universityInit.js';
import { universityPool } from '../state/schoolPools.js';
import { generateFullSeasonSchedule } from '../season/scheduleGenerator.js';
import { initializeStandings, calendarYearOf } from '../season/seasonManager.js';
import { RANK_ORDER } from '../utils/constants.js';
import { syncUserUniversityStandings } from '../season/yearEnd/offseasonRoutes.js';

// 大学モードでは、自分の地区の外の大学は名簿を持たない（在学生はプールに居る）。移籍先に選んだら名簿を作る
const unopenedUniversity = (name) => (TEAMS_DATA[name] ? null : UNIVERSITY_TEAMS.find(t => t.name === name) || null);
const regionName = (id) => UNIVERSITY_REGIONS.find(r => r.id === id)?.name || '大学リーグ';

/** チームがどのカテゴリに属するかを判定する */
export const getTeamCategory = (teamName) => {
  const team = TEAMS_DATA[teamName];
  if (!team) return unopenedUniversity(teamName) ? 'university' : null;
  if (team.universityData || team.universityTeamId) return 'university';
  if (team.independentLeagueId) return 'independent';
  if (team.corporateData) return team.corporateData.type === 'club' ? 'club' : 'corporate';
  return null;
};

export const CATEGORY_LABEL = {
  university: '大学',
  corporate: '社会人',
  club: 'クラブ',
  independent: '独立リーグ',
};

/** 移籍可能なチーム一覧をカテゴリ別に返す（現在のチームは除く） */
export const getTransferCandidates = (currentTeamName) => {
  const groups = { university: [], corporate: [], club: [], independent: [] };
  for (const [name, team] of Object.entries(TEAMS_DATA)) {
    if (name === currentTeamName) continue;
    if (!team?.players?.length) continue;
    const cat = getTeamCategory(name);
    if (!cat || !groups[cat]) continue;
    const data = team.universityData || team.corporateData || {};
    groups[cat].push({
      name,
      rank: data.rank || 'C',
      reputation: Math.round(data.reputation ?? 0),
      rosterSize: team.players.length,
      leagueId: team.independentLeagueId || data.region || null,
      leagueName: team.independentLeagueId
        ? (INDEPENDENT_LEAGUES[team.independentLeagueId]?.name || '独立リーグ')
        : (team.universityData
          ? regionName(team.universityData.region)
          : (team.corporateData?.region || '社会人')),
    });
  }
  const enrolled = {};
  Object.values(universityPool).forEach(c => c?.forEach(e => { enrolled[e.universityTeamName] = (enrolled[e.universityTeamName] || 0) + 1; }));
  for (const def of UNIVERSITY_TEAMS) {
    if (def.name === currentTeamName || !unopenedUniversity(def.name)) continue;
    groups.university.push({
      name: def.name,
      rank: def.rank || 'C',
      reputation: Math.round(def.reputation ?? ({ S: 85, A: 65, B: 40, C: 20, D: 5 }[def.rank] || 20)),
      rosterSize: enrolled[def.name] || 0,
      leagueId: def.region,
      leagueName: regionName(def.region),
    });
  }
  Object.values(groups).forEach(list =>
    list.sort((a, b) => (RANK_ORDER[a.rank] - RANK_ORDER[b.rank]) || b.reputation - a.reputation)
  );
  return groups;
};

// --- カテゴリ別に「新しい進行設定」を組み立てる ---

const buildIndependentSetup = (teamName, calendarYear) => {
  const leagueId = TEAMS_DATA[teamName].independentLeagueId;
  const leagueDef = INDEPENDENT_LEAGUES[leagueId];
  // 並行世界に登録済みの名簿があれば優先（昇降格や増減が反映されているため）
  const parallel = WORLD_DATA.independentLeagues?.[leagueId];
  const teamNames = parallel?.teams?.length
    ? [...parallel.teams]
    : (leagueDef?.teams || []).map(t => t.name).filter(n => TEAMS_DATA[n]);
  if (!teamNames.includes(teamName)) teamNames.unshift(teamName);
  // ユーザーチームを先頭へ（App.jsx が allTeams[0] を自チームとして扱う）
  const ordered = [teamName, ...teamNames.filter(n => n !== teamName)];

  const gamesPerSeason = leagueDef?.gamesPerSeason || 60;
  const leagueFormat = leagueDef?.leagueFormat || 'single';
  // 翌年のスケジュール・順位表は年度進行（レギュレーション確認画面）が
  // settings.teamNames から生成するため、ここでは作らない。

  return {
    gameMode: 'normal',
    leagueConfig: {
      format: leagueFormat,
      teamsPerLeague: ordered.length,
      leagues: [{ name: leagueDef?.name || '独立リーグ', teams: ordered }],
    },
    settings: {
      teamsCount: ordered.length,
      teamNames: ordered,
      teamAbbreviations: ordered.map(n => TEAMS_DATA[n]?.abbreviation || n.slice(0, 3)),
      gamesPerSeason,
      useDH: leagueDef?.useDH || false,
      leagueFormat,
      leagueNames: leagueDef?.leagueNames || null,
      playoffFormat: leagueDef?.playoffFormat || 'short',
      maxExtraInnings: 12,
      preset: leagueId,
      leagueName: leagueDef?.name || '独立リーグ',
    },
    worldMode: 'independent',
    userLeagueId: leagueId,
  };
};

// 同じ独立リーグの中での移籍か
const inSameLeague = (seasonData, teamName) => {
  const s = seasonData?.settings;
  return !!s && !s.corporateMode && !s.universityMode && (s.teamNames || []).includes(teamName);
};

/**
 * 同じ独立リーグの中での移籍は、規定も球団の顔ぶれもそのままにして、自チームだけを先頭へ出す。
 * ⚠ 以前はプリセットの定義から作り直していて、改名・増やした球団・試合数・DH が元に戻った（監査 2026-12-22）。
 * ⚠ 2リーグ制は並びの前半・後半で分けるので、後半の球団へ移るときは前半と後半（とリーグの名前）を入れ替える
 */
const buildSameLeagueSetup = (teamName, settings) => {
  const names = settings.teamNames;
  const half = names.length / 2;
  const swap = settings.leagueFormat === 'two' && names.length >= 4 && names.indexOf(teamName) >= half;
  const base = swap ? [...names.slice(half), ...names.slice(0, half)] : names;
  const teamNames = [teamName, ...base.filter(n => n !== teamName)];
  const abbreviationOf = new Map(names.map((n, i) => [n, settings.teamAbbreviations?.[i] || n.slice(0, 3)]));
  const leagueNames = swap && settings.leagueNames?.length === 2 ? [settings.leagueNames[1], settings.leagueNames[0]] : settings.leagueNames;
  const two = settings.leagueFormat === 'two' && names.length >= 4;
  return {
    gameMode: 'normal',
    leagueConfig: {
      format: settings.leagueFormat || 'single',
      teamsPerLeague: two ? half : teamNames.length,
      leagues: two
        ? [teamNames.slice(0, half), teamNames.slice(half)].map((teams, i) => ({ name: leagueNames?.[i] || `リーグ${i + 1}`, teams }))
        : [{ name: settings.leagueName || '独立リーグ', teams: teamNames }],
    },
    settings: { ...settings, teamNames, teamAbbreviations: teamNames.map(n => abbreviationOf.get(n)), leagueNames },
    worldMode: 'independent',
    userLeagueId: WORLD_DATA.userLeagueId,
  };
};

const buildCorporateSetup = (teamName) => {
  const team = TEAMS_DATA[teamName];
  const isClub = team.corporateData?.type === 'club';
  const allCorporateTeamNames = Object.keys(TEAMS_DATA).filter(n => {
    const t = TEAMS_DATA[n];
    return t?.corporateData && !t.independentLeagueId && !t.universityData;
  });
  return {
    gameMode: 'corporate',
    leagueConfig: {
      format: 'tournament',
      teamsPerLeague: allCorporateTeamNames.length,
      leagues: [{ name: isClub ? 'クラブ野球' : '社会人野球', teams: [teamName] }],
    },
    settings: {
      teamsCount: allCorporateTeamNames.length,
      teamNames: [teamName],
      teamAbbreviations: [team.abbreviation || teamName.slice(0, 3)],
      gamesPerSeason: 0,
      useDH: true,
      leagueFormat: 'tournament',
      corporateMode: true,
      clubMode: isClub,
      corporateTeamId: team.corporateTeamId || null,
      allCorporateTeamNames,
    },
    worldMode: 'corporate',
    userLeagueId: 'corporate',
  };
};

const buildUniversitySetup = (teamName) => {
  const team = TEAMS_DATA[teamName];
  const region = team.universityData?.region;
  const league = WORLD_DATA.universityLeagues?.[region];
  const numDivisions = league?.numDivisions || (league?.divisions ? 2 : 1);

  // 移籍先が所属する部を特定する（部制リーグは同じ部のチームだけが対戦相手）
  let userDivision = 1;
  let divTeams = league?.divTeams?.[1] || [];
  if (league?.divTeams) {
    for (let d = 1; d <= numDivisions; d++) {
      if (league.divTeams[d]?.includes(teamName)) { userDivision = d; divTeams = league.divTeams[d]; break; }
    }
  }
  if (!divTeams?.length) {
    divTeams = Object.keys(TEAMS_DATA).filter(n => TEAMS_DATA[n]?.universityData?.region === region);
  }
  const ordered = [teamName, ...divTeams.filter(n => n !== teamName)];

  // WORLD_DATA のユーザー大学情報を更新してからスケジュール・順位表を取得する
  WORLD_DATA.universityLeague = {
    userTeam: teamName,
    userRegion: region,
    userDivision,
    numDivisions,
    leagueTeams: ordered,
  };
  return {
    gameMode: 'university',
    leagueConfig: {
      format: 'single',
      teamsPerLeague: ordered.length,
      leagues: [{ name: regionName(region) + (numDivisions >= 2 ? ` ${userDivision}部` : ''), teams: ordered }],
    },
    settings: {
      teamsCount: ordered.length,
      teamNames: ordered,
      teamAbbreviations: ordered.map(n => TEAMS_DATA[n]?.abbreviation || n.slice(0, 3)),
      gamesPerSeason: 30,
      useDH: false,
      leagueFormat: 'single',
      universityMode: true,
      universityTeamId: team.universityTeamId || team.universityData?.id || null,
      universityRegion: region,
    },
    worldMode: 'university',
    userLeagueId: region,
  };
};

/**
 * 監督を別チームへ移籍させる。年度末（オフシーズン）に呼ぶこと。
 *
 * @param {string} targetTeamName 移籍先チーム名
 * @param {Object} ctx { seasonData, setSeasonData, setLeagueConfig, setGameMode, setSelectedMonth }
 * @returns {Object} { success, error?, category, from, to }
 */
export const transferManagerTo = (targetTeamName, ctx) => {
  const { seasonData, setSeasonData, setLeagueConfig, setGameMode, setSelectedMonth } = ctx || {};
  const unopened = unopenedUniversity(targetTeamName);
  if (!TEAMS_DATA[targetTeamName] && !unopened) return { success: false, error: 'チームが見つかりません' };

  const category = getTeamCategory(targetTeamName);
  if (!category) return { success: false, error: '移籍できないチームです' };

  const fromTeamName = seasonData?.settings?.teamNames?.[0] || null;
  if (fromTeamName === targetTeamName) return { success: false, error: '既にそのチームの監督です' };

  // 翌年の暦年（オフシーズンで移籍 → 翌シーズンから指揮）
  const nextYear = (seasonData?.year || 1) + 1;
  const calendarYear = calendarYearOf(nextYear);

  // 指揮していた大学リーグの順位を、離れる前に並行世界へ写す（入替戦の判定に使う）
  syncUserUniversityStandings(seasonData);

  let setup;
  try {
    if (unopened) openUniversityRegion(unopened.region, seasonData?.year || 1);
    if (inSameLeague(seasonData, targetTeamName)) setup = buildSameLeagueSetup(targetTeamName, seasonData.settings);
    else if (category === 'independent') setup = buildIndependentSetup(targetTeamName, calendarYear);
    else if (category === 'university') setup = buildUniversitySetup(targetTeamName);
    else setup = buildCorporateSetup(targetTeamName);
  } catch (e) {
    return { success: false, error: `移籍先の設定生成に失敗しました: ${e.message}` };
  }

  // --- 独立リーグの並行世界を入れ替える ---
  // 旧・自リーグは背景シミュレーションへ戻し、新・自リーグは自分で消化するため外す。
  const prevLeagueId = WORLD_DATA.userLeagueId;
  const prevWasIndependent = !seasonData?.settings?.corporateMode && !seasonData?.settings?.universityMode;
  if (!WORLD_DATA.independentLeagues) WORLD_DATA.independentLeagues = {};
  if (prevWasIndependent && prevLeagueId && fromTeamName) {
    const prevTeams = seasonData?.settings?.teamNames || [];
    if (prevTeams.length > 0 && !WORLD_DATA.independentLeagues[prevLeagueId]) {
      const prevDef = INDEPENDENT_LEAGUES[prevLeagueId];
      WORLD_DATA.independentLeagues[prevLeagueId] = {
        name: prevDef?.name || seasonData?.settings?.leagueName || '独立リーグ',
        teams: [...prevTeams],
        // プリセット定義が無いカスタムリーグでも翌年以降スケジュールを再生成できるよう、
        // レギュレーションを控えておく（resetIndependentLeagueSchedules が参照する）
        regulation: {
          gamesPerSeason: seasonData?.settings?.gamesPerSeason || 60,
          leagueFormat: seasonData?.settings?.leagueFormat || 'single',
          leagueNames: seasonData?.settings?.leagueNames || null,
        },
        schedule: generateFullSeasonSchedule({
          teams: prevTeams,
          gamesPerSeason: seasonData?.settings?.gamesPerSeason || 60,
          startDate: { year: calendarYear, month: 4, day: 1 },
          endDate: { year: calendarYear, month: 9, day: 30 },
          leagueFormat: seasonData?.settings?.leagueFormat || 'single',
          leagueNames: seasonData?.settings?.leagueNames,
        }),
        standings: initializeStandings(prevTeams),
        results: [],
      };
    }
  }
  if (category === 'independent' && WORLD_DATA.independentLeagues[setup.userLeagueId]) {
    delete WORLD_DATA.independentLeagues[setup.userLeagueId];
  }

  // --- WORLD_DATA を更新 ---
  WORLD_DATA.mode = setup.worldMode;
  WORLD_DATA.userLeagueId = setup.userLeagueId;
  if (setup.worldMode !== 'university') WORLD_DATA.universityLeague = WORLD_DATA.universityLeague || null;
  WORLD_DATA.corporateLeague = WORLD_DATA.corporateLeague || { teams: {}, userTeam: null };
  WORLD_DATA.corporateLeague.userTeam = setup.worldMode === 'corporate' ? targetTeamName : null;
  // 大会類は新シーズンで作り直す
  WORLD_DATA._universityScout = null;

  // 離れる大学のベンチ登録を外す（CPU の球団は登録を入れ替えないので、残すとベンチ外の選手が卒業まで出られない）
  TEAMS_DATA[fromTeamName]?.players?.forEach(p => { delete p.isActive; });

  // --- 監督キャリア履歴を記録 ---
  if (!Array.isArray(WORLD_DATA.managerCareer)) WORLD_DATA.managerCareer = [];
  WORLD_DATA.managerCareer.push({
    year: seasonData?.year || 1,
    from: fromTeamName,
    to: targetTeamName,
    category,
    categoryLabel: CATEGORY_LABEL[category] || category,
  });

  // --- 自チームを TEAMS_DATA の先頭へ ---
  // ⚠ **多くの画面と年度処理が `Object.keys(TEAMS_DATA)[0]` を自チームとして読む**
  //    （日程画面・ロスター・契約更改・キャンプ・スカウト・年度替わりの名簿処理）。
  //    以前は並べ替えなかったため、移籍後もそれらが**元のチーム**を自チームとして扱い、
  //    キャンプの見出しが元の球団のまま・打順の自動補完や戦力外が元の球団に
  //    掛かっていた。新しい所属リーグの球団を先頭（自チームが1番目）に並べ直す。
  {
    const front = [targetTeamName, ...(setup.settings?.teamNames || [])]
      .filter((name, i, list) => TEAMS_DATA[name] && list.indexOf(name) === i);
    const entries = Object.entries(TEAMS_DATA);
    const ordered = [
      ...front.map(name => [name, TEAMS_DATA[name]]),
      ...entries.filter(([name]) => !front.includes(name)),
    ];
    for (const [name] of entries) delete TEAMS_DATA[name];
    for (const [name, team] of ordered) TEAMS_DATA[name] = team;
  }

  // --- React state を差し替え ---
  setLeagueConfig?.(setup.leagueConfig);
  setGameMode?.(setup.gameMode);
  // settings（＝所属カテゴリ・対戦相手）のみ差し替える。
  // 完了したシーズンの standings / results / 大会結果はそのまま残す:
  //   - オフシーズン画面が今季成績を表示し、年鑑にも記録するため
  //   - 翌年のスケジュール・順位表は advanceToNextYear が settings から再生成するため
  setSeasonData?.(prev => ({
    ...prev,
    settings: setup.settings,
    // 終わった年に指揮していた側の設定（年度更新が、退団の済んだ球団・表彰の対象を知るのに使う）
    _playedSettings: prev?._playedSettings || prev?.settings,
    _managerTransferredFrom: fromTeamName,
  }));
  setSelectedMonth?.(4);

  return { success: true, category, from: fromTeamName, to: targetTeamName };
};
