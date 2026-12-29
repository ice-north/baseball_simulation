// チーム名のエディット画面（components/names/TeamNamesScreen.jsx）の中身: 並び・いまの名前・変えたときの確かめ。
// 名前を覚えるのは `nameBook.js` の1か所。前の「社会人チーム設定」で付けた名前（番号ごとの上書き）は、ここで変えたときに帳面へ移す
// （両方に残すと、実名に戻しても上書きの名前が勝って出る）。
import { UNIVERSITY_REGIONS, UNIVERSITY_TEAMS } from '../university/universityTeamsData.js';
import { CORPORATE_TEAMS, REGIONS, clearTeamNameOverrides, getAllMasterTeamsEffective, setTeamOverride } from '../corporate/corporateTeamsData.js';
import { INDEPENDENT_LEAGUES } from '../corporate/independentLeagueData.js';
import { NPB_CLUBS } from '../season/npbTeams.js';
import { chooseNames, currentNames, nameFileText, readNameFile, shippedNames } from './nameBook.js';
import { shippedRanks } from './teamRanks.js';
import { CUPS } from '../season/cupNames.js';
import { HIGH_SCHOOLS } from '../data/highSchoolData.js';
import { PREF_BLOCK } from '../data/regions.js';

/** 球界 → 地区・リーグ（1画面ぶん）→ 行。`sub` はその行と一緒に替わる短い名前、`rank` は強さのランクがある行か（いまのランクは `teamRanks.js`） */
export function nameSections() {
  const shipped = shippedNames();
  const row = (key, label = '', sub = []) => ({ key, label, sub, rank: key in shippedRanks() });
  return [
    { id: 'university', label: '大学', parts: UNIVERSITY_REGIONS.map((r) => ({
      id: r.id, title: `uniLeague.${r.id}`,
      rows: [row(`uniLeague.${r.id}`, 'リーグ'), ...UNIVERSITY_TEAMS.filter((t) => t.region === r.id).map((t) => row(`uni.${t.id}`))],
    })) },
    { id: 'corporate', label: '社会人', parts: REGIONS.map((r) => ({
      id: r.id, name: r.name, rows: CORPORATE_TEAMS.filter((t) => t.region === r.id).map((t) => row(`corp.${t.id}`)),
    })) },
    { id: 'independent', label: '独立リーグ', parts: Object.entries(INDEPENDENT_LEAGUES).map(([id, league]) => ({
      id, title: `league.${id}`,
      rows: [row(`league.${id}`, 'リーグ'),
        ...(league.leagueNames || []).map((_, i) => `league.${id}.${i}`).filter((k) => shipped[k]).map((k) => row(k, '地区')),
        ...league.teams.map((t) => row(`team.${t.id}`, '', [{ key: `abbr.${t.id}`, label: '略称' }]))],
    })) },
    { id: 'pro', label: 'プロ野球', parts: [{ id: 'npb', name: '12球団',
      rows: NPB_CLUBS.map((c) => row(`pro.${c.flag}`, '', [{ key: `proShort.${c.flag}`, label: '札' }, { key: `proScout.${c.flag}`, label: '短い名前' }])) }] },
    { id: 'cup', label: '大会', parts: [{ id: 'cup', name: '全国大会',
      rows: CUPS.map((c) => row(`cup.${c.id}`, '', [{ key: `cupShort.${c.id}`, label: '短い名前' }])) }] },
    { id: 'high', label: '高校', parts: Object.keys(PREF_BLOCK).map((pref) => ({
      id: pref, name: pref, rows: HIGH_SCHOOLS.filter((s) => s[3] === pref).map((s) => row(`hs.${s[0]}`)),
    })) },
  ];
}
export const keysOfRow = (row) => [row.key, ...row.sub.map((s) => s.key)];

/** いま使っている名前の全部（番号ごとの上書きに残っている名前も入れる） */
export function namesInUse() {
  const names = currentNames();
  for (const t of getAllMasterTeamsEffective()) if (!t.isCustom && t.name !== t.originalName) names[`corp.${t.id}`] = t.name;
  return names;
}

/** 'real'（配布の名前）・'made'（オリジナル名）・'own'（自分で付けた名前）・'same'（配布の名前とオリジナル名が同じ字。略称に多い） */
export const kindOf = (key, name, original) => {
  const real = shippedNames()[key];
  if (name === real) return real === original[key] ? 'same' : 'real';
  return name === original[key] ? 'made' : 'own';
};
export const countKinds = (keys, names, original) => {
  const n = { real: 0, made: 0, own: 0, same: 0 };
  for (const key of keys) n[kindOf(key, names[key], original)] += 1;
  return n;
};

/** 名前を変えて覚える。使えない名前なら何も変えずに `{ ok: false, error }` */
export function saveNames(names, title = '自分の名前') {
  const text = nameFileText(title, names);
  const file = readNameFile(text);
  if (!file.ok) return file;
  const taken = new Set(Object.values({ ...shippedNames(), ...file.names }));
  const clash = getAllMasterTeamsEffective().find((t) => t.isCustom && taken.has(t.name));
  if (clash) return { ok: false, error: `「${clash.name}」は、「社会人」に足したチームが使っています` };
  const shipped = shippedNames();
  const result = chooseNames(Object.keys(shipped).every((key) => (file.names[key] ?? shipped[key]) === shipped[key]) ? null : text);
  if (result.ok) clearTeamNameOverrides();
  return result;
}

/** 足すチームに使えない名前か（どこかの名前か、足したチームの名前）。`saveNames` が見る範囲と同じ。違うと、足した後にほかの名前を変えられなくなる */
export const isNameTaken = (name) => [shippedNames(), namesInUse()].some((names) => Object.values(names).includes(name))
  || getAllMasterTeamsEffective().some((t) => t.name === name);

/** 社会人チームの名前・都市・地区・種別・強さを変える。名前が使えなければ何も変えずに `{ ok: false, error }` */
export function saveCorporateTeam(id, { name, ...rest }) {
  const names = namesInUse(), key = `corp.${id}`;
  const result = names[key] === name ? { ok: true } : saveNames({ ...names, [key]: name });
  if (result.ok) for (const field of ['city', 'region', 'type', 'rank']) if (rest[field] !== undefined) setTeamOverride(id, field, rest[field]);
  return result;
}
/** 名前か都市に `word` を含む社会人チーム */
export const corporateTeamsWith = (word) => getAllMasterTeamsEffective()
  .filter((t) => [t.name, t.city, shippedNames()[`corp.${t.id}`]].some((s) => s?.includes(word)));
