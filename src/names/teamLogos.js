// 一人用の球団ロゴ（エディット画面で作る。無い球団は今までどおり頭文字）。描く・作る手順はオンラインと同じ `online/look/logo*.js`。
//   覚える所: この端末の1か所（`baseballSim_logos`）。セーブには入れないので、変えるとすぐ全部のゲームに出る。
//   鍵: 名簿の球団は番号（`nameBook.js` の鍵。名前を変えてもロゴは付いたまま）、名簿に無い球団は名前。
//   値: 作ったロゴ（`cleanLogo` を通した重ね）か、1（おまかせ。名前と色から毎回作るので、名前を変えると字も変わる）
import { getAllTeamsEffective } from '../corporate/corporateTeamsData.js';
import { autoLogo } from '../online/look/logoBuild.js';
import { cleanLogo } from '../online/look/logoData.js';
import { logoTeamOf } from '../online/look/teamLogo.js';
import { teamTone } from '../season/teamTone.js';
import { teamKeyOf } from './nameBook.js';

const STORE_KEY = 'baseballSim_logos';
export const LOGO_FILE_FORMAT = 'baseball-sim-logos';
export const AUTO = 1;

const cleanStore = (input) => {
  const out = {};
  for (const [key, value] of Object.entries(input && typeof input === 'object' ? input : {})) {
    const logo = value === AUTO ? AUTO : cleanLogo(value);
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

/** まとめて書き換える（`{ 鍵: ロゴ | 1 | null }`。null は頭文字に戻す） */
export function saveLogos(changes) {
  const next = { ...logos };
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) delete next[key]; else next[key] = value;
  }
  try { localStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch { return { ok: false, error: 'この端末の保存場所がいっぱいで、ロゴを保存できませんでした' }; }
  logos = next;
  drawn = new Map();
  listeners.forEach((fn) => fn());
  return { ok: true };
}

/** 球団の名前 → ロゴの鍵 */
export function logoKeyOf(name) {
  const key = teamKeyOf(name);
  if (key) return key;
  // 社会人チーム設定で名前を付け直した球団（帳面の名前では引けない）
  const renamed = getAllTeamsEffective().find((t) => !t.isCustom && t.name === name);
  return renamed ? `corp.${renamed.id}` : `name.${name}`;
}

/** ロゴに書く名前（大学は「大学」を取る。「東京」のように土地の名前になれば英字のロゴも出る） */
export const logoLabels = (name) => ({ label: name.replace(/(.)大学$/, '$1') });

/** ロゴを作る材料の見た目。色は始めた後の画面と同じ球団の色から */
export function soloLook(name) {
  const tone = teamTone(name);
  const light = tone.on === '#ffffff';
  return { name, mono: [...name.trim()][0] || '？', c1: tone.solid, c2: light ? '#ffffff' : '#0e2438', c3: light ? '#ffc53d' : '#ffffff' };
}

/** 描くロゴ `{ layers, mini?, colors }`。付けていない球団は null（頭文字を出す） */
export function logoOf(name) {
  if (!name || Object.keys(logos).length === 0) return null;
  const key = logoKeyOf(name);
  const id = `${key}|${name}`;
  if (drawn.has(id)) return drawn.get(id);
  const saved = logos[key];
  const look = saved ? soloLook(name) : null;
  const colors = look && [look.c1, look.c2, look.c3];
  const logo = !saved ? null
    : saved === AUTO ? { ...cleanLogo(autoLogo(logoTeamOf(name, logoLabels(name), look))), colors, auto: 1 }
      : { ...saved, colors: saved.colors || colors };
  drawn.set(id, logo);
  return logo;
}

export const logoFileText = () => `${JSON.stringify({ format: LOGO_FILE_FORMAT, version: 1, logos })}\n`;
export function readLogoFile(text) {
  let data;
  try { data = JSON.parse(text); } catch { return { ok: false, error: 'ロゴのファイルとして読めませんでした' }; }
  if (data?.format !== LOGO_FILE_FORMAT) return { ok: false, error: 'ロゴのファイルではありません' };
  const read = cleanStore(data.logos);
  return Object.keys(read).length ? { ok: true, logos: read } : { ok: false, error: '使えるロゴが入っていません' };
}
