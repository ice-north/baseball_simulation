// ============================================================
// オンラインのリーグを日ごとに進める（検査の共通の道具）。
//
// 手続きで止まったら全員が標準案で決め、それ以外は4時間ずつ時計を進めて1日（`advanceLeagueDay`）。
// 以前は同じ繰り返しを検査ごとに書き写していた（監査 2026-11-23 の整理の候補12）。
//
// ⚠ 1日の名前（`${key}:${days}`）は乱数の種に入る（`advanceLeagueDay` → `advanceOneDay`）。
//    書き写しから移すときは前と同じ `key` にする（変えると進み方が変わり、検査の前提が崩れうる）
// ============================================================

import {
  submitPhase,
  defaultPhasePlan,
  advanceLeagueDay,
  resolvePhaseNow,
} from '../../../server/leagueEngine.mjs';
import { stoveStepKind, stepPhaseIdOf } from '../../../src/online/shared.js';
import { touchPresence } from '../../../server/social.mjs';
import { quiet } from './quiet.mjs';

/** 1日ぶん進める時計の幅（4時間。定期進行の枠を必ずまたぐ） */
export const DAY_STEP_MS = 4 * 3600000;

/**
 * 開いている手続きを、参加者の順に標準案で決める。
 * ⚠ 手続きの id は1人ずつ読み直す（前の人の決定で手続きが進むことがある）
 */
/** その球団がいま出す手続きの id（ストーブリーグで契約更改を確定する前は `…:contract`。`stepPhaseIdOf`） */
export const stepPhaseId = (league, teamName) => stepPhaseIdOf(league.phase, teamName);
/** その球団のいまの段（ストーブリーグは契約更改を確定するまで 'contract'） */
export const stepKindOf = (league, teamName) => stoveStepKind(league.phase, teamName);

/**
 * 契約更改がいま開いているか（前の形の契約更改の手続きか、ストーブリーグでまだ確定していない人が居る）。
 * 計測の道具が「1年の終わり」を見つけるのに使う（ストーブリーグの2回目の提出＝リストの段では false）
 */
export const contractOpen = (league) =>
  league.phase?.kind === 'contract' ||
  (!!league.phase?.stove && (league.members || []).some((m) => stepKindOf(league, m.teamName) === 'contract'));

/**
 * 開いている手続きの、いまの段を参加者の順に標準案で出す（`extra` で人ごとの案を足す）。
 * ⚠ ストーブリーグ（`phase.stove`）は1回目で契約更改を確定し、2回目でトライアウトのリストを出す。
 *    全員がリストを出したら（締め切りまで閉じないので）いま締め切る（`resolvePhaseNow`）
 */
export function submitDefaults(league, now, extra = {}) {
  const phase = league.phase;
  for (const m of league.members) {
    if (league.phase !== phase) break;
    submitPhase(
      league,
      m.userId,
      {
        phaseId: stepPhaseId(league, m.teamName),
        plan: { ...defaultPhasePlan(league, m.teamName), ...(extra[m.userId] || {}) },
        ready: true,
      },
      now,
    );
  }
  closeStoveIfDone(league, now);
}

/**
 * ストーブリーグ（`phase.stove`）で全員が契約更改を確定し、リストを出していれば、いま締め切る
 * （本物は締め切りまで閉じない。検査は待たずに進める）
 */
export function closeStoveIfDone(league, now) {
  if (
    league.phase?.stove &&
    league.members.every(
      (m) => stoveStepKind(league.phase, m.teamName) !== 'contract' && league.phase.submissions[m.userId]?.ready,
    )
  )
    resolvePhaseNow(league, now);
}

/** 手続き待ちのまま、標準案を出しても何も変わらないのをこの回数続けたら止める */
const STUCK_ROUNDS = 3;
/** 手続き待ちの進み具合の印（手続きの id・年と試合数・人ごとの段と出したか）。同じなら進んでいない */
export const waitingMark = (league) =>
  JSON.stringify([
    league.status,
    league.phase?.id ?? null,
    league.season?.year ?? null,
    league.season?.results?.length ?? null,
    (league.members || []).map((m) => [stepKindOf(league, m.teamName), !!league.phase?.submissions?.[m.userId]?.ready]),
  ]);

/**
 * リーグを日ごとに進める。戻り値は `{ now, days }`（進めた後の時計と、進めた日数）。
 *
 * @param league   進めるリーグ（そのまま書き換える）
 * @param opts.now      今の時計（Date か ISO の文字）
 * @param opts.key      1日の名前の頭（`${key}:${days}`）
 * @param opts.maxDays  これだけ進めたらやめる（`days` が届いたら）
 * @param opts.days     数え始め（既定 0）
 * @param opts.stop     `({ now, days }) => boolean`。真なら進めずにやめる
 * @param opts.stopFirst `stop` を手続きの決定より先に見る（既定は、手続きを決めてから見る）
 * @param opts.touch    進める前に全員を「来た」扱いにする（既定 true。来ないまま3日でおるすばんになる）
 * @param opts.afterDay `({ now, days }) => void`。1日進めるたびに呼ぶ
 */
export function runLeagueDays(
  league,
  { now, key, maxDays = Infinity, days = 0, stop = () => false, stopFirst = false, touch = true, afterDay },
) {
  let at = new Date(now);
  let stuck = 0;
  while (days < maxDays) {
    if (stopFirst && stop({ now: at, days })) break;
    if (league.status === 'waiting') {
      const before = waitingMark(league);
      quiet(() => submitDefaults(league, at.toISOString()));
      // ⚠ 手続きが進まないまま回り続けない。標準案を出しても何も変わらない（参加者が居ない・出した案が
      //    通らないなど）と、日を進めないこの枝を永久に回って検査が固まっていた（監査26）
      stuck = waitingMark(league) === before ? stuck + 1 : 0;
      if (stuck >= STUCK_ROUNDS)
        throw new Error(
          `runLeagueDays: 手続き ${league.phase?.id ?? '（無し）'} が標準案を${STUCK_ROUNDS}回出しても進まない（参加者 ${league.members.length}人・${days}日目）`,
        );
      continue;
    }
    stuck = 0;
    if (!stopFirst && stop({ now: at, days })) break;
    at = new Date(at.getTime() + DAY_STEP_MS);
    if (touch) for (const m of league.members) touchPresence(league, m.userId, at.toISOString());
    quiet(() => advanceLeagueDay(league, `${key}:${days}`, at.toISOString()));
    days++;
    afterDay?.({ now: at, days });
  }
  return { now: at, days };
}

/** 翌年に入って `games` 試合を消化するまで進める条件（`runLeagueDays` の `stop`） */
export const intoNextYear = (league, startYear, games = 20) => () =>
  league.season.year > startYear && league.season.results.length >= games;
