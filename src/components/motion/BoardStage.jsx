// 編成の表の台（紙の板）。開いたときだけ、行が選手の名札のように左から順に並ぶ。
// ⚠ 表の行は入れ替えのたびに作り直される（key に並びの番号が入っている）ので、動きを付けたままにすると毎回全部の行が動く。
//    並び終わったら `is-opening` を外す
import { useEffect, useState } from 'react';
import '../shell/paper.css';
import './home.css';

const OPEN_MS = 1100;

export default function BoardStage({ children, className = '' }) {
  const [opening, setOpening] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setOpening(false), OPEN_MS);
    return () => clearTimeout(t);
  }, []);
  return <div className={`paper paper-soft board-paper${opening ? ' is-opening' : ''} ${className}`}>{children}</div>;
}
