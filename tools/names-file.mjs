// 球団・リーグ・プロの球団・大会・高校の名前（src/names/nameBook.js）を、名前ファイルに書き出す・名簿へ書き込む。
//   node tools/names-file.mjs export <出力.json> [題]   いまの名簿の名前を名前ファイルにする。プロの旗も、隣の「旗」フォルダに球団の名前で写す
//                                                      （エディットの「ロゴ」→「フォルダを選ぶ」で戻せる）
//   node tools/names-file.mjs check <名前.json>         名前ファイルを確かめ、足りない名前の数を出す
//   node tools/names-file.mjs bake <名前.json>          名簿のソースを、その名前に書き換える（公開のとき。先に export しておく）。プロの旗も外す
// ⚠ 実名のファイルをこの置き場にコミットしない（置き場は誰でも見られる）。
import './sim-harness/lib/bootstrap.mjs';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { nameFileText, readNameFile, shippedNames } = await import('../src/names/nameBook.js');

const FLAGS = fileURLToPath(new URL('../public/flag/', import.meta.url));
const flagKeys = Object.keys(shippedNames()).filter((k) => k.startsWith('pro.'));

const [mode, path, title = '実名'] = process.argv.slice(2);
const shipped = shippedNames();
const die = (message) => { console.error(message); process.exit(1); };
if (!['export', 'check', 'bake'].includes(mode) || !path) die('使い方: node tools/names-file.mjs export|check|bake <ファイル>');

if (mode === 'export') {
  if (existsSync(path)) die(`${path} はもうあります。上書きしません`);
  writeFileSync(path, nameFileText(title));
  console.log(`${Object.keys(shipped).length} 個の名前を ${path} に書いた`);
  if (existsSync(FLAGS)) {
    const to = join(dirname(path), '旗');
    mkdirSync(to, { recursive: true });
    for (const key of flagKeys) copyFileSync(join(FLAGS, `${key.slice(4)}.png`), join(to, `${shipped[key]}.png`));
    console.log(`旗 ${flagKeys.length} 枚を ${to} に写した`);
  }
} else {
  const file = readNameFile(readFileSync(path, 'utf8'));
  if (!file.ok) die(file.error);
  const missing = Object.keys(shipped).filter((key) => !file.names[key]);
  const same = Object.keys(file.names).filter((key) => file.names[key] === shipped[key]);
  console.log(`${file.title}: ${Object.keys(file.names).length} 個。足りない ${missing.length} 個・今と同じ ${same.length} 個`);
  if (missing.length) console.log(`  足りない: ${missing.slice(0, 8).join(' ')}${missing.length > 8 ? ' …' : ''}`);
  if (mode === 'bake') {
    if (missing.length) die('足りない名前があるので書き換えない');
    const src = (p) => fileURLToPath(new URL(`../src/${p}`, import.meta.url));
    const files = ['university/universityTeamsData.js', 'corporate/corporateTeamsData.js', 'corporate/independentLeagueData.js', 'season/regulationSettings.js', 'season/npbTeams.js', 'season/cupNames.js', 'data/highSchoolData.js'];
    const quote = (name) => `'${name.replace(/[\\']/g, '\\$&')}'`;
    // ⚠ その名簿が持つ種類の名前だけで引く（全部で引くと、社会人の地区「東北」が、高校の「東北」と一緒に変わった）
    const kindsOf = { universityTeamsData: ['uni', 'uniLeague'], corporateTeamsData: ['corp'], independentLeagueData: ['team', 'league'], regulationSettings: ['league'] };
    // 名前は引用符ごと丸ごと一致したものだけ替える。注記（// の行）は触らないので、残った実名は最後に目で消す。
    // 略称は都市の名前と同じ字なので、項目の名前（abbreviation・short・scout）で見分ける
    for (const f of files) {
      let abbr = 0;
      const kinds = kindsOf[f.match(/(\w+)\.js$/)[1]] || [];
      const to = new Map(Object.keys(shipped).filter((key) => kinds.includes(key.split('.')[0])).map((key) => [quote(shipped[key]), quote(file.names[key])]));
      const abbrKeys = Object.keys(shipped).filter((k) => k.startsWith('abbr.'));
      const out = readFileSync(src(f), 'utf8').split('\n').map((line) => {
        if (/^\s*\/\//.test(line)) return line;
        const pro = line.match(/flag: '(\w+)', name: /)?.[1];
        if (pro && f.endsWith('npbTeams.js')) return `  { flag: '${pro}', name: ${quote(file.names[`pro.${pro}`])}, short: ${quote(file.names[`proShort.${pro}`])}, scout: ${quote(file.names[`proScout.${pro}`])} },`;
        const cup = line.match(/^ {2}\{ id: '(\w+)', name: /)?.[1];
        if (cup && f.endsWith('cupNames.js')) return `  { id: '${cup}', name: ${quote(file.names[`cup.${cup}`])}, short: ${quote(file.names[`cupShort.${cup}`])} },`;
        const school = line.match(/^ {2}\[(\d+), '/)?.[1];
        if (school && f.endsWith('highSchoolData.js')) return line.replace(/'[^']*'/, () => quote(file.names[`hs.${school}`]));
        let next = line.replace(/\bname: ('(?:[^'\\]|\\.)*')/g, (all, q) => (to.has(q) ? `name: ${to.get(q)}` : all));
        next = next.replace(/\babbreviation: '[^']*'/g, (all) => (f.endsWith('independentLeagueData.js') ? `abbreviation: ${quote(file.names[abbrKeys[abbr++]])}` : all));
        if (/leagueNames: \[/.test(next)) next = next.replace(/'[^']*'/g, (q) => to.get(q) ?? q);
        return next;
      }).join('\n');
      writeFileSync(src(f), out);
    }
    // 大学の略称の表に残った、前の名前の行を外す
    const uni = src('university/universityTeamsData.js');
    writeFileSync(uni, readFileSync(uni, 'utf8').replace(/ {2}\/\/ 実名（公開のときに[^\n]*\n[^\n]*\n/, ''));
    const clubs = src('season/npbTeams.js');
    writeFileSync(clubs, readFileSync(clubs, 'utf8').replace('export const CLUB_FLAGS = true;', 'export const CLUB_FLAGS = false;'));
    rmSync(FLAGS, { recursive: true, force: true });
    console.log('名簿を書き換え、プロの旗を外した。git diff と npm run check で確かめる');
  }
}
