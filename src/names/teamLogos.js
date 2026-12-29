// 一人用の球団ロゴ（エディット画面で作る。無い球団は今までどおり頭文字）。描く・作る手順はオンラインと同じ `online/look/logo*.js`。
//   覚える所: この端末の1か所（`baseballSim_logos`）。セーブには入れないので、変えるとすぐ全部のゲームに出る。
//   鍵: 名簿の球団は番号（`nameBook.js` の鍵。名前を変えてもロゴは付いたまま）、名簿に無い球団は名前。
//   値: 作ったロゴ（`cleanLogo` を通した重ね）か、1（おまかせ。名前と色から毎回作るので、名前を変えると字も変わる）か、
//       { img: 1 }（画像で入れたロゴ。中身は IndexedDB ＝ `logoImages.js`。開いたときに全部読む）
//   プロの12球団（`pro.giants` など）は、付けなければ `public/flag` の旗（`ClubFlag.jsx`）。名前を替えた球団・旗を外した後は、おまかせのロゴ
import { getAllTeamsEffective } from '../corporate/corporateTeamsData.js';
import { LOGO_TEXT_UNIT, autoLogo } from '../online/look/logoBuild.js';
import { cleanLogo } from '../online/look/logoData.js';
import { textWidth } from '../online/look/logoParts.js';
import { logoTeamOf } from '../online/look/teamLogo.js';
import { teamTone } from '../season/teamTone.js';
import { NPB_TEAMS_GRID } from '../components/hallOfFame/hallOfFameData.js';
import { blobToDataUrl, dataUrlToBlob, readImages, writeImages } from './logoImages.js';
import { clubHasFlag, teamKeyOf } from './nameBook.js';

const STORE_KEY = 'baseballSim_logos';
export const LOGO_FILE_FORMAT = 'baseball-sim-logos';
export const AUTO = 1;
const IMAGE = Object.freeze({ img: 1 });
export const isImage = (value) => !!value?.img;
const FULL = 'この端末の保存場所がいっぱいで、ロゴを保存できませんでした';

const cleanStore = (input) => {
  const out = {};
  for (const [key, value] of Object.entries(input && typeof input === 'object' ? input : {})) {
    const logo = value === AUTO ? AUTO : isImage(value) ? IMAGE : cleanLogo(value);
    if (logo && key.length <= 60) out[key] = logo;
  }
  return out;
};
const load = () => { try { return cleanStore(JSON.parse(localStorage.getItem(STORE_KEY) || '{}')); } catch { return {}; } };

let logos = load();
let drawn = new Map(); // 鍵と名前 → 描くロゴ（おまかせは作るのに手間がかかるので覚えておく。名前は入れ替わるので、名前だけでは引かない）
const listeners = new Set();
export const allLogos = () => logos;
export const onLogos = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

const refresh = (next) => { logos = next; drawn = new Map(); listeners.forEach((fn) => fn()); };

// 画像のロゴ: 鍵 → { blob, url }。読み終わるまでは付けていないのと同じ（頭文字）
const images = new Map();
const setImage = (key, blob) => {
  if (images.has(key)) URL.revokeObjectURL(images.get(key).url);
  if (blob) images.set(key, { blob, url: URL.createObjectURL(blob) }); else images.delete(key);
};
if (Object.values(logos).some(isImage)) {
  readImages().then((read) => {
    for (const [key, blob] of read) if (isImage(logos[key]) && !images.has(key)) setImage(key, blob);
    refresh({ ...logos });
  }).catch((e) => console.warn('ロゴの画像を読めませんでした:', e));
}

/** まとめて書き換える（`{ 鍵: ロゴ | 1 | null }`。null は頭文字に戻す） */
export function saveLogos(changes) {
  const next = { ...logos };
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) delete next[key]; else next[key] = value;
  }
  try { localStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch { return { ok: false, error: FULL }; }
  // 画像から替えた球団の画像は捨てる（捨て損ねても、上の帳面に無いので出ない）
  const dropped = Object.keys(changes).filter((key) => isImage(logos[key]) && !isImage(next[key]));
  dropped.forEach((key) => setImage(key, null));
  if (dropped.length) writeImages(new Map(dropped.map((key) => [key, null]))).catch(() => {});
  refresh(next);
  return { ok: true };
}

/** 画像のロゴを入れる（鍵 → Blob）。`others` は一緒に書き換える画像でないロゴ */
export async function saveLogoImages(blobs, others = {}) {
  // 前の画像を残しておき、帳面に書けなかったら戻す
  try { await writeImages(blobs); } catch { return { ok: false, error: FULL }; }
  const saved = saveLogos({ ...others, ...Object.fromEntries([...blobs.keys()].map((key) => [key, IMAGE])) });
  if (!saved.ok) {
    await writeImages(new Map([...blobs.keys()].map((key) => [key, images.get(key)?.blob || null]))).catch(() => {});
    return saved;
  }
  for (const [key, blob] of blobs) setImage(key, blob);
  refresh({ ...logos });
  return { ok: true };
}

const clubOf = (name) => NPB_TEAMS_GRID.find((t) => t.name === name);
export const isClubKey = (key) => key.startsWith('pro.');

