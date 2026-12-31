// シーズンの節目を動きで見せる: 開幕の日の帯と、自分のリーグの優勝が決まったときの帯（自分の球団なら紙吹雪）、月の変わり目の1枚。
// 何を見せるかは `season/dayStory.js` の `openingOf`・`leagueCrown`、動きは `motion/motion.css`。
import { useEffect, useMemo, useState } from 'react';
import { getTeamAbbreviation } from '../../teams-data.js';
import { leagueCrown, openingOf } from '../../season/dayStory.js';
import { monthTurn } from '../../season/monthTurn.js';
import { MonthTurn } from './MonthTurn.jsx';
import { seenMoments } from './seenMoments.js';
import { FlashBand } from '../motion/FlashBand.jsx';
import ShareButton from '../ShareButton.jsx';
import { titleShareText } from '../../season/shareText.js';
import { useKeyAction } from '../useKeyAction.js';

const CROWN_MS = 9000;
const OPENING_MS = 2200;
const MONTH_MS = 2700;
const COLORS = ['#facc15', '#22d3ee', '#f87171', '#ffffff', '#4ade80'];
// 紙吹雪の置き方（乱数は引かない。試合の計算の乱数と混ざらないように、番号から決める）
const BITS = Array.from({ length: 40 }, (_, i) => ({
  '--x': (i * 37) % 100, '--d': ((i * 53) % 100) / 80, '--r': `${360 + ((i * 97) % 720)}deg`, '--c': COLORS[i % COLORS.length],
}));

const daysFrom = (a, b) => (Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86400000;

/** `hidden`: 窓や試合の結果が出ている間は待つ。`skip`: 開発用の早送りの間は見せずに済ませる。`quick`: 1週間・1か月をまとめて進めている間（優勝だけ見せる）。`busy`: 日を進めている途中（月の1枚は止まってから出す） */
export function SeasonMoments({ seasonData, rows, userTeamName, hidden, busy, skip, quick, onCrownOpen }) {
  const [crown, setCrown] = useState(null);
  const [opening, setOpening] = useState(null);
  const [turn, setTurn] = useState(null);
  const { schedule, currentDate } = seasonData;
  const crownNow = useMemo(() => leagueCrown(seasonData, rows, userTeamName),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [schedule, seasonData.standings, userTeamName]);
  const openingNow = useMemo(() => openingOf(seasonData),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [schedule, currentDate]);

  // 帯が出たまま日が進んだら畳む（「1日進める」にフォーカスがあると、Space はボタンが受け取る）。次の effect より前に置く
  useEffect(() => { setCrown(null); setTurn(null); }, [currentDate]);
  useEffect(() => {
    if (!crownNow || seenMoments.has(crownNow.key)) return;
    seenMoments.add(crownNow.key);
    // 優勝の決まった日の翌日まで。後の日のセーブを開いたときは出さない
    if (!skip && daysFrom(crownNow.date, currentDate) <= 1) setCrown(crownNow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crownNow?.key]);
  useEffect(() => {
    if (!openingNow || seenMoments.has(openingNow.key)) return;
    seenMoments.add(openingNow.key);
    if (!skip && !quick) setOpening(openingNow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openingNow?.key]);

  const crownOpen = !!crown && !hidden;
  const openingOn = !!opening && !hidden && !crownOpen;
  // 月の1枚は、ほかに何も出ていないときだけ。開いて最初の月（ロードした月）は見せずに覚える
  const monthKey = `month-${currentDate.year}-${currentDate.month}`;
  const calm = !hidden && !busy && !crownOpen && !openingOn;
  useEffect(() => {
    if (!(calm || skip || quick) || seenMoments.has(monthKey)) return;
    const first = !seenMoments.has('month');
    seenMoments.add('month').add(monthKey);
    if (!first && !skip && !quick) setTurn(monthTurn(seasonData, rows, userTeamName));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthKey, calm, skip, quick]);
  const turnOn = !!turn && calm;
  useEffect(() => {
    if (!turnOn) return undefined;
    const t = setTimeout(() => setTurn(null), MONTH_MS);
    return () => { clearTimeout(t); setTurn(null); };
  }, [turnOn]);
  // 出ている間は、Space の「1日進める」を止めてもらう（最初の1回は帯を閉じるのに使う）
  useEffect(() => {
    onCrownOpen(crownOpen);
    if (!crownOpen) return undefined;
    const t = setTimeout(() => setCrown(null), CROWN_MS);
    // 窓が開いて隠れたら、そこで終わりにする（閉じた後に頭からやり直さない）
    return () => { clearTimeout(t); setCrown(null); };
  }, [crownOpen, onCrownOpen]);
  useEffect(() => {
    if (!openingOn) return undefined;
    const t = setTimeout(() => setOpening(null), OPENING_MS);
    return () => { clearTimeout(t); setOpening(null); };
  }, [openingOn]);
  useKeyAction((e) => {
    if (e.key !== ' ' && e.key !== 'Enter' && e.key !== 'Escape') return false;
    setCrown(null);
    return true;
  }, crownOpen);

  if (openingOn) return <FlashBand flash={{ ...opening, big: true }} />;
  if (turnOn) return <MonthTurn turn={turn} />;
  if (!crownOpen) return null;
  const record = `${crown.wins}勝${crown.losses}敗${crown.draws ? `${crown.draws}分` : ''}`;
  return (
    <div className={`crown-band${crown.own ? ' is-own' : ''}`} role="status" data-testid="crown-band" onClick={() => setCrown(null)}>
      {crown.own && <div className="crown-bits" aria-hidden="true">{BITS.map((style, i) => <i key={i} style={style} />)}</div>}
      <p>{crown.title}</p>
      <h2 aria-label={crown.team}>
        {[...(crown.own ? crown.team : getTeamAbbreviation(crown.team))].map((c, i) => <span key={i} style={{ '--i': i }} aria-hidden="true">{c}</span>)}
      </h2>
      <small>{record}{!crown.own && crown.ownRank && `　（${getTeamAbbreviation(userTeamName)}は${crown.ownRank}位）`}</small>
      {crown.own && <ShareButton text={titleShareText(crown.team, crown.title)} />}
      <button type="button" onClick={() => setCrown(null)} aria-label="閉じる">✕</button>
    </div>
  );
}
