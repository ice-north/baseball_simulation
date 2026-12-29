// 名前の入れ替え（src/names/nameBook.js）: 鍵がそろう・入れ替えて戻せる・色が変わらない・保存が自分の名前を持つ
import './lib/bootstrap.mjs';
import assert from 'node:assert/strict';

const stored = new Map();
globalThis.localStorage = { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => { stored.set(k, String(v)); }, removeItem: (k) => { stored.delete(k); } };
const book = await import('../../src/names/nameBook.js');
const { UNIVERSITY_TEAMS, UNIVERSITY_REGIONS } = await import('../../src/university/universityTeamsData.js');
const { CORPORATE_TEAMS } = await import('../../src/corporate/corporateTeamsData.js');
const { INDEPENDENT_LEAGUES } = await import('../../src/corporate/independentLeagueData.js');
const { REGULATION_PRESETS } = await import('../../src/season/regulationSettings.js');
const { npbRow } = await import('../../src/season/npbTeams.js');
const { teamTone } = await import('../../src/season/teamTone.js');
const { toneIndexOf } = await import('../../src/season/teamToneTable.js');

// ① 名簿の全部に鍵がある。球団の名前は重ならず、色の表に全部載っている
const real = book.shippedNames();
const keys = Object.keys(real);
const teams = keys.filter(book.isTeamKey);
const indie = Object.values(INDEPENDENT_LEAGUES).flatMap((l) => l.teams);
assert.equal(teams.length, UNIVERSITY_TEAMS.length + CORPORATE_TEAMS.length + indie.length);
assert.equal(new Set(teams.map((k) => real[k])).size, teams.length, '球団の名前が重なっている');
assert.equal(keys.filter((k) => k.startsWith('uniLeague.')).length, UNIVERSITY_REGIONS.length);
assert.deepEqual(teams.filter((k) => toneIndexOf(k) < 0), [], '色の表（teamToneTable.js）に無い球団');

// ② 全部を別の名前にして、名簿・リーグ・規定・プロの球団がそろって変わる。色は変わらない
const tones = teams.map((k) => teamTone(real[k]).key);
const made = Object.fromEntries(keys.map((k) => [k, `名${k}`.slice(0, book.NAME_MAX)]));
const row = npbRow({ flag: 'giants', color: '#000' });
book.applyNames(made);
assert.equal(UNIVERSITY_TEAMS[0].name, made[`uni.${UNIVERSITY_TEAMS[0].id}`]);
assert.equal(CORPORATE_TEAMS[0].name, made[`corp.${CORPORATE_TEAMS[0].id}`]);
assert.equal(INDEPENDENT_LEAGUES.bc.name, made['league.bc']);
assert.equal(REGULATION_PRESETS.bc.name, made['league.bc'], '規定の表のリーグ名が古いまま');
assert.deepEqual(REGULATION_PRESETS.bc.regulations.leagueNames, INDEPENDENT_LEAGUES.bc.leagueNames);
assert.equal(row.name, made['pro.giants']);
assert.equal(row.abbr, made['proScout.giants']);
assert.deepEqual(teams.map((k) => teamTone(made[k]).key), tones, '名前を変えたら球団の色が変わった');
assert.equal(book.teamKeyOf(real[teams[0]]), null, '前の名前で引けている');
book.applyNames(null);
assert.deepEqual(book.currentNames(), real, '配布の名前に戻らない');

// ②の1の2 オリジナル名の案は、同じ種類の中で重ならず、名簿の実名とも同じにならない（土地の名前だけの短い呼び名は除く）
{
  const { readFileSync } = await import('node:fs');
  const plan = JSON.parse(readFileSync(new URL('../../src/names/original-names.json', import.meta.url), 'utf8')).names;
  const kinds = ['uni', 'corp', 'team', 'hs', 'pro'];
  const own = keys.filter((k) => kinds.includes(k.split('.')[0]));
  const realNames = new Set(own.map((k) => real[k]));
  // 名簿をオリジナル名に書き換えた後（`names-file.mjs bake`）は、名簿と案が同じになるので比べない
  const baked = own.every((k) => real[k] === plan[k]);
  if (!baked) assert.deepEqual(own.filter((k) => realNames.has(plan[k])).map((k) => `${k} ${plan[k]}`), [], 'オリジナル名の案が、実在の名前と同じ');
  for (const kind of kinds) {
    const list = own.filter((k) => k.startsWith(`${kind}.`)).map((k) => plan[k]);
    assert.deepEqual(list.filter((name, i) => list.indexOf(name) !== i), [], `オリジナル名の案が重なっている（${kind}）`);
  }
}

