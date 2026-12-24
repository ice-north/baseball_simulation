// 球団・リーグ・プロの球団・大会・高校の名前（src/names/nameBook.js）を、名前ファイルに書き出す・名簿へ書き込む。
//   node tools/names-file.mjs export <出力.json> [題]   いまの名簿の名前を名前ファイルにする
//   node tools/names-file.mjs check <名前.json>         名前ファイルを確かめ、足りない名前の数を出す
//   node tools/names-file.mjs bake <名前.json>          名簿のソースを、その名前に書き換える（公開のとき。先に export しておく）
// ⚠ 実名のファイルをこの置き場にコミットしない（置き場は誰でも見られる）。
import './sim-harness/lib/bootstrap.mjs';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const { nameFileText, readNameFile, shippedNames } = await import('../src/names/nameBook.js');

const [mode, path, title = '実名'] = process.argv.slice(2);
const shipped = shippedNames();
const die = (message) => { console.error(message); process.exit(1); };
if (!['export', 'check', 'bake'].includes(mode) || !path) die('使い方: node tools/names-file.mjs export|check|bake <ファイル>');

if (mode === 'export') {
  if (existsSync(path)) die(`${path} はもうあります。上書きしません`);
  writeFileSync(path, nameFileText(title));
  console.log(`${Object.keys(shipped).length} 個の名前を ${path} に書いた`);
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
    const to = new Map(Object.keys(shipped).map((key) => [quote(shipped[key]), quote(file.names[key])]));
    // 名前は引用符ごと丸ごと一致したものだけ替える。注記（// の行）は触らないので、残った実名は最後に目で消す。
    // 略称は都市の名前と同じ字なので、項目の名前（abbreviation・short・scout）で見分ける
    for (const f of files) {
      let abbr = 0;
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
    console.log('名簿を書き換えた。git diff と npm run check で確かめる');
  }
}
