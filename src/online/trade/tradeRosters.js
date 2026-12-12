// トレード画面（PC）の名簿の読み込み（相手の名簿・リーグ全体の名簿・CPU球団の弱い持ち場）。入口は `src/online/TradeScreen.jsx`。
import { useRef, useContext, useMemo, useState, useEffect } from 'react';
import { useRead, ReadContext } from '../useRead.js';
import { PLAYER_GROUPS, PLAYER_KINDS } from '../playerColumns.js';
import { overallScore } from '../tryoutPlan.js';
import { leagueWeakSlots } from '../tradeThoughts.js';

// ============================================================
// 球団間のトレード（PC）。**出す選手ともらう選手を、同じ物差しで比べて決める**。
//
// 【意図】トレードで知りたいのは「この交換で自分の球団は良くなるか」と
//   「相手が受けそうか」。そのために要るのは
//   - 選手どうしを**同じ列**で比べられること（能力・今季成績・年齢・値段の段）
//   - いま誰が**スタメン・ローテ**か（出すと穴が空く）
//   - 交換のあと両球団の**人数と構成**がどうなるか（上限・投手/捕手/野手の条件）
//   以前は名前・年齢・守備位置のチェック一覧が2つ並ぶだけで（中で送る7行ぶん）、
//   選手の力も、交換で名簿がどうなるかも画面から分からなかった（2026-11-06 の指摘）。
//
// 【形】
//   - 守備位置ごと（投手・捕手・内野手・外野手）に、**自球団と相手の選手を
//     1枚の表**に並べる（スタメン設定と同じ「比べるための1枚の表」）。
//     列がそろうので、同じ守備位置の選手を上下で見比べられる。能力の高い順（`overallScore`）。
//   - 行を押すと交換案に入る／外れる（自球団の行＝出す、相手の行＝もらう）。
//   - 右の「交換案」に、選んだ選手と、交換後の両球団の人数・構成を出す。
//     名簿が成り立たない（投手・捕手が居なくなる、野手8人割れ、上限超え）なら
//     理由を出して提案できなくする。
//   - 届いた提案・出した提案は、中身を同じ列の表で比べ、交換後の名簿も出す。
//
// ⚠ 名簿が成り立つかの判定は**サーバーと同じ関数**（`trades.js` の
//    `rosterShortfall` / `rostersAfterTrade`）を使う。画面で別の式を書くと
//    規則が2か所になる。最終の判断はサーバー（`assertTradeAllowed`）で、
//    断られたらその理由が出る。
// ⚠ 並べ替えは `overallScore`（トライアウトの画面と同じ目安）。数字は出さない（アプリと同じ。
//    「総合」はCPUの値段と別物で、並べると交渉の目安を取り違える）。代わりに値段の段を出す。
// ⚠ **補強から探す**（`ReinforcePanel`）と **CPUの見込み**（`OddsMeter`）はアプリと同じ式
//    （`tradeSearch.js` ⇔ `mobile/shared/.../TradeSearch.kt`）。
// ⚠ 相手がCPU球団なら、**相手の考えていること**（`ThoughtsPanel`。弱い持ち場・
//    出しやすい括り・出し渋る括り）を交換案の脇に出す。式は `tradeThoughts.js` で、
//    **CPUが実際に使っている値**（戦力の開きと出し渋りの上乗せ）から作る。
// ⚠ **相手はCPU球団でもよい**。CPUはその場で答える（受ける／逆提案／断る）。
//    以前は参加者の球団だけを相手にしていて、1人で遊んでいる間はトレードが
//    まったく使えなかった。どちらが人でどちらがCPUかは札に出す（返事が返る
//    までの時間が全く違う）。
// ⚠ 相手の名簿は**その場で取りに行く**（`useRead('team')`）。12球団ぶんを
//    いつもビューに載せると重い。
// ⚠ 逆提案は1回だけ（`trades.js` の `canCounter`）。
// ⚠ **成立につながる操作（提案・逆提案・成立させる）は確認を1段挟む**（`DealConfirm`）。
//    CPU球団は提案した瞬間に受けることがあり、成立は取り消せない。以前は押した瞬間に
//    選手が入れ替わり、出たのも「保存しました」だけで、受けたのか断ったのかも分からなかった。
//    確認には出す・もらう選手の名前と、片側が空ならその注意を出す。
// ⚠ **相手の答えを文で出す**（`offerResultText` / `respondResultText`）。CPUの答え
//    （受けた・逆提案・断った）は命令の返事に直には載らないので、送る前と後のビューを
//    比べて言い分ける（新しい提案が残っていれば逆提案か相手の返事待ち、残っていなければ成立）。
//    断ったときはサーバーが理由を返す（`openTrade`）。
// ============================================================

