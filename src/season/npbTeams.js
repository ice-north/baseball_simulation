// プロ野球12球団の名前（ドラフトの指名先）。名前はここだけに置く。前半6つと後半6つでリーグが分かれる。
// 名前は `src/names/nameBook.js` が入れ替えるので、**控えずに使うたびに読む**。色や旗は使う画面が `flag` で持つ。
//   name: 正式な名前（指名の記録に残る） / short: 札の名前 / scout: スカウトの印の短い名前 / paper: オンラインの紙面の呼び名（scout と違うときだけ）
export const NPB_CLUBS = [
  { flag: 'giants', name: '読売ジャイアンツ', short: '読売', scout: '巨人' },
  { flag: 'tigers', name: '阪神タイガース', short: '阪神', scout: '阪神' },
  { flag: 'baystars', name: '横浜DeNAベイスターズ', short: '横浜DeNA', scout: '横浜', paper: 'DeNA' },
  { flag: 'carp', name: '広島東洋カープ', short: '広島東洋', scout: '広島' },
  { flag: 'dragons', name: '中日ドラゴンズ', short: '中日', scout: '中日' },
  { flag: 'swallows', name: 'ヤクルトスワローズ', short: '東京ヤクルト', scout: 'ヤクルト' },
  { flag: 'buffaloes', name: 'オリックス・バファローズ', short: 'オリックス', scout: 'オリックス' },
  { flag: 'hawks', name: 'ソフトバンクホークス', short: '福岡ソフトバンク', scout: 'ソフト', paper: 'ソフトバンク' },
  { flag: 'lions', name: '西武ライオンズ', short: '埼玉西武', scout: '西武' },
  { flag: 'eagles', name: '楽天ゴールデンイーグルス', short: '東北楽天', scout: '楽天' },
  { flag: 'marines', name: '千葉ロッテマリーンズ', short: '千葉ロッテ', scout: 'ロッテ' },
  { flag: 'fighters', name: '日本ハムファイターズ', short: '北海道日本ハム', scout: '日ハム', paper: '日本ハム' },
];

// `public/flag` に12球団の旗の絵があるか。公開のときに旗を外すと false になる（`tools/names-file.mjs bake` が書き換える）
export const CLUB_FLAGS = true;

const byFlag = new Map(NPB_CLUBS.map((c) => [c.flag, c]));
export const npbClubNames = () => NPB_CLUBS.map((c) => c.name);
const clubOf = (name) => NPB_CLUBS.find((c) => c.name === name);
/** 正式な名前 → スカウトの印の短い名前（名簿に無い名前はそのまま） */
export const npbScoutName = (name) => clubOf(name)?.scout ?? name;
/** 正式な名前 → オンラインの紙面・印に出す呼び名 */
export const npbPaperName = (name) => clubOf(name)?.paper ?? npbScoutName(name);

/** 画面の表の1行（色など）に、いまの名前を付ける。`abbr` はスカウトの印の短い名前 */
export const npbRow = (row) => Object.defineProperties({ ...row }, {
  name: { enumerable: true, get: () => byFlag.get(row.flag).name },
  short: { enumerable: true, get: () => byFlag.get(row.flag).short },
  abbr: { enumerable: true, get: () => byFlag.get(row.flag).scout },
});