// ②の2 大会の名前: 使う側が控えていない・画面や計算に実名が直に残っていない
{
  const { readFileSync, readdirSync } = await import('node:fs');
  const { CUPS, cupName, cupShort } = await import('../../src/season/cupNames.js');
  book.applyNames({ 'cup.toshi': '甲大会', 'cupShort.toshi': '甲' });
  assert.deepEqual([cupName('toshi'), cupShort('toshi')], ['甲大会', '甲']);
  book.applyNames(null);
  const words = /都市対抗|日本選手権|クラブ選手権|大学選手権|神宮大会|神宮野球|グランドチャンピオンシップ|甲子園|高校野球選手権|高等学校野球選手権/;
  const left = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const url = new URL(e.name + (e.isDirectory() ? '/' : ''), dir);
      if (e.isDirectory()) { if (e.name !== 'online') walk(url); continue; } // オンラインは名前の入れ替えの外
      if (!/\.jsx?$/.test(e.name) || e.name === 'cupNames.js') continue;
      const code = readFileSync(url, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, '')).split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, ''));
      code.forEach((l, i) => { if (words.test(l)) left.push(`${e.name}:${i + 1} ${l.trim().slice(0, 80)}`); });
    }
  };
  walk(new URL('../../src/', import.meta.url));
  assert.deepEqual(left, [], '大会の名前が直に書いてある（season/cupNames.js の cupName・cupShort を使う）');
  assert.equal(new Set(CUPS.map((c) => c.id)).size, CUPS.length);
}

// ②の2の2 「NPB」「甲子園」を画面の字に直に書かない（オンライン・サーバーも）。「プロ」「高校野球」と書く（2026-12-26 いしだ）
{
  const { readFileSync, readdirSync } = await import('node:fs');
  const left = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const url = new URL(e.name + (e.isDirectory() ? '/' : ''), dir);
      if (e.isDirectory()) { walk(url); continue; }
      if (!/\.(jsx?|mjs)$/.test(e.name) || e.name === 'cupNames.js') continue;
      const code = readFileSync(url, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, '')).split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, ''));
      code.forEach((l, i) => { if (/(?<![A-Za-z_])NPB(?![A-Za-z_])|甲子園/.test(l)) left.push(`${e.name}:${i + 1} ${l.trim().slice(0, 80)}`); });
    }
  };
  for (const d of ['src/', 'server/', 'api/']) walk(new URL(`../../${d}`, import.meta.url));
  assert.deepEqual(left, [], '画面の字に「NPB」「甲子園」が直に書いてある');
}

// ②の3 高校の名前: 番号と校名が重ならない・県と格がそろう・替えた名前で選手が作られる・オリジナル名は1つも実名と重ならない
{
  const { readFileSync } = await import('node:fs');
  const { HIGH_SCHOOLS, assignHighSchool } = await import('../../src/data/highSchoolData.js');
  const { PREF_BLOCK } = await import('../../src/data/regions.js');
  assert.equal(new Set(HIGH_SCHOOLS.map((s) => s[0])).size, HIGH_SCHOOLS.length, '高校の番号が重なっている');
  assert.deepEqual(HIGH_SCHOOLS.filter((s) => !PREF_BLOCK[s[3]] || !'SABCDEF'.includes(s[2])), []);
  const names = new Set(HIGH_SCHOOLS.map((s) => s[1]));
  assert.equal(names.size, HIGH_SCHOOLS.length, '高校の名前が重なっている');
  const made = JSON.parse(readFileSync(new URL('../../src/names/original-names.json', import.meta.url), 'utf8')).names;
  const plan = HIGH_SCHOOLS.map((s) => made[`hs.${s[0]}`]);
  assert.equal(new Set(plan).size, plan.length, 'オリジナルの高校名が重なっている');
  // 公開で名簿をオリジナル名に書き換えた後は、2つは同じになる
  if (plan.some((n, i) => n !== HIGH_SCHOOLS[i][1])) assert.deepEqual(plan.filter((n) => names.has(n)), [], '実名と同じオリジナルの高校名');
  book.applyNames(made);
  const all = new Set(plan);
  for (let i = 0; i < 300; i += 1) assert.ok(all.has(assignHighSchool('SABCDE'[i % 6]).name), '替える前の高校名で選手が作られた');
  book.applyNames(null);
  assert.equal(book.readNameFile(JSON.stringify({ format: book.NAME_FILE_FORMAT, names: { 'hs.1': HIGH_SCHOOLS[1][1] } })).ok, false, '2つの高校に同じ名前を付けられる');
}

