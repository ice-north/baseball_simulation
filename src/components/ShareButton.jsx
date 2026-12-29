import { PUBLIC_EDITION } from '../edition.js';
import { shareUrl } from '../season/shareText.js';
import './motion/share.css';

/** 優勝・プロ入りの画面に置く「Xでシェア」。押すと X の投稿画面が別の窓で開く（押すまで、どこへも送らない）。身内用の版は実名なので出さない */
export default function ShareButton({ text }) {
  if (!PUBLIC_EDITION || !text) return null;
  // 優勝の帯・試合の結果の帯は、押すと閉じる。ボタンを押したときは閉じない
  return <a className="share-x" href={shareUrl(text)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>Xでシェア</a>;
}
