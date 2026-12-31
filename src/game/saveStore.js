// セーブの置き場の読み書きと、一覧に出す中身（スロット・オートセーブ・緊急バックアップ）- src/game/saveStore.js
// 選手や世界の表を読まないので軽い。タイトル画面は、ゲーム本体（`App.jsx`）が届く前にこれだけで出す。
// ⚠ ここから `saveSystem.js`・`teams-data.js` などを読まない（タイトルの読み込みに本体が入る。`solo-title-check` が見る）
import { decompressDataAsync } from '../utils/compression.js';
import { isIndexedDBAvailable, idbGetItem, idbSetItem, idbRemoveItem, migrateLocalStorageToIDB, requestPersistentStorage } from '../utils/indexedDBStorage.js';

// 一覧に出す中身の覚え。⚠ 保存は1つで数MBあり、一覧を出すたびに全部ほどくと、遅いスマホではタイトルが何秒も固まった
// （2026-12-31 に実測）。保存の文字の長さと、終わりと真ん中の字（gzip の終わりは中身の検査の数）を鍵にするので、
// 別の枠へ写しても、消えても、合わなければほどき直すだけで間違えない。gzip でない古い保存は、毎回ほどく
const NOTES_KEY = 'baseballSim_save_notes';
const stampOf = (raw) => raw.startsWith('GZ:') && `${raw.length}:${raw.slice(-28)}:${raw.slice(raw.length >> 1, (raw.length >> 1) + 12)}`;
const readNotes = () => { try { return JSON.parse(localStorage.getItem(NOTES_KEY)) || {}; } catch { return {}; } };
const noteOf = (data) => ({
  timestamp: data.timestamp || null, year: data.seasonData?.year ?? null, date: data.seasonData?.currentDate || null,
  phase: data.seasonData?.phase || null, teamName: saveTeamName(data), gameMode: data.gameMode || null, version: data.version || null,
});
export function rememberSaveNote(raw, data) {
  const note = noteOf(data);
  try {
    const stamp = stampOf(raw);
    if (!stamp) return note;
    const old = Object.entries(readNotes()).filter(([key]) => key !== stamp).slice(-11);
    localStorage.setItem(NOTES_KEY, JSON.stringify(Object.fromEntries([...old, [stamp, note]])));
  } catch { /* 覚えられなければ、次もほどくだけ */ }
  return note;
}
const reading = new Map(); // 同じ保存を同時に2回ほどかない
const readSaveNote = async (raw) => {
  const stamp = stampOf(raw) || raw;
  const known = readNotes()[stamp];
  if (known) return known;
  if (!reading.has(stamp)) {
    reading.set(stamp, decompressDataAsync(raw)
      .then((data) => (data ? rememberSaveNote(raw, data) : null))
      .finally(() => reading.delete(stamp)));
  }
  return reading.get(stamp);
};

export const SAVE_SLOT_KEYS = ['baseballSim_save_1', 'baseballSim_save_2', 'baseballSim_save_3'];

const useIDB = isIndexedDBAvailable();

let _migrationPromise = null;
export async function ensureMigration() {
  if (!useIDB) return;
  if (!_migrationPromise) {
    _migrationPromise = (async () => {
      // 同時に呼ばれた読み込みも移行の完了まで待つ。
      requestPersistentStorage().then(r => {
        if (r.supported && !r.persisted) console.warn('保存領域の永続化が許可されませんでした（空き容量が減ると消える可能性があります）');
      }).catch(() => {});
      const count = await migrateLocalStorageToIDB(SAVE_SLOT_KEYS);
      const oldKey = 'baseballSim_saveData';
      const oldData = localStorage.getItem(oldKey);
      if (oldData) {
        const existing = await idbGetItem(SAVE_SLOT_KEYS[0]);
        const localExisting = localStorage.getItem(SAVE_SLOT_KEYS[0]);
        // 既存スロットがあれば旧キーは残す。どちらが新しいか判定せず上書きしない。
        if (!existing && !localExisting) {
          await idbSetItem(SAVE_SLOT_KEYS[0], oldData);
          if (await idbGetItem(SAVE_SLOT_KEYS[0]) === oldData) localStorage.removeItem(oldKey);
        }
      }
      if (count > 0) console.log(`IndexedDBに${count}件のセーブデータを移行しました`);
    })().catch(e => {
      _migrationPromise = null;
      console.warn('IndexedDB移行失敗（localStorageにフォールバック）:', e);
    });
  }
  await _migrationPromise;
}

export const savedAt = async (raw) => {
  try {
    const data = await decompressDataAsync(raw);
    const time = Date.parse(data?.timestamp || '');
    return Number.isFinite(time) ? time : -Infinity;
  } catch { return -Infinity; }
};

export async function storageGetItem(key) {
  let localValue = null;
  try { localValue = localStorage.getItem(key); } catch { /* IndexedDB が使える場合は続行 */ }
  if (useIDB) {
    try {
      const val = await idbGetItem(key);
      if (val !== null && localValue !== null) {
        return (await savedAt(localValue)) >= (await savedAt(val)) ? localValue : val;
      }
      if (val !== null) return val;
    } catch { /* fall through */ }
  }
  return localValue;
}

