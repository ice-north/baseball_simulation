// ドラフト会議の読み上げの言い方: 「ドラフト1位」→「第一巡選択希望選手」、「育成10位」→「育成第十巡選択希望選手」
const DIGITS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
export const kanjiNumber = (n) => `${n >= 20 ? DIGITS[Math.floor(n / 10)] : ''}${n >= 10 ? '十' : ''}${DIGITS[n % 10]}`;
export const draftCall = (round) => {
  const n = Number(round?.match(/\d+/)?.[0]) || 1;
  return `${round?.startsWith('育成') ? '育成' : ''}第${kanjiNumber(n)}巡選択希望選手`;
};
