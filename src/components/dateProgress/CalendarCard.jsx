// 日程画面の左列: 月のカレンダー（見出しの日付・月間戦績・月送り・日送りのボタンと、日ごとのマス）。
// DateProgressScreen.jsx から切り出した。表示だけで、日を進める処理は呼ぶ側から受け取る。
import { Fragment, useState } from 'react';
import { getTeamAbbreviation } from '../../teams-data.js';
import { SEASON_PHASES } from '../../season/seasonManager.js';
import { cupShort } from '../../season/cupNames.js';

// カレンダーのマスに出す行事名（`calendarCells` の eventLabel）の色
const getEventColor = (label) => {
  if (label === 'シーズン終了') return 'text-red-400';
  if (label === 'プレーオフ' || label === 'グランドCS') return 'text-yellow-400';
  if (label === '契約更改') return 'text-teal-400';
  if (label === '退団') return 'text-red-400';
  if (label === 'トライアウト') return 'text-orange-400';
  if (label === 'スカウト入団') return 'text-cyan-400';
  if (label === 'セレクション') return 'text-pink-400';
  if (label === 'オフシーズン') return 'text-gray-300';
  if (label === 'キャンプ') return 'text-green-400';
  if (label === 'ドラフト') return 'text-purple-400';
  return 'text-gray-400';
};

// 狭い幅（1マス約50px。4文字まで）では、言葉の切れ目で折る。任せると「プレ/ー…」「地域ト/ーナメ/ント」と割れた
const WORDS = /(プレー|オフ|トライ|セレク|ション|グランド|シーズン|スカウト|契約|クラブ|選手権|都市|全日本|日本|地域|大会|予選|本戦|準々決勝|準決勝|決勝|敗者|復活|代表|決定|トーナ|メント|大学|明治|神宮|野球)/;
const breakable = (text) => String(text).split(WORDS).filter(Boolean).map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>);

