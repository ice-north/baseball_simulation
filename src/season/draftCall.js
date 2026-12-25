// ドラフト会議の司会の言葉（テロップの上段に、読み上げの順に出す）
const DIGITS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
export const kanjiNumber = (n) => `${n >= 20 ? DIGITS[Math.floor(n / 10)] : ''}${n >= 10 ? '十' : ''}${DIGITS[n % 10]}`;
/** 「ドラフト1位」→「第一巡」、「育成10位」→「育成第十巡」 */
const roundOf = (round) => `${round?.startsWith('育成') ? '育成' : ''}第${kanjiNumber(Number(round?.match(/\d+/)?.[0]) || 1)}巡`;
export const draftCall = (round) => `${roundOf(round)}選択希望選手`;
const spoken = (name) => name.replace(/\s/g, '');

/**
 * 司会の言葉。読み上げの区切りごとの配列（画面は、この順に少しずつ出す）
 * @param scene 'start' 巡の初め / 'call' 指名の読み上げ / 'all' 一斉発表 / 'clash' 競合 / 'drawn' 抽選の結果 / 'end' 巡の終わり
 * @param info `{ again: 外れの再指名か, losers: 外れた球団の数, club: 球団, open: 名前まで読んだか, pick: { name, position, teamName } か null, count: 指名した球団の数, done: この巡で選択終了した球団の数, toIku: 本指名が終わって育成に移る所か, lots: [{ name, teams: 競合の数, club: 当たった球団 }] }`
 */
export function draftWords(scene, round, { again = false, losers = 0, club, open, pick, count, done = 0, toIku = false, lots = [] } = {}) {
  if (scene === 'start') {
    if (again) return [`抽選に外れた${losers}球団は、`, '改めて選択希望選手を指名してください。'];
    if (round === 'ドラフト1位') return ['ただいまより、', 'プロ野球ドラフト会議を行います。'];
    if (toIku) return ['全球団が選択終了となりました。', '続いて、育成選手の選択に移ります。'];
    return ['続いて、', `${roundOf(round)}の選択に移ります。`];
  }
  if (scene === 'call') {
    const head = [`${draftCall(round)}、`, `${club}、`];
    if (!open) return head;
    // 学校の名前は「〇〇高」と縮めて持っているので、読み上げでは「高校」にする
    return pick ? [...head, `${spoken(pick.name)}、`, `${pick.position}、`, `${pick.teamName.replace(/高$/, '高校')}。`] : [...head, '選択終了。'];
  }
  if (scene === 'all') {
    return [...(count > 0 ? [`${count}球団の${again ? '再指名' : draftCall(round)}が、`, '出そろいました。'] : []), ...(done > 0 ? [`${done}球団が選択終了です。`] : [])];
  }
  if (scene === 'clash') return [`${lots.map((l) => `${spoken(l.name)}選手に${l.teams}球団`).join('、')}が競合しました。`, '抽選を行います。'];
  if (scene === 'drawn') return [...lots.map((l, i) => `${spoken(l.name)}選手は${l.club}${i < lots.length - 1 ? '、' : 'が、'}`), '交渉権を獲得しました。'];
  return [`以上で、${roundOf(round)}の選択を終わります。`];
}
