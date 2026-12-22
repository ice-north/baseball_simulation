// 見せ終えたシーズンの節目（開幕・優勝の帯）。画面を離れて戻っても（采配の試合など）、同じものを2度見せない。
// タイトルへ戻ったら忘れる（同じ球団で始め直したときに、また見せるため）
export const seenMoments = new Set();
export const forgetMoments = () => seenMoments.clear();
