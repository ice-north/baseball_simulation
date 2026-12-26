// 利用規約・プライバシーポリシー・著作権表示（`public/legal.html`。一人用とオンラインで共通の1枚）へのリンク。
// 別の窓で開く（登録の途中で押しても、入力した中身が消えないように）
const PAGES = [['terms', '利用規約'], ['privacy', 'プライバシーポリシー'], ['credits', '著作権表示']];

export default function LegalLinks({ className }) {
  return (
    <p className={className}>
      {PAGES.map(([id, label]) => <a key={id} href={`./legal.html#${id}`} target="_blank" rel="noopener">{label}</a>)}
    </p>
  );
}
