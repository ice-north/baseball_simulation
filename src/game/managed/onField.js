// ============================================================
// 采配の試合: いま守っている投手の引き方（1か所に集める）
//
// DH の選手は登録の守備位置のまま `_isDH` の印で持つので、投手登録の二刀流が DH に入ると
// `isStarter && position === 'pitcher'` の人が2人になる。印を外して引かないと、名簿で前に居る DH が
// マウンドに立ち、予告先発が投げない・CPU の継投で打順に穴が開く、が起きていた（総合監査 2026-12-22）。
// ============================================================

/** マウンドの投手か */
export const isOnMound = (p) => !!p?.isStarter && p.position === 'pitcher' && !p._isDH;

/** その球団のマウンドの投手（居なければ null） */
export const moundPitcherOf = (team) => team?.players?.find(isOnMound) || null;

/**
 * 勝敗の帳簿に書く「今の投手」。攻めている間に投手の打順へ代打を出しても、
 * 守りに就くまでは前に投げていた投手のまま（代打の野手に勝ちが付いていた）。
 */
export function decisionPitcherId(log, side, team, isTopInning) {
  const id = moundPitcherOf(team)?.id ?? null;
  const batting = side === (isTopInning ? 'away' : 'home');
  return batting ? (log?.appearances?.[side]?.at(-1)?.id ?? id) : id;
}
