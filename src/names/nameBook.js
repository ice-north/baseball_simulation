// 球団・リーグ・プロの球団・大会・高校の名前の帳面。名簿（`universityTeamsData.js` など）の `name` を、鍵（変わらない番号）で入れ替える。
//   配布の名前 … 名簿に書いてある名前。公開するときは名簿ごとオリジナル名に書き換える（docs/names.md）
//   選んだ名前 … 名前ファイルから読んだもの。この端末に覚え、次に始めるゲームから使う
//   保存の名前 … 保存は球団を名前で引くので、始めたときの名前を保存に入れておき、ロードでその名前に戻す
// ⚠ 名簿の `name` を控えて使い回さない（入れ替わる）。鍵は番号なので、名簿の `id` を変えない。
import { UNIVERSITY_REGIONS, UNIVERSITY_TEAMS } from '../university/universityTeamsData.js';
import { CORPORATE_TEAMS } from '../corporate/corporateTeamsData.js';
import { INDEPENDENT_LEAGUES } from '../corporate/independentLeagueData.js';
import { REGULATION_PRESETS } from '../season/regulationSettings.js';
import { CLUB_FLAGS, NPB_CLUBS } from '../season/npbTeams.js';
import { CUPS } from '../season/cupNames.js';
import { HIGH_SCHOOLS } from '../data/highSchoolData.js';

export const NAME_FILE_FORMAT = 'baseball-sim-names';
export const NAME_MAX = 30;
const CHOSEN_KEY = 'baseballSim_names';

// 鍵 → 名前を書く場所（同じ名前を2か所に持つものは両方）
const slots = new Map();
const add = (key, target, field = 'name') => { if (target?.[field]) slots.set(key, [...(slots.get(key) || []), [target, field]]); };
for (const t of UNIVERSITY_TEAMS) add(`uni.${t.id}`, t);
for (const t of CORPORATE_TEAMS) add(`corp.${t.id}`, t);
for (const [id, league] of Object.entries(INDEPENDENT_LEAGUES)) {
  add(`league.${id}`, league);
  add(`league.${id}`, REGULATION_PRESETS[id]);
  for (const list of [league.leagueNames, REGULATION_PRESETS[id]?.regulations?.leagueNames]) (list || []).forEach((_, i) => add(`league.${id}.${i}`, list, i));
  for (const t of league.teams) { add(`team.${t.id}`, t); add(`abbr.${t.id}`, t, 'abbreviation'); }
}
for (const r of UNIVERSITY_REGIONS) add(`uniLeague.${r.id}`, r);
for (const c of NPB_CLUBS) { add(`pro.${c.flag}`, c); add(`proShort.${c.flag}`, c, 'short'); add(`proScout.${c.flag}`, c, 'scout'); }
for (const c of CUPS) { add(`cup.${c.id}`, c); add(`cupShort.${c.id}`, c, 'short'); }
for (const row of HIGH_SCHOOLS) add(`hs.${row[0]}`, row, 1);

const read = (key) => { const [target, field] = slots.get(key)[0]; return target[field]; };
const TEAM_KEY = /^(uni|corp|team)\./;
export const isTeamKey = (key) => TEAM_KEY.test(key);

/** いまの名前の全部（鍵 → 名前） */
export const currentNames = () => Object.fromEntries([...slots.keys()].map((key) => [key, read(key)]));
const SHIPPED = Object.freeze(currentNames());
export const shippedNames = () => SHIPPED;

/** プロの球団に、配ってある旗（`public/flag`）を出すか。名前を替えた球団には出さず、自動のロゴにする（`teamLogos.js`） */
export const clubHasFlag = (flag) => CLUB_FLAGS && read(`pro.${flag}`) === SHIPPED[`pro.${flag}`];

let keyByName = null;
/** 球団の名前 → 鍵。名簿に無い名前（自分で付けた名前など）は null */
export function teamKeyOf(name) {
  if (!keyByName) keyByName = new Map([...slots.keys()].filter(isTeamKey).map((key) => [read(key), key]));
  return keyByName.get(name) ?? null;
}

/** 名前を入れ替える。`names` に無い鍵は配布の名前に戻る */
export function applyNames(names) {
  for (const [key, targets] of slots) {
    const value = names && Object.hasOwn(names, key) ? names[key] : SHIPPED[key];
    for (const [target, field] of targets) target[field] = value;
  }
  keyByName = null;
}

/** 名前ファイルの中身（文字列）を確かめる。`{ ok, title, names }` か `{ ok: false, error }` */
export function readNameFile(text) {
  let data;
  try { data = JSON.parse(text); } catch { return { ok: false, error: '名前ファイルとして読めませんでした' }; }
  if (data?.format !== NAME_FILE_FORMAT || !data.names || typeof data.names !== 'object') return { ok: false, error: '名前ファイルではありません' };
  const names = {};
  for (const [key, raw] of Object.entries(data.names)) {
    if (!slots.has(key)) continue; // 知らない鍵（ほかの版の球団など）は読み飛ばす
    // 前後の空白は削らない（名簿に空白の付いた名前があり、削ると前の保存の球団を引けない）。画面で打つときに削る
    const value = typeof raw === 'string' ? raw : '';
    if (!value.trim() || [...value].length > NAME_MAX) return { ok: false, error: `「${String(raw).slice(0, NAME_MAX)}」は使えません（1〜${NAME_MAX}文字）` };
    names[key] = value;
  }
  if (Object.keys(names).length === 0) return { ok: false, error: '使える名前が入っていません' };
  // 球団は名前で引くので、同じ名前が2つあると始められない。足りない分は配布の名前で見る
  // 高校も、同じ名前だと別の学校の出身者が「同窓」になる（球団と同じ字なのはよい）
  const seen = new Set();
  for (const key of slots.keys()) {
    const school = key.startsWith('hs.');
    if (!isTeamKey(key) && !key.startsWith('pro.') && !school) continue;
    const name = names[key] ?? SHIPPED[key];
    const mark = school ? `hs ${name}` : name;
    if (seen.has(mark)) return { ok: false, error: `「${name}」が2つあります` };
    seen.add(mark);
  }
  return { ok: true, title: String(data.title || '名前ファイル').slice(0, NAME_MAX), names };
}

export const nameFileText = (title, names = currentNames()) => `${JSON.stringify({ format: NAME_FILE_FORMAT, version: 1, title, names }, null, 1)}\n`;

/** この端末で選んでいる名前。無い・壊れているときは null（配布の名前） */
export function chosenNames() {
  try {
    const text = localStorage.getItem(CHOSEN_KEY);
    const file = text ? readNameFile(text) : null;
    return file?.ok ? file : null;
  } catch { return null; }
}
/** 名前ファイルを選ぶ（null で配布の名前に戻す）。次に始めるゲームから使う */
export function chooseNames(text) {
  if (text === null) { localStorage.removeItem(CHOSEN_KEY); applyNames(null); return { ok: true }; }
  const file = readNameFile(text);
  if (file.ok) { localStorage.setItem(CHOSEN_KEY, nameFileText(file.title, file.names)); applyNames(file.names); }
  return file;
}
/** 新しく始める前に呼ぶ（別の名前の保存を開いた後でも、選んだ名前で始まるように） */
export const applyChosenNames = () => applyNames(chosenNames()?.names ?? null);