export const GROUPS = PLAYER_GROUPS;

export const KINDS = PLAYER_KINDS;

export const byOverall = (a, b) => overallScore(b) - overallScore(a);

/**
 * 相手の名簿。⚠ 選んだ相手のものだけ取りに行く。
 * ⚠ **読み直しの間は前の名簿を出し続けること**。`useRead` は読み直すたびに
 *    中身を空にするので、そのままだと画面の更新のたびに相手の表が
 *    「読んでいます…」に変わり、押そうとした行が消える（実測でちらついた）。
 */
export function usePartnerRoster(view, partner) {
  const read = useRead(partner ? 'team' : null, {
    team: partner,
    revision: view.revision,
  });
  const last = useRef(null);
  const fresh = read.data?.teamName === partner ? read.data.roster : null;
  if (fresh) last.current = { partner, roster: fresh };
  const freshInfo = read.data?.teamName === partner ? read.data : null;
  if (freshInfo && last.current) last.current.info = freshInfo;
  const roster =
    fresh || (last.current?.partner === partner ? last.current.roster : null);
  const info =
    freshInfo || (last.current?.partner === partner ? last.current.info : null);
  return { roster, info, error: roster ? '' : read.error };
}

/**
 * リーグ全球団の名簿（自球団も。値段 `tradeValue` は球団の読み込みにだけ載る）。
 * ⚠ 補強ポイントと候補は11球団ぶんを比べるので、全部を読む。読めた球団から順に出し、
 *    全部を待たない（以前のアプリは読み終わるまで順位が出ず、最初の数秒は何も分からなかった）。
 * ⚠ 読みは覚え（`readCache.js`）を通すので、相手を選んだときの `usePartnerRoster` と
 *    同じ通信を2回しない（問い合わせの形 `{ team, revision }` をそろえている）。
 */
export function useLeagueRosters(view) {
  const read = useContext(ReadContext);
  const names = useMemo(() => view.teamNames || [], [view.teamNames]);
  const revision = view.revision;
  const peekAll = () =>
    Object.fromEntries(
      names
        .map((team) => [team, read?.peek?.('team', { team, revision })])
        .filter(([, data]) => data?.roster),
    );
  const [teams, setTeams] = useState(peekAll);
  const [failed, setFailed] = useState(0);
  useEffect(() => {
    if (!read) return undefined;
    let cancelled = false;
    // ⚠ 版が変わっても、新しい版がまだ読めていない球団は前の版を持ち越す
    //    （全部消すと、日付が進むたびに「相手の考えていること」と補強ポイントが
    //    一瞬「読んでいます…」に戻ってちらついた）。読めた球団から新しい版に替わる
    setTeams((old) => {
      const fresh = peekAll();
      const kept = Object.fromEntries(
        names.filter((n) => old[n] && !fresh[n]).map((n) => [n, old[n]]),
      );
      return { ...kept, ...fresh };
    });
    setFailed(0);
    // 3本ずつ読む（12本を一度に投げると、ほかの画面の読み込みが後ろで待たされる）
    const queue = [...names];
    const worker = async () => {
      while (queue.length && !cancelled) {
        const team = queue.shift();
        try {
          const data = await read('team', { team, revision });
          if (!cancelled && data?.roster)
            setTeams((old) =>
              old[team] === data ? old : { ...old, [team]: data },
            );
        } catch {
          if (!cancelled) setFailed((n) => n + 1);
        }
      }
    };
    Promise.all([worker(), worker(), worker()]);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read, names, revision]);
  return { teams, total: names.length, failed };
}

/**
 * リーグ全球団の弱い持ち場（`leagueWeakSlots`）。全球団を読み終えるまでは null。
 * ⚠ 補強から探すの「相手が欲しい持ち場」と、相手球団を選ぶ所の札で同じものを使う
 */
export function useLeagueWeak(league) {
  return useMemo(
    () =>
      leagueWeakSlots(
        Object.fromEntries(
          Object.entries(league.teams).map(([name, data]) => [name, data.roster || []]),
        ),
        // ⚠ 読めなかった球団は待たない（待つと順位と欲しい持ち場が「読んでいます」のまま止まる）。
        //    読めた球団の中で比べる（2026-11-29 監査）
        league.total - (league.failed || 0),
      ),
    [league.teams, league.total, league.failed],
  );
}
