// 年度更新（`advanceToNextYear`）の段のうち長いもの（大学卒業生の進路・クラブへの供給・プールの整理・
// 卒業生の行き先・前年の記録の引き継ぎ・並行世界のリーグの更新）。入口は `src/season/yearProgressionSystem.js`。
import { getPlayoffChampion, initializeStandings, compareStandings } from '../seasonManager.js';
import { processUniversityPromotionRelegation, initializeUniversityLeagues } from '../../university/universityLeagueManager.js';
import { WORLD_DATA } from '../../corporate/worldData.js';
import { releasedPlayersPool } from '../../teams-data.js';
import { addToReleasedPool, replaceReleasedPool } from '../../state/pools.js';
import { addToRoster } from '../../state/roster.js';
import { buildRecruitNorms, abilityZ, markFreshRoute } from '../rosterProgression.js';
import { resetIndependentLeagueSchedules } from '../../corporate/corporateInit.js';
import { extractTournamentSeeds } from '../../corporate/toshitaikou.js';

/**
 * 大学プールの卒業生（NPBドラフト漏れ）の進路を能力別に振り分ける（年度更新の 5.5）。
 * 社会人・独立の候補はリリースプールへ。戻り値は能力の高い順の `{ player, score }`（クラブの候補選びで使う）
 */
export function routeUniversityGraduates(uniGraduates, currentYear) {
  const uniGradNorms = buildRecruitNorms(uniGraduates);
  const gradScored = uniGraduates.map(g => ({ player: g, score: abilityZ(g, uniGradNorms) }));
  gradScored.sort((a, b) => b.score - a.score);
  const corpCut = Math.floor(gradScored.length * 0.35);
  const indCut = corpCut + Math.floor(gradScored.length * 0.25);
  gradScored.forEach((entry, i) => {
    const grad = entry.player;
    grad.isStarter = false;
    grad.battingOrder = 0;
    grad.origin = 'university';
    grad.isReleasedCandidate = true;
    if (i < corpCut) {
      grad.postGradPath = 'corporate';
    } else if (i < indCut) {
      grad.postGradPath = 'independent';
    } else {
      grad.postGradPath = 'retired';
    }
    if (grad.postGradPath !== 'retired') {
      markFreshRoute(grad, 'university', currentYear);   // 企業の入団ルート（大卒）
      addToReleasedPool(grad);
    }
  });
  return gradScored;
}

/**
 * クラブチームへの選手供給（年度更新の 5.92。社会人・独立に入れなかった選手の最後の受け皿）。
 * 大学の卒業生・大学プールと高卒の「引退」判定の一部・リリースプールの若手から選び、
 * その群が一番足りないクラブへ入れる。捕手2人・野手10人に届かないクラブは高卒の若手で底上げする
 */
