// トレード画面（PC）の確かめの帯と、申し込み・返事の結果の文。入口は `src/online/TradeScreen.jsx`。
import { teamLabel } from '../gameText.js';

export const SIDE_TEXT = { give: '出す', get: 'もらう' };

/** 選手の並びを「名前・名前」に（確認と結果の文で使う） */
const nameList = (players) => players.map((p) => p.name).join('・');

/** 結果の文の後ろに付ける「（出した選手: … ／ 来た選手: …）」 */
const dealText = (give, get) =>
  `（出した選手: ${give.length ? nameList(give) : 'なし'} ／ 来た選手: ${get.length ? nameList(get) : 'なし'}）`;

/**
 * 提案したあとの文。⚠ CPU球団の答えは返事に直には載らないので、送る前と後のビューで見分ける。
 * - 新しい提案が逆提案になって残っている → CPUの逆提案
 * - 新しい提案がそのまま残っている → 参加者の球団へ申し込んだ（相手の返事待ち）
 * - 残っていない → その場で受けた（成立）
 * 断られたときは命令が失敗して理由が返るので、ここには来ない
 */
export function offerResultText({ to, give, get, before, after }) {
  const known = new Set((before?.trades || []).map((t) => t.id));
  const fresh = (after?.trades || []).find(
    (t) => !known.has(t.id) && t.mine && t.toTeam === to,
  );
  const label = teamLabel(to);
  // ⚠ CPUの逆提案は2つの形がある（要望 #12 案B）。あと少しなら、もらう選手はそのままで出す選手を1人足してほしい形
  const added = (fresh?.offer || []).filter((p) => !give.some((g) => g.id === p.id));
  if (fresh?.countered && added.length)
    return `${label}から逆提案が届きました。もらう選手はそのままで、出す選手に「${nameList(added)}」を足してくれれば受けるそうです。上の「返事が必要な提案」で、受けるか断るかを選んでください。`;
  if (fresh?.countered)
    return `${label}から逆提案が届きました。もらう選手を「${nameList(fresh.want || []) || 'なし'}」に変えてほしいそうです。上の「返事が必要な提案」で、受けるか断るかを選んでください。`;
  if (fresh)
    return `${label}へ提案しました。相手が受けた時点で成立します（返事が来るまでは取り下げられます）。`;
  // 提案が残っていないうえに、選手が実際に動いていれば成立（読み直せなかったときは決めつけない）
  const roster = after?.roster || [];
  const moved =
    give.some((p) => !roster.some((r) => r.id === p.id)) ||
    get.some((p) => roster.some((r) => r.id === p.id));
  return moved ? `${label}が受けました。トレードが成立しました${dealText(give, get)}。` : '';
}

/** 返事をしたあとの文 */
export function respondResultText({ action, trade, partner, give, get }) {
  const label = teamLabel(partner);
  if (action === 'accept') return `トレードが成立しました${dealText(give, get)}。`;
  // ⚠ CPU球団からの提案への逆提案は、CPUがその場で答える（応じなければ命令が失敗して理由が出る）
  if (action === 'counter')
    return trade.fromCpu
      ? `${label}が逆提案を受けました。トレードが成立しました${dealText(give, get)}。`
      : `${label}へ逆提案を返しました。相手が受けた時点で成立します。`;
  if (trade.mine)
    return trade.countered
      ? `${label}の逆提案を断りました。この提案はなくなりました。`
      : `${label}への提案を取り下げました。`;
  return `${label}からの提案を断りました。`;
}

/**
 * 成立につながる操作の前の確認。出す・もらう選手と、成立したら取り消せないこと。
 * ⚠ 片側が空でも止めはしない（渡すだけ・もらうだけも提案はできる）が、注意を出す。
 */
export function DealConfirm({ give, get, note, confirmLabel, busy, onConfirm, onBack }) {
  return (
    <div className="online-trade-confirm" role="group" aria-label="トレードの確認">
      <p className="online-trade-confirm-head">この内容でよいか確かめてください</p>
      <dl>
        <div className="is-give">
          <dt>出す</dt>
          <dd>{give.length ? nameList(give) : 'なし'}</dd>
        </div>
        <div className="is-get">
          <dt>もらう</dt>
          <dd>{get.length ? nameList(get) : 'なし'}</dd>
        </div>
      </dl>
      {!give.length && (
        <p className="online-trade-warn">
          出す選手がいません。相手の選手をもらうだけの申し込みです。
        </p>
      )}
      {!get.length && (
        <p className="online-trade-warn">
          もらう選手がいません。選手を渡すだけで、代わりの選手は来ません。
        </p>
      )}
      <p>{note}</p>
      <div className="online-actions">
        <button className="online-primary" disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </button>
        <button type="button" disabled={busy} onClick={onBack}>
          戻る
        </button>
      </div>
    </div>
  );
}

/** 直前の操作の結果（相手の答え・断られた理由）。⚠ 次の操作を始めるまで残す（帯はすぐ消える） */
export function TradeResult({ result }) {
  if (!result?.text) return null;
  return (
    <p
      className={`online-trade-result ${result.ok ? '' : 'is-bad'}`}
      aria-live="polite"
    >
      {result.text}
    </p>
  );
}
