// 参加者・管理者の命令の表（`LeagueService.command` が使う）。
//
// 命令ごとの決まりを1か所に置く。以前は `leagueService.mjs` の約450行の if の連鎖に中身があり、
// 命令ごとの属性（世界を読むか・版を見るか・提出物の形を見るか・索引を作り直すか）が
// 4つの一覧に散っていて、命令を足すたびに全部へ書き足す必要があった。
//
// 属性:
// - `full`: 世界（リーグ外の球団・高校生の母集団など）を必ず読む。保存側は最初から全体を読む。
//   ⚠ ここに無い命令も、世界に触れば保存側が全体で読み直してやり直すので正しさは崩れない。
//      付けるのはやり直しの1回ぶん（数秒）を省くためだけ（`server/storage/snapshotParts.mjs`）
// - `member: false`: 参加者でなくても通す（`create`・`join`）。ほかは参加者だけ、来た時刻を付けてから回す
// - `versioned`: リーグの版を確かめてから回す（`assertLeagueVersion`）
// - `objectPayload`: 提出物（`payload`）がオブジェクトであること
// - `archiveUnchanged`: 選手・試合の記録の索引が変わらない（保存側が索引の作り直しを省く）。
//   関数なら `run` の戻り値を受けて決める
// - `run(ctx)`: 中身。`ctx` は `{ service, bundle, l, userId, command, now }`。
//   参加者の命令は回したあとに `revision` を1つ上げる（`LeagueService.command`）
// - `reset`・`migrate` は版の照合・移行の前に扱うので `run` を持たない（`LeagueService.command` の頭）
//
// ⚠ 命令を足したら、済んだときの文（`src/online/OnlineApp.jsx` の `COMMAND_MESSAGES`）と
//    処理の時間の画面の名前（`src/online/serverTimings.js` の `SAVE_WHAT`）も足す
//    （`online-panels-render-check`・`online-timings-check` がこの表の名前で確かめる）
import { isDeepStrictEqual } from 'node:util';
import { gzipSync, gunzipSync } from 'node:zlib';
import { applyJoin, applyProfile } from '../src/online/membership.js';
import { requireOnline, nextProgressionAt, assertLeagueVersion, stepSubmissionOf } from '../src/online/shared.js';
import { isCurrent, migrateLeague } from '../src/online/leagueMigration.js';
import { projectLineup } from './projection.mjs';
import { saveLineup } from './lineupCommand.mjs';
import { setStarterPick } from './starterPicks.mjs';

const clone = (value) => structuredClone(value);
// ⚠ **バックアップは圧縮した文字列で持つ**。リーグ（世界の写し込み）をそのまま
//    抱えると、操作のたびに読み書きする一式が倍の大きさになり、
//    取り込み・書き出しの時間とメモリも倍かかっていた。
//    文字列なら JSON の読み書きは一瞬で、中身は復元のときだけ開く。
//    以前の形（`backup.league` に生のリーグ）もそのまま読める。
const packBackup = (league, takenAt) => ({
  packed: gzipSync(JSON.stringify(league)).toString('base64'),
  takenAt,
});
const unpackBackup = (backup) =>
  typeof backup?.packed === 'string'
    ? JSON.parse(gunzipSync(Buffer.from(backup.packed, 'base64')).toString())
    : clone(backup?.league);

