// 順位表の上の一言。表を読まなくても、今どこにいて、すぐ上と何差かが分かるように出す。
import { getTeamAbbreviation } from '../../teams-data.js';
import { compareStandings } from '../../season/seasonManager.js';
import { gamesBetween, outcomesOf } from '../../season/dayStory.js';
import '../motion/motion.css';
import '../motion/matchReel.css';

const MARK = { win: '勝', loss: '敗', draw: '分' };

export function StandingHeadline({ seasonData, rows, userTeamName }) {
  const table = [...rows].sort(compareStandings);
  const at = table.findIndex((r) => r.team === userTeamName);
  const own = table[at];
  if (!own || (own.wins || 0) + (own.losses || 0) + (own.draws || 0) === 0) return null;
  const rival = table[at === 0 ? 1 : at - 1];
  const gap = rival ? Math.abs(gamesBetween(own, rival)) : null;
  const text = !rival ? null
    : `${at + (at === 0 ? 2 : 0)}位 ${getTeamAbbreviation(rival.team)}${gap === 0 ? 'と並ぶ' : at === 0 ? `に${gap}ゲーム差` : `まで${gap}ゲーム差`}`;
  // 大学は春季・秋季で順位表が分かれる（秋季が始まると `springStandings` ができる）
  const fall = !!(seasonData.settings?.universityMode && seasonData.springStandings);
  const all = outcomesOf(seasonData.schedule, userTeamName, { fall });
  const last = all.slice(-5);
  return (
    <section className="standing-headline bg-surface-2" data-testid="standing-headline">
      <strong key={at}>{at + 1}<small>位</small></strong>
      <div>
        <p>{text}</p>
        <ul aria-label="最近の結果">
          {last.map((o, i) => <li key={all.length - last.length + i} className={`is-${o}`}>{MARK[o]}</li>)}
        </ul>
      </div>
    </section>
  );
}