export function supplyClubTeams(teams, { currentYear, universityGraduationReport, gradScored, hsDistribution }) {
  const clubTeamEntries = Object.entries(teams).filter(([, t]) => t.corporateData?.type === 'club');
  if (clubTeamEntries.length === 0 && universityGraduationReport?.clubGraduates?.length > 0) {
    // 大学モード: TEAMS_DATAにクラブチームがないため、club卒業生をリリースプールへ
    universityGraduationReport.clubGraduates.forEach(p => {
      p.isStarter = false;
      p.battingOrder = 0;
      addToReleasedPool(p);
    });
  }
  if (clubTeamEntries.length > 0) {
    // クラブ候補者収集
    const clubCandidatesRaw = [];
    if (universityGraduationReport?.clubGraduates) {
      clubCandidatesRaw.push(...universityGraduationReport.clubGraduates);
    }
    // 大学プール卒業生で「引退」判定の一部
    gradScored.forEach(entry => {
      if (entry.player.postGradPath === 'retired' && Math.random() < 0.3) {
        clubCandidatesRaw.push(entry.player);
      }
    });
    // 高校卒で「引退」判定の選手の一部
    if (hsDistribution.retired) {
      hsDistribution.retired.forEach(p => {
        if (Math.random() < 0.15) clubCandidatesRaw.push(p);
      });
    }
    // リリースプールから30歳以下の一部（企業・独立からの退団者）
    // ⚠ **今年独立を辞めた選手は全員をクラブの候補にすること**。社会人に拾われ
    //    なかった分の受け皿がここしか無い（1割の抽選だと実力があっても大半が消える）
    for (let i = releasedPlayersPool.length - 1; i >= 0; i--) {
      const p = releasedPlayersPool[i];
      const indLeaver = p._freshRoute === 'independent' && p._freshYear === currentYear;
      if (indLeaver || (p.age && p.age <= 30 && Math.random() < 0.1)) {
        clubCandidatesRaw.push(p);
        releasedPlayersPool.splice(i, 1);
      }
    }

    if (clubCandidatesRaw.length > 0) {
      // クラブ向け採点: 能力 + プロ意識 + 成長率（クラブはdisciplineが成長を左右するため）
      // ⚠ **能力は共有の `abilityZ` を使うこと**。ここも 投手 `球速×0.5+制球×0.3+…`
      //    （典型97）対 野手の加重平均（典型38）と投打で別スケールで、候補を
      //    この順に並べて空きクラブへ詰めるので**投手から先に入っていた**。
      const clubNorms = buildRecruitNorms(clubCandidatesRaw);
      const scoreForClub = (p) => {
        const disc = ((p.personality?.discipline ?? 50) - 50) / 18;
        const gp   = Math.max(0, (p.growthPotential || 1.0) - 1.0) / 0.2;
        return abilityZ(p, clubNorms) * 0.50 + disc * 0.35 + gp * 0.15;
      };

      // プロ意識が一定以上の選手のみクラブへ（あまりにも低い選手は野球から離れる）
      const clubCandidates = clubCandidatesRaw
        .filter(p => (p.personality?.discipline ?? 50) >= 35)
        .sort((a, b) => scoreForClub(b) - scoreForClub(a));

      const sortedClubs = clubTeamEntries
        .map(([name, team]) => ({ name, team, count: team.players?.length || 0 }))
        .sort((a, b) => a.count - b.count);

      const CLUB_ROSTER_CAP = 35;
      const CLUB_PITCHER_CAP = 0.45;   // これ以上の投手比のクラブには投手を入れない
      // 投手/野手バランスチェック用
      const getClubPitcherRatio = (clubInfo) => {
        const total    = clubInfo.team.players?.length || 0;
        const pitchers = (clubInfo.team.players || []).filter(p => p.position === 'pitcher').length;
        return total > 0 ? pitchers / total : 0.35;
      };

      // ⚠ **行き先は「その群が一番足りないクラブ」で選ぶこと**。以前は「人数が最も
      //    少ないクラブ」だけで選んでおり、捕手も野手の人数も見ていなかった。クラブの
      //    年齢引退が入ると人数が15人台へ縮み、8年目に **208チーム中191が野手9人未満 /
      //    52が捕手0人** になった（捕手0は引退を入れる前から51チームあった）。
      const groupOf = (p) => p.position === 'pitcher' ? 'pitcher' : p.position === 'catcher' ? 'catcher' : 'fielder';
      const groupCount = (c, g) => (c.team.players || []).filter(x => groupOf(x) === g).length;
      const placed = new Set();
      const placeInClub = (p, targetClub) => {
        p._nextYearTeam = targetClub.name;
        const player = { ...p };
        player.isStarter   = false;
        player.battingOrder = 0;
        player.careerHistory = [...(p.careerHistory || [])];
        player.careerHistory.push({ type: 'club_join', year: currentYear + 1, label: `${targetClub.name}入部` });
        addToRoster(targetClub.team, player);
        targetClub.count++;
        placed.add(p);
      };

      for (const p of clubCandidates) {
        // 人数が最も少ないクラブを選択（投手/野手バランスも考慮）
        const needsPitcher = sortedClubs.some(c => c.count < CLUB_ROSTER_CAP && getClubPitcherRatio(c) < 0.30);
        // ⚠ **フォールバックでも投手比の上限は外さないこと**。以前は
        //    `|| sortedClubs.find(c => c.count < CLUB_ROSTER_CAP)` と無条件だったので、
        //    **全クラブが45%を超えた瞬間に門番が効かなくなる**一方通行のラチェットに
        //    なっていた（実測 クラブの投手比 37%→63%、クラブが投手の吸い込み口）。
        //    上限に触れて入れない投手は、クラブにも入らず野球から離れる——
        //    「最後の受け皿」でも受けきれない、が正しい形。
        //    外していいのは「投手不足クラブには野手を回さない」という**優先**の方だけ。
        const fits = (c, strict) => {
          if (c.count >= CLUB_ROSTER_CAP) return false;
          const ratio = getClubPitcherRatio(c);
          if (p.position === 'pitcher' && ratio > CLUB_PITCHER_CAP) return false;
          if (strict && p.position !== 'pitcher' && needsPitcher && ratio < 0.25) return false;
          return true;
        };
        const g = groupOf(p);
        const pickNeediest = (strict) => {
          let best = null, bestKey = Infinity;
          for (const c of sortedClubs) {
            if (!fits(c, strict) || !c.team.players) continue;
            const key = groupCount(c, g) * 100 + c.count;   // 群が手薄 → 全体が少ない の順
            if (key < bestKey) { bestKey = key; best = c; }
          }
          return best;
        };
        const targetClub = pickNeediest(true) || pickNeediest(false);

        if (!targetClub) continue;
        placeInClub(p, targetClub);
        sortedClubs.sort((a, b) => a.count - b.count);
      }

      // 補充の底上げ: 捕手2人・野手10人（捕手込み）に届かないクラブは、今年野球を
      // 離れる高卒から地元の若手を迎える（クラブの実態＝地域の受け皿）。
      // ⚠ **ここを省くと人数が引退に負けて縮み続ける**（上記の実測）。
      const CLUB_MIN_CATCHERS = 2;
      const CLUB_MIN_FIELDERS = 10;
      const topUpPool = (hsDistribution.retired || [])
        .filter(p => !placed.has(p) && (p.personality?.discipline ?? 50) >= 35)
        .sort((a, b) => scoreForClub(b) - scoreForClub(a));
      const takeFromTopUp = (pred) => {
        const i = topUpPool.findIndex(pred);
        return i >= 0 ? topUpPool.splice(i, 1)[0] : null;
      };
      for (const c of sortedClubs) {
        if (!c.team.players) continue;
        while (groupCount(c, 'catcher') < CLUB_MIN_CATCHERS && c.count < CLUB_ROSTER_CAP) {
          const p = takeFromTopUp(x => x.position === 'catcher');
          if (!p) break;
          placeInClub(p, c);
        }
        while (c.team.players.filter(x => x.position !== 'pitcher').length < CLUB_MIN_FIELDERS
               && c.count < CLUB_ROSTER_CAP) {
          const p = takeFromTopUp(x => x.position !== 'pitcher');
          if (!p) break;
          placeInClub(p, c);
        }
      }
    }
  }
}