const COMMANDS = {
  // 全データのリセット・新しい形への取り込みは `LeagueService.command` の頭で扱う
  reset: { full: true },
  migrate: {},
  create: {
    full: true,
    member: false,
    async run({ service, bundle, l, userId, now }) {
      requireOnline(
        userId === service.adminId && !l,
        'リーグを作成できません',
        403,
      );
      bundle.league = await service.engine((engine) =>
        // ⚠ 作成時の参加者は**管理者1人**。以降はログインした人が空き球団に入る
        engine.createLeague({
          members: service.members.length
            ? service.members
            : [{ userId: service.adminId, label: '管理者' }],
          now,
          // ⚠ **作るたびに違う世界にする**（いしだ要望: 土地と愛称の幅）。
          //    種を既定値のままにすると、どのリーグも同じ12球団になり、
          //    名前の候補を増やしても出てくる顔ぶれが変わらない
          seed: engine.worldSeedFromTime(now),
        }),
      );
    },
  },
  join: {
    member: false,
    run({ l, userId, command, now }) {
      // ⚠ **参加者チェックより前に置くこと**。参加する人はまだ参加者ではない
      requireOnline(l, 'リーグがまだありません', 409);
      assertLeagueVersion(l);
      applyJoin(l, {
        userId,
        teamName: command.payload?.teamName,
        now,
      });
      l.revision++; // ⚠ 上と同じ理由
    },
  },
  submit: {
    // 提出は手続きの案を確かめるのに世界を読み込む（`submitPhase` → `loadLeagueWorld`）
    full: true,
    versioned: true,
    objectPayload: true,
    async run({ service, l, userId, command, now }) {
      requireOnline(
        Object.hasOwn(command.payload, 'baseSubmission'),
        '画面を再読み込みしてから提出してください',
        400,
        'edit_base',
      );
      // ⚠ ビューの `phase.submission` と同じ関数で比べる（ストーブリーグの契約更改の段は下書き。`stepSubmissionOf`）
      const submitted = stepSubmissionOf(
        l.phase,
        userId,
        l.members?.find((m) => m.userId === userId)?.teamName,
      );
      requireOnline(
        isDeepStrictEqual(
          JSON.parse(JSON.stringify(submitted)),
          command.payload.baseSubmission,
        ),
        '保存済みの提出が更新されています。最新の提出を読み直してください',
        409,
        'edit_conflict',
      );
      await service.engine((engine) =>
        engine.submitPhase(l, userId, command.payload, now),
      );
    },
  },
  lineup: {
    versioned: true,
    objectPayload: true,
    // ⚠ 編成の保存は選手・試合の記録の索引に関わらない（球団の索引は今の起用を含むので保存側が作り直す）
    archiveUnchanged: true,
    run({ l, userId, command }) {
      requireOnline(
        command.payload.baseLineup &&
          typeof command.payload.baseLineup === 'object',
        '画面を再読み込みしてから編成を保存してください',
        400,
        'edit_base',
      );
      const member = l.members.find((m) => m.userId === userId);
      const currentLineup = JSON.parse(
        JSON.stringify(projectLineup(l.game.teams[member.teamName])),
      );
      requireOnline(
        isDeepStrictEqual(currentLineup, command.payload.baseLineup),
        // ⚠ 取り消しのボタンは画面ごとに名前が違う（PCの各ページとスマホの「打順」は
        //    「変更を取り消す」、スマホの投手起用（全画面の編成）は閉じて開き直す）。
        //    どの画面から保存しても分かる案内にする
        '編成がほかの画面で更新されています。PCの各ページとスマホの「打順」は「変更を取り消す」、スマホの投手起用（全画面）は閉じて開き直して、最新の編成から編集し直してください',
        409,
        'edit_conflict',
      );
      saveLineup(l, userId, command.payload);
    },
  },
  pause: {
    run({ service, l, userId }) {
      requireOnline(
        userId === service.adminId && l.status === 'running',
        '進行中に管理者が停止してください',
        403,
      );
      l.status = 'paused';
      l.nextAdvanceAt = null;
    },
  },
  resume: {
    versioned: true,
    run({ service, l, userId, now }) {
      requireOnline(
        userId === service.adminId && ['paused', 'error'].includes(l.status),
        '再開できません',
        403,
      );
      l.status = l.phase ? 'waiting' : 'running';
      l.nextAdvanceAt = l.phase ? null : nextProgressionAt(now);
      delete l.error;
    },
  },
  backup: {
    full: true,
    run({ service, bundle, l, userId, now }) {
      requireOnline(
        userId === service.adminId && l.status !== 'running',
        '進行を停止してからバックアップしてください',
        403,
      );
      bundle.backup = packBackup(l, now);
    },
  },
  restore: {
    full: true,
    run({ service, bundle, l, userId }) {
      requireOnline(
        userId === service.adminId &&
          ['paused', 'error'].includes(l.status) &&
          bundle.backup,
        '停止中に保存済みバックアップを復元できます',
        409,
      );
      const revision = l.revision;
      // ⚠ **古い版で取ったバックアップは移行してから戻す**。版を上げたあとに
      //    復元すると、以前は「バージョンが対応していません」で必ず失敗した。
      //    直せない版（作り直すしかない形）は従来どおり断る。
      const restored = unpackBackup(bundle.backup);
      if (restored && !isCurrent(restored))
        migrateLeague(restored, { now: service.clock() });
      assertLeagueVersion(restored);
      bundle.league = restored;
      bundle.league.revision = revision;
      bundle.league.status = bundle.league.phase ? 'waiting' : 'paused';
      bundle.league.nextAdvanceAt = null;
      // 復元前の操作を再実行させない。過去のログイン権限を復活させない。
    },
  },
  profile: {
    run({ l, userId, command, now }) {
      // ⚠ 参加のときしか名前を付けられず、管理者には機会すら無かった
      applyProfile(l, {
        userId,
        // ⚠ 画面とアプリは地域名とチーム名を分けて送る（いしだ 2026-11-20・要望 #13）。
        //    更新していない古いアプリは `teamName` だけ送ってくるので、どちらも受ける
        teamName: command.payload?.teamName,
        cityName: command.payload?.cityName,
        nickname: command.payload?.nickname,
        region: command.payload?.region,
        playerName: command.payload?.playerName,
        comment: command.payload?.comment,
        // 球団ロゴ（null は自動に戻す。送ってこなければ触らない）
        logo: command.payload?.logo,
        now,
      });
    },
  },
  staffModes: {
    versioned: true,
    // ⚠ 任せ方も索引に関わらない。任せた編成を作り直しても、索引の選手・球団は変わらない
    //    （`online-coach-check` で確かめている）。
    //    ⚠ ただし**任せ方の変更で手続きが進んだときは作り直す**（トライアウト・退団・キャンプで
    //    選手と能力が動く。`updateStaffModes`）
    archiveUnchanged: (settledByModes) => !settledByModes,
    async run({ service, l, userId, command, now }) {
      // 分野ごとの任せ方（自分で / 意見を聞く / 任せる）。⚠ スタメン・投手起用を
      //    任せたときだけ世界を読んで編成を作り直す（`updateStaffModes`）
      // ⚠ 手続きを待っていた最後の1人が任せると、その場で手続きが進む（選手が動く）
      return service.engine((e) =>
        e.updateStaffModes(l, userId, command.payload?.modes, now),
      );
    },
  },
  staff: {
    // ⚠ 指導者の命令（任せ方・人事）も版を見る。移行前のリーグには指導者がいない
    versioned: true,
    // 人事は球団の指導者の欄が変わるので索引を作り直す（`archiveUnchanged` を付けない）
    async run({ service, l, userId, command }) {
      // 指導者の解任・市場から呼ぶ・役職の入れ替え（キャンプの間だけ）
      await service.engine((e) => e.updateStaff(l, userId, command.payload || {}));
    },
  },
  tradeOffer: {
    full: true,
    async run({ service, l, userId, command, now }) {
      // ⚠ **選手が動くのでエンジンの中で行う**。`TEAMS_DATA` を触るものは
      //    必ず `loadLeagueWorld` → 処理 → `captureLeagueWorld` の順で囲む（`inWorld`）
      await service.inWorld(l, (e) => e.openTrade(l, userId, command.payload || {}, now));
    },
  },
  convert: {
    // 守備位置の変更も世界を読み込む（`convertPosition` の前の `loadLeagueWorld`）
    full: true,
    async run({ service, l, userId, command }) {
      // ⚠ **選手の登録が変わるのでエンジンの中で行う**。`TEAMS_DATA` を
      //    触るものは `loadLeagueWorld` → 処理 → `captureLeagueWorld` の順で囲む（`inWorld`）
      await service.inWorld(l, (e) => e.convertPosition(l, userId, command.payload || {}));
    },
  },
  teamFace: {
    // 主将・永久欠番も世界の球団を書き換える（`teamFace.mjs`）
    full: true,
    async run({ service, l, userId, command }) {
      // 主将・永久欠番（球団の顔。効き目は無い。`teamFace.mjs`）
      await service.inWorld(l, (e) => e.setTeamFace(l, userId, command.payload || {}));
    },
  },
  tradeRespond: {
    full: true,
    async run({ service, l, userId, command, now }) {
      await service.inWorld(l, (e) => e.respondTrade(l, userId, command.payload || {}, now));
    },
  },
  freeAgentClaim: {
    archiveUnchanged: true,
    async run({ service, l, userId, command, now }) {
      // 自由契約の選手の申し込み・取り下げ（先方要望 #18）。世界は読まない（芯の一覧で確かめ、
      //    決めるのは次の定期進行。`freeAgents.mjs`）
      await service.engine((e) => e.claimFreeAgent(l, userId, command.payload || {}, now));
    },
  },
  starterPick: {
    // ⚠ 予告先発・練習試合の申し込みと返事・ひとことも索引に関わらない（選手も能力も動かない。
    //    練習試合は写しで行い、世界を保存し直さない）
    archiveUnchanged: true,
    run({ l, userId, command }) {
      // 予告先発（改善案 B1）。世界は読まない（保存した世界の名簿で確かめる）
      setStarterPick(l, userId, command.payload || {});
    },
  },
  challenge: {
    archiveUnchanged: true,
    async run({ service, l, userId, command, now }) {
      // 練習試合の申し込み（改善案 B4）
      await service.engine((e) => e.openChallenge(l, userId, command.payload || {}, now));
    },
  },
  challengeRespond: {
    // 練習試合を受けるとその場で1試合する
    full: true,
    archiveUnchanged: true,
    async run({ service, l, userId, command, now }) {
      // ⚠ 受けるとその場で1試合する。**世界は保存し直さない**（写しで行う。`respondChallenge`）
      await service.engine((e) => e.respondChallenge(l, userId, command.payload || {}, now));
    },
  },
  releaseMember: {
    // 球団をCPUに戻すと編成を作り直す
    full: true,
    async run({ service, l, userId, command, now }) {
      // 来なくなった人の球団をCPUに戻す（改善案 A3）。管理者だけ
      requireOnline(userId === service.adminId, '球団をCPUに戻せるのは管理者だけです', 403);
      assertLeagueVersion(l);
      await service.engine((e) =>
        e.releaseMember(l, service.adminId, command.payload?.userId, now),
      );
    },
  },
  campRound: {
    full: true,
    async run({ service, l, userId, command, now }) {
      // ⚠ **キャンプは1クールずつ自分で実行する**（一人用と同じ）。
      //    伸びた能力を見てから次のクールを決められるようにするため、
      //    締め切りを待たずにその場で反映する。
      requireOnline(l.phase?.kind === 'camp', 'キャンプ中ではありません', 409);
      const me = l.members.find((m) => m.userId === userId);
      // ⚠ 参加していない人（管理者だけの人）は球団が無い。見ないと
      //    `me.teamName` で落ち、理由の分からない500になる
      requireOnline(me, '参加者ではありません', 403);
      l.phase.camp = l.phase.camp || {};
      const state = (l.phase.camp[userId] = l.phase.camp[userId] || {
        rounds: 0,
      });
      const engine = await import('./leagueEngine.mjs');
      requireOnline(
        state.rounds < engine.CAMP_ROUNDS,
        'キャンプは終わっています',
        409,
      );
      // ⚠ **同じクールを2回走らせないこと**。押し直しや再送で成長が二重に
      //    積まれる。クール番号を送らせて、次の1つだけを受け付ける
      requireOnline(
        Number(command.payload?.round) === state.rounds + 1,
        '別のクールが進行中です。最新状態を読み直してください',
        409,
      );
      const plan = engine.validateCampRound(l, me.teamName, command.payload);
      // ⚠ キャンプを指導者に任せていたのに自分で回したら、キャンプは「意見を聞く」に戻す
      //    （任せたままだと、締め切りで残りのクールが指導者の方針に変わる）
      engine.takeBackCamp(l, me);
      // ⚠ 経験値の消費は**最後のクールで1回だけ**（覚醒率を均すため）
      const result = await service.inWorld(l, (e) =>
        e.runCampRound(l, me.teamName, plan, {
          lastRound: Number(command.payload?.round) >= engine.CAMP_ROUNDS,
        }),
      );
      engine.recordCampRound(state, result);
      state.plan = plan;
      // ⚠ 4クール終わったら**提出する**。全員が終われば締め切りを待たずに
      //    次へ進む（手続きの仕組みをそのまま使う）。
      // ⚠ **印（`submissions[...].ready`）を直に立てないこと**。手続きを
      //    解決するのは `submitPhase` の中（最後の1人が決定した瞬間）で、
      //    印だけ立てても誰も解決しない。実測で、4クール終えてもキャンプが
      //    終わらず、日付が1月1日のまま止まっていた。
      if (state.rounds >= engine.CAMP_ROUNDS)
        await service.engine((e) =>
          e.submitPhase(
            l,
            userId,
            {
              phaseId: l.phase.id,
              plan: {
                menu: 'standard',
                assignments: plan.main,
                subAssignments: plan.sub,
                policy: plan.policy,
                players: plan.players,
              },
              ready: true,
            },
            now,
          ),
        );
    },
  },
  pack: {
    async run({ service, l, userId, command }) {
      // ⚠ **途中参加した人だけの選択**。リーグ全体の手続き（`submit`）とは別。
      //    選んだセットが名簿に入るのは `applyPendingPacks` を呼ぶ所: ストーブリーグの手続きを開く前・
      //    キャンプの終わり・開幕前の最初の試合の前（前は「次のキャンプ」だけだった）。
      const me = l.members.find((m) => m.userId === userId);
      requireOnline(
        me?.packSeed,
        '初期メンバーを選ぶ段階ではありません',
        409,
      );
      // ⚠ **セットを使わず、いまの名簿のまま自分の球団にする**（いしだ 2026-12-12: 開幕前に参加して
      //    引き継いだ選手とシーズンを戦った人が、契約更改で「いまいる選手たちの更改」をしたかった）。
      //    印を消すだけで名簿は触らない。開いている手続きは、この人の決定を待つようになる（`waitsFor`）
      if (command.payload?.keep === true) {
        delete me.packSeed;
        delete me.packStyle;
        delete me.pendingPackId;
      } else {
        const ids = new Set(
          (await service.engine((engine) => engine.packIdsFor(me))) || [],
        );
        requireOnline(
          typeof command.payload?.packId === 'string' &&
            ids.has(command.payload.packId),
          '初期メンバーの選択が不正です',
        );
        me.pendingPackId = command.payload.packId;
      }
    },
  },
  testmode: {
    run({ service, l, userId, command }) {
      // ⚠ 切り替えは管理者だけ。ONの間は管理者が好きな時に進められるので、
      //    遊び始めたらOFFに戻すこと
      requireOnline(
        userId === service.adminId,
        '検証モードの切り替えは管理者専用です',
        403,
      );
      l.testMode = command.payload?.on === true;
    },
  },
  resolve: {
    full: true,
    async run({ service, l, userId, now }) {
      // ⚠ 手続きを**いま**締め切る。未提出の人には標準案を当てる。
      //    時間を待たずに試せるようにするためで、検証モード中だけ。
      requireOnline(service.canStep(l), '検証モードが入っていません', 403);
      requireOnline(
        userId === service.adminId,
        '検証用の進行操作は管理者専用です',
        403,
      );
      requireOnline(l.phase, '決定待ちの手続きはありません', 409);
      await service.engine((engine) => engine.resolvePhaseNow(l, now));
    },
  },
  step: {
    full: true,
    versioned: true,
    async run({ service, l, userId, command, now }) {
      requireOnline(service.canStep(l), '検証モードが入っていません', 403);
      requireOnline(
        userId === service.adminId,
        '検証用の進行操作は管理者専用です',
        403,
      );
      requireOnline(l.status === 'running', '試合の期間ではありません', 409);
      // ⚠ 1ターン（`TURN_MINUTES`＝45分）＝ゲーム内の1日。まとめて進めるときも**1日ずつ繰り返す**。
      //    日付を飛ばすと、間の日の試合・疲労回復・コンディション更新が落ちる
      const turns = Math.max(1, Math.min(24, Number(command.payload?.turns) || 1));
      for (let i = 0; i < turns; i += 1) {
        if (l.status !== 'running') break;
        await service.engine((engine) =>
          engine.advanceLeagueDay(l, `step:${command.requestId}:${i}`, now),
        );
      }
    },
  },
};

/** サーバーが受ける命令の名前（検査が、済んだときの文・処理の時間の名前の足し忘れを見る） */
export const COMMAND_TYPES = Object.freeze(Object.keys(COMMANDS));

/** 命令の決まり。知らない名前（`toString` などの元からある名前も）は null */
export const commandSpec = (type) =>
  typeof type === 'string' && Object.hasOwn(COMMANDS, type) ? COMMANDS[type] : null;

/**
 * 回したあと、選手・試合の記録の索引が変わらないか（保存側が索引の作り直しを省く）。
 * ⚠ 選手の能力や名簿を変える命令には付けないこと
 *    （`online-service-check` で、保存の前後で索引が同じことを確かめている）
 */
export function archiveUnchangedAfter(type, result) {
  const flag = commandSpec(type)?.archiveUnchanged;
  return typeof flag === 'function' ? flag(result) : !!flag;
}
