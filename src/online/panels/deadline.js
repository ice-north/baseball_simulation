// 締め切りの日時の書き方。`LeaguePanels.jsx` から分けた（使う側は前と同じく `LeaguePanels.jsx` から読める）。
// ⚠ 画面の部品を読まない小さなファイルにしておく（手続き・途中参加の画面から読んでも輪にならない）
/** 締め切りの日時を日本時間で「11/8(日) 0:00」の形にする */
export function formatDeadline(iso) {
  const d = new Date(new Date(iso).getTime() + 9 * 3600000);
  if (Number.isNaN(d.getTime())) return '';
  const week = '日月火水木金土'[d.getUTCDay()];
  const minutes = String(d.getUTCMinutes()).padStart(2, '0');
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${week}) ${d.getUTCHours()}:${minutes}`;
}
