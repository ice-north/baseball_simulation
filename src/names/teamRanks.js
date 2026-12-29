// チームの強さのランクの帳面。エディットの「チーム名」で替えたものを端末に覚え、次に始めるゲームから使う（名前の `nameBook.js` と同じ流れ）。
// 保存には始めたときのランク（替えた分だけ `ranks`）を入れておき、ロードでそのランクに戻す。遊んでいる間の上がり下がりは保存の `_uniTeamRepData` など。
// 社会人だけは、都市・地区・種別と同じ番号ごとの上書き（`setTeamOverride`）に書く。鍵は `nameBook.js` と同じ。
import { UNIVERSITY_TEAMS, setUniversityStart } from '../university/universityTeamsData.js';
import { CORPORATE_TEAMS, getAllMasterTeamsEffective, setTeamOverride } from '../corporate/corporateTeamsData.js';
import { INDEPENDENT_LEAGUES } from '../corporate/independentLeagueData.js';
import { HIGH_SCHOOLS, groupHighSchools } from '../data/highSchoolData.js';

const CHOSEN_KEY = 'baseballSim_ranks';
const LEAST = { uni: 2, hs: 1 }; // 各ランクに残す数。進学先・出身校をランクで引くので、1つも無いランクを作らない（大学は自分の大学を除いて1校）
const LABEL = { uni: '大学', hs: '高校' };
// 大学の強化予算は、替えたランクのまん中の値にする（札に出すだけの数字）
const UNI_BUDGET = { S: 85, A: 70, B: 55, C: 45, D: 35 };

const kindOf = (key) => key.slice(0, key.indexOf('.'));
export const rankChoices = (key) => (kindOf(key) === 'hs' ? ['S', 'A', 'B', 'C', 'D', 'E', 'F'] : ['S', 'A', 'B', 'C', 'D']);

// 鍵 → 書き方（社会人は別の記録なので入れない）
const setters = new Map();
const SHIPPED = {};
for (const t of UNIVERSITY_TEAMS) {
  const { rank, budget } = t;
  SHIPPED[`uni.${t.id}`] = rank;
  setters.set(`uni.${t.id}`, (r) => setUniversityStart(t, r, r === rank ? budget : UNI_BUDGET[r]));
}
for (const league of Object.values(INDEPENDENT_LEAGUES)) for (const t of league.teams) {
  SHIPPED[`team.${t.id}`] = t.rank;
  setters.set(`team.${t.id}`, (r) => { t.rank = r; });
}
for (const row of HIGH_SCHOOLS) {
  SHIPPED[`hs.${row[0]}`] = row[2];
  setters.set(`hs.${row[0]}`, (r) => { row[2] = r; });
}
for (const t of CORPORATE_TEAMS) SHIPPED[`corp.${t.id}`] = t.rank;
export const shippedRanks = () => SHIPPED;

let inUse = {};
/** いまのゲームを始めたときに替えてあったランク（鍵 → ランク。替えていないものは入れない） */
export const currentRanks = () => ({ ...inUse });

/** 使えるものだけ残す。配布のままのランクと、知らない鍵は落とす */
const clean = (ranks) => Object.fromEntries(Object.entries(ranks && typeof ranks === 'object' ? ranks : {})
  .filter(([key, rank]) => setters.has(key) && rankChoices(key).includes(rank) && rank !== SHIPPED[key]));

/** 1つも無くなるランクがあれば、その文。無ければ空 */
function lack(ranks) {
  for (const kind of Object.keys(LEAST)) {
    const count = {};
    for (const key of setters.keys()) if (kindOf(key) === kind) { const r = ranks[key] ?? SHIPPED[key]; count[r] = (count[r] || 0) + 1; }
    const short = rankChoices(`${kind}.`).find((r) => (count[r] || 0) < LEAST[kind]);
    if (short) return `ランク${short}の${LABEL[kind]}は、${LEAST[kind]}校より少なくできません`;
  }
  return '';
}

/** ランクを入れ替える。`ranks` に無いものは配布のランクに戻る */
export function applyRanks(ranks) {
  inUse = clean(ranks);
  for (const [key, set] of setters) set(inUse[key] ?? SHIPPED[key]);
  groupHighSchools();
}

/** この端末で選んでいるランク（社会人を除く）。壊れているときは替えていないことにする */
function chosen() {
  try {
    const ranks = clean(JSON.parse(localStorage.getItem(CHOSEN_KEY) || '{}'));
    return lack(ranks) ? {} : ranks;
  } catch { return {}; }
}
/** 新しく始める前・エディットを開く前に呼ぶ */
export const applyChosenRanks = () => applyRanks(chosen());

const corpRanks = () => Object.fromEntries(getAllMasterTeamsEffective().filter((t) => !t.isCustom).map((t) => [`corp.${t.id}`, t.rank]));
/** エディットに出すランクの全部（鍵 → ランク） */
export const ranksInUse = () => ({ ...SHIPPED, ...chosen(), ...corpRanks() });
/** 替えたものだけ（鍵 → ランク） */
export const changedRanks = () => Object.fromEntries(Object.entries(ranksInUse()).filter(([key, rank]) => rank !== SHIPPED[key]));

/** 替えたランクの全部を渡して覚える（無いものは配布のランクに戻る）。だめなら何も変えずに `{ ok: false, error }` */
export function chooseRanks(ranks) {
  const next = clean(ranks), error = lack(next);
  if (error) return { ok: false, error };
  if (Object.keys(next).length) localStorage.setItem(CHOSEN_KEY, JSON.stringify(next));
  else localStorage.removeItem(CHOSEN_KEY);
  const before = corpRanks();
  for (const t of CORPORATE_TEAMS) {
    const key = `corp.${t.id}`, rank = rankChoices(key).includes(ranks[key]) ? ranks[key] : t.rank;
    if (before[key] && before[key] !== rank) setTeamOverride(t.id, 'rank', rank);
  }
  applyRanks(next);
  return { ok: true };
}
export const chooseRank = (key, rank) => chooseRanks({ ...changedRanks(), [key]: rank });
