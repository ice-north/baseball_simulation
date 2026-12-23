/** 順位の数字（1位だけ琥珀の札） */
export const Place = ({ n }) => <span className={n === 1 ? 'place-1' : 'place-n'}>{n}</span>;
