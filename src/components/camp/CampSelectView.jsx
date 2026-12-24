// キャンプ画面（一人用）: 練習を組む表（クールの練習の選択・方針・派遣）。入口は `src/components/CampScreen.jsx`。
import DataStage from '../motion/DataStage.jsx';
import '../motion/year.css';
import { getTeamStaffBonus } from '../../corporate/staffData.js';
import { DIRECTIONS, PHASES, describeMood, playerWish, policyForMenu } from '../../season/trainingPolicy.js';
import { WISH_KEY, bulkMainMenus, bulkSubMenus, changedInGroup, groupPlanLabel, groupPlanText } from '../../season/campBulk.js';
import { TRAINING_MENUS, DISPATCH_DESTINATIONS, getAvailableDispatchKeys, FORM_PITCH_AFFINITY, getPitchTypeName, SUB_TRAINING_MENUS, checkDispatchEligibility } from '../../season/yearProgressionSystem.js';
import { POSITION_NAMES, FORM_SHORT } from '../../utils/constants.js';
import { naturalGrowthOf, naturalGrowthColor, naturalGrowthTitle, naturalGrowthText } from '../../utils/naturalGrowth.js';
import { formatEra } from '../../utils/pitchingRates.js';
import { BATTING_STANCES, battingStanceOf } from '../../game/batterZone.js';
import { TEAMS_DATA } from '../../teams-data.js';
import { keepAboveConfirmBar } from '../ConfirmBar.jsx';

