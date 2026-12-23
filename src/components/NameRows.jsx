/** 球団名と略称の入力欄（レギュレーションの2つの画面で共通）。`from`〜`to` は2リーグ制のときの片側 */
export default function NameRows({ names = [], abbreviations = [], from = 0, to, onName, onAbbr }) {
  return (
    <div className="name-rows">
      {(names || []).slice(from, to).map((name, i) => {
        const index = from + i;
        return (
          <div key={index}>
            <span aria-hidden="true">{index + 1}</span>
            <input type="text" value={name} onChange={(e) => onName(index, e.target.value)} maxLength={15}
              aria-label={`${index + 1}番目のチーム名`} placeholder={`チーム${String.fromCharCode(65 + index)}`} />
            <input type="text" value={(abbreviations || [])[index] || ''} onChange={(e) => onAbbr(index, e.target.value)}
              aria-label={`${index + 1}番目の略称`} placeholder="略称" />
          </div>
        );
      })}
    </div>
  );
}