/** リリースプール整理（年度更新の 5.95）: 33歳以上を先に除去してからサイズ上限を適用 */
export function trimReleasedPool(seasonData) {
  const beforeAge = releasedPlayersPool.filter(p => (p.age || 0) < 33);
  if (beforeAge.length !== releasedPlayersPool.length) {
    replaceReleasedPool(beforeAge);
  }
  const poolCap = seasonData.settings?.universityMode ? 300 : 400;
  if (releasedPlayersPool.length > poolCap) {
    // ⚠ **ここも投打で別スケールだった**。旧式は 投手 `球速+制球×0.5`（典型155）
    //    対 野手 `ミート+パワー+走×0.3`（典型90）で、400人へ削るたびに
    //    **投手だけが残り野手が捨てられて**いた。共有の `abilityZ` で揃える。
    const poolNorms = buildRecruitNorms(releasedPlayersPool);
    const scoredPool = releasedPlayersPool.map((p, i) => ({ p, i, s: abilityZ(p, poolNorms) }))
      .sort((a, b) => b.s - a.s).slice(0, poolCap);
    const keep = new Set(scoredPool.map(e => e.i));
    const trimmed = releasedPlayersPool.filter((_, i) => keep.has(i));
    replaceReleasedPool(trimmed);
  }
}