export default function CampSelectView({ CAMP_TABS, FitnessValue, StatValue, activePlayers, allActivePlayers, applyMenu, applyPolicy, applyPolicyToAll, assignments, batsSelections, campTab, campTableRef, currentRound, currentYear, dispatchedPlayers, formSelections, gameMode, getArsenalDisplay, getAvailableNewPitches, handleExecuteTraining, isPitchTab, isPitcher, newPitchSelections, opCell, plan, policyFor, seasonData, setAssignments, setBatsSelections, setCampTab, setDispatchConfirm, setFormSelections, setNewPitchSelections, setStanceSelections, setSubAssignments, setSubPitchSelections, setSubPositionSelections, setTrainingSide, showCLead, sideOf, sortAsc, sortKey, stanceSelections, subAssignments, subPitchSelections, subPosHeaders, subPosShort, subPositionSelections, tabOf, toggleSort, userTeam }) {
  const group = plan.groups[campTab];
  const groupLabel = CAMP_TABS.find(t => t.key === campTab).label;
  const phaseNow = group.phase || 'skill';
  const changed = changedInGroup(plan, activePlayers, campTab);
  const bulkRow = (kind, label, keys, menus, now) => (
    <div className="camp-all" role="group" aria-label={`${groupLabel}の${label}`}>
      <span>{label}</span>
      {keys.map(key => (
        <button key={key} type="button" title={menus[key].description} aria-pressed={now === key} onClick={() => applyMenu(kind, key)}>{menus[key].name}</button>
      ))}
    </div>
  );
  return (
    <>
            {/* スタッフ指導効果 */}
            {(() => {
              const sb = userTeam?.corporateData?.staff ? getTeamStaffBonus(userTeam.corporateData.staff) : null;
              if (!sb) return null;
              const items = [
                { label: '打撃指導', val: sb.battingCoach, target: '打撃系' },
                { label: '守走指導', val: sb.fieldRunCoach, target: '守備系' },
                { label: '投手指導', val: sb.pitchingCoach, target: '投手系' },
                { label: 'バッテリー', val: sb.batteryCoach, target: 'Cリード/制球/変化球' },
                { label: 'フィットネス', val: sb.fitness, target: 'フィジカル系' },
                { label: 'モチベ管理', val: sb.motivation, target: 'プロ意識' },
              ];
              const multLabel = (v, base, range) => {
                const m = base + (v / 100) * range;
                return m >= 1.0 ? `×${m.toFixed(2)}` : `×${m.toFixed(2)}`;
              };
              return (
                <div className="paper paper-soft camp-coach">
                  <span className="text-gray-300 font-bold">コーチ効果:</span>
                  {items.map(it => (
                    <span key={it.label} className="text-gray-300">
                      {it.label}
                      <span className={`font-bold ml-0.5 ${it.val >= 70 ? 'text-yellow-400' : it.val >= 40 ? 'text-green-400' : 'text-gray-300'}`}>
                        {it.val}
                      </span>
                      <span className="text-gray-400 ml-0.5">
                        ({it.label === 'モチベ管理'
                          ? (it.val >= 20 ? `+プロ意識` : '効果なし')
                          : it.label === 'フィットネス'
                            ? multLabel(it.val, 0.8, 0.4)
                            : it.label === 'バッテリー'
                              ? multLabel(it.val, 0.9, 0.2)
                              : multLabel(it.val, 0.7, 0.6)
                        })
                      </span>
                    </span>
                  ))}
                </div>
              );
            })()}
            {/* 派遣中の選手 */}
            {dispatchedPlayers.length > 0 && (
              <div className="paper paper-soft camp-coach">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-orange-400 text-xs font-bold">派遣中:</span>
                  {dispatchedPlayers.map((p, idx) => {
                    const dest = DISPATCH_DESTINATIONS[p.dispatchedThisCamp];
                    const uniName = p.dispatchUniversityName;
                    return (
                      <div key={idx} className="flex items-center gap-1 bg-gray-700/50 rounded px-2 py-0.5">
                        <span className={`font-bold text-xs ${p.position === 'pitcher' ? 'text-red-400' : 'text-blue-300'}`}>{p.name}</span>
                        <span className="text-gray-400 text-xs">{uniName || dest?.name}</span>
                        <span className="text-orange-400 text-xs">（結果はキャンプ終了時）</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 守備位置のタブ。すぐ下の「まとめて決める」板も表も、開いているタブの選手だけに効く。
                列を投手系／野手系で出し分けて表を1画面に収める */}
            <div className="camp-tabs">
              {CAMP_TABS.map(t => (
                <button key={t.key} onClick={() => setCampTab(t.key)}
                  aria-pressed={campTab === t.key} className={`transition ${campTab === t.key ? 'seg-on' : 'seg'}`}>
                  {t.label} <b>{allActivePlayers.filter(pl => tabOf(pl) === t.key).length}</b>
                  <small>{groupPlanLabel(plan, t.key)}</small>
                </button>
              ))}
            </div>

            {/* 育成方針（方向性 × フェーズ）。選んだ時点で、開いているタブの選手のメニューが埋まり、
                個別に上書きもできる。⚠ 旧プリセット5種はこの2軸を平らに潰した
                部分集合だった（弱点克服=短所 / 長所強化=長所 / フィジカル・技術=フェーズ）
                ので、二重にせずこちらへ集約してある。 */}
            <section className="paper paper-soft camp-plan" aria-label={`${groupLabel}の練習をまとめて決める`}>
              <div>
                <div className="camp-axis">
                  <h3><b>1</b>どこを伸ばす</h3>
                  <div>
                    {Object.values(DIRECTIONS).map(d => (
                      <button key={d.key} type="button" onClick={() => applyPolicy(d.key, phaseNow)} title={d.description}
                        aria-pressed={group.dir === d.key} className="camp-pick">{d.name}</button>
                    ))}
                  </div>
                </div>
                <div className="camp-axis">
                  <h3><b>2</b>何を鍛える</h3>
                  <div>
                    {Object.values(PHASES).map(ph => (
                      <button key={ph.key} type="button" onClick={() => applyPolicy(!group.dir || group.dir === WISH_KEY ? 'balanced' : group.dir, ph.key)} title={ph.description}
                        aria-pressed={group.dir !== WISH_KEY && group.phase === ph.key} className="camp-pick">{ph.name}</button>
                    ))}
                  </div>
                </div>
                {/* 2軸とは別枠。選手ごとに本人の希望を採るので、方向もフェーズも選手ごとに変わる */}
                <div className="camp-axis is-wish">
                  <h3>または本人の希望どおり</h3>
                  <div>
                    <button type="button" onClick={() => applyPolicy(WISH_KEY, phaseNow)}
                      title="選手ごとに本人がやりたい練習を割り当てます。やる気が必ず最大（意欲的 ×1.15）になりますが、希望どおりが正解とは限りません"
                      aria-pressed={group.dir === WISH_KEY} className="camp-pick">やりたい練習</button>
                  </div>
                </div>
              </div>
              {bulkRow('main', 'または同じメイン練習', bulkMainMenus(campTab), TRAINING_MENUS, group.menu)}
              {bulkRow('sub', '同じサブ練習', bulkSubMenus(campTab), SUB_TRAINING_MENUS, group.sub)}
              <div className="camp-say">
                <p role="status">
                  <b>{groupLabel}の設定</b>
                  {groupPlanText(plan, campTab)}
                  {changed > 0 && <em>{changed}人は選手ごとに変更</em>}
                </p>
                {/* 全員をそろえることは少ないので、守備位置ごとに決めた後のわき道に置く（いしだ 2026-12-24） */}
                {group.dir && (
                  <button type="button" onClick={() => applyPolicyToAll(group.dir, group.phase)} title="ほかのポジションで決めた練習も、この方針で引き直します">全員をこの方針に</button>
                )}
              </div>
            </section>

            {/* ⚠ 地色の上に直に載る注記。text-gray-400 は紙の上でコントラスト約1.1で読めなかった */}
            <p className="camp-note text-ink-sub">
              {isPitchTab ? '投球系の能力を表示中。打撃練習をさせたい投手は「野手へ…」で行き先のタブを選んで移せます'
                          : '打撃・守備系の能力を表示中。投球練習をさせたい選手は「投手へ」で移せます'}
            </p>

            {/* 選手テーブル */}
            <DataStage>
            <div className="bg-surface-2 overflow-hidden overflow-x-auto">
              <table ref={campTableRef} className="camp-table w-full text-xs">
                <thead>
                  <tr className="bg-gray-700/80 text-gray-300 text-xs">
                    {(() => {
                      // ⚠ 見出しは **nowrap を付けないと折り返す**。`w-*` を広げても
                      //    列幅の「目安」でしかないので、「プロ意識」が「プロ意/識」に割れた
                      const S = ({ k, w, children, title, align = 'center' }) => (
                        <th className={`py-1.5 px-1 whitespace-nowrap ${align === 'left' ? 'text-left px-2' : 'text-center'} ${w || ''}`} title={title}>
                          <button onClick={() => toggleSort(k)} className={`hover:text-white transition ${sortKey === k ? 'text-yellow-400' : ''}`}>
                            {children}{sortKey === k ? (sortAsc ? '↑' : '↓') : ''}
                          </button>
                        </th>
                      );
                      return (<>
                        <th className="py-1.5 px-2 text-left w-28 whitespace-nowrap">氏名</th>
                        <S k="position" w="w-9">ポジ</S>
                        <S k="age" w="w-9">年齢</S>
                        <S k="build" w="w-9" title="体格">体格</S>
                        <S k="growth" w="w-10" title="自然成長（能力1つあたり/年）">成長</S>
                        <S k="discipline" title="練習成長への乗算。高いほど練習が身につき、覚醒も起きやすい">プロ意識</S>
                        <S k="mental" w="w-8" title="チャンス・ピンチでの強さ">精神</S>
                        <th className="py-1.5 px-1 text-center w-14 whitespace-nowrap" title="この選手が今の方針をどう受け止めているか。希望と噛み合うと効率が上がる（正しい指示かどうかとは別）">意欲</th>
                        <th className="py-1.5 px-1 text-center w-8 whitespace-nowrap">投/打</th>
                        {isPitchTab && <th className="py-1.5 px-1 text-center whitespace-nowrap">フォーム</th>}
                        {!isPitchTab && <S k="meet" w="w-12">ミート</S>}
                        {!isPitchTab && <S k="power" w="w-12">パワー</S>}
                        {!isPitchTab && <S k="speed" w="w-9">走力</S>}
                        {/* 肩は球速の上限を決めるので投手タブにも出す */}
                        <S k="arm" w="w-8">肩</S>
                        {!isPitchTab && <S k="dexterity" w="w-9" title="器用さ">器用</S>}
                        {!isPitchTab && <S k="defense" w="w-9">守備</S>}
                        {showCLead && <S k="clead" w="w-8">Cリ</S>}
                        {!isPitchTab && <S k="eye" w="w-9">選球</S>}
                        {!isPitchTab && <S k="bunt" w="w-12">バント</S>}
                        {isPitchTab && <S k="velocity" w="w-9">球速</S>}
                        {isPitchTab && <S k="control" w="w-9">制球</S>}
                        {isPitchTab && <th className="py-1.5 px-1 text-center whitespace-nowrap" title="球の回転数">スピン</th>}
                        {isPitchTab && <S k="stamina" title="1試合で投げ続けられる体力（30〜150）">スタミナ</S>}
                        <S k="bodyStamina" w="w-9">体力</S>
                        <S k="recovery" w="w-9">回復</S>
                        <S k="muscle" w="w-9" title="体幹（成長倍率に影響）">体幹</S>
                        {isPitchTab && <th className="py-1.5 px-2 text-left whitespace-nowrap">変化球</th>}
                        <th className="py-1.5 px-2 text-left whitespace-nowrap">前年成績</th>
                      </>);
                    })()}
                    {/* サブポジション適性（投手タブでは不要） */}
                    {!isPitchTab && subPosHeaders.map(pos => (
                      <th key={pos} className="py-1.5 px-0.5 text-center w-6" title={POSITION_NAMES[pos]}>{subPosShort[pos]}</th>
                    ))}
                    <th data-op="main" {...opCell('main', 'py-1.5 px-2 text-left w-28')}>メイン</th>
                    <th data-op="sub" {...opCell('sub', 'py-1.5 px-2 text-left w-28')}>サブ</th>
                    <th data-op="side" {...opCell('side', 'py-1.5 px-1 text-center w-16')}>練習側</th>
                    {currentYear > 1 && getAvailableDispatchKeys(gameMode, seasonData?.settings?.clubMode).length > 0 && <th data-op="dispatch" {...opCell('dispatch', 'py-1.5 px-1 text-center w-16')}>派遣</th>}
                  </tr>
                </thead>
                <tbody>
                  {activePlayers.map(player => {
                    const b = player.batting || {};
                    const p = player.pitching || {};
                    const ph = player.physical || {};
                    const f = player.fielding || {};
                    const pf = player.positionFitness || {};
                    const currentTraining = assignments[player.id] || (isPitcher(player) ? 'control' : 'batting');
                    const showNewPitchSelect = currentTraining === 'newpitch';
                    const availableNewPitches = getAvailableNewPitches(player);

                    return (
                      <tr key={player.id} data-flip={player.id} className="border-b border-gray-700/50">
                        <td className="py-1 px-2 whitespace-nowrap">
                          <span className={`font-bold text-xs ${isPitcher(player) ? 'text-red-400' : 'text-blue-300'}`}>
                            {player.name}
                          </span>
                        </td>
                        <td className="py-1 px-1 text-center whitespace-nowrap">
                          <span className="text-xs text-gray-300">{POSITION_NAMES[player.position] || player.position}</span>
                        </td>
                        <td className="py-1 px-1 text-center text-gray-300 text-xs whitespace-nowrap">{player.age || 20}</td>
                        <td className="py-1 px-1 text-center text-xs whitespace-nowrap">
                          <span className={ph.build === 'large' ? 'text-orange-400' : ph.build === 'small' ? 'text-cyan-400' : 'text-gray-300'}>
                            {ph.build === 'large' ? '大柄' : ph.build === 'small' ? '小柄' : '中肉'}
                          </span>
                        </td>
                        <td className="py-1 px-1 text-center text-xs whitespace-nowrap">
                          {(() => {
                            // ⚠ 契約更改・選手情報と**同じ数字**（`src/utils/naturalGrowth.js`）
                            const v = naturalGrowthOf(player, userTeam);
                            return (
                              <span className={naturalGrowthColor(v)} title={naturalGrowthTitle(player, userTeam)}>
                                {naturalGrowthText(v)}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="py-1 px-1 text-center text-xs whitespace-nowrap">
                          {(() => {
                            const d = player.personality?.discipline ?? 50;
                            const c = d >= 80 ? 'text-red-400' : d >= 60 ? 'text-orange-400' : d >= 40 ? 'text-yellow-400' : d >= 20 ? 'text-blue-400' : 'text-gray-300';
                            return <span className={c}>{d}</span>;
                          })()}
                        </td>
                        <td className="py-1 px-1 text-center text-xs whitespace-nowrap">
                          {(() => {
                            const m = player.personality?.mental ?? 50;
                            const c = m >= 80 ? 'text-red-400' : m >= 60 ? 'text-orange-400' : m >= 40 ? 'text-yellow-400' : m >= 20 ? 'text-blue-400' : 'text-gray-300';
                            return <span className={c}>{m}</span>;
                          })()}
                        </td>
                        <td className="py-1 px-1 text-center text-xs whitespace-nowrap">
                          {(() => {
                            const pe = policyFor(player);
                            const e = policyForMenu(player, assignments[player.id], pe.direction, pe.phase);
                            const mood = describeMood(player, e.direction, e.phase);
                            const w = playerWish(player);
                            const c = mood.tone === 'good' ? 'text-green-400' : mood.tone === 'bad' ? 'text-orange-400' : 'text-gray-300';
                            return <span className={c}
                              title={`本人の希望: ${DIRECTIONS[w.direction].name} × ${PHASES[w.phase].name}`}>{mood.label}</span>;
                          })()}
                        </td>
                        <td className="py-1 px-1 text-center text-xs whitespace-nowrap">
                          <span className={ph.throws === 'left' ? 'text-green-400' : 'text-gray-300'}>{ph.throws === 'left' ? '左' : '右'}</span>
                          <span className="text-gray-400">/</span>
                          <span className={b.bats === 'left' ? 'text-green-400' : b.bats === 'switch' ? 'text-purple-400' : 'text-gray-300'}>{b.bats === 'left' ? '左' : b.bats === 'switch' ? '両' : '右'}</span>
                        </td>
                        {isPitchTab && <td className="py-1 px-1 text-center text-xs text-gray-300 whitespace-nowrap">
                          {FORM_SHORT[p.form] || '-'}
                        </td>}
                        {!isPitchTab && <td className="py-1 px-1 text-center font-mono"><StatValue value={b.meet||0} label="ミート" /></td>}
                        {!isPitchTab && <td className="py-1 px-1 text-center font-mono"><StatValue value={b.power||0} label="パワー" /></td>}
                        {!isPitchTab && <td className="py-1 px-1 text-center font-mono"><StatValue value={ph.speed||0} label="走力" /></td>}
                        <td className="py-1 px-1 text-center font-mono"><StatValue value={ph.arm||0} label="肩力" /></td>
                        {!isPitchTab && <td className="py-1 px-1 text-center font-mono"><StatValue value={ph.dexterity||50} label="器用さ" /></td>}
                        {!isPitchTab && <td className="py-1 px-1 text-center font-mono"><StatValue value={f.defense||0} label="守備" /></td>}
                        {showCLead && <td className="py-1 px-1 text-center font-mono"><StatValue value={player.catching?.lead||0} label="Cリード" /></td>}
                        {!isPitchTab && <td className="py-1 px-1 text-center font-mono"><StatValue value={b.eye||0} label="選球眼" /></td>}
                        {!isPitchTab && <td className="py-1 px-1 text-center font-mono"><StatValue value={b.bunt||0} label="バント" /></td>}
                        {isPitchTab && <td className="py-1 px-1 text-center font-mono"><StatValue value={p.velocity||0} label="球速" isVelocity={true} /></td>}
                        {isPitchTab && <td className="py-1 px-1 text-center font-mono"><StatValue value={p.control||0} label="制球" /></td>}
                        {isPitchTab && <td className="py-1 px-1 text-center font-mono"><StatValue value={p.spinRate||0} label="伸び" /></td>}
                        {isPitchTab && <td className="py-1 px-1 text-center font-mono"><StatValue value={p.stamina||0} label="スタミナ" isStamina={true} /></td>}
                        <td className="py-1 px-1 text-center font-mono"><StatValue value={ph.bodyStamina||50} label="体力" /></td>
                        <td className="py-1 px-1 text-center font-mono"><StatValue value={ph.recovery||50} label="回復力" /></td>
                        <td className="py-1 px-1 text-center font-mono"><StatValue value={ph.muscle??50} label="体幹" /></td>
                        {isPitchTab && <td className="py-1 px-2 text-xs font-mono min-w-[10rem] max-w-[16rem]">{getArsenalDisplay(player)}</td>}
                        <td className="py-1 px-2 text-xs font-mono text-gray-300 whitespace-nowrap">
                          {(() => {
                            const prev = player.previousSeasonStats;
                            if (!prev) return <span className="text-gray-400">-</span>;
                            if (isPitcher(player)) {
                              // ⚠ inningsPitched はアウト数なので防御率は「自責点×27÷アウト数」。以前は ×9 で割っていて
                              //    契約更改の画面の3分の1（2.89 が 0.96）に出ていた。数字だけでは何か分からないので「防」を付ける
                              const era = formatEra(prev.pitching);
                              return <>防{era} {prev.pitching?.wins || 0}勝{prev.pitching?.saves || 0}S {prev.pitching?.strikeouts || 0}K</>;
                            } else {
                              const ab = prev.batting?.atBats || 0;
                              const avg = ab > 0 ? (prev.batting.hits / ab).toFixed(3) : '-';
                              return <>{avg} {prev.batting?.homeruns || 0}HR {prev.batting?.hits || 0}安 {prev.batting?.rbis || 0}点</>;
                            }
                          })()}
                        </td>
                        {/* サブポジション適性（投手タブでは不要） */}
                        {!isPitchTab && subPosHeaders.map(pos => (
                          <td key={pos} className="py-1 px-0.5 text-center font-mono">
                            {pos === player.position
                              ? <span className="text-white text-xs font-bold">主</span>
                              : <FitnessValue value={pf[pos]} />
                            }
                          </td>
                        ))}
                        <td {...opCell('main', 'py-1 px-2')}>
                          <div className="flex items-center gap-1">
                            <select
                              value={currentTraining}
                              onChange={(e) => setAssignments(prev => ({ ...prev, [player.id]: e.target.value }))}
                              className="bg-gray-700 text-white text-xs px-1 py-1 rounded w-32"
                            >
                              {Object.entries(TRAINING_MENUS).filter(([, m]) => !m.intensive)
                                .map(([key, menu]) => (
                                <option key={key} value={key}>
                                  {menu.name}
                                </option>
                              ))}
                              <option disabled>── 集中コース ──</option>
                              {Object.entries(TRAINING_MENUS).filter(([, m]) => m.intensive)
                                .map(([key, menu]) => (
                                <option key={key} value={key}>{menu.name}</option>
                              ))}
                            </select>
                            {showNewPitchSelect && availableNewPitches.length > 0 && (
                              <select
                                value={newPitchSelections[player.id] || availableNewPitches[0]}
                                onChange={(e) => setNewPitchSelections(prev => ({ ...prev, [player.id]: e.target.value }))}
                                className="bg-gray-600 text-white text-xs px-1.5 py-0.5 rounded w-28"
                              >
                                {availableNewPitches.map(pt => {
                                  const hasForm = !!FORM_PITCH_AFFINITY[p.form]?.[pt];
                                  const hasSecond = p.secondAffinity === pt;
                                  const tag = (hasForm && hasSecond) ? ' ★◆適性'
                                    : hasForm ? ' ★フォーム適性'
                                    : hasSecond ? ' ◆緩急適性'
                                    : '';
                                  return <option key={pt} value={pt}>{getPitchTypeName(pt)}{tag}</option>;
                                })}
                              </select>
                            )}
                          </div>
                        </td>
                        <td {...opCell('sub', 'py-1 px-2')}>
                          <div className="flex items-center gap-1">
                            <select
                              value={subAssignments[player.id] || 'physique'}
                              onChange={(e) => setSubAssignments(prev => ({ ...prev, [player.id]: e.target.value }))}
                              className="bg-gray-700 text-white text-xs px-1 py-1 rounded w-28"
                            >
                              {Object.entries(SUB_TRAINING_MENUS)
                                .map(([key, menu]) => (
                                <option key={key} value={key}>{menu.name}</option>
                              ))}
                            </select>
                            {(subAssignments[player.id] || 'physique') === 'subposition' && (
                              <select
                                value={subPositionSelections[player.id] || ''}
                                onChange={(e) => setSubPositionSelections(prev => ({ ...prev, [player.id]: e.target.value }))}
                                className="bg-gray-600 text-white text-xs px-1.5 py-0.5 rounded w-16"
                              >
                                <option value="">自動</option>
                                {['catcher','first','second','third','short','left','center','right']
                                  .filter(pos => pos !== player.position)
                                  .map(pos => <option key={pos} value={pos}>{POSITION_NAMES[pos]}</option>)}
                              </select>
                            )}
                            {(subAssignments[player.id] || 'physique') === 'breaking' && player.position === 'pitcher' && (
                              <select
                                value={subPitchSelections[player.id] || ''}
                                onChange={(e) => setSubPitchSelections(prev => ({ ...prev, [player.id]: e.target.value }))}
                                title="1球種を選ぶと分散させず集中して磨く（伸びが速い）"
                                className="bg-gray-600 text-white text-xs px-1.5 py-0.5 rounded w-24"
                              >
                                <option value="">全部（分配）</option>
                                {(player.pitching?.arsenal || [])
                                  .filter(a => a.type !== 'straight' && (a.level ?? 0) < 100)
                                  .map(a => (
                                    <option key={a.type} value={a.type}>
                                      {getPitchTypeName(a.type)} {a.level}
                                    </option>
                                  ))}
                              </select>
                            )}
                            {(subAssignments[player.id] || 'physique') === 'form_change' && player.position === 'pitcher' && (
                              <select
                                value={formSelections[player.id] || ''}
                                onChange={(e) => setFormSelections(prev => ({ ...prev, [player.id]: e.target.value }))}
                                className="bg-gray-600 text-white text-xs px-1.5 py-0.5 rounded w-20"
                                title="変えたいフォーム（未選択なら基礎体力）"
                              >
                                <option value="">未選択</option>
                                {Object.entries(FORM_SHORT)
                                  .filter(([k]) => k !== player.pitching?.form)
                                  .map(([k,v]) => <option key={k} value={k}>{v}</option>)}
                              </select>
                            )}
                            {/* ⚠ 野手のフォーム改造＝打撃フォーム（内外角の得手不得手が動く。
                                `src/game/batterZone.js`）。投手の投球フォームと同じ欄の使い方 */}
                            {(subAssignments[player.id] || 'physique') === 'form_change' && player.position !== 'pitcher' && (
                              <select
                                value={stanceSelections[player.id] || ''}
                                onChange={(e) => setStanceSelections(prev => ({ ...prev, [player.id]: e.target.value }))}
                                className="bg-gray-600 text-white text-xs px-1.5 py-0.5 rounded w-24"
                                title="打撃フォーム（オープン=内角が得意 / クローズ=外角が得意。未選択なら基礎体力）"
                              >
                                <option value="">未選択</option>
                                {Object.entries(BATTING_STANCES)
                                  .filter(([k]) => k !== battingStanceOf(player))
                                  .map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                              </select>
                            )}
                            {(subAssignments[player.id] || 'physique') === 'switch_hit' && (
                              <select
                                value={batsSelections[player.id] || ''}
                                onChange={(e) => setBatsSelections(prev => ({ ...prev, [player.id]: e.target.value }))}
                                className="bg-gray-600 text-white text-xs px-1.5 py-0.5 rounded w-16"
                                title="変えたい打席（未選択なら基礎体力）"
                              >
                                <option value="">未選択</option>
                                {[['right','右打'],['left','左打'],['switch','両打']]
                                  .filter(([k]) => k !== (player.batting?.bats || player.physical?.bats || 'right'))
                                  .map(([k,v]) => <option key={k} value={k}>{v}</option>)}
                              </select>
                            )}
                          </div>
                        </td>
                        {/* 練習側の移動。position は変えず、表示するタブ＝見える列だけを切り替える */}
                        <td {...opCell('side', 'py-1 px-1 text-center')}>
                          {(() => {
                            // 投手タブからは**行き先の野手タブを選ばせる**。
                            // 逆向き（野手 → 投手）は1つしか行き先が無いのでボタンのまま。
                            if (sideOf(player) === 'pitcher') {
                              return (
                                <select
                                  value=""
                                  onChange={(e) => e.target.value && setTrainingSide(prev => ({ ...prev, [player.id]: e.target.value }))}
                                  title="打撃・守備の数字を見ながら組めるよう、野手側のタブへ移す（ポジションは変わりません）"
                                  className="bg-gray-700 text-white text-xs px-1 py-0.5 rounded"
                                >
                                  <option value="">野手へ…</option>
                                  <option value="catcher">捕手タブ</option>
                                  <option value="infield">内野手タブ</option>
                                  <option value="outfield">外野手タブ</option>
                                </select>
                              );
                            }
                            return (
                              <button
                                onClick={() => setTrainingSide(prev => ({ ...prev, [player.id]: 'pitcher' }))}
                                title="投球の数字を見ながら組めるよう、投手タブへ移す（ポジションは変わりません）"
                                className="btn-secondary px-1.5 py-0.5 rounded text-xs whitespace-nowrap">
                                投手へ
                              </button>
                            );
                          })()}
                        </td>
                        {currentYear > 1 && getAvailableDispatchKeys(gameMode, seasonData?.settings?.clubMode).length > 0 && (
                          <td {...opCell('dispatch', 'py-1 px-1 text-center')}>
                            <div className="flex gap-0.5 justify-center">
                              {getAvailableDispatchKeys(gameMode, seasonData?.settings?.clubMode).map(destKey => {
                                const dest = DISPATCH_DESTINATIONS[destKey];
                                const { eligible, reason } = checkDispatchEligibility(player, destKey, {
                                  teamPlayers: userTeam?.players || [],
                                  allTeams: TEAMS_DATA,
                                  teamData: userTeam,
                                  gameMode,
                                });
                                return (
                                  <button
                                    key={destKey}
                                    onClick={(e) => { if (!eligible) return; setDispatchConfirm({ playerId: player.id, destKey }); keepAboveConfirmBar(e.currentTarget); }}
                                    disabled={!eligible}
                                    title={eligible ? `${dest.name}に派遣\n${dest.desc}` : reason}
                                    className={`px-1 py-0.5 rounded text-xs font-bold transition ${
                                      'btn-primary cursor-pointer'
                                    }`}
                                  >
                                    {dest.icon}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </DataStage>

            {/* 進行ボタンは画面下に貼り付ける。
                大学の56人ロスターだと内野手タブが23行になり、表の下に置くと
                ボタンが1200px地点＝画面外に出て、全部スクロールしないと押せなかった。
                ⚠ sticky は祖先に overflow:hidden があると効かない。ここは表の
                コンテナ（overflow-hidden）の**外**なので成立している。
                表が短いときは自然位置に収まる（sticky の性質） */}
            <div className="next-bar">
              <button
                onClick={handleExecuteTraining}
                className="btn-primary"
              >
                第{currentRound}クール練習を実行
              </button>
            </div>
          </>
  );
}