const CalendarCard = ({ seasonData, selectedMonth, setSelectedMonth, dayNames, monthlyStats, calendarCells, calendarLabel, userTeamName, isTwoLeague, league1Teams, league2Teams }) => {
  const [turn, setTurn] = useState(1); // 月を送った向き（マスが入ってくる側）
  return (
    <div className="bg-gradient-to-b from-gray-800 to-gray-900 rounded-2xl p-3 shadow-xl border border-gray-700/30 mb-3">
      {/* ⚠ 狭い画面（390幅）では日付と押すボタンが1行に収まらないので折り返す（PC は1行のまま） */}
      <div className="flex flex-wrap items-center justify-between gap-y-2 mb-2">
        <h2 className="text-lg font-bold text-white flex flex-wrap items-center gap-x-2">
          {/* 今日の日付は上の帯（HomeHud.jsx）に出るので、ここは見ている月だけ */}
          <span className="text-xl tabular-nums whitespace-nowrap">{selectedMonth}月</span>
          {/* ⚠ 見ている月の戦績。今月は頭に「今月」を付ける（無いと通算の成績に読めた） */}
          {monthlyStats && (
            <span className="cal-record text-sm font-bold ml-1 whitespace-nowrap">
              {selectedMonth === seasonData.currentDate.month && <span className="text-gray-300 font-normal text-xs mr-1">今月</span>}
              <span className="text-green-400">{monthlyStats.wins}勝</span>
              <span className="text-red-400 ml-1">{monthlyStats.losses}敗</span>
              {monthlyStats.draws > 0 && <span className="text-gray-300 ml-1">{monthlyStats.draws}分</span>}
              <span className="text-gray-300 ml-1.5 font-normal text-xs">
                ({monthlyStats.winRate})
              </span>
            </span>
          )}
        </h2>
        {/* 日を進めるボタンは上の帯（HomeHud.jsx）。ここは見る月を変えるだけ */}
        <div className="flex flex-wrap items-center gap-1">
          <button onClick={() => { setTurn(-1); setSelectedMonth(m => m > 1 ? m - 1 : 12); }} title="前の月を見る" className="bg-gray-700/60 hover:bg-gray-600 text-gray-300 hover:text-white w-10 h-10 rounded-xl flex items-center justify-center text-base transition-all active:scale-90 border border-gray-600/30 hover:border-gray-500">◀</button>
          <button onClick={() => { setTurn(1); setSelectedMonth(m => m < 12 ? m + 1 : 1); }} title="次の月を見る" className="bg-gray-700/60 hover:bg-gray-600 text-gray-300 hover:text-white w-10 h-10 rounded-xl flex items-center justify-center text-base transition-all active:scale-90 border border-gray-600/30 hover:border-gray-500">▶</button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-0.5 mb-1">
        {dayNames.map((name, i) => (
          <div key={i} className={`text-center text-xs font-bold py-1.5 rounded-md ${i === 0 ? 'text-red-400 bg-red-900/15' : i === 6 ? 'text-blue-400 bg-blue-900/15' : 'text-gray-300 bg-gray-800/50'}`}>{name}</div>
        ))}
      </div>

      <div key={selectedMonth} className="cal-grid grid grid-cols-7 gap-0.5" style={{ '--turn': turn }}>
        {calendarCells.map((cell, i) => {
          const showAsScheduled = cell.isToday;
          const colIdx = i % 7;
          const hasUserGame = cell.games?.some(g => g.home === userTeamName || g.away === userTeamName);
          const hasTournament = cell.tournamentEvents?.length > 0;
          const hasUserTournament = cell.tournamentEvents?.some(t => t.isUserMatch);
          return (
            <div key={i} style={{ '--i': colIdx + Math.floor(i / 7) }} className={`cal-cell relative min-h-[74px] p-1 rounded-lg text-sm transition-all ${
              cell.day === null ? 'bg-transparent' :
              // ⚠ 「今日」は緑のベタ塗り＋グロー＋リングで、画面で一番強い要素だった。
              //    現在地は「次に押すもの」ではないので、サイドバー・タブと同じ
              //    アクセント（＝ここに居る）の語彙に揃える。
              //    ⚠ **この画面でアクセントを持つ「箱」はここだけ**にすること
              //    （見出しの日付にも同じ枠を付けたら、強い箱が2つになった）
              cell.isToday ? 'cal-today bg-[var(--accent-soft)] border border-[var(--accent)]' :
              hasUserTournament ? 'bg-yellow-900/30 border border-yellow-500/30 hover:border-yellow-400/40' :
              hasUserGame && !cell.games.some(g => g.result) ? 'bg-blue-900/30 border border-blue-500/20 hover:border-blue-400/40' :
              hasUserGame && cell.games.some(g => g.result) ? 'bg-gray-700/60 border border-gray-600/20' :
              hasTournament ? 'bg-orange-900/20 border border-orange-700/20' :
              colIdx === 0 ? 'bg-gray-800/60 hover:bg-gray-700/60' :
              colIdx === 6 ? 'bg-gray-800/60 hover:bg-gray-700/60' :
              'bg-gray-800/40 hover:bg-gray-700/50'
            }`}>
              {cell.day && (
                <>
                  <div className={`font-bold mb-0.5 text-xs leading-none ${cell.isToday ? 'text-accent' : colIdx === 0 ? 'text-red-400' : colIdx === 6 ? 'text-blue-400' : 'text-gray-200'}`}>{cell.day}</div>
                  {hasTournament && (
                    <div className="mb-0.5">
                      {(() => {
                        const getTournamentName = (type) => {
                          if (type?.startsWith('nihon_senshuken')) return cupShort('nihon');
                          if (type?.startsWith('club_senshuken')) return cupShort('club');
                          if (type === 'regional_tournament') return '地域大会';
                          if (type === 'university_championship') return cupShort('uniSpring');
                          if (type === 'meiji_jingu') return cupShort('uniAutumn');
                          return cupShort('toshi');
                        };
                        const isMainType = (type) => type === 'main' || type === 'nihon_senshuken' || type === 'club_senshuken' || type === 'university_championship' || type === 'meiji_jingu';
                        const userRegionEvents = cell.tournamentEvents.filter(t => t.isUserRegion || isMainType(t.type));
                        if (userRegionEvents.length === 0) {
                          const hasAnyDone = cell.tournamentEvents.some(t => t.done);
                          const name = getTournamentName(cell.tournamentEvents[0]?.type);
                          return <div title={name} className={`text-xs font-bold leading-tight cal-words max-md:line-clamp-4 ${hasAnyDone ? 'text-gray-400' : 'text-orange-400'}`}>{breakable(name)}</div>;
                        }
                        const deduped = [];
                        const seen = new Set();
                        for (const t of userRegionEvents) {
                          const lbl = isMainType(t.type) ? (t.label || '本戦') : t.label || '予選';
                          const key = `${getTournamentName(t.type)}_${lbl}_${t.isUserMatch}`;
                          if (seen.has(key)) continue;
                          seen.add(key);
                          deduped.push(t);
                        }
                        return deduped.map((t, ti) => {
                          const rawLabel = isMainType(t.type) ? (t.label || '本戦') : t.label || '予選';
                          const tournamentCount = new Set(userRegionEvents.map(e => getTournamentName(e.type))).size;
                          const label = tournamentCount > 1 ? `${getTournamentName(t.type)} ${rawLabel}` : rawLabel;
                          const color = t.isUserMatch ? 'text-yellow-400' : t.done ? 'text-gray-400' : 'text-orange-400';
                          return <div key={ti} title={label} className={`text-xs font-bold leading-tight cal-words max-md:line-clamp-4 ${color}`}>{breakable(label)}</div>;
                        });
                      })()}
                    </div>
                  )}
                  {cell.eventLabel && cell.games.length > 0 && (
                    <div title={cell.eventLabel} className={`text-xs font-bold leading-tight mb-0.5 cal-words max-md:line-clamp-4 ${getEventColor(cell.eventLabel)}`}>{breakable(cell.eventLabel)}</div>
                  )}
                  {cell.games.length > 0 ? (
                    <div className="space-y-0">
                      {cell.games.map((game, gIdx) => {
                        const awayShort = calendarLabel.get(game.away) || getTeamAbbreviation(game.away);
                        const homeShort = calendarLabel.get(game.home) || getTeamAbbreviation(game.home);
                        const fullTitle = `${getTeamAbbreviation(game.away)} - ${getTeamAbbreviation(game.home)}`;
                        const isUserInGame = game.home === userTeamName || game.away === userTeamName;
                        const leagueColor = !isTwoLeague ? '' :
                          (league1Teams.includes(game.home) && league1Teams.includes(game.away)) ? 'border-l border-blue-500/50 pl-0.5' :
                          (league2Teams.includes(game.home) && league2Teams.includes(game.away)) ? 'border-l border-orange-500/50 pl-0.5' :
                          'border-l border-green-500/50 pl-0.5';
                        // 狭い幅（1マス約50px）では「徳島-高」と切れるので、自分の試合の相手だけを出す（監査 2026-12-24）
                        const narrow = isUserInGame && <span className="md:hidden">{game.home === userTeamName ? awayShort : homeShort}</span>;
                        if (showAsScheduled || !game.result) {
                          return <div key={gIdx} title={fullTitle} className={`text-xs leading-tight text-center font-medium whitespace-nowrap overflow-hidden ${isUserInGame ? 'text-yellow-300' : 'text-white'} ${leagueColor}`}><span className="max-md:hidden">{awayShort}-{homeShort}</span>{narrow}</div>;
                        }
                        if (game.result?.cancelled) return null;
                        const awayWin = game.result.awayScore > game.result.homeScore;
                        const homeWin = game.result.homeScore > game.result.awayScore;
                        // ユーザーチームの勝敗を視覚的に
                        let userWon = null;
                        if (isUserInGame) {
                          if (game.home === userTeamName) userWon = homeWin;
                          else userWon = awayWin;
                        }
                        // プレーオフの通算成績を計算
                        let seriesInfo = null;
                        if (game.seriesId && game.phase === SEASON_PHASES.PLAYOFFS) {
                          const seriesGames = (seasonData.schedule || []).filter(g => g.seriesId === game.seriesId && g.result && !g.result?.cancelled);
                          const upToThis = seriesGames.filter(g => g.seriesGame <= game.seriesGame);
                          const homeTeamInSeries = (seasonData.schedule || []).find(g => g.seriesId === game.seriesId && g.seriesGame === 1)?.home || game.home;
                          let homeWins = 0, awayWins = 0;
                          upToThis.forEach(g => {
                            const hWon = g.result.homeScore > g.result.awayScore;
                            const isSeriesHome = g.home === homeTeamInSeries;
                            if ((hWon && isSeriesHome) || (!hWon && !isSeriesHome)) homeWins++;
                            else awayWins++;
                          });
                          seriesInfo = `${homeWins}-${awayWins}`;
                        }
                        return (
                          <div key={gIdx} title={fullTitle} className={`leading-tight text-center ${leagueColor}`}>
                            {isUserInGame && <div className="cal-line font-bold md:hidden"><span className="cal-score">{game.result.awayScore}-{game.result.homeScore}</span><br />{narrow}</div>}
                            <div className={`cal-line max-md:hidden${isUserInGame ? ' font-bold' : ''}`}>
                              <span className={awayWin ? 'text-green-400 font-bold' : 'text-gray-300'}>{awayShort}</span>
                              <span className="cal-score">{game.result.awayScore}-{game.result.homeScore}</span>
                              <span className={homeWin ? 'text-green-400 font-bold' : 'text-gray-300'}>{homeShort}</span>
                            </div>
                            {/* 勝ち負けの印はマスの右上（得点の行に並べると、行がマスからはみ出す） */}
                            {isUserInGame && <span className={`cal-mark absolute top-0.5 right-1.5 text-sm font-bold leading-none ${userWon ? 'text-green-400' : awayWin || homeWin ? 'text-red-400' : 'text-gray-300'}`}>{userWon ? '○' : awayWin || homeWin ? '●' : '△'}</span>}
                            {seriesInfo && <div className="text-xs text-yellow-400 font-mono">{seriesInfo}</div>}
                          </div>
                        );
                      })}
                    </div>
                  ) : cell.eventLabel ? (
                    <div title={cell.eventLabel} className={`text-xs font-bold leading-tight mt-0.5 cal-words max-md:line-clamp-4 ${getEventColor(cell.eventLabel)}`}>{breakable(cell.eventLabel)}</div>
                  ) : null}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default CalendarCard;
