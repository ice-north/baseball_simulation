// ドラフト会議のテロップ。「第一巡選択希望選手」→ 球団 → 名前 → 守備・所属の順に、読み上げるように出す。
// 発表のボタンを押すと見出しと球団が出て、札が開くのと同時に名前が入る。次の指名まで残る（見た目は year.css の「テロップ」）
import { draftCall } from '../../season/draftCall.js';

/**
 * @param round 巡の名前（「ドラフト1位」「育成2位」）
 * @param again 外れの再指名の回数（0 なら最初の入札）
 * @param club 読み上げている球団 `{ name, short }`。まだなら null
 * @param pick 指名した選手 `{ name, position, teamName }`。選択終了なら null
 * @param open 札が開いたか
 * @param all 一斉に発表したときの球団の数（0 なら1つずつ）
 */
export default function DraftTelop({ round, again = 0, club, pick, open, all = 0, tone }) {
  return (
    <section className="draft-telop" aria-live="polite" style={tone} data-testid="draft-telop">
      <h2>{draftCall(round)}{again > 0 && <small>再指名</small>}</h2>
      {all > 0 ? <p className="telop-line"><b>{all}球団の指名が出そろいました</b></p>
        : club ? (
          <p className="telop-line" key={club.name}>
            <span className="telop-club">{club.short}</span>
            {open && (pick ? (
              <>
                <b><span className="sr-only">{pick.name}</span>{[...pick.name].map((c, i) => <i key={i} aria-hidden="true" style={{ '--i': i }}>{c === ' ' ? '\u00a0' : c}</i>)}</b>
                <span className="telop-from" style={{ '--n': pick.name.length }}><strong>{pick.position}</strong>{pick.teamName}</span>
              </>
            ) : <b>選択終了</b>)}
          </p>
        ) : <p className="telop-line is-wait">まもなく発表</p>}
    </section>
  );
}
