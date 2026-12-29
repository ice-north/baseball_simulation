// 「Xでシェア」の文とアドレス。押す所は `components/ShareButton.jsx`（公開版だけ）
import { PUBLIC_URL } from '../edition.js';

const TAIL = 'アマチュア野球監督ゲーム NEXT STAGE';
const TAGS = ['社会人野球', '大学野球', '独立リーグ'];

/** ドラフトで指名された人数。誰も居なければ空 */
export const draftShareText = (team, count) => (count > 0 ? `${team}から${count}人がプロ入りしました。\n${TAIL}` : '');
/** リーグ優勝など。`title` は「春季リーグ優勝」「レギュラーシーズン1位」のような決まったこと */
export const titleShareText = (team, title) => `${team}が${title}を決めました！\n${TAIL}`;
/** 大会の優勝 */
export const cupShareText = (team, cup) => `${team}が${cup}で優勝しました！\n${TAIL}`;

/** X の投稿画面のアドレス（文は投稿する前に直せる） */
export const shareUrl = (text) => `https://x.com/intent/tweet?${Object.entries({ text, url: PUBLIC_URL, hashtags: TAGS.join(',') })
  .map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&')}`;
