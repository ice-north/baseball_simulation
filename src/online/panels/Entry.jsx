// ============================================================
// 入口の画面（ログイン・リーグに参加）。
// `LeaguePanels.jsx` から分けた（使う側は前と同じく `LeaguePanels.jsx` から読める）。
// ============================================================
import LegalLinks from '../../components/LegalLinks.jsx';
import React, { useState } from 'react';

/**
 * リーグに参加する画面。
 *
 * ⚠ **ログイン直後の非参加者がここに来る**。参加するにはログインが要るが、
 *    ログインに参加者であることを求めると永遠に入れない（鶏と卵）。
 *    サーバーは非参加者にも `joinRequired` のビューを返す。
 * ⚠ **参加の画面でコードは聞かない**。アカウントは招待リンク（`Invites.jsx`）か
 *    管理者が Supabase で作らない限り増えない（公開サインアップは無効）ので、入口はそこで絞れている。
 * ⚠ 球団名は**表示名**として扱われる。内部の球団名は引き継いだ球団のまま
 *    （記録の選手キーまで名前で繋がっているため）。
 */
export function JoinLeague({ busy, join, logout }) {
  return (
    <section className="online-card online-login">
      <p className="online-eyebrow">JOIN</p>
      <h1>リーグに参加する</h1>
      {/* ⚠ **ここでは名前を聞かない**。始める手順は
          「参加する → セットを選ぶ → 球団名とプレイヤー名 → 決定」で、
          名前はセットの下で決める。2か所で聞くと、どちらが効くのか分からない */}
      <p>
        空いている球団のうち、下の階層で一番弱いものを引き継ぎます。
        このあと初期メンバーのセットを選び、球団名とプレイヤー名を決めます。
      </p>
      <button
        className="online-primary"
        disabled={busy}
        onClick={() => join({})}
      >
        参加する
      </button>
      <button disabled={busy} onClick={logout}>
        別のアカウントでログインし直す
      </button>
    </section>
  );
}

export function Login({ local, login, busy }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  return (
    <section className="online-card online-login">
      <p className="online-eyebrow">ONLINE LEAGUE</p>
      <h1>今日の球団を、見に行こう。</h1>
      <p>参加者みんなで育てる独立リーグ。留守の間も、ペナントは少しずつ進みます。</p>
      {local ? (
        <div className="online-actions">
          <button disabled={busy} onClick={() => login({ user: 'player1' })}>
            プレイヤー1で入る
          </button>
          <button disabled={busy} onClick={() => login({ user: 'player2' })}>
            プレイヤー2で入る
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            login({ email, password });
          }}
        >
          <label>
            メールアドレス
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            パスワード
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <button className="online-primary" disabled={busy}>
            ログイン
          </button>
        </form>
      )}
      <LegalLinks className="online-legal" />
    </section>
  );
}
