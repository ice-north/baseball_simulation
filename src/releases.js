// 公開版の更新のお知らせ。タイトルの「更新のお知らせ」に、新しいものから並ぶ。題字の下の番号は、いちばん上の版。
// 公開版に見える変化を出すたびに、頭に1つ足す（直しは 1.0.1、追加は 1.1）。`items` は遊ぶ人の言葉で、1つ1行。
// ⚠ 実名（球団・リーグ・大会）を書かない（公開版に出る）
// 公開日は 2026-12-29（1.0）。その前に試しに出した 1.0.1・1.0.2 は 1.0 にまとめた。次の直しは 1.0.1 から
export const RELEASES = [
  { version: '1.0.6', date: '2026年12月31日', items: [
    '日程画面に「1週間」「1か月」のボタンを付けました。自分のリーグ戦をスキップしながらまとめて進み、上の帯に得点が次々に流れます。ご意見をいただいて作りました。',
    '大会・プレーオフ・夏季合宿・ドラフト会議などの前の日には自動で止まり、上の帯に理由が出ます。',
  ] },
  { version: '1.0.5', date: '2026年12月30日', items: [
    'ボタンを押したときの反応を速くしました。「1日進める」「試合スキップ」と、選手検索・能力ランキングなどの画面です。',
    'シーズンが進むほどオートセーブが重くなっていたのを直しました。続きのセーブも、開くと軽くなります。',
  ] },
  { version: '1.0.4', date: '2026年12月30日', items: [
    'ゲームのアイコンを付けました。ブラウザのタブや、スマホのホーム画面に出ます。',
  ] },
  { version: '1.0.3', date: '2026年12月29日', items: [
    '最初の読み込みを軽くしました。タイトル画面が早く出ます。',
  ] },
  { version: '1.0.2', date: '2026年12月29日', items: [
    '優勝したときとプロ入りの選手が出たときに、「Xでシェア」のボタンを付けました。',
    'タイトルの下に、ゲームの紹介とよくある質問を載せました。',
    'ページを開いてから、画面が出るまでの間に「読み込んでいます」と出るようにしました。',
  ] },
  { version: '1.0.1', date: '2026年12月29日', items: [
    'エディットの「社会人チーム設定」を「チーム名・大会名・高校名」の「社会人」にまとめました。名前・強さ・地区の変更も、チームの追加と削除も、同じ画面でできます。',
  ] },
  { version: '1.0', date: '2026年12月29日', items: [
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