// ③ 名前ファイル: 書いて読める。壊れたもの・重なる名前・長すぎる名前は使わない
const text = book.nameFileText('実名');
assert.deepEqual(book.readNameFile(text).names, real);
const file = (names) => JSON.stringify({ format: book.NAME_FILE_FORMAT, title: 't', names });
for (const bad of ['', '{}', 'null', file({}), file({ 'uni.1': '' }), file({ 'uni.1': 5 }), file({ 'uni.1': 'あ'.repeat(book.NAME_MAX + 1) }), file({ 'uni.1': real['uni.2'] })]) assert.equal(book.readNameFile(bad).ok, false, bad);
assert.deepEqual(book.readNameFile(file({ 'uni.1': '甲大学', 'uni.99999': '無い' })).names, { 'uni.1': '甲大学' });
assert.equal(book.readNameFile(file({ 'uni.1': real['uni.2'], 'uni.2': real['uni.1'] })).ok, true, '入れ替えは使える');

// ④ 選んだ名前はこの端末に残り、壊れていれば配布の名前になる
assert.equal(book.chooseNames(file({ 'uni.1': '甲大学' })).ok, true);
assert.equal(UNIVERSITY_TEAMS.find((t) => t.id === 1).name, '甲大学');

// ⑤ 保存は始めたときの名前を持つ。別の名前を選んでいてもその名前で開き、次に始めるときは選んだ名前に戻る
{
  const save = await import('../../src/game/saveSystem.js');
  const { TEAMS_DATA } = await import('../../src/teams-data.js');
  const quiet = console.log; console.log = () => {};
  const uni = UNIVERSITY_TEAMS.find((t) => t.id === 1);
  uni.rankPosition = 7;
  TEAMS_DATA['甲大学'] = { name: '甲大学', universityTeamId: 1, players: [] };
  const R = await import('../../src/names/teamRanks.js'), low = UNIVERSITY_TEAMS.find((t) => t.id === 6), lowFirst = low.rank;
  assert.equal(R.chooseRank('uni.6', 'A').ok, true);
  const state = { seasonData: { year: 1, settings: { teamNames: ['甲大学'] } }, gameMode: 'university' };
  assert.equal((await save.saveGameToSlot(0, state)).success, true);
  assert.equal(book.chooseNames(null).ok, true);
  assert.equal(uni.name, real['uni.1']);
  assert.equal(R.chooseRanks({}).ok, true);
  assert.equal(low.rank, lowFirst);
  const loaded = await save.loadGameFromSlot(0);
  console.log = quiet;
  assert.equal(loaded.success, true, loaded.error);
  assert.equal(uni.name, '甲大学', '保存した名前で開かない');
  assert.ok(TEAMS_DATA['甲大学']);
  assert.equal(low.rank, 'A', '保存したランクで開かない');
  book.applyChosenNames(); R.applyChosenRanks();
  assert.equal(low.rank, lowFirst, '次に始めるゲームに、前の保存のランクが残った');
  assert.equal(uni.name, real['uni.1'], '次に始めるゲームに、前の保存の名前が残った');
}

