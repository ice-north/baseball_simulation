// 画像で入れたロゴ（PNG など）の置き場。全球団ぶんだと数MB〜数十MBになるので、localStorage ではなく IndexedDB に置く。
//   ⚠ セーブの保存領域（`utils/indexedDBStorage.js`）とは別のデータベース。ロゴを消してもセーブには触らない。
//   鍵は `teamLogos.js` と同じ。値は { type, bytes }（Blob のままだと入らないブラウザがある）
const DB_NAME = 'baseballSim_logoImages';
const STORE = 'images';
const TYPES = ['image/png', 'image/webp'];
export const IMAGE_MAX_BYTES = 1_000_000;

let opening = null;
function open() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB がありません'));
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => { request.result.onclose = () => { opening = null; }; resolve(request.result); };
      request.onerror = () => reject(request.error);
    });
    opening.catch(() => { opening = null; });
  }
  return opening;
}

/** 全部読む（鍵 → Blob） */
export async function readImages() {
  const db = await open();
  return new Promise((resolve, reject) => {
    const out = new Map();
    const request = db.transaction(STORE, 'readonly').objectStore(STORE).openCursor();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) { resolve(out); return; }
      if (TYPES.includes(cursor.value?.type)) out.set(cursor.key, new Blob([cursor.value.bytes], { type: cursor.value.type }));
      cursor.continue();
    };
  });
}

/** まとめて書く（鍵 → Blob。null は消す）。全部入るか、1つも入らないか */
export async function writeImages(changes) {
  const rows = await Promise.all([...changes].map(async ([key, blob]) => [key, blob && { type: blob.type, bytes: await blob.arrayBuffer() }]));
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    for (const [key, value] of rows) { if (value) store.put(value, key); else store.delete(key); }
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error || new Error('ロゴの画像を保存できませんでした'));
  });
}

export const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** ロゴのファイルに入っていた画像を確かめて Blob にする。画像でないもの・大きすぎるものは null */
export function dataUrlToBlob(url) {
  const found = typeof url === 'string' && url.length < IMAGE_MAX_BYTES * 1.4 ? /^data:(image\/(?:png|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(url) : null;
  if (!found) return null;
  let raw;
  try { raw = atob(found[2]); } catch { return null; }
  const head = raw.slice(0, 12);
  if (!(found[1] === 'image/png' ? head.startsWith('\x89PNG\r\n') : head.startsWith('RIFF') && head.endsWith('WEBP'))) return null;
  return new Blob([Uint8Array.from(raw, (c) => c.charCodeAt(0))], { type: found[1] });
}
