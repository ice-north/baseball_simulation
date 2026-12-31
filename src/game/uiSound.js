// 押したときの効果音（一人用）。音のファイルは持たず、その場で短い音を作る。
// どこを押したかで4種類: 決定（次へ進むボタン）・切り替え（左メニューとタブ）・戻る（閉じる・やめる）・普通。
const KEY = 'baseballSim_ui_sound';

export function isUiSoundOn() {
  try { return localStorage.getItem(KEY) !== '0'; } catch { return true; }
}
export function setUiSoundOn(on) {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* ignore */ }
}

// 音の並び: [波の形, 始まりの高さ, 終わりの高さ, 遅れ(秒), 長さ(秒), 大きさ]
export const UI_TONES = {
  tap: [['sine', 640, 420, 0, 0.05, 0.16]],
  move: [['triangle', 900, 1100, 0, 0.04, 0.09]],
  decide: [['triangle', 660, 660, 0, 0.06, 0.13], ['triangle', 990, 990, 0.055, 0.11, 0.13]],
  back: [['sine', 520, 300, 0, 0.08, 0.16]],
};

/** 音を予約する。`ctx` は AudioContext（検査では OfflineAudioContext） */
export function scheduleTone(ctx, kind, at) {
  for (const [type, from, to, delay, length, volume] of UI_TONES[kind]) {
    const t = at + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + length);
    // 立ち上がりを 4ms 取る（いきなり鳴らすとプツッと雑音が入る）
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + length + 0.01);
  }
}

/** 押したものの音の種類。鳴らさないものは null */
export function toneKindOf({ className = '', text = '', label = '', inNav = false, disabled = false }) {
  if (disabled || /cursor-not-allowed/.test(className)) return null;
  if (/^[✕×]|^←|閉じる|キャンセル|やめる|戻る/.test(text.trim()) || /閉じる/.test(label)) return 'back';
  // ドラフト会議の「発表」「次のラウンドへ」は .btn-primary ではなく直に色を塗っている
  if (/\bbtn-(primary|warn|danger)\b|\bbg-(red|blue)-600\b.*\bfont-bold\b/.test(className)) return 'decide';
  if (inNav || /\bseg(-on)?\b/.test(className)) return 'move';
  return 'tap';
}

let ctx = null;
let lastAt = 0;

const context = () => (ctx ??= new (window.AudioContext || window.webkitAudioContext)());

/** 音の用意を先に済ませる（遅いスマホで0.1秒以上かかり、最初に押したボタンの反応が遅れた） */
export function warmUiSound() {
  if (ctx || !isUiSoundOn()) return;
  try { context(); } catch { /* 鳴らせない環境 */ }
}

/** ⚠ 押した操作の中から呼ぶ（ブラウザは、押す前の音を止める）。鳴らせない環境では黙って何もしない */
export function playUiTone(kind) {
  if (!kind || !isUiSoundOn()) return;
  // ラベルを押すと中のチェック欄にも click が届くので、続けて2回は鳴らさない
  const now = performance.now();
  if (now - lastAt < 40) return;
  lastAt = now;
  try {
    context();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    scheduleTone(ctx, kind, ctx.currentTime);
  } catch { /* 音が出せないだけなので、遊ぶのは止めない */ }
}