// ⑥ オリジナル名の案（src/names/original-names.json）: 全部そろい、実名と同じ球団・リーグが無く、大学は「大学」で終わる
{
  const { readFileSync } = await import('node:fs');
  const original = book.readNameFile(readFileSync(new URL('../../src/names/original-names.json', import.meta.url), 'utf8'));
  assert.equal(original.ok, true, original.error);
  assert.deepEqual(keys.filter((k) => !original.names[k]), [], 'オリジナル名が足りない');
  assert.deepEqual(keys.filter((k) => k.startsWith('uni.') && !original.names[k].endsWith('大学')), []);
  book.applyNames(original.names);
  const { generateLeagueAbbreviations } = await import('../../src/university/universityTeamsData.js');
  for (const r of UNIVERSITY_REGIONS) {
    const names = UNIVERSITY_TEAMS.filter((t) => t.region === r.id).map((t) => t.name);
    assert.equal(new Set(Object.values(generateLeagueAbbreviations(names))).size, names.length, `${r.name} の略称が重なる`);
  }
  book.applyNames(null);
}

// ⑦ エディット画面の中身（nameEdit.js）: 全部の名前が1回ずつ並ぶ・まとめて替えて戻せる・番号ごとの上書きに残る名前と食い違わない
{
  const { readFileSync } = await import('node:fs');
  const edit = await import('../../src/names/nameEdit.js');
  const corp = await import('../../src/corporate/corporateTeamsData.js');
  const original = JSON.parse(readFileSync(new URL('../../src/names/original-names.json', import.meta.url), 'utf8')).names;
  for (const r of edit.nameSections().flatMap((s) => s.parts.flatMap((p) => p.rows))) assert.equal(r.rank, /^(uni|corp|team|hs)\./.test(r.key), `${r.key} のランクの札`);
  const listed = edit.nameSections().flatMap((s) => s.parts.flatMap((p) => p.rows.flatMap(edit.keysOfRow)));
  assert.deepEqual([...listed].sort(), [...keys].sort(), '画面に並ばない名前がある（または2回並ぶ）');
  const first = CORPORATE_TEAMS[0], key = `corp.${first.id}`;
  const shown = () => corp.getAllMasterTeamsEffective().find((t) => t.id === first.id).name;
  corp.setTeamDisplayName(first.id, '前に付けた名前');
  corp.setTeamOverride(first.id, 'rank', first.rank === 'S' ? 'A' : 'S');
  assert.equal(edit.namesInUse()[key], '前に付けた名前');
  assert.equal(edit.saveNames({ ...edit.namesInUse(), 'uni.1': '甲大学' }).ok, true);
  assert.equal(shown(), '前に付けた名前', '前に付けた名前が消えた');
  assert.equal(edit.saveNames({ ...real, ...original }).ok, true);
  assert.equal(shown(), original[key], 'オリジナル名にしても、番号ごとの上書きの名前が残る');
  assert.notEqual(corp.getTeamOverride(first.id, 'rank'), null, '名前のほかの設定まで消えた');
  const n = edit.countKinds(keys, edit.namesInUse(), original);
  assert.equal(n.real + n.own, 0);
  corp.addCustomTeam({ name: '乙クラブ', city: '東京', region: 'tokyo' });
  assert.equal(edit.saveNames({ ...real, 'uni.1': '乙クラブ' }).ok, false, '足したチームと同じ名前を付けられる');
  assert.equal(edit.saveNames({ ...real, 'pro.giants': real['pro.tigers'] }).ok, false, 'プロの球団に同じ名前を付けられる');
  assert.equal(edit.saveNames(real).ok, true);
  // 社会人の欄: 名前は帳面へ、ほかは上書きへ。よその名前は断り、断ったら何も変えない
  const team = () => corp.getAllMasterTeamsEffective().find((t) => t.id === first.id), fields = { city: first.city, region: 'tohoku', type: first.type, rank: 'D' };
  assert.equal(edit.saveCorporateTeam(first.id, { ...fields, name: real['uni.1'] }).ok, false, '大学と同じ名前を付けられる');
  assert.notEqual(team().rank, 'D', '断ったのに、ほかの項目が変わった');
  assert.equal(edit.saveCorporateTeam(first.id, { ...fields, name: '丙製作所' }).ok, true);
  assert.deepEqual([team().name, team().region, team().rank, edit.namesInUse()[key], corp.getTeamOverride(first.id, 'name')], ['丙製作所', 'tohoku', 'D', '丙製作所', null]);
  assert.deepEqual([real['uni.2'], real[key], '丙製作所', '乙クラブ', '丁クラブ'].map(edit.isNameTaken), [true, true, true, true, false]);
  assert.deepEqual(edit.corporateTeamsWith('丙製').map((t) => t.id), [first.id]);
  assert.equal(edit.saveNames(real).ok, true);
  assert.equal(book.chosenNames(), null, '全部実名なら、選んだ名前は無いことにする');
  assert.deepEqual(book.currentNames(), real);
}