/** 卒業レポートに nextYearTeam を転記（年度更新の 5.98。配属先チームのタイプに合わせて path ラベルも更新） */
export function copyGraduateDestinations(universityGraduationReport, teams) {
  if (universityGraduationReport?.graduated) {
    universityGraduationReport.graduated.forEach(entry => {
      if (entry._playerRef?._nextYearTeam) {
        entry.nextYearTeam = entry._playerRef._nextYearTeam;
        const destTeam = teams[entry.nextYearTeam];
        if (destTeam) {
          if (destTeam.independentLeagueId) entry.path = 'independent';
          else if (destTeam.corporateData?.type === 'club') entry.path = 'club';
          else if (destTeam.corporateData) entry.path = 'corporate';
        }
      }
      delete entry._playerRef;
    });
  }
}

/**
 * 新シーズンへ前年の大会の記録を引き継ぐ（年度更新の 6）。社会人はシード・都市対抗の前年王者・大会結果、
 * 大学は大会結果・卒業レポート、独立はリーグ優勝とプレーオフの結果（日程はレギュレーション設定後に作る）
 */
export function carryOverSeasonRecords(seasonData, newSeasonData, { awards, universityGraduationReport, teams }) {
  // 社会人モード: トーナメントシード引き継ぎ
  if (seasonData.settings?.corporateMode) {
    newSeasonData.schedule = [];
    newSeasonData.standings = [];
    newSeasonData.tournamentSeeds = extractTournamentSeeds(seasonData);
    // 前年都市対抗チャンピオン引き継ぎ
    if (seasonData.toshitaikou?.mainTournament?.champion) {
      newSeasonData.prevToshitaikouChampion = seasonData.toshitaikou.mainTournament.champion;
    }
    // 大会結果アーカイブ
    const prevHistory = seasonData.tournamentHistory || [];
    const yearRecord = { year: seasonData.year, calendarYear: seasonData.currentDate?.year };
    const rt = seasonData.regionalTournament;
    if (rt?.phase === 'done' && rt.brackets) {
      yearRecord.regional = {};
      Object.entries(rt.brackets).forEach(([rid, region]) => {
        yearRecord.regional[rid] = { regionName: region.regionName, champion: region.champion };
      });
    }
    const td = seasonData.toshitaikou;
    if (td?.generated) {
      yearRecord.toshitaikou = { champion: td.champion, runnerUp: td.runnerUp };
      if (td.qualifiers) {
        yearRecord.toshitaikouQualifiers = {};
        Object.entries(td.qualifiers).forEach(([rid, q]) => {
          yearRecord.toshitaikouQualifiers[rid] = { regionName: q.regionName, qualifiedTeams: q.qualifiedTeams || [] };
        });
      }
    }
    const ns = seasonData.nihonSenshuken;
    if (ns?.generated) {
      yearRecord.senshuken = { champion: ns.champion, runnerUp: ns.runnerUp };
    }
    const cs = seasonData.clubSenshuken;
    if (cs?.generated) {
      yearRecord.club = { champion: cs.champion, runnerUp: cs.runnerUp };
    }
    newSeasonData.tournamentHistory = [...prevHistory, yearRecord];
  } else if (seasonData.settings?.universityMode) {
    // 大学モード: 新シーズンのスケジュール・順位表は大学リーグの再初期化の後で取得する（下）
    // 大会結果アーカイブ
    const prevHistory = seasonData.tournamentHistory || [];
    const yearRecord = { year: seasonData.year, calendarYear: seasonData.currentDate?.year };
    if (seasonData.universityChampionship?.phase === 'done') {
      yearRecord.universityChampionship = {
        champion: seasonData.universityChampionship.champion,
        runnerUp: seasonData.universityChampionship.runnerUp,
      };
    }
    if (seasonData.meijiJingu?.phase === 'done') {
      yearRecord.meijiJingu = {
        champion: seasonData.meijiJingu.champion,
        runnerUp: seasonData.meijiJingu.runnerUp,
      };
    }
    newSeasonData.tournamentHistory = [...prevHistory, yearRecord];
    if (universityGraduationReport) {
      // NPB の指名も入れておく（レポートの途中の保存を読み直したとき、オフシーズンの画面が
      // 前の年のデータを持たずにレポートを出し直すため。`isYearAdvanced` を参照）
      newSeasonData.universityGraduationReport = {
        ...universityGraduationReport,
        npbDrafted: seasonData.universityNpbDrafted || [],
      };
    }
  } else {
    // 独立リーグモード: リーグ優勝・プレーオフ結果をアーカイブ
    const prevHistory = seasonData.tournamentHistory || [];
    const yearRecord = { year: seasonData.year, calendarYear: seasonData.currentDate?.year };
    if (awards.champion) yearRecord.leagueChampion = awards.champion;
    // プレーオフ決勝の優勝チームを集計
    // ⚠ 引き分けを「ビジターの勝ち」と数えないこと（以前はそう数えて、シリーズを
    //    勝っていないチームを優勝として残すことがあった）。決め方は順位表側と同じ
    const playoffChampion = getPlayoffChampion(seasonData.schedule || []);
    if (playoffChampion) yearRecord.playoffChampion = playoffChampion;
    newSeasonData.tournamentHistory = [...prevHistory, yearRecord];
    // スケジュールはレギュレーション設定後に生成
    const teamNames = Object.keys(teams);
    newSeasonData.schedule = [];
    newSeasonData.standings = initializeStandings(teamNames);
  }
}

