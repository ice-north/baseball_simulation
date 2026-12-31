// プロに指名された選手（一人用）。指名の後も、その年が終わるまでは今のチームに残り、`player.proPick` の印だけが付く。
// 抜けるのは年度更新の頭（`advanceToNextYear`。いしだ 2026-12-31「12月を終えたら抜ける方がいい」）。
// ⚠ 11月の手続き（契約更改・退団・補強・トライアウト・決算）は来季の顔ぶれを決めるので、名簿を直に読まず
//    `nextSeasonPlayers` を通す。印の付いた選手は、トレード・スカウト・トライアウトの候補にもしない
import { universityPool } from '../state/schoolPools.js';

/** 来季もチームに居る選手（プロに指名された選手を除く）。居なければ名簿の配列をそのまま返す */
export const nextSeasonPlayers = (team) => {
  const all = team?.players || [];
  return all.some((p) => p.proPick) ? all.filter((p) => !p.proPick) : all;
};

/** 指名された選手に印を付ける（`processNPBDraft` の指名の結果） */
export function markProPicks(draftedPlayers) {
  draftedPlayers.filter((d) => d.source !== 'highschool')
    .forEach((d) => { d.player.proPick = { team: d.npbTeam, round: d.draftRound }; });
}

/** 印の付いた選手を、名簿と大学のプールから抜く（何度呼んでもよい） */
export function departProPicks(allTeams) {
  // ローテ・抑え・打順に残った名前は消さない。消すと「抜けた人が居た」と分からず、翌年の開幕に先発の空きが
  // 埋まらない（消して埋めるのは `lineupGenerator.js` の `ensureAllTeamsReady`。卒業した選手と同じ）
  for (const team of Object.values(allTeams || {})) {
    if (team?.players) team.players = nextSeasonPlayers(team);
  }
  for (const year of Object.keys(universityPool)) {
    const rest = (universityPool[year] || []).filter((e) => !e.player.proPick);
    if (rest.length === universityPool[year]?.length) continue;
    if (rest.length) universityPool[year] = rest; else delete universityPool[year];
  }
}