// ⑦の2 ランク（teamRanks.js）: 替えると始めるときの名簿に効く・新しい世界の用意で消えない・1校も無いランクは作れない・戻せる
{
  const R = await import('../../src/names/teamRanks.js');
  const uniData = await import('../../src/university/universityTeamsData.js');
  const { HIGH_SCHOOLS, assignHighSchool } = await import('../../src/data/highSchoolData.js');
  const { INDEPENDENT_LEAGUES } = await import('../../src/corporate/independentLeagueData.js');
  const uni = uniData.UNIVERSITY_TEAMS.find((t) => t.rank === 'D'), corp = CORPORATE_TEAMS.find((t) => t.rank !== 'S'), budget = uni.budget;
  const indep = INDEPENDENT_LEAGUES.shikoku.teams[0], first = { ...R.shippedRanks() };
  for (const key of [`uni.${uni.id}`, `corp.${corp.id}`, `team.${indep.id}`, 'hs.996']) assert.equal(R.chooseRank(key, 'S').ok, true);
  uniData.resetUniversityTeamsState();
  assert.equal(uni.rank, 'S', '新しい世界を用意したら、替えたランクが戻った');
  assert.ok(uni.budget > budget);
  assert.equal(indep.rank, 'S');
  assert.equal(R.ranksInUse()[`corp.${corp.id}`], 'S');
  assert.equal(Object.keys(R.changedRanks()).length, 4);
  assert.ok(!(`corp.${corp.id}` in R.currentRanks()));
  const seen = new Set();
  for (let i = 0; i < 4000; i += 1) { const s = assignHighSchool('S'); if (s.rank === 'S') seen.add(s.name); }
  assert.ok(seen.has(HIGH_SCHOOLS.find((s) => s[0] === 996)[1]), '替えた高校が、そのランクで選ばれない');
  // 別のランクで始めた保存を開いた後でも、選んだランクで始まる
  const saved = R.currentRanks();
  R.applyRanks(null);
  assert.equal(uni.rank, 'D');
  R.applyRanks(saved);
  assert.equal(uni.rank, 'S');
  R.applyRanks(null); R.applyChosenRanks();
  assert.equal(uni.rank, 'S');
  // 1校も無いランクは作れない。だめなときは何も変わらない
  const noS = Object.fromEntries(Object.keys(first).filter((k) => k.startsWith('uni.') && first[k] === 'S').map((k) => [k, 'A']));
  assert.equal(R.chooseRanks(noS).ok, false);
  assert.equal(uni.rank, 'S');
  assert.equal(R.chooseRanks({}).ok, true);
  assert.deepEqual(R.ranksInUse(), first);
  assert.equal(uni.budget, budget);
  assert.equal(HIGH_SCHOOLS.find((s) => s[0] === 996)[2], first['hs.996']);
}

