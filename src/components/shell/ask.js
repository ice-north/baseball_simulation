// 確認と知らせの窓（一人用）。ブラウザ標準の `confirm`・`alert` の代わり。
//   if (!await ask({ title: 'ロードしますか？', detail: '…', yes: 'ロードする' })) return;
//   tell('保存しました');  tell('設定を直してください', ['…', '…']);
// 言葉は確認の帯（`ConfirmBar.jsx`）とそろえる: 問い「〜しますか？」・決める「〜する」・やめる「やめる」。
// 描くのは `AskHost.jsx`（`main.jsx` に1つ）。置いていない所（オンライン・検査）では標準の窓に任せる。
let queue = [];
const listeners = new Set();
const emit = () => listeners.forEach((f) => f());
const text = (detail) => (Array.isArray(detail) ? detail.join('\n') : detail || '');

function open(item) {
  if (listeners.size === 0) {
    const message = [item.title, text(item.detail)].filter(Boolean).join('\n');
    if (typeof window === 'undefined') return Promise.resolve(false);
    if (item.kind === 'ask') return Promise.resolve(window.confirm(message));
    window.alert(message);
    return Promise.resolve(true);
  }
  // 同じ窓をもう一度頼まれたら、開いているものの答えを返す（二重に出さない）
  const same = queue.find((q) => q.kind === item.kind && q.title === item.title);
  if (same) return same.promise;
  const entry = { ...item, detail: text(item.detail) };
  entry.promise = new Promise((resolve) => { entry.resolve = resolve; });
  queue = [...queue, entry];
  emit();
  return entry.promise;
}

/** 確認する。`danger` は消す・戻せない操作の赤いボタン */
export const ask = ({ title, detail, yes = '進む', no = 'やめる', danger = false }) => open({ kind: 'ask', title, detail, yes, no, danger });
/** 知らせる（ボタンは「閉じる」だけ） */
export const tell = (title, detail) => open({ kind: 'tell', title, detail });

export const currentAsk = () => queue[0] || null;
export const answerAsk = (entry, value) => {
  if (queue[0] !== entry) return;
  queue = queue.slice(1);
  entry.resolve(value);
  emit();
};
export const subscribeAsk = (f) => { listeners.add(f); return () => { listeners.delete(f); }; };
