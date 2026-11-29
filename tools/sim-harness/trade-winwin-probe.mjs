// 両方の球団の戦力が上がる1対1の交換を、CPU球団がどれだけ受けるか（要望 #12）。
//
// 初期の世界で、人の球団とCPU球団11の間の1対1の交換を総当たりし、サーバーの返事
// （`cpuDecisionFor` をそのまま呼ぶ。値段の式を写さない）を数える。
// ⚠ 「両方の戦力が上がる」は `squadStrength` が両球団とも1点以上上がる交換。
// ⚠ 受ける線（`CPU_ACCEPT_MARGIN`）と戦力の開きの線（`STRENGTH_GAP_LIMIT`）は変えずに、
//    穴の上乗せを交換の後の名簿で測る（`needFactors` の `incoming`）ことで通りやすくした。
//    `online-trade-check` がこの関数で 70% 以上を確かめる。単独で回すと内訳を出す。
import { pathToFileURL } from 'node:url';
import {
  createLeague,
  defaultPhasePlan,
  loadLeagueWorld,
  submitPhase,
  cpuDecisionFor,
} from '../../server/leagueEngine.mjs';
import { tradeJudgeForLeague } from '../../server/tradeJudge.mjs';
import { squadStrength } from '../../src/online/tradeSearch.js';
import { rosterShortfall, rostersAfterTrade } from '../../src/online/trades.js';
import { TEAMS_DATA } from '../../src/teams-data.js';

const NOW = '2026-10-26T15:00:00.000Z';

export function winWinTrades() {
  const l = createLeague({ members: [{ userId: 'a' }], now: NOW });
  for (const m of l.members)
    submitPhase(l, m.userId, { phaseId: l.phase.id, plan: defaultPhasePlan(l, m.teamName), ready: true }, NOW);
  loadLeagueWorld(l);
  const mine = l.members[0].teamName;
  const names = [...new Set(l.season.settings.teamNames)].filter((n) => n !== mine);
  const judge = tradeJudgeForLeague(l);
  const me = TEAMS_DATA[mine];
  const mineBase = squadStrength(me.players);
  const out = { added: 0, addedBroken: [], all: 0, accepted: 0, winwin: 0, winwinAccepted: 0, cpuLoses: 0, cpuLosesAccepted: 0, actions: {} };
  for (const to of names) {
    const theirs = TEAMS_DATA[to].players;
    const theirBase = squadStrength(theirs);
    for (const give of me.players) {
      for (const get of theirs) {
        // 名簿が成り立たない交換（捕手が居なくなる等）は数えない（サーバーも受け付けない）
        const after = rostersAfterTrade(me.players, theirs, [give.id], [get.id]);
        if (rosterShortfall(after.from).length || rosterShortfall(after.to).length) continue;
        const mineAfter = squadStrength([...me.players.filter((p) => p.id !== give.id), get]);
        const theirAfter = squadStrength([...theirs.filter((p) => p.id !== get.id), give]);
        const d = cpuDecisionFor(l, me, to, [give.id], [get.id], judge);
        const ok = d.action === 'accept';
        const key = d.action === 'reject' ? `reject${d.reason ? `:${d.reason}` : ''}` : d.action;
        out.all++;
        if (ok) out.accepted++;
        if (mineAfter - mineBase >= 1 && theirAfter - theirBase >= 1) {
          out.winwin++;
          if (ok) out.winwinAccepted++;
          out.actions[key] = (out.actions[key] || 0) + 1;
          // 案B: 人の提案への返事なら、あと少しの交換は「控えを1人足してもらう」逆提案になる。
          // ⚠ 足した形で出し直せば、同じ判断で受けること（受けない逆提案を返さない）
          if (!ok) {
            const c = cpuDecisionFor(l, me, to, [give.id], [get.id], judge, { addCounter: true });
            if (c.action === 'counter' && c.offer) {
              out.added++;
              const again = cpuDecisionFor(l, me, to, c.offer, c.want, judge);
              if (again.action !== 'accept' || c.want[0] !== get.id) out.addedBroken.push({ give: give.id, get: get.id, c, again: again.action });
            }
          }
        }
        if (theirAfter < theirBase) {
          out.cpuLoses++;
          if (ok) out.cpuLosesAccepted++;
        }
      }
    }
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = winWinTrades();
  const pct = (a, b) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;
  console.log(`両方の戦力が上がる: ${r.winwin}件・受ける ${pct(r.winwinAccepted, r.winwin)}`, r.actions);
  console.log(`うち受けなかった交換で、控えを1人足してもらう逆提案: ${r.added}件（足した形で受けない: ${r.addedBroken.length}件）`);
  console.log(`すべての交換: ${r.all}件・受ける ${pct(r.accepted, r.all)}`);
  console.log(`CPUの戦力が下がる: ${r.cpuLoses}件・受ける ${pct(r.cpuLosesAccepted, r.cpuLoses)}`);
}
