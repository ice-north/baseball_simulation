import { ask, tell } from './shell/ask.js';
import { SendOff } from './motion/SendOff.jsx';
import { graduationSendOff } from '../season/sendOffs.js';
import { SeasonRace } from './motion/SeasonRace.jsx';
import { seasonRace } from '../season/seasonRace.js';
import { Roll } from './motion/Roll.jsx';
import React, { useState, useMemo } from 'react';
import { ScreenHeader, ScreenShell } from './GameUIComponents.jsx';
import DataStage from './motion/DataStage.jsx';
import { NextBar, Tally } from './motion/YearBoard.jsx';
import { TEAMS_DATA } from '../teams-data.js';
import { POSITION_NAMES } from '../utils/constants.js';
import { advanceToNextYear, advanceToNextYearSandbox } from '../season/yearProgressionSystem.js';
import ShareButton from './ShareButton.jsx';
import { titleShareText } from '../season/shareText.js';
import { getPlayoffChampion, isYearAdvanced, seasonChampion } from '../season/seasonManager.js';
import { generatePitchingRotation } from '../game/lineupGenerator.js';
import { repairLeagueConfig } from '../season/nextSeasonRegulations.js';
import { getTransferCandidates, transferManagerTo, CATEGORY_LABEL, getTeamCategory } from '../game/managerTransfer.js';
import { slimHonors, slimMilestones } from '../season/soloChronicle.js';
import SoloHonors from './SoloHonors.jsx';
import { formatEra } from '../utils/pitchingRates.js';

const RANK_TEXT = { S: 'text-yellow-400', A: 'text-orange-400', B: 'text-green-400', C: 'text-blue-400', D: 'text-gray-300' };

