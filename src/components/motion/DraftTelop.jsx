// ドラフト会議のテロップ。上段に司会の言葉を読み上げの順に出し、下段に球団 → 名前 → 守備・所属を大きく出す。
// 発表のボタンを押すと球団まで、札が開くのと同時に名前から先が入る。次の指名まで残る（見た目は year.css の「テロップ」）

/**
 * @param words 司会の言葉（`draftWords` の配列） / wordsKey: 話が変わったら変わる鍵 / wait: 話し始めるまでの秒数
 * @param line 下段を出すか（競合の板が出ている間は上段だけ）
 * @param club 読み上げている球団 `{ name, short }`。まだなら null
 * @param pick 指名した選手 `{ name, position, teamName }`。選択終了なら null / open: 札が開いたか
 * @param again 外れの再指名か / all: 一斉に発表したときの1行（無ければ1つずつ）
 * @param title 発表の前に下段へ大きく出す節目の言葉（育成に移る所）
 */
export default function DraftTelop({ words, wordsKey, wait = 0, line = true, again = false, club, pick, open, all, title, tone }) {
  return (
    <section className="draft-telop" style={tone} data-testid="draft-telop">
      <p className="telop-words" key={wordsKey} aria-live="polite" style={{ '--wait': `${wait}s` }}>
        <small>司会</small>
        {/* 球団までを先に、名前から先は札が開いてから話す（後から足した分だけが動く） */}
        <span>{words.map((w, i) => <span key={i} style={{ '--i': club && i >= 2 ? i - 2 : i }}>{w}</span>)}</span>
        {again && <em>再指名</em>}
      </p>
      {line && (all ? <p className="telop-line"><b>{all}</b></p>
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
        ) : title ? <p className="telop-line is-title"><b>{title}</b></p>
          : <p className="telop-line is-wait">まもなく発表</p>)}
    </section>
  );
}