/**
 * 自分の大学リーグの順位（`seasonData.standings` にだけある）を並行世界の秋の順位表へ写す。
 * ⚠ 監督が移籍すると「自分のリーグ」が移籍先に替わるので、移籍の前にも呼ぶ（`managerTransfer.js`）。
 *    呼ばないと、指揮していたリーグの入替戦が全校0勝のまま決まる
 */
export function syncUserUniversityStandings(seasonData) {
  const ul = WORLD_DATA.universityLeague;
  if (!seasonData?.settings?.universityMode || !ul) return;
  const regionId = ul.userRegion || seasonData.settings?.universityRegion;
  const userDiv = ul.userDivision || 1;
  const uLeague = WORLD_DATA.universityLeagues?.[regionId];
  if (uLeague?.divisions && uLeague.fall) {
    const standingsKey = `standings${userDiv}`;
    if (uLeague.fall[standingsKey] && seasonData.standings?.length) {
      uLeague.fall[standingsKey].forEach(s => {
        const found = seasonData.standings.find(st => st.team === s.team);
        if (found) {
          s.wins = found.wins || 0;
          s.losses = found.losses || 0;
          s.draws = found.draws || 0;
          s.winRate = found.winRate || 0;
          s.gamesPlayed = found.gamesPlayed || 0;
        }
      });
      uLeague.fall[standingsKey].sort(compareStandings);
    }
    uLeague.fall.done = true;
  }
}

/**
 * 並行世界の大学リーグの入替戦と新シーズンの初期化、社会人の大会結果のリセット（年度更新の 6 の後半）。
 * 戻り値は大学リーグの入替の一覧（並行世界が無ければ空）
 */
export function renewWorldLeagues(seasonData, newSeasonData) {
  let universityPromotions = [];
  if (WORLD_DATA.initialized) {
    // 大学モード2部制: ユーザー部の成績をWORLD_DATAの秋季順位表に同期してから入替戦判定
    // （ユーザー部の試合はseasonData.standingsにのみ記録され、WORLD_DATA側は0のまま。
    //   またleague.fall.doneも立たないためprocessUniversityPromotionRelegationがスキップする）
    syncUserUniversityStandings(seasonData);
    universityPromotions = processUniversityPromotionRelegation();
    const nextCalendarYear = newSeasonData.currentDate?.year || 2025;
    initializeUniversityLeagues(nextCalendarYear);
    resetIndependentLeagueSchedules(nextCalendarYear);
    WORLD_DATA.corporateToshitaikou = null;
    WORLD_DATA.corporateNihonSenshuken = null;
    WORLD_DATA.corporateClubSenshuken = null;
    WORLD_DATA.corporateRegionalTournament = null;
    WORLD_DATA._universityScout = null;
  }
  return universityPromotions;
}
