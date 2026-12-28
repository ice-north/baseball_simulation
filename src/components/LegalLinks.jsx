// 利用規約・プライバシーポリシー・著作権表示（`public/legal.html`。一人用とオンラインで共通の1枚）へのリンク。
// 1枚のページなので入口も1つ（3つに分けない＝2026-12-28）。中身が分かるように、名前は3つとも出す。
// 別の窓で開く（登録の途中で押しても、入力した中身が消えないように）
export default function LegalLinks({ className }) {
  return <p className={className}><a href="./legal.html" target="_blank" rel="noopener">利用規約・プライバシーポリシー・著作権表示</a></p>;
}
