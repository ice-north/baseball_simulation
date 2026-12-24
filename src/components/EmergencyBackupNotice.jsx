import { ask } from './shell/ask.js';
import './shell/ask.css';
import React from 'react';

// 緊急バックアップ（前回アプリが途中で止まったときの保存）を戻す欄。
// タイトル画面とセーブ＆ロード画面の2箇所に出る。
//
// ⚠ 以前は2箇所に別々に書かれていて、どちらも次の状態だった:
//   - モードが内部の名前のまま（「university」）
//   - いつの保存かが出ない（タイトル画面）
//   - 復元先のスロットにいま何が入っていて、何を上書きするのかが出ない
//   - 「破棄」が確認なしで、押すとその場で消えて戻せない
//   言葉と確認の出し方をそろえるため、1つの部品にしてある。
// 見た目は `shell/ask.css` の `.rescue`（紙の札なので、どの地色の上でも読める）。`className` は余白だけ。

const MODE_LABEL = {
  normal: '独立リーグ',
  independent: '独立リーグ',
  corporate: '社会人野球',
  university: '大学野球',
  sandbox: '箱庭',
};

const fmtTime = (ts) => {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};

// スロット1件の中身を1行で（「2年目 5/1 法政大学」）
export const slotSummary = (slot) => {
  if (!slot) return '空き';
  const date = slot.date ? ` ${slot.date.month}/${slot.date.day}` : '';
  return `${slot.year}年目${date}${slot.teamName ? ` ${slot.teamName}` : ''}`;
};

const EmergencyBackupNotice = ({ info, saveSlots = [], onRestore, onDiscard, className = '' }) => {
  const what = [
    MODE_LABEL[info.gameMode] || null,
    info.year ? `${info.year}年目${info.date ? ` ${info.date.month}月${info.date.day}日` : ''}` : null,
    info.teamName || null,
  ].filter(Boolean).join('・');
  const when = fmtTime(info.timestamp);

  const restore = async (i) => {
    const slot = saveSlots[i];
    const yes = await ask({
      title: slot ? `スロット${i + 1}を上書きして、続きから遊びますか？` : `スロット${i + 1}に入れて、続きから遊びますか？`,
      detail: slot ? `いまの中身: ${slotSummary(slot)}\n上書きする前の内容は、セーブ＆ロードの「1つ前のセーブに戻す」で戻せます。` : '',
      yes: '続きから遊ぶ',
    });
    if (!yes) return;
    onRestore(i);
  };
  const discard = async () => {
    if (!await ask({ title: '緊急バックアップを捨てますか？', detail: '捨てたものは戻せません。', yes: '捨てる', danger: true })) return;
    onDiscard();
  };

  return (
    <section className={`rescue ${className}`}>
      <h2>緊急バックアップが見つかりました</h2>
      <p>
        前回アプリが途中で止まったときの進行データです。
        {what && <><br /><b>{what}</b></>}
        {when && <span className="tabular-nums">（{when} に保存）</span>}
      </p>
      <p>戻す先のスロットを選んでください。</p>
      <ul>
        {[0, 1, 2].map(i => (
          <li key={i}>
            <button type="button" onClick={() => restore(i)}>
              <b>スロット{i + 1}へ復元</b>
              <span>{saveSlots[i] ? `上書き: ${slotSummary(saveSlots[i])}` : '空き'}</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={discard} className="rescue-drop">捨てる</button>
    </section>
  );
};

export default EmergencyBackupNotice;
