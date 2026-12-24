// 画像のロゴを入れるときの下ごしらえ（余白を切る・背景を透明にする・ファイル名から球団を当てる）。
// 画素の計算と名前当ては DOM を読まない（names-check が見る）。画像を開く・書き出すのは `prepareLogo` だけ。

/** 保存する大きさ（長い辺）。就任の1枚の 200px を2倍の画面で見ても粗くならないくらい */
export const LOGO_IMAGE_SIZE = 384;
const FILE_MAX = 20_000_000;

const at = (w, x, y) => (y * w + x) * 4;
const gap = (d, i, c) => Math.max(Math.abs(d[i] - c[0]), Math.abs(d[i + 1] - c[1]), Math.abs(d[i + 2] - c[2]));

/** 使える画像か。種類が空で届く環境があるので、拡張子でも見る（中身が違えば開くところで断る） */
export const isLogoFile = (file) => !file.name.startsWith('.') && (file.type ? /^image\/(png|jpeg|webp|gif)$/.test(file.type) : /\.(png|jpe?g|webp|gif)$/i.test(file.name));

/**
 * 落としたものからファイルを全部集める。フォルダは中のフォルダまで開く。
 * ⚠ `webkitGetAsEntry` は落とした瞬間（最初の await の前）にしか読めない
 */
export async function filesOfDrop(transfer) {
  const entries = [...(transfer.items || [])].map((item) => item.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.some((entry) => entry.isDirectory)) return [...transfer.files];
  const files = [];
  const walk = async (entry) => {
    if (entry.isFile) { files.push(await new Promise((resolve, reject) => { entry.file(resolve, reject); })); return; }
    const reader = entry.createReader();
    for (;;) { // 1回に100個ほどしか返らないので、空になるまで読む
      const part = await new Promise((resolve, reject) => { reader.readEntries(resolve, reject); });
      if (!part.length) return;
      for (const child of part) await walk(child);
    }
  };
  for (const entry of entries) await walk(entry);
  return files;
}

/** 四隅が同じ色で塗られていれば、その色（背景つきの画像）。透明や、四隅の色が違うものは null */
export function plainBackground({ data, width, height }) {
  const corners = [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]].map(([x, y]) => at(width, x, y));
  const c = [data[corners[0]], data[corners[0] + 1], data[corners[0] + 2]];
  return corners.every((i) => data[i + 3] > 240 && gap(data, i, c) < 24) ? c : null;
}

/** 外側からつながっている背景の色を透明にする（中に囲まれた同じ色は残す）。境目は薄めて、白い縁が残らないようにする */
export function clearBackground(image, color) {
  const { data, width, height } = image;
  const near = 28; const soft = 110;
  const out = new Uint8Array(width * height);
  const stack = [];
  const visit = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const p = y * width + x;
    if (out[p] || (data[p * 4 + 3] > 8 && gap(data, p * 4, color) > near)) return;
    out[p] = 1; stack.push(p);
  };
  for (let x = 0; x < width; x += 1) { visit(x, 0); visit(x, height - 1); }
  for (let y = 0; y < height; y += 1) { visit(0, y); visit(width - 1, y); }
  while (stack.length) {
    const p = stack.pop(); const x = p % width; const y = (p - x) / width;
    visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1);
  }
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const p = y * width + x; const i = p * 4;
    if (out[p]) { data[i + 3] = 0; continue; }
    const edge = (x > 0 && out[p - 1]) || (x < width - 1 && out[p + 1]) || (y > 0 && out[p - width]) || (y < height - 1 && out[p + width]);
    const d = edge ? gap(data, i, color) : soft;
    if (d >= soft) continue;
    const a = Math.max(0.05, d / soft);
    for (let k = 0; k < 3; k += 1) data[i + k] = Math.min(255, Math.max(0, (data[i + k] - color[k] * (1 - a)) / a));
    data[i + 3] *= a;
  }
  return image;
}

/** 絵のある範囲 [x, y, 幅, 高さ]。全部透明なら null */
export function trimBox({ data, width, height }) {
  let x0 = width; let y0 = height; let x1 = -1; let y1 = -1;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    if (data[at(width, x, y) + 3] <= 8) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    y1 = y;
  }
  return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
