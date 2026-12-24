// 一人用のキャンプの「まとめて決める」。守備位置の組（投手・捕手・内野手・外野手）ごとに当て、ほかの組には触らない。
// 前は方針も「全員を同じ練習に」も全選手を上書きしていて、投手を組んだ後に野手をまとめて変えると投手まで戻っていた。
//
// plan の中身
//   main・sub: 選手ごとの練習 / byPolicy: 方針から引いた練習（個別に替えていない選手を見分ける）
//   policies: 選手ごとの方針 { dir, phase } / groups: 組ごとに最後に当てたもの（画面の印。{ dir, phase } か { menu }、と sub）
import { DIRECTIONS, PHASES, playerWish, resolveTraining } from './trainingPolicy.js';
import { TRAINING_MENUS, SUB_TRAINING_MENUS } from './campTraining.js';

export const WISH_KEY = 'wish';
export const CAMP_GROUP_KEYS = ['pitcher', 'catcher', 'infield', 'outfield'];

/** まとめて当てられる練習（対象を1人ずつ選ぶものと集中コースは、選手ごとの欄で選ぶ） */
export const bulkMainMenus = (group) => (group === 'pitcher'
  ? ['control', 'velocity', 'fielding'] : ['batting', 'baserunning', 'fielding']);
export const bulkSubMenus = (group) => ['physique', 'weight', 'stretch', 'long_throw',
  ...(group === 'pitcher' ? ['breaking', 'spin_analysis'] : ['eye']),
  ...(group === 'catcher' ? ['clead_study'] : [])];

export function initialCampPlan(players) {
  const main = {}; const sub = {};
  players.forEach(p => { main[p.id] = p.position === 'pitcher' ? 'control' : 'batting'; sub[p.id] = 'physique'; });
  return {
    main, sub, byPolicy: { main: {}, sub: {} }, policies: {},
    groups: Object.fromEntries(CAMP_GROUP_KEYS.map(k => [k, { menu: k === 'pitcher' ? 'control' : 'batting', sub: 'physique' }])),
  };
}

/** この選手の方針。方針を当てていなければバランス × 技術 */
export function campPolicyOf(plan, player) {
  const own = plan.policies[player.id];
  if (own?.dir === WISH_KEY) return playerWish(player);
  return { direction: own?.dir || 'balanced', phase: own?.phase || 'skill' };
}

/** 方針を、渡した選手だけに当てる（メインもサブも引き直す）。groupKeys は印を付ける組 */
export function applyCampPolicy(plan, players, groupKeys, dir, phase) {
  const next = {
    main: { ...plan.main }, sub: { ...plan.sub }, policies: { ...plan.policies }, groups: { ...plan.groups },
    byPolicy: { main: { ...plan.byPolicy.main }, sub: { ...plan.byPolicy.sub } },
  };
  players.forEach(p => {
    next.policies[p.id] = { dir, phase };
    const e = campPolicyOf(next, p);
    const r = resolveTraining(p, e.direction, e.phase);
    next.main[p.id] = next.byPolicy.main[p.id] = r.main;
    next.sub[p.id] = next.byPolicy.sub[p.id] = r.sub;
  });
  groupKeys.forEach(k => { next.groups[k] = { dir, phase }; });
  return next;
}

/** 同じ練習（kind は 'main' か 'sub'）を、渡した選手だけに当てる。次のクールで方針に戻らないよう、方針の印は外す */
export function applyCampMenu(plan, players, group, kind, key) {
  const chosen = { ...plan[kind] }; const follow = { ...plan.byPolicy[kind] };
  players.forEach(p => { chosen[p.id] = key; delete follow[p.id]; });
  const mark = plan.groups[group];
  return {
    ...plan, [kind]: chosen, byPolicy: { ...plan.byPolicy, [kind]: follow },
    groups: { ...plan.groups, [group]: kind === 'sub' ? { ...mark, sub: key } : { menu: key, sub: mark.sub } },
  };
}

// ⚠ 方針に任せた選手は、クールの頭で**いまの能力で**練習を引き直す（監査27）。
//    方針の練習は長所・短所で決まるので、伸びて順位が入れ替わると別の練習になる。
//    前のクールの練習のまま残すと、やる気（`policyForMenu`）が「希望と違う練習」と見て
//    何もしていないのに意欲が下がっていた。個別に替えた選手の練習はそのまま残す
export function refreshCampPlan(plan, players) {
  const next = {
    ...plan, main: { ...plan.main }, sub: { ...plan.sub },
    byPolicy: { main: { ...plan.byPolicy.main }, sub: { ...plan.byPolicy.sub } },
  };
  players.forEach(p => {
    const follows = ['main', 'sub'].filter(k => plan.byPolicy[k][p.id] && plan.byPolicy[k][p.id] === plan[k][p.id]);
    if (!follows.length) return;
    const e = campPolicyOf(plan, p);
    const r = resolveTraining(p, e.direction, e.phase);
    follows.forEach(k => { next[k][p.id] = next.byPolicy[k][p.id] = r[k]; });
  });
  return next;
}

/** 組に当てたものと違うメイン練習の人数（選手ごとに替えた人） */
export function changedInGroup(plan, players, group) {
  const { menu } = plan.groups[group];
  return players.filter(p => plan.main[p.id] !== (menu || plan.byPolicy.main[p.id])).length;
}

/** タブに出す短い言葉 */
export function groupPlanLabel(plan, group) {
  const g = plan.groups[group];
  if (g.menu) return TRAINING_MENUS[g.menu].name;
  return g.dir === WISH_KEY ? '本人の希望' : `${DIRECTIONS[g.dir].name}・${PHASES[g.phase].name}`;
}

/** 「いまの設定」の1行 */
export function groupPlanText(plan, group) {
  const g = plan.groups[group];
  const sub = g.sub ? `サブは${SUB_TRAINING_MENUS[g.sub].name}` : '';
  if (g.menu) return [`メインは${TRAINING_MENUS[g.menu].name}`, sub].filter(Boolean).join('、');
  const say = g.dir === WISH_KEY ? '選手がやりたい練習を割り当てる。やる気は最大だが、正解とは限らない'
    : `${DIRECTIONS[g.dir].description}。${PHASES[g.phase].description}`;
  return sub ? `${say}（${sub}）` : say;
}