// ⑧ ロゴ（teamLogos.js）: 付けない球団は頭文字・名前を変えても付いたまま・おまかせはどの球団も作れる・ファイルで戻せる
{
  const L = await import('../../src/names/teamLogos.js');
  const corp = await import('../../src/corporate/corporateTeamsData.js');
  const name = real['uni.1'];
  assert.equal(L.logoOf(name), null);
  assert.equal(L.saveLogos({ 'uni.1': { layers: [{ k: 'text', t: '甲', c: 1 }] }, 'uni.2': L.AUTO }).ok, true);
  assert.equal(L.logoOf(name).layers[0].t, '甲');
  book.applyNames({ 'uni.1': '甲大学' });
  assert.equal(L.logoOf('甲大学').layers[0].t, '甲', '名前を変えたらロゴが外れた');
  assert.equal(L.logoOf(name), null, '前の名前でロゴが出る');
  book.applyNames(null);
  const first = CORPORATE_TEAMS[0];
  corp.setTeamDisplayName(first.id, '付け直した名前');
  assert.equal(L.logoKeyOf('付け直した名前'), `corp.${first.id}`);
  corp.resetTeamDisplayName(first.id);
  assert.equal(L.logoKeyOf('わたしの球団'), 'name.わたしの球団');
  const text = await (await L.logoFileBlob()).text();
  L.saveLogos(Object.fromEntries(teams.map((k) => [k, L.AUTO])));
  assert.deepEqual(teams.filter((k) => !L.logoOf(real[k])?.layers?.length), [], 'おまかせのロゴを作れない球団');
  L.saveLogos(Object.fromEntries(teams.map((k) => [k, null])));
  assert.equal(L.logoOf(name), null);
  const read = L.readLogoFile(text);
  assert.equal(Object.keys(read.logos).length, 2);
  assert.equal(L.readLogoFile('{}').ok, false);
  assert.equal(L.readLogoFile(JSON.stringify({ format: L.LOGO_FILE_FORMAT, logos: { 'uni.1': { layers: [{ k: '無い' }] } } })).ok, false);
}

