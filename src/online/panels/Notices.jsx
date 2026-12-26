// ============================================================
// リーグ便り（ドラフト・トライアウト・昇降格・トレードのお知らせと過去の最終順位）。
// `LeaguePanels.jsx` から分けた（使う側は前と同じく `LeaguePanels.jsx` から読める）。
// ============================================================
import React, { useEffect, useState } from 'react';
import { teamShort, teamLabel } from '../gameText.js';
import { ShowMore } from '../PageNav.jsx';
import { PYRAMID_LEAGUES } from '../pyramidLeague.js';

/**
 * お知らせの種類ごとの見出し。
 * ⚠ **種類を足したらここにも足すこと**。昇降格（`promotion`）は
 *    `picks` ではなく `moves` を持つので、`noticeItems` も合わせて見る。
 *    以前は `n.picks.length` を直接読んでいて、1年目の終わりに
 *    昇降格のお知らせが入るとリーグ便りごと画面が落ちていた。
 */
const NOTICE_LABELS = {
  // リーグ全体で年0〜5人のプロ指名（`server/proDraft.mjs`）。外していた頃より前の年度の
  // お知らせも同じ種類で残っている
  draft: 'プロ野球ドラフト',
  tryout: 'トライアウト',
  promotion: '昇格・降格',
  trade: 'トレード',
};
const noticeItems = (notice) => notice?.picks || notice?.moves || [];
const leagueName = (id) =>
  PYRAMID_LEAGUES.find((league) => league.id === id)?.name || id;
const tierOf = (id) =>
  PYRAMID_LEAGUES.find((league) => league.id === id)?.tier ?? 0;
const isPromotion = (move) => tierOf(move.to) < tierOf(move.from);

// リーグ便りに最初に出す人数と「続きを表示」で足す数（X1。ページ送りはやめた）
const NEWS_STEP = 8;
export function Notices({ view, compact = false }) {
  const [selected, setSelected] = useState('notice:0');
  const [shown, setShown] = useState(NEWS_STEP);
  const [kind, index] = selected.split(':');
  const notice = view.notices[Number(index)];
  const history = view.history[Number(index)];
  const picks = kind === 'notice' ? noticeItems(notice) : [];
  const label = compact ? teamShort : teamLabel;
  useEffect(() => {
    if (!view.notices.length && !view.history.length) return;
    if ((kind === 'notice' && !notice) || (kind === 'history' && !history)) {
      setSelected(view.notices.length ? 'notice:0' : 'history:0');
      setShown(NEWS_STEP);
    }
  }, [kind, notice, history, view.notices.length, view.history.length]);
  return (
    <section className="online-card">
      <h2>リーグ便り</h2>
      {view.notices.length + view.history.length ? (
        <>
          <label className="online-sr-only" htmlFor="online-news-select">
            見るお知らせ
          </label>
          <select
            id="online-news-select"
            value={selected}
            onChange={(e) => {
              setSelected(e.target.value);
              setShown(NEWS_STEP);
            }}
          >
            {view.notices.map((n, i) => (
              <option key={`n:${i}`} value={`notice:${i}`}>
                {n.year}年 {NOTICE_LABELS[n.type] || 'お知らせ'}
                （{noticeItems(n).length}
                {n.type === 'promotion' ? '球団' : '人'}）
              </option>
            ))}
            {view.history.map((h, i) => (
              <option key={`h:${i}`} value={`history:${i}`}>
                {h.year}年の最終順位
              </option>
            ))}
          </select>
          {kind === 'notice' ? (
            <>
              <div
                className={`online-news-list ${compact ? 'is-compact' : ''}`}
              >
                {picks.slice(0, shown).map((p, j) =>
                  notice?.type === 'promotion' ? (
                    <article key={j}>
                      <b>{label(p.teamId)}</b>
                      <span>
                        {leagueName(p.from)} → {leagueName(p.to)}
                        {isPromotion(p) ? '（昇格）' : '（降格）'}
                      </span>
                    </article>
                  ) : (
                    <article key={j}>
                      <b>
                        {typeof p.round === 'number' ? `${p.round}巡` : p.round}{' '}
                        {p.name}
                        {/* ドラフトは元の球団も出す（どこから抜かれたか） */}
                        {notice?.type === 'draft' && p.npbTeam && p.team ? `（${teamShort(p.team)}）` : ''}
                      </b>
                      <span>→ {p.npbTeam || label(p.team)}</span>
                    </article>
                  ),
                )}
              </div>
              <ShowMore shown={shown} count={picks.length} step={NEWS_STEP} setShown={setShown} />
            </>
          ) : (
            history?.standings.map((s, i) => (
              <p className="online-history-row" key={s.team}>
                {i + 1}. {teamLabel(s.team)}　{s.wins}勝{s.losses}敗
              </p>
            ))
          )}
        </>
      ) : (
        <p>リーグの動きがここに届きます。</p>
      )}
    </section>
  );
}
