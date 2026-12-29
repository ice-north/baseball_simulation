// ============================================================
// クラッシュ復旧用スナップショット提供 - src/game/crashRecovery.js
//
// App が現在のゲーム状態を返す関数を登録しておき、Error Boundary が
// クラッシュ時にそれを呼んで緊急保存できるようにする軽量な橋渡し。
// （Error Boundary は App の React state に直接アクセスできないため）
// ============================================================

let _provider = null;

// App が現在の gameState を返す関数を登録する。
export function setGameSnapshotProvider(fn) {
  _provider = fn;
}

// 緊急保存を書く処理（`saveSystem.js` の saveEmergency）。App が登録する。
// ⚠ Error Boundary から saveSystem を直に読むと、選手名の表などの大きなものがタイトルの読み込みに入る
let _saver = null;
export function setEmergencySaver(fn) { _saver = fn; }
export const saveEmergencyNow = (snap) => (_saver ? _saver(snap) : null);

// クラッシュ時に現在の gameState を取得（失敗しても例外を投げない）。
export function getGameSnapshot() {
  try {
    return _provider ? _provider() : null;
  } catch {
    return null;
  }
}
