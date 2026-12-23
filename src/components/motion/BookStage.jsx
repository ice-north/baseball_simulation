// 調べもの・設定の紙の板（資料室・セーブ＆ロード・レギュレーション・箱庭のチーム設定・マニュアル）。
// 色と表は `DataStage.jsx` と同じで、これだけが使う形は `motion/book.css`。動きは開いたときの1回だけにする
import DataStage from './DataStage.jsx';
import './year.css';
import './book.css';
import { teamTone } from '../../season/teamTone.js';

export default function BookStage({ children, className = '' }) {
  return <DataStage className={`book ${className}`}>{children}</DataStage>;
}

/** 記録がまだ無いときの1枚 */
export const Blank = ({ title, children }) => (
  <div className="bg-surface-2 book-blank"><b>{title}</b>{children && <p>{children}</p>}</div>
);

/** 優勝した球団の札（球団の色の面を斜めに切る） */
export const TeamPlate = ({ name, children }) => {
  const tone = teamTone(name);
  return <span className="team-plate" style={{ '--c': tone.solid, '--ct': tone.on }}>{name}{children}</span>;
};