// ⑨ 画像のロゴ: ファイル名から球団を当てる・背景を透明にする・余白を切る・おかしいファイルを断る
{
  const { teamMatcher, plainBackground, clearBackground, trimBox, filesOfDrop, isLogoFile } = await import('../../src/names/logoImport.js');
  const { dataUrlToBlob } = await import('../../src/names/logoImages.js');
  const clubs = keys.filter((k) => /^(uni|corp|team|pro)\./.test(k));
  const match = teamMatcher(clubs.map((key) => ({ key, names: [real[key]] })));
  // どの球団も、名前をそのままファイル名にすれば当たる（Mac の分かれた濁点・全角・拡張子の大文字でも）
  for (const key of clubs) for (const file of [`${real[key]}.png`, `${real[key].normalize('NFD')}.PNG`, `${real[key]}_ロゴ.webp`, `${real[key].replace(/[/:*?]/g, '_')}.png`, `${key}.png`]) assert.equal(match(file), key, `${file} が ${key} に当たらない`);
  const small = teamMatcher([{ key: 'uni.1', names: ['山川大学'] }, { key: 'uni.2', names: ['東山川大学'] }, { key: 'corp.1', names: ['甲製鉄', '甲'] }, { key: 'corp.2', names: ['乙製鉄', '甲'] }]);
  assert.deepEqual(['山川大.png', '山川.png', '東山川大学 2025.png', '甲製鉄(1).jpg', '甲.png', 'IMG_0012.png', '山.png'].map(small), ['uni.1', 'uni.1', 'uni.2', 'corp.1', null, null, null]);

  // フォルダを落とす: 中のフォルダまで・1回100個ずつしか返らないぶんも集める
  const fileEntry = (name) => ({ isFile: true, file: (ok) => ok({ name, type: '' }) });
  const folder = (list) => ({ isDirectory: true, createReader: () => { const rest = [...list]; return { readEntries: (ok) => ok(rest.splice(0, 100)) }; } });
  const many = Array.from({ length: 250 }, (_, i) => fileEntry(`${i}.png`));
  const dropped = await filesOfDrop({ files: [{}], items: [{ webkitGetAsEntry: () => folder([...many, folder([fileEntry('中.png'), fileEntry('._中.png'), fileEntry('メモ.txt')])]) }] });
  assert.equal(dropped.length, 253);
  assert.equal(dropped.filter(isLogoFile).length, 251, 'フォルダの中の画像でないもの・隠しファイルが混ざる');
  assert.deepEqual(await filesOfDrop({ files: [1, 2], items: [] }), [1, 2]);

  // 白地に赤い輪（中も白）。外の白だけ消え、輪の中の白は残る
  const image = (w, h, paint) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) data.set(paint(x, y), (y * w + x) * 4); return { data, width: w, height: h }; };
  const ring = image(40, 40, (x, y) => { const r = Math.hypot(x - 20, y - 20); return r < 12 && r > 7 ? [200, 0, 0, 255] : [255, 255, 255, 255]; });
  assert.deepEqual(plainBackground(ring), [255, 255, 255]);
  clearBackground(ring, [255, 255, 255]);
  const alpha = (x, y) => ring.data[(y * 40 + x) * 4 + 3];
  assert.deepEqual([alpha(0, 0), alpha(20, 5), alpha(20, 20), alpha(20, 10)], [0, 0, 255, 255]);
  assert.deepEqual(trimBox(ring), [9, 9, 23, 23]);
  assert.equal(trimBox(image(4, 4, () => [0, 0, 0, 0])), null);
  assert.equal(plainBackground(image(4, 4, () => [0, 0, 0, 0])), null, '透明な画像を背景つきと見た');
  assert.equal(plainBackground(image(4, 4, (x) => (x ? [0, 0, 0, 255] : [255, 255, 255, 255]))), null);

  const png = `data:image/png;base64,${Buffer.from('\x89PNG\r\n\x1a\n0000', 'latin1').toString('base64')}`;
  assert.equal(dataUrlToBlob(png).type, 'image/png');
  for (const bad of ['data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,PHN2Zz4=', 'https://example.com/a.png', 1, null]) assert.equal(dataUrlToBlob(bad), null, `${bad} を画像として読んだ`);
  const L = await import('../../src/names/teamLogos.js');
  const read = L.readLogoFile(JSON.stringify({ format: L.LOGO_FILE_FORMAT, logos: { 'uni.1': { img: png }, 'uni.2': 1, 'uni.3': { img: 'x' } } }));
  assert.deepEqual([Object.keys(read.logos), [...read.images.keys()]], [['uni.2'], ['uni.1']]);
  // 名簿をオリジナル名に書き換えた後は配る旗が無く、付けなければ描いた旗になる
  const { CLUB_FLAGS } = await import('../../src/season/npbTeams.js');
  const plain = (name) => (CLUB_FLAGS ? L.logoOf(name) === null : /^\/look\/clubs\//.test(L.logoOf(name).image));
  // プロの12球団: 番号で引ける・付けなければ旗（null）・おまかせで作れる
  for (const key of keys.filter((k) => k.startsWith('pro.'))) {
    assert.equal(L.logoKeyOf(real[key]), key);
    assert.ok(plain(real[key]));
    L.saveLogos({ [key]: L.AUTO });
    assert.ok(L.logoOf(real[key]).image || L.logoOf(real[key]).layers.length);
    L.saveLogos({ [key]: null });
  }
  // 名前を替えた球団には実在の旗を出さず、その名前のロゴにする。替えていない球団は旗のまま
  book.applyNames({ 'pro.giants': '東京ガーディアンズ' });
  assert.deepEqual([book.clubHasFlag('giants'), book.clubHasFlag('tigers')], [false, CLUB_FLAGS]);
  assert.match(L.logoOf('東京ガーディアンズ').image, /guardians/, '名前を替えたプロの球団に旗が出ない');
  book.applyNames({ 'pro.giants': '新潟スノーマンズ' });
  assert.equal(L.logoOf('新潟スノーマンズ').layers[1].t, 'スノーマンズ', '旗を描いていない愛称は、字の旗にする');
  // オリジナル名の12球団には、みな違う描いた旗がある
  const { existsSync, readFileSync: readFile } = await import('node:fs');
  const original = JSON.parse(readFile(new URL('../../src/names/original-names.json', import.meta.url), 'utf8')).names;
  book.applyNames(original);
  const art = keys.filter((k) => k.startsWith('pro.')).map((k) => L.logoOf(original[k])?.image);
  assert.equal(new Set(art).size, 12);
  for (const file of art) assert.ok(existsSync(new URL(`../../public${file}`, import.meta.url)), `${file} が無い`);
  if (CLUB_FLAGS) assert.equal(L.logoOf(real['pro.tigers']), null);
  book.applyNames(null);
  assert.ok(plain(real['pro.giants']), '名前を戻しても旗に戻らない');
}

console.log(`names-check PASS（球団 ${teams.length}・名前 ${keys.length}）`);
