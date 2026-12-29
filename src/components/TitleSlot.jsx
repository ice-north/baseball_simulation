import { useLayoutEffect } from 'react';
import { enterTitle, leaveTitle } from './titleStage.js';

/** ゲーム本体がタイトルを出す所。描くのは `TitleHost.jsx`（本体より先に出ているものを、そのまま使い続ける） */
export default function TitleSlot(actions) {
  useLayoutEffect(() => { enterTitle(actions); });
  useLayoutEffect(() => leaveTitle, []);
  return null;
}