// ⚠ **読みと書きで対称にすること**。読み（`storageGetItem`）は IndexedDB が
//    失敗したら localStorage へ落ちるのに、書きは落ちずにそのまま throw していた。
//    `isIndexedDBAvailable()` は `typeof indexedDB` を見るだけなので、
//    **「オブジェクトはあるが open が失敗する」環境**（Firefox の `file://`、
//    Safari のプライベート、容量超過）で保存だけが丸ごと失敗する。
//    IndexedDB が駄目なら localStorage に書く。両方駄目なら初めて throw する。
export async function storageSetItem(key, value) {
  if (useIDB) {
    try {
      await idbSetItem(key, value);
      try { localStorage.removeItem(key); } catch { /* ignore */ }
      return 'IndexedDB';
    } catch (e) {
      console.warn('IndexedDBへの保存に失敗。localStorageへ切り替えます:', e);
    }
  }
  localStorage.setItem(key, value);
  return 'localStorage';
}

export async function storageRemoveItem(key) {
  let idbError = null;
  let localError = null;
  if (useIDB) {
    try { await idbRemoveItem(key); } catch (error) { idbError = error; }
  }
  try { localStorage.removeItem(key); } catch (error) { localError = error; }
  if (idbError || localError) throw idbError || localError;
}

// ============================================================
// バックアップ & 緊急保存
// ============================================================
export const backupKey = (slotIndex) => `${SAVE_SLOT_KEYS[slotIndex]}_bak`;
export const EMERGENCY_KEY = 'baseballSim_emergency';

// スロット上書き前に既存データを1世代バックアップ（破損・誤上書きからの復旧用）
export async function backupExistingSlot(slotIndex) {
  try {
    const existing = await storageGetItem(SAVE_SLOT_KEYS[slotIndex]);
    if (existing) await storageSetItem(backupKey(slotIndex), existing);
  } catch (e) { /* バックアップ失敗はセーブ本体を止めない */ }
}

// バックアップの有無・メタ情報を取得
export const getBackupInfo = async (slotIndex) => {
  try {
    const raw = await storageGetItem(backupKey(slotIndex));
    if (!raw) return null;
    return await readSaveNote(raw);
  } catch { return null; }
};

// バックアップをスロットへ復元
export const restoreBackup = async (slotIndex) => {
  try {
    const raw = await storageGetItem(backupKey(slotIndex));
    if (!raw) return { success: false, error: 'バックアップがありません' };
    await storageSetItem(SAVE_SLOT_KEYS[slotIndex], raw);
    return { success: true };
  } catch (e) {
    return { success: false, error: '復元に失敗しました: ' + e.message };
  }
};

// 保存の中の自分のチーム名（スロット一覧・緊急バックアップの表示用）
export const saveTeamName = (data) => data.seasonData?.settings?.teamNames?.[0]
  || (data.leagueConfig?.leagues || []).flatMap(l => l.teams || [])[0]
  || null;

// 緊急保存の有無・メタ情報
export const getEmergencyInfo = async () => {
  try {
    const raw = await storageGetItem(EMERGENCY_KEY);
    if (!raw) return null;
    return await readSaveNote(raw);
  } catch { return null; }
};

export const clearEmergencySave = async () => {
  try { await storageRemoveItem(EMERGENCY_KEY); } catch { /* ignore */ }
};

// ============================================================
// オートセーブ（節目で自動保存する専用スロット。手動3スロットとは別枠）
// ============================================================
export const AUTOSAVE_KEY = 'baseballSim_autosave';
// 別のゲームを始めたときに、前のゲームのオートセーブをよけておく枠
export const AUTOSAVE_PREV_KEY = 'baseballSim_autosave_prev';
const AUTOSAVE_ENABLED_KEY = 'baseballSim_autosave_enabled';

export const isAutosaveEnabled = () => {
  try {
    const v = localStorage.getItem(AUTOSAVE_ENABLED_KEY);
    return v === null ? true : v === '1'; // 既定ON
  } catch { return true; }
};
export const setAutosaveEnabled = (on) => {
  try { localStorage.setItem(AUTOSAVE_ENABLED_KEY, on ? '1' : '0'); } catch { /* ignore */ }
};

// オートセーブのメタ情報（存在チェック・表示用）。
export const getAutosaveInfo = async (key = AUTOSAVE_KEY) => {
  try {
    const raw = await storageGetItem(key);
    if (!raw) return null;
    return await readSaveNote(raw);
  } catch { return null; }
};

// 緊急保存をスロットへ書き込んで通常ロード可能にする
export const promoteEmergencyToSlot = async (slotIndex) => {
  try {
    const raw = await storageGetItem(EMERGENCY_KEY);
    if (!raw) return { success: false, error: '緊急保存がありません' };
    // ⚠ 上書きする前に、いまのスロットを1世代バックアップする（通常の保存と同じ）。
    //    以前は無言で上書きし、選んだスロットの進行が戻せなくなっていた
    await backupExistingSlot(slotIndex);
    await storageSetItem(SAVE_SLOT_KEYS[slotIndex], raw);
    return { success: true };
  } catch (e) {
    return { success: false, error: '復元に失敗しました: ' + e.message };
  }
};

// セーブスロット情報を読み取り（async版）
export const readSaveSlots = async () => {
  await ensureMigration();
  const results = [];
  for (const key of SAVE_SLOT_KEYS) {
    try {
      const savedData = await storageGetItem(key);
      if (!savedData) { results.push(null); continue; }
      const note = await readSaveNote(savedData);
      results.push(note && {
        ...note, year: note.year || 1, date: note.date || { month: 4, day: 1 },
        phase: note.phase || 'regular_season', version: note.version || 'unknown',
      });
    } catch { results.push(null); }
  }
  return results;
};

// 開いてすぐの1回は、タイトルとゲーム本体が同じ読み取りを使う（全部ほどくので重い）
let _first = null;
let _known = null;
export const firstSaveSlots = () => (_first ??= readSaveSlots().then((slots) => (_known = slots)));
export const knownSaveSlots = () => _known;
