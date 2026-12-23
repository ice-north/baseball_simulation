// 一人用の見出しの字（public/fonts/opening-head.woff2。M PLUS 1p Black）に入れる字を書き出す:
//   はじめ方を選ぶ画面に出る球団・リーグ・地区の名前と、オープニング・タイトルの文。
// 名前や文を足したら作り直す（元の字は google/fonts の ofl/mplus1p/MPLUS1p-Black.ttf。ライセンスは public/fonts/OFL-MPLUS1p.txt）:
//   node tools/head-font-glyphs.mjs > glyphs.txt
//   pyftsubset MPLUS1p-Black.ttf --text-file=glyphs.txt --flavor=woff2 --name-IDs='*' --output-file=public/fonts/opening-head.woff2
await import('./sim-harness/lib/bootstrap.mjs');
const u = await import('../src/university/universityTeamsData.js'), c = await import('../src/corporate/corporateTeamsData.js'), i = await import('../src/corporate/independentLeagueData.js');
let text = '';
for (const t of [...u.UNIVERSITY_TEAMS, ...u.UNIVERSITY_REGIONS, ...c.REGIONS, ...c.CORPORATE_TEAMS]) text += t.name + (t.city || '');
for (const l of Object.values(i.INDEPENDENT_LEAGUES)) text += l.name + (l.teams || []).map((t) => t.name + t.abbreviation + (t.city || '')).join('');
text += 'どの球界で始めるかリーグ選択地区を選択のチーム作成はじめからつづきから編集するデータオンラインペナント箱庭モードエディットマニュアル野球シミュレーター大学社会人独立リーグ監督就任設定';
text += '4年間で、名を残せ。負けたら、終わり。ここから、プロへ。アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンァィゥェォッャュョガギグゲゴザジズゼゾダヂヅデドバビブベボヴパピプペポー';
for (let k = 32; k < 127; k += 1) text += String.fromCharCode(k);
process.stdout.write([...new Set(`${text}　・＆（）`)].join(''));