/** 球団の名前 → ロゴの鍵 */
export function logoKeyOf(name) {
  const key = teamKeyOf(name);
  if (key) return key;
  const club = clubOf(name);
  if (club) return `pro.${club.flag}`;
  // 社会人で、番号ごとの上書きに名前が残っている球団（帳面の名前では引けない）
  const renamed = getAllTeamsEffective().find((t) => !t.isCustom && t.name === name);
  return renamed ? `corp.${renamed.id}` : `name.${name}`;
}

/** ロゴに書く名前（大学は「大学」を取る。「東京」のように土地の名前になれば英字のロゴも出る） */
export const logoLabels = (name) => ({ label: name.replace(/(.)大学$/, '$1') });

/** ロゴを作る材料の見た目。色は始めた後の画面と同じ球団の色から */
export function soloLook(name) {
  const club = clubOf(name);
  const tone = club ? { solid: club.color, on: club.ink || '#ffffff' } : teamTone(name);
  const light = tone.on === '#ffffff';
  return { name, mono: [...name.trim()][0] || '？', c1: tone.solid, c2: light ? '#ffffff' : '#0e2438', c3: light ? '#ffc53d' : '#ffffff' };
}

// プロの球団の「おまかせ」は旗の形で、球団名の字を主役にする。
//   オリジナル名の愛称には描いた旗がある（`public/look/clubs`。描くのは `tools/club-flags.py`）。ほかの愛称は、その字を大きく斜めに置く
const FLAG_ART = {
  ガーディアンズ: 'guardians', タイタンズ: 'titans', ブレイザーズ: 'blazers', クルーザーズ: 'cruisers', ダイナモズ: 'dynamos', スパークス: 'sparks',
  ブレイカーズ: 'breakers', ハリケーンズ: 'hurricanes', ランサーズ: 'lancers', エンペラーズ: 'emperors', ミラージュ: 'mirage', フロンティアズ: 'frontiers',
};
function autoFlag(name) {
  const nick = Object.keys(FLAG_ART).find((n) => name.endsWith(n));
  if (nick) return { image: `/look/clubs/${FLAG_ART[nick]}.svg` };
  const t = [...(name.replace(/^[一-龥々・]+/, '') || name)].slice(0, 14).join(''); // 頭の土地の名前を取る
  const word = { k: 'text', t, x: 53, y: 51, s: Math.min(1.12, 107 / (textWidth(t, 'jp') * LOGO_TEXT_UNIT)), r: -9, c: 1, font: 'jp', arc: 0 };
  return cleanLogo({ layers: [{ ...word, x: 55, y: 54, c: 4 }, word] });
}

/** 付けていなくても、おまかせのロゴを出す球団か（旗の無いプロの球団） */
const autoClub = (name) => { const club = clubOf(name); return !!club && !clubHasFlag(club.flag); };

/** 描くロゴ `{ layers, mini?, colors }` か、画像なら `{ image: URL }`。付けていない球団は null（頭文字か旗を出す） */
export function logoOf(name) {
  if (!name || (Object.keys(logos).length === 0 && !autoClub(name))) return null;
  const key = logoKeyOf(name);
  const id = `${key}|${name}`;
  if (drawn.has(id)) return drawn.get(id);
  const saved = logos[key] || (autoClub(name) ? AUTO : undefined);
  if (isImage(saved)) return images.has(key) ? { image: images.get(key).url } : null;
  const look = saved ? soloLook(name) : null;
  const colors = look && [look.c1, look.c2, look.c3];
  const logo = !saved ? null
    : saved === AUTO ? { ...(isClubKey(key) ? autoFlag(name) : cleanLogo(autoLogo(logoTeamOf(name, logoLabels(name), look)))), colors, auto: 1 }
      : { ...saved, colors: saved.colors || colors };
  drawn.set(id, logo);
  return logo;
}

/** ロゴのファイル。画像も中に入れるので、1つ渡せば全部のロゴがそろう */
export async function logoFileBlob() {
  const all = {};
  for (const [key, value] of Object.entries(logos)) {
    if (!isImage(value)) all[key] = value;
    else if (images.has(key)) all[key] = { img: await blobToDataUrl(images.get(key).blob) };
  }
  return new Blob([`${JSON.stringify({ format: LOGO_FILE_FORMAT, version: 1, logos: all })}\n`], { type: 'application/json' });
}
/** `{ ok, logos, images }`（`images` は 鍵 → Blob） */
export function readLogoFile(text) {
  let data;
  try { data = JSON.parse(text); } catch { return { ok: false, error: 'ロゴのファイルとして読めませんでした' }; }
  if (data?.format !== LOGO_FILE_FORMAT) return { ok: false, error: 'ロゴのファイルではありません' };
  const read = cleanStore(data.logos);
  const blobs = new Map();
  for (const key of Object.keys(read)) {
    if (!isImage(read[key])) continue;
    delete read[key];
    const blob = dataUrlToBlob(data.logos[key].img);
    if (blob) blobs.set(key, blob);
  }
  return Object.keys(read).length + blobs.size ? { ok: true, logos: read, images: blobs } : { ok: false, error: '使えるロゴが入っていません' };
}