/** 縮めて写す（一度に大きく縮めるとギザギザになるので、半分ずつ） */
function shrink(source, box, longest) {
  let from = source; let [x, y, w, h] = box;
  const rate = Math.min(1, longest / Math.max(w, h));
  const goalW = w * rate; const goalH = h * rate;
  for (;;) {
    const nw = Math.max(goalW, w / 2); const nh = Math.max(goalH, h / 2);
    const to = canvasOf(nw, nh);
    const ctx = to.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(from, x, y, w, h, 0, 0, to.width, to.height);
    if (nw <= goalW && nh <= goalH) return to;
    from = to; x = 0; y = 0; w = to.width; h = to.height;
  }
}

/**
 * 画像のファイルを、保存する形（長い辺 384px）にする。`{ ok, blob, plain }` か `{ ok: false, error }`
 * @param clear 背景を透明にする（'white' は背景が白いときだけ） / plain: 背景が1色か（透明にできるか） / cleared: 透明にしたか
 */
export async function prepareLogo(file, { clear = 'white', trim = true } = {}) {
  if (!isLogoFile(file)) return { ok: false, error: 'PNG・JPEG・WebP の画像を選んでください' };
  if (file.size > FILE_MAX) return { ok: false, error: '画像が大きすぎます（20MBまで）' };
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let canvas = shrink(img, [0, 0, img.naturalWidth, img.naturalHeight], 1200);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const plain = plainBackground(pixels);
    const cleared = !!plain && (clear === true || (clear === 'white' && Math.min(...plain) > 235));
    if (cleared) ctx.putImageData(clearBackground(pixels, plain), 0, 0);
    const box = trim ? trimBox(pixels) : [0, 0, canvas.width, canvas.height];
    if (!box) return { ok: false, error: '何も描かれていない画像です' };
    canvas = shrink(canvas, box, LOGO_IMAGE_SIZE);
    // WebP で書けないブラウザは PNG で返る
    const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/webp', 0.92); });
    return blob ? { ok: true, blob, plain: !!plain, cleared } : { ok: false, error: '画像を変換できませんでした' };
  } catch {
    return { ok: false, error: '画像を開けませんでした' };
  } finally { URL.revokeObjectURL(url); }
}

/** 見比べる形にそろえる（全角・半角、Mac の濁点の分かれた字、空白や記号（ファイル名に使えない / なども）、「ロゴ」などの添え字を気にしない） */
export const plainName = (text) => text.normalize('NFKC').toLowerCase().replace(/\.(png|jpe?g|webp|gif)$/, '')
  .replace(/ロゴ|エンブレム|球団旗|logo|emblem/g, '').replace(/[\s_\-・.()[\]「」'’&/\\:*?"<>|]/g, '');

/**
 * ファイル名から球団を当てる関数を作る。
 * @param teams `[{ key, names: [正式な名前, 略称, …] }]`。同じ呼び名が2球団にあるときは当てない
 */
export function teamMatcher(teams) {
  const exact = new Map(); const long = [];
  const put = (word, key) => { if (word) exact.set(word, exact.has(word) && exact.get(word) !== key ? null : key); };
  for (const { key, names } of teams) {
    put(plainName(key), key);
    for (const name of new Set(names.filter(Boolean).map(plainName))) {
      put(name, key);
      if (name.length >= 3) long.push([name, key]);
      const short = /^(.{2,})大学$/.exec(name);
      if (short) { put(short[1], key); put(`${short[1]}大`, key); }
    }
  }
  long.sort((a, b) => b[0].length - a[0].length);
  return (fileName) => {
    const word = plainName(fileName);
    if (exact.has(word)) return exact.get(word);
    const hits = long.filter(([name]) => word.includes(name));
    // 「法政大学2025」のような余りの字は許す。いちばん長い名前が2球団にあれば当てない
    const best = hits.filter(([name]) => name.length === hits[0][0].length).map(([, key]) => key);
    return new Set(best).size === 1 ? best[0] : null;
  };
}
