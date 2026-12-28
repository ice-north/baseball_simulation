// 公開版の更新のお知らせ。タイトルの「更新のお知らせ」に、新しいものから並ぶ。題字の下の番号は、いちばん上の版。
// 公開版に見える変化を出すたびに、頭に1つ足す（直しは 1.0.1、追加は 1.1）。`items` は遊ぶ人の言葉で、1つ1行。
// ⚠ 実名（球団・リーグ・大会）を書かない（公開版に出る）
export const RELEASES = [
  { version: '1.0.2', date: '2026年12月28日', items: [
    '資料室のOB名鑑に、よそのチームの選手まで「教え子」と出ていたのを直しました。球界の全部も見られます。',
    '社会人野球で、1打席だけの選手が首位打者になることがあったのを直しました。',
    'ニュース・順位表・選手の経歴・試合の記録の表示を、読みやすくそろえました。',
  ] },
  { version: '1.0.1', date: '2026年12月28日', items: [
    'オートセーブを、開幕のときと約1週間ごとにしました。新しいゲームを始めても、前のゲームのオートセーブが1つ残ります。',
    'スマホで、試合の「1球」などのボタンが、いつも画面の下に出るようにしました。',
    '社会人野球と大学の全国大会でも、「次の試合まで」で進めるようにしました。',
    'スマホで名前や数字が欠けていた表を直しました。',
  ] },
  { version: '1.0', date: '2026年12月28日', items: [
    'NEXT STAGE を公開しました。',
    '大学野球・社会人野球・独立リーグの3つの球界から、監督として始められます。',
    'エディットで、チームや高校の名前・ロゴ・強さのランクを変えられます。',
  ] },
];
export const PUBLIC_VERSION = RELEASES[0].version;

/** 意見・不具合を受け取る問い合わせフォーム（`public/legal.html` と同じ） */
export const FEEDBACK_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSdIfrOX8M4RBa66aDgeYzwReL8ubddNVMw9vH0Cy0IG1ZVofQ/viewform';

const SEEN = 'baseballSim_release_seen';
/** まだ見ていない版があるか。初めて来た人には出さない（その版から遊ぶので、お知らせることが無い） */
export function hasUnseenRelease() {
  try {
    const seen = localStorage.getItem(SEEN);
    if (seen === null) markReleaseSeen();
    return seen !== null && seen !== PUBLIC_VERSION;
  } catch { return false; }
}
export const markReleaseSeen = () => { try { localStorage.setItem(SEEN, PUBLIC_VERSION); } catch { /* 覚えられなくても遊べる */ } };
