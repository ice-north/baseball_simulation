// タイトル画面と、後ろで読み込むゲーム本体（`App.jsx`）の受け渡し。
// タイトルは本体が届く前から出ていて（`TitleHost.jsx`）、本体は届いたら自分の処理をここへ渡す（`TitleSlot`）。
// `actions`: 本体が渡した処理（まだ無ければ null）、`away`: タイトルから別の画面へ移っている
let stage = { actions: null, away: false };
const listeners = new Set();
const set = (next) => { stage = next; listeners.forEach((f) => f()); };
export const titleStage = () => stage;
export const subscribeTitle = (f) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const enterTitle = (actions) => set({ actions, away: false });
export const leaveTitle = () => set({ actions: null, away: true });