const OffSeasonScreen = ({ seasonData, setSeasonData, onSave, onStartNextSeason, onAddHallOfFamePlayers, onRecordTeamHistory, saveSlots, gameMode, setGameMode, setLeagueConfig, setSelectedMonth, userTeamName }) => {
  const [processing, setProcessing] = useState(false);
  const [selectedSaveSlot, setSelectedSaveSlot] = useState(0);
  const [saveStatus, setSaveStatus] = useState(null);
  // ⚠ 年度更新が済んだ後の保存から開いたとき（大学の卒業・入部レポートの途中のオートセーブ・
  //    緊急保存）は、年度更新をもう一度走らせない。大学はレポートの続きから出す（`isYearAdvanced`）
  const yearAdvanced = isYearAdvanced(seasonData);
  // 卒業の送り出し（年度更新の直後に1回だけ。レポートの保存を読み直したときは出さない）
  const [sendOff, setSendOff] = useState([]);
  const [graduationReport, setGraduationReport] = useState(() => (
    yearAdvanced && gameMode === 'university' && seasonData?.universityGraduationReport
      ? { npbDrafted: [], ...seasonData.universityGraduationReport }
      : null
  ));
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferCat, setTransferCat] = useState(null);
  const [transferSearch, setTransferSearch] = useState('');
  const [transferLeague, setTransferLeague] = useState('');
  const [transferResult, setTransferResult] = useState(null);

  const myTeamName = userTeamName || seasonData?.settings?.teamNames?.[0] || null;
  const transferCandidates = useMemo(
    () => (showTransfer ? getTransferCandidates(myTeamName) : null),
    [showTransfer, myTeamName]
  );

  const transferLeagues = [...new Set((transferCandidates?.[transferCat] || []).map(t => t.leagueName))].sort((a, b) => a.localeCompare(b, 'ja'));

  const handleTransfer = async (teamName) => {
    const label = CATEGORY_LABEL[getTeamCategory(teamName)] || '';
    if (!await ask({ title: `「${teamName}」の監督に就任しますか？`, yes: '就任する', detail: `${label}\n`
      + `・${myTeamName || '現チーム'} の指揮官を退任します\n`
      + `・翌シーズンから新チームで開始します\n`
      + `・選手や世界はそのまま引き継がれます`,
    })) return;
    const r = transferManagerTo(teamName, {
      seasonData, setSeasonData, setLeagueConfig, setGameMode, setSelectedMonth,
    });
    if (r.success) {
      setTransferResult({ ok: true, msg: `${teamName} の監督に就任しました（${label}）。「${(seasonData?.year || 1) + 1}年目へ進む」で新チームのシーズンが始まります。` });
      setShowTransfer(false);
    } else {
      setTransferResult({ ok: false, msg: r.error || '移籍に失敗しました' });
    }
  };

  const handleSaveToSlot = async () => {
    if (onSave) {
      await onSave(selectedSaveSlot);
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus(null), 3000);
    }
  };

  // シーズン成果をstandingsとfrozenAwardsから取得（プレーオフ完了時に確定済み）
  const seasonSummary = useMemo(() => {
    const standings = seasonData?.standings;
    if (!standings || standings.length === 0) return null;

    const sorted = [...standings].sort((a, b) => b.winRate - a.winRate);
    // プレーオフがある年はその優勝球団（レギュラーシーズン1位は別に添える。`seasonChampion`）
    const { champion, leagueFirst, byPlayoff } = seasonChampion(standings, seasonData.schedule);

    const awards = seasonData.frozenAwards;
    const topBatter = awards?.battingChampion
      ? { name: awards.battingChampion.name, team: awards.battingChampion.team, avg: awards.battingChampion.avg }
      : null;
    const topHR = awards?.homeRunKing
      ? { name: awards.homeRunKing.name, team: awards.homeRunKing.team, hr: awards.homeRunKing.homeruns }
      : null;
    const topPitcher = awards?.eraChampion
      ? { name: awards.eraChampion.name, team: awards.eraChampion.team, era: awards.eraChampion.era, wins: awards.winsLeader?.wins || 0 }
      : null;

    return { champion, leagueFirst, byPlayoff, standings: sorted, topBatter, topHR, topPitcher, awards };
  }, [seasonData]);

  // 順位の1年（日程表の結果から作り直す。大学は春季と秋季）
  const races = useMemo(() => {
    if (!seasonSummary) return [];
    const university = gameMode === 'university';
    const make = (label, rows, fall) => ({ label, race: seasonRace(seasonData.schedule, rows, myTeamName, { fall }) });
    const spring = university && [...(seasonData.springStandings || [])].sort((a, b) => b.winRate - a.winRate);
    return [spring && make('春季', spring, false), make(university ? '秋季' : null, seasonSummary.standings, university)].filter((r) => r && r.race);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasonSummary, gameMode, myTeamName]);

  const handleAdvanceYear = () => {
    // 年度更新は済んでいる（上の `yearAdvanced`）。翌年の手続きへ進むだけにする
    if (yearAdvanced) {
      if (onStartNextSeason) onStartNextSeason(seasonData);
      return;
    }
    if (!advanceToNextYear) {
      tell('年間進行システムが読み込まれていません');
      return;
    }
    setProcessing(true);
    try {
      const allTeams = TEAMS_DATA || {};

      // ⚠ 球団史は**年度送りが通ってから**記録する。以前は先に記録していたので、
      //    年度送りがエラーで止まってもう一度押すと、同じ年が2行になっていた
      //    （中身は成績を通算へ移す前の今季の数字なので、ここで先に作っておく）
      let historyEntry = null;
      if (onRecordTeamHistory && seasonData.standings) {
        const sortedStandings = [...seasonData.standings].sort((a, b) => b.winRate - a.winRate);
        const teamRecords = sortedStandings.map((s, idx) => {
          const team = allTeams[s.team];
          let mvpBatter = null;
          let mvpPitcher = null;
          if (team?.players) {
            const batters = team.players.filter(p => p.position !== 'pitcher' && p.seasonStats?.batting?.atBats >= 50);
            if (batters.length > 0) {
              mvpBatter = batters.reduce((best, p) => {
                const ops = (p.seasonStats.batting.atBats > 0 ? p.seasonStats.batting.hits / p.seasonStats.batting.atBats : 0) + (p.seasonStats.batting.homeruns || 0) * 0.01;
                const bestOps = (best.seasonStats.batting.atBats > 0 ? best.seasonStats.batting.hits / best.seasonStats.batting.atBats : 0) + (best.seasonStats.batting.homeruns || 0) * 0.01;
                return ops > bestOps ? p : best;
              });
              if (mvpBatter) {
                const ab = mvpBatter.seasonStats.batting.atBats;
                mvpBatter = {
                  name: mvpBatter.name,
                  avg: ab > 0 ? (mvpBatter.seasonStats.batting.hits / ab).toFixed(3) : '.000',
                  hr: mvpBatter.seasonStats.batting.homeruns || 0,
                  rbi: mvpBatter.seasonStats.batting.rbis || 0,
                  hits: mvpBatter.seasonStats.batting.hits || 0
                };
              }
            }
            const pitchers = team.players.filter(p => p.position === 'pitcher' && p.seasonStats?.pitching?.inningsPitched >= 30); // inningsPitched はアウト数。10回＝30
            if (pitchers.length > 0) {
              mvpPitcher = pitchers.reduce((best, p) => {
                const score = (p.seasonStats.pitching.wins || 0) * 3 + (p.seasonStats.pitching.saves || 0) * 2 + (p.seasonStats.pitching.strikeouts || 0) * 0.1;
                const bestScore = (best.seasonStats.pitching.wins || 0) * 3 + (best.seasonStats.pitching.saves || 0) * 2 + (best.seasonStats.pitching.strikeouts || 0) * 0.1;
                return score > bestScore ? p : best;
              });
              if (mvpPitcher) {
                mvpPitcher = {
                  name: mvpPitcher.name,
                  wins: mvpPitcher.seasonStats.pitching.wins || 0,
                  losses: mvpPitcher.seasonStats.pitching.losses || 0,
                  saves: mvpPitcher.seasonStats.pitching.saves || 0,
                  era: formatEra(mvpPitcher.seasonStats.pitching, '-.--'),
                  strikeouts: mvpPitcher.seasonStats.pitching.strikeouts || 0
                };
              }
            }
          }
          return {
            team: s.team, rank: idx + 1,
            wins: s.wins, losses: s.losses, draws: s.draws || 0,
            winRate: s.winRate, mvpBatter, mvpPitcher
          };
        });
        // 年鑑（歴代タイトル/記録）用に、その年のタイトルホルダーを軽量化して保存。
        // frozenAwards はプレーオフ確定時に seasonData に凍結済み。
        const fa = seasonData.frozenAwards;
        const slimAward = (a, statKeys) => {
          if (!a) return null;
          const out = { name: a.name, team: a.team };
          statKeys.forEach(k => { if (a[k] !== undefined) out[k] = a[k]; });
          return out;
        };
        const awardsArchive = fa ? {
          battingChampion: slimAward(fa.battingChampion, ['avg']),
          homeRunKing:     slimAward(fa.homeRunKing, ['homeruns']),
          rbiKing:         slimAward(fa.rbiKing, ['rbis']),
          stolenBaseKing:  slimAward(fa.stolenBaseKing, ['stolenBases']),
          eraChampion:     slimAward(fa.eraChampion, ['era']),
          winsLeader:      slimAward(fa.winsLeader, ['wins']),
          savesLeader:     slimAward(fa.savesLeader, ['saves']),
          strikeoutKing:   slimAward(fa.strikeoutKing, ['strikeouts']),
          // 年間表彰と節目の記録（E1。`soloChronicle.js`）。無い年（足す前の年）は持たない
          ...(fa.honors ? { honors: slimHonors(fa.honors) } : {}),
          ...(fa.milestones?.length ? { milestones: slimMilestones(fa.milestones) } : {}),
        } : null;
        historyEntry = {
          year: seasonData.year,
          standings: teamRecords,
          awards: awardsArchive,
          leagueChampion: fa?.champion || sortedStandings[0]?.team || null,
          // ⚠ `seasonData.playoffChampion` はどこでも設定されず、球団史の優勝が常に空だった。
          //    日程のプレーオフ決勝から決める（年度の記録と同じ判定）
          playoffChampion: getPlayoffChampion(seasonData.schedule || []) || null,
        };
      }

      const result = gameMode === 'sandbox'
        ? advanceToNextYearSandbox(seasonData, allTeams)
        : advanceToNextYear(seasonData, allTeams);
      if (historyEntry) onRecordTeamHistory(historyEntry);
      setSeasonData(result.newSeasonData);
      // 大学は部の入れ替えで自分の部の球団が替わる（年度更新が settings.teamNames を作り直す）。
      // leagueConfig（App の allTeams・userTeamName の元）も同じ球団にする
      if (gameMode === 'university') {
        setLeagueConfig?.(prev => repairLeagueConfig(prev, result.newSeasonData.settings, 'university'));
      }
      Object.keys(result.updatedTeams).forEach(teamName => {
        TEAMS_DATA[teamName] = result.updatedTeams[teamName];
      });
      // 全CPUチームのピッチングローテーションを新ロスターで再生成
      // （引退・加入後にIDが陳腐化するのを防ぐ。ユーザーチームは手動設定を保持）
      const userTeamNameForRotation = seasonData.settings?.teamNames?.[0];
      Object.keys(TEAMS_DATA).forEach(teamName => {
        if (teamName !== userTeamNameForRotation) {
          try { generatePitchingRotation(teamName); } catch (e) { /* skip */ }
        }
      });
      if (onAddHallOfFamePlayers && result.retirements && result.retirements.length > 0) {
        const retiredPlayers = result.retirements.map(r => ({
          ...r, departureType: 'retired', year: seasonData.year
        }));
        onAddHallOfFamePlayers(retiredPlayers);
      }
      // 大学モード: 卒業レポートを表示してから次へ進む
      if (gameMode === 'university' && result.universityGraduationReport) {
        const report = { ...result.universityGraduationReport, npbDrafted: seasonData.universityNpbDrafted || [] };
        setGraduationReport(report);
        setSendOff(graduationSendOff(report, myTeamName));
        setProcessing(false);
        return;
      }
      // ⚠ 翌年のデータを渡す（`setSeasonData` はまだ反映されていない。ManagementScreen 参照）
      if (onStartNextSeason) onStartNextSeason(result.newSeasonData);
    } catch (error) {
      console.error('年度進行エラー:', error);
      tell('年度を進められませんでした', 'エラーが起きました。もう一度押しても進まないときは、セーブしてから読み直してください。');
      setProcessing(false);
    }
  };

  const slotNames = ['スロット1', 'スロット2', 'スロット3'];

  const SaveSlotSelector = () => (
    <div className="bg-surface-2 ">
      <h3 className="mb-2">セーブ</h3>
      <div className="flex gap-2 mb-3">
        {slotNames.map((name, idx) => {
          const info = saveSlots?.[idx];
          return (
            <button
              key={idx}
              onClick={() => setSelectedSaveSlot(idx)}
              className={`flex-1 p-2.5 rounded-xl text-left transition-all duration-150 ${
                selectedSaveSlot === idx
                  ? 'seg-on ring-1' : 'seg'
              }`}
            >
              <div className="font-bold text-sm">{name}</div>
              {info ? (
                <div className="mt-0.5">
                  <div className="text-xs opacity-80">{info.year}年目 {info.date?.month}/{info.date?.day}</div>
                  {info.teamName && <div className="text-xs font-bold truncate opacity-90">{info.teamName}</div>}
                </div>
              ) : (
                <div className="text-xs opacity-70 mt-0.5">空き</div>
              )}
            </button>
          );
        })}
      </div>
      <button
        onClick={handleSaveToSlot}
        className="btn-primary w-full px-4 py-2.5 rounded-xl text-base transition-all duration-150 hover:shadow-lg"
      >
        {slotNames[selectedSaveSlot]}に保存
      </button>
      {saveStatus === 'saved' && (
        <div className="mt-2 text-green-400 text-center text-sm font-bold animate-pulse">✓ セーブしました</div>
      )}
    </div>
  );

  // 大学モード: 卒業レポート画面
  if (graduationReport) {
    const r = graduationReport;
    const npbDrafted = r.npbDrafted || [];
    const pathLabel = { corporate: '社会人', independent: '独立L', club: 'クラブ', retired: '引退' };
    const posLabel = POSITION_NAMES || {};
    // チーム別にグループ化
    const teamGroups = {};
    r.graduated.forEach(g => {
      if (!teamGroups[g.team]) teamGroups[g.team] = [];
      teamGroups[g.team].push(g);
    });
    return (
      <>
      {sendOff.length > 0 && <SendOff title="卒業" people={sendOff} onDone={() => setSendOff([])} />}
      <ScreenShell>
        <ScreenHeader title="卒業・入部レポート" sub={myTeamName} />
        <Tally items={[
          { label: '卒業生', value: r.graduated.length, unit: '人' },
          npbDrafted.length > 0 && { label: 'プロ野球へ', value: npbDrafted.length, unit: '人', tone: 'warn' },
          { label: '新入生', value: r.recruited.length, unit: '人' },
        ]} />
        <DataStage className="year-cols">
          <div>
            {(npbDrafted.length > 0 || r.graduated.length > 0) && (
              <div className="bg-surface-2">
                <h3>卒業生の進路</h3>
                <p className="text-xs text-gray-400 mb-2">
                  社会人 {r.postGradPaths.corporate}名 / 独立リーグ {r.postGradPaths.independent}名 / クラブ {r.postGradPaths.club || 0}名 / 引退 {r.postGradPaths.retired}名
                </p>
                <div className="fx-list">
                  {npbDrafted.map((d, i) => (
                    <div key={`npb${i}`} className="path-row">
                      <i className="is-npb">プロ</i><b>{d.name}</b><small>{posLabel[d.position] || d.position}</small>
                      <span>{d.npbTeam}（{d.draftRound}）</span><small>{Object.keys(teamGroups).length > 1 ? d.team : ''}</small>
                    </div>
                  ))}
                  {Object.entries(teamGroups).map(([team, grads]) => (
                    <div key={team}>
                      {Object.keys(teamGroups).length > 1 && <p className="text-sm font-bold mt-3">{team}</p>}
                      {grads.map((g, i) => (
                        <div key={i} className="path-row">
                          <i className={`is-${g.path}`}>{pathLabel[g.path]}</i><b>{g.name}</b><small>{posLabel[g.position] || g.position}</small>
                          <span>{g.nextYearTeam || ''}</span>
                          <small className="tabular-nums">{g.stats && (g.position === 'pitcher'
                            ? `${g.stats.velocity}km 制球${g.stats.control}`
                            : `ミート${g.stats.meet} パワー${g.stats.power} 走力${g.stats.speed}`)}</small>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div>
            {r.recruited.length > 0 && (() => {
              const recTeamGroups = {};
              r.recruited.forEach(p => { (recTeamGroups[p.team] ||= []).push(p); });
              const count = (type) => r.recruited.filter(p => p.type === type).length;
              return (
                <div className="bg-surface-2">
                  <h3>新入生</h3>
                  <p className="text-xs text-gray-400 mb-2">
                    推薦入学 {count('scouted')}名（球団の色の札） / セレクション {count('selection')}名 / 一般入部 {count('general')}名
                  </p>
                  {Object.entries(recTeamGroups).map(([team, players]) => (
                    <div key={team} className="mb-3 last:mb-0">
                      {Object.keys(recTeamGroups).length > 1 && <p className="text-sm font-bold mb-1">{team}</p>}
                      <ul className="freshmen fx-list">
                        {players.map((p, i) => (
                          <li key={i} className={p.type === 'scouted' ? 'is-scouted' : undefined}><b>{p.name}</b><small>{posLabel[p.position] || p.position}</small></li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </DataStage>
        <NextBar>
          <button onClick={() => { if (onStartNextSeason) onStartNextSeason(); }} className="btn-primary">キャンプへ進む →</button>
        </NextBar>
      </ScreenShell>
      </>
    );
  }

  // 自分の球団の順位と成績（大学は秋季。春季は下の1行）
  const rankOf = (rows) => { const i = (rows || []).findIndex((x) => x.team === myTeamName); return i < 0 ? null : { ...rows[i], rank: i + 1 }; };
  const mine = rankOf(seasonSummary?.standings);
  const springMine = gameMode === 'university' && rankOf([...(seasonData.springStandings || [])].sort((a, b) => b.winRate - a.winRate));
  const champion = seasonSummary?.champion;
  const won = !!mine && champion?.team === myTeamName; // 優勝した年は1枚の琥珀の面にまとめる
  const record = (x) => (
    <div className="year-record">{x.wins}<small>勝</small>{x.losses}<small>敗</small>{x.draws > 0 && <>{x.draws}<small>分</small></>}{(x.winRate || 0).toFixed(3)}</div>
  );
  const corporate = (TEAMS_DATA[seasonData.settings?.teamNames?.[0] || Object.keys(TEAMS_DATA)[0]] || {}).corporateData;

  return (
    <ScreenShell>
      <ScreenHeader title={`${seasonData.year}年目 シーズン終了`} sub={gameMode === 'sandbox' ? '箱庭モード' : myTeamName} />
      <DataStage>
        {(mine || champion || corporate) && (
          <div className="year-hero">
            {(mine || corporate) && (
              <section className={won ? 'is-crowned' : 'year-own'}>
                {mine
                  ? <div className="year-rank"><Roll value={mine.rank} /><small>位</small></div>
                  : <div className="year-rank">{corporate.rank}<small>級</small></div>}
                <div>
                  {won && <p>優勝{seasonSummary.byPlayoff && '（プレーオフ）'}</p>}
                  <h2>{myTeamName}</h2>
                  {mine && record(mine)}
                  {won && seasonSummary.byPlayoff && seasonSummary.leagueFirst.team === myTeamName && <p>レギュラーシーズンも1位</p>}
                  {won && <ShareButton text={titleShareText(myTeamName, gameMode === 'university' ? '秋季リーグ優勝' : 'リーグ優勝')} />}
                  {springMine && <p>春季は{springMine.rank}位（{springMine.wins}勝{springMine.losses}敗）</p>}
                  {corporate && (
                    <div className="trade-value"><span>注目度</span><b>{Math.round(corporate.reputation)}</b><i style={{ '--n': Math.min(1, corporate.reputation / 100) }} /></div>
                  )}
                </div>
              </section>
            )}
            {champion && !won && (
              <section className="year-champion">
                <div>
                  <p>優勝{seasonSummary.byPlayoff && '（プレーオフ）'}</p>
                  <h2>{champion.team}</h2>
                  {record(champion)}
                  {seasonSummary.byPlayoff && <p>
                    {seasonSummary.leagueFirst.team === champion.team
                      ? 'レギュラーシーズンも1位'
                      : `レギュラーシーズン1位は ${seasonSummary.leagueFirst.team}（${seasonSummary.leagueFirst.wins}勝${seasonSummary.leagueFirst.losses}敗）`}
                  </p>}
                </div>
              </section>
            )}
          </div>
        )}
        <div className="year-cols">
        <div>
        {/* 個人タイトルハイライト */}
        {seasonSummary?.awards && (() => {
          const a = seasonSummary.awards;
          const titles = [
            a.battingChampion && ['首位打者', a.battingChampion, a.battingChampion.avg, ''],
            a.homeRunKing && ['本塁打王', a.homeRunKing, a.homeRunKing.homeruns, '本'],
            a.rbiKing && ['打点王', a.rbiKing, a.rbiKing.rbis, '打点'],
            a.stolenBaseKing?.stolenBases > 0 && ['盗塁王', a.stolenBaseKing, a.stolenBaseKing.stolenBases, '盗塁'],
            a.eraChampion && ['防御率王', a.eraChampion, a.eraChampion.era, ''],
            a.winsLeader && ['最多勝', a.winsLeader, a.winsLeader.wins, '勝'],
            a.savesLeader && ['最多セーブ', a.savesLeader, a.savesLeader.saves, 'S'],
            a.strikeoutKing && ['最多奪三振', a.strikeoutKing, a.strikeoutKing.strikeouts, '個'],
          ].filter(Boolean);
          return titles.length > 0 && (
            <ul className="year-titles">
              {titles.map(([label, who, value, unit], i) => (
                <li key={label} style={{ '--i': i }} className={who.team === myTeamName ? 'is-own' : undefined}>
                  <span>{label}</span><strong>{value}<small>{unit}</small></strong><b>{who.name}</b><small title={who.team}>{who.team}</small>
                </li>
              ))}
            </ul>
          );
        })()}

        {/* 年間表彰・節目の記録（E1） */}
        {seasonSummary?.awards && (seasonSummary.awards.honors || seasonSummary.awards.milestones) && (
          <div>
            <SoloHonors awards={seasonSummary.awards} userTeamName={myTeamName} />
          </div>
        )}

        </div>
        <div>
        {races.length > 0 && <SeasonRace races={races} userTeamName={myTeamName} />}

        {/* 順位表。「順位の1年」が出せた年は、その終わりが最終順位なので出さない */}
        {races.length === 0 && seasonSummary?.standings && seasonSummary.standings.length > 1 && (() => {
          const renderStandingsRows = (rows) => rows.map((s, idx) => (
            <div
              key={s.team}
              style={{ '--i': rows.length - 1 - idx }}
              className={`final-rank flex items-center gap-3 rounded-xl px-3 py-2.5 ${
                idx === 0
                  ? 'bg-yellow-800/30 border border-yellow-600/30'
                  : 'bg-gray-700/40'
              }`}
            >
              <span className={`font-black text-base w-6 text-center ${
                idx === 0 ? 'text-yellow-400' : idx === 1 ? 'text-gray-300' : idx === 2 ? 'text-orange-400' : 'text-gray-400'
              }`}>{idx + 1}</span>
              <span className={`font-bold text-base flex-1 ${idx === 0 ? 'text-yellow-200' : 'text-white'}`}>
                {s.team}
              </span>
              <span className="text-gray-300 text-sm font-semibold tabular-nums">
                {s.wins}勝{s.losses}敗{s.draws > 0 ? `${s.draws}分` : ''}
              </span>
              <span className="text-gray-300 text-sm tabular-nums w-12 text-right">
                {(s.winRate || 0).toFixed(3)}
              </span>
            </div>
          ));
          const springRows = gameMode === 'university' && seasonData.springStandings?.length > 0
            ? [...seasonData.springStandings].sort((a, b) => b.winRate - a.winRate)
            : null;
          const fallLabel = gameMode === 'university' ? '秋季最終順位' : '最終順位表';
          return (
            <div className="bg-surface-2 rounded-2xl border border-gray-700/50 p-4 mb-5">
              {springRows && (
                <>
                  <h3 className="text-base font-black text-white mb-3">春季最終順位</h3>
                  <div className="space-y-1.5 mb-5">
                    {renderStandingsRows(springRows)}
                  </div>
                </>
              )}
              <h3 className="text-base font-black text-white mb-3">{fallLabel}</h3>
              <div className="space-y-1.5">
                {renderStandingsRows(seasonSummary.standings)}
              </div>
            </div>
          );
        })()}

        <SaveSlotSelector />

        {/* 監督移籍（年度末のみ・カテゴリを跨いで就任できる） */}
        {gameMode !== 'sandbox' && (
          <div className="bg-surface-2 rounded-xl border border-gray-600/40 p-4 mb-5">
            <div className="flex items-center gap-3 flex-wrap">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                監督移籍
              </h3>
              <span className="text-xs text-gray-300">
                現職: <span className="font-bold text-white">{myTeamName || '—'}</span>
              </span>
              <button
                onClick={() => { setShowTransfer(v => !v); setTransferResult(null); }}
                className="btn-warn ml-auto px-4 py-1.5 rounded-lg text-sm transition"
              >
                {showTransfer ? '閉じる' : '他チームの監督に就任する'}
              </button>
            </div>
            <p className="text-xs text-gray-300 mt-2">
              大学・社会人・独立リーグを跨いで監督キャリアを歩めます。選手と世界はそのまま引き継がれ、教え子と再会することもあります。
            </p>
            {transferResult && (
              <div className={`mt-3 text-sm font-bold ${transferResult.ok ? 'text-green-300' : 'text-red-300'}`}>
                {transferResult.ok ? '✓ ' : '✕ '}{transferResult.msg}
              </div>
            )}

            {showTransfer && transferCandidates && (
              <div className="mt-3">
                <div className="flex items-center gap-2 flex-wrap mb-2">
                  {['independent', 'corporate', 'club', 'university'].map(cat => {
                    const n = transferCandidates[cat]?.length || 0;
                    if (n === 0) return null;
                    return (
                      <button
                        key={cat}
                        onClick={() => { setTransferCat(transferCat === cat ? null : cat); setTransferLeague(''); }}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                          transferCat === cat ? 'seg-on' : 'seg'
                        }`}
                      >
                        {CATEGORY_LABEL[cat]} <span className="opacity-80">{n}</span>
                      </button>
                    );
                  })}
                  {transferCat && !transferSearch && transferLeagues.length > 1 && (
                    <select value={transferLeague} onChange={(e) => setTransferLeague(e.target.value)} aria-label="リーグ・地区で絞る"
                      className="bg-surface-2 text-white text-xs rounded px-2 py-1 border border-gray-600">
                      <option value="">{transferCat === 'university' ? '全国の大学' : 'すべての地区'}</option>
                      {transferLeagues.map(l => <option key={l} value={l}>{l}</option>)}
                    </select>
                  )}
                  <input
                    type="text"
                    value={transferSearch}
                    onChange={(e) => setTransferSearch(e.target.value)}
                    placeholder="チーム名で検索…"
                    className="ml-auto bg-surface-2 text-white text-xs rounded px-2 py-1 border border-gray-600 w-48"
                  />
                </div>

                {!transferCat && !transferSearch ? (
                  <div className="text-xs text-gray-300 py-3 text-center">
                    カテゴリを選ぶか、チーム名で検索してください。
                  </div>
                ) : (
                  <div className="max-h-72 overflow-y-auto space-y-1 pr-1">
                    {(transferSearch
                      ? ['independent', 'corporate', 'club', 'university'].flatMap(c =>
                          (transferCandidates[c] || []).map(t => ({ ...t, cat: c })))
                      : (transferCandidates[transferCat] || []).map(t => ({ ...t, cat: transferCat }))
                    )
                      .filter(t => !transferSearch || t.name.includes(transferSearch) || (t.leagueName || '').includes(transferSearch))
                      .filter(t => transferSearch || !transferLeague || t.leagueName === transferLeague)
                      .map(t => (
                        <div key={t.name} className="flex items-center gap-2 bg-gray-800/60 rounded px-2 py-1.5 text-xs">
                          <span className={`font-black w-4 text-center ${RANK_TEXT[t.rank] || 'text-gray-300'}`}>{t.rank}</span>
                          <span className="text-white font-bold truncate w-40">{t.name}</span>
                          <span className="text-gray-300 truncate w-40 hidden md:block">{t.leagueName}</span>
                          <span className="text-gray-300 hidden lg:block">注目{t.reputation}</span>
                          <span className="text-gray-300 hidden lg:block">{t.rosterSize || '—'}人</span>
                          <span className="text-amber-300 ml-auto hidden sm:block">{CATEGORY_LABEL[t.cat]}</span>
                          <button
                            onClick={() => handleTransfer(t.name)}
                            className="btn-warn px-2 py-1 rounded flex-shrink-0"
                          >
                            就任
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        </div>
        </div>
      </DataStage>
      {/* 大学モード: 卒業レポートは年度進行後に専用画面で表示 */}
      <NextBar>
          <button onClick={handleAdvanceYear} disabled={processing} className="btn-primary disabled:opacity-60">
            {processing ? (
              <span className="flex items-center gap-2">
                <span className="inline-block w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                処理中...
              </span>
            ) : yearAdvanced ? (
              `${seasonData.year}年目の準備へ進む →`
            ) : (
              `${seasonData.year + 1}年目へ進む →`
            )}
          </button>
      </NextBar>
    </ScreenShell>
  );
};

export default OffSeasonScreen;
