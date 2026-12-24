// 全国大会の名前。名前はここだけに置く（企業・クラブの地域大会は「地域トーナメント」で、実在の名前ではない）。
// 名前は `src/names/nameBook.js` が入れ替えるので、**控えずに使うたびに読む**（`cupName`・`cupShort`）。
//   name: 正式な名前（試合前の窓・大会の見出し） / short: 暦・切り替え・選手の経歴に出す短い名前
// 選手の経歴には、大会が決着したときの短い名前が文字で残る。
export const CUPS = [
  { id: 'toshi', name: '都市対抗野球大会', short: '都市対抗' },
  { id: 'nihon', name: '社会人野球日本選手権大会', short: '日本選手権' },
  { id: 'club', name: '全日本クラブ野球選手権', short: 'クラブ選手権' },
  { id: 'uniSpring', name: '全日本大学野球選手権大会', short: '大学選手権' },
  { id: 'uniAutumn', name: '明治神宮野球大会', short: '明治神宮大会' },
  { id: 'indep', name: '独立リーググランドチャンピオンシップ', short: 'グランドチャンピオンシップ' },
  { id: 'high', name: '全国高等学校野球選手権', short: '夏の甲子園' },
];

const byId = new Map(CUPS.map((c) => [c.id, c]));
export const cupName = (id) => byId.get(id).name;
export const cupShort = (id) => byId.get(id).short;
