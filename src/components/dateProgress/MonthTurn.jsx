// 月の変わり目の1枚: 月の大きい字が横切り、先月の勝敗と順位の動きを1行で見せる。中身は `season/monthTurn.js`。
// 操作は止めない（押すものの上に出ても素通しで、日を進めれば消える）。
import './monthTurn.css';

export function MonthTurn({ turn }) {
  const { record, ranks } = turn;
  const move = ranks?.from ? ranks.from - ranks.to : 0;
  return (
    <div className="month-turn" role="status" data-testid="month-turn">
      <strong><b>{turn.month}</b>月</strong>
      {record && (
        <p>
          <span>{turn.last}月の成績</span>
          <b>{record.wins}勝{record.losses}敗{record.draws ? `${record.draws}分` : ''}</b>
          {ranks && (
            <em className={move > 0 ? 'is-up' : move < 0 ? 'is-down' : undefined}>
              {move !== 0 && <>{ranks.from}位<i aria-hidden="true">→</i></>}{ranks.to}位
            </em>
          )}
        </p>
      )}
    </div>
  );
}
