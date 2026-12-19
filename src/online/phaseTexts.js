// ============================================================
// 手続きの画面（`panels/PhasePanel.jsx` の `PhasePanel`）の文を、手続きの形ごとに1か所で決める。
//
// 手続きの形は3つ:
//   - ストーブリーグの契約更改の段（`phase.stove` で `phase.oneShot`。確定は1回きりでその場で済む）
//   - ストーブリーグのトライアウトの段（`phase.stove` だけ。リストは出すたびに有効で、締め切りまで閉じない）
//   - それ以外（全員が決定したら進む。キャンプは決まりの文だけ別）
// 以前は `phase.stove ? (phase.oneShot ? … : …) : …` が画面の6か所（決まり・見出しの下・確認の文・
// ボタンの名前2つ・下書きのボタンを出すか）に散っていて、形を足す・文を直すときに1か所だけ漏れた（監査26）。
//
// ⚠ 決まりの文（`rules`）はアプリの `rulesText`・`rulesDetail`（ProceduresScreen.kt）の写し元。
//    ストーブリーグの文は PC・スマホ・アプリで同じ、それ以外はスマホの短い文が `rulesText`、
//    PC の長い文が `rulesDetail`。どちらかを変えたら両方を直す（アプリの `ProcedureRulesTest` は Kotlin に書いた文と比べるだけで、この文を読んで比べてはいない。手で写す）
// ⚠ **締め切りの日時はここに書かない**。1年の流れの帯（`SeasonFlow`）が「いまは○○
//    （締め切り …）」と出し、PCはページの見出しの下・キャンプは `CampPlanner` の見出しの
//    横にも出している。ここにも書くと同じ日時が1画面に3回並んでいた。ここは決まりだけ
// ⚠ 解雇された選手が受験者に加わるのは**一部**（33歳未満で、65%のくじ。`server/engine/stove.mjs`）。「加わります」と
//    言い切らない（監査26）
// ============================================================

/** ストーブリーグの手順の帯（`StoveSteps`）。[段の `kind`, 文] */
export const STOVE_STEPS = [
  ['contract', '① 契約更改（確定すると取り消せません）'],
  ['tryout', '② トライアウト（締め切りまで何度でも出し直せます）'],
];

/** ストーブリーグの契約更改の段 */
const STOVE_CONTRACT = {
  rules:
    '契約更改とトライアウトは1つの手続きです（土 0:00〜24:00）。契約更改を確定するとすぐトライアウトへ進みます。確定した契約更改は取り消せません（解雇した選手の一部は、ほかの球団のトライアウトの受験者に加わります）。確定しなければ締め切りで保存した下書き（無ければ標準案）になります。',
  status: () => '契約更改を確定するとトライアウトへ進みます',
  confirm: '確定するとその場で契約更改が済み、取り消せません。すぐトライアウトへ進みます。',
  confirmButton: '確定する',
  submitButton: '確定する（取り消せません）',
  keepsDraft: true,
};
/** ストーブリーグのトライアウトの段。出すたびに有効（下書き・決定の取り消しは無い） */
const STOVE_TRYOUT = {
  rules:
    'トライアウトのリストは締め切り（土 24:00）まで何度でも出し直せます。出すたびにその内容が使われます。ほかの球団が契約更改で解雇した選手の一部が、受験者に随時加わります（「新」の札）。全員が出し終えても締め切りまでは閉じません。',
  status: (phase) =>
    phase.submission ? 'リストを出しました（締め切りまで出し直せます）' : 'まだリストを出していません',
  confirm: 'このリストを出します。締め切りまで何度でも出し直せます。',
  confirmButton: 'リストを出す',
  submitButton: 'このリストを出す',
  keepsDraft: false,
};

/**
 * 全員が決定したら進む手続き（セット選び・キャンプ・前の形の契約更改とトライアウト・年度更新）の決まり。
 * ⚠ **キャンプは文面が別**。提出して待つものではなく、その場で1クールずつ実行する。「下書き」「決定」の
 *    言い方をすると、何を押せば進むのか分からなくなる
 */
function plainRules(phase, mobile) {
  if (phase.kind === 'camp')
    return phase.deadline
      ? '全員が4クール終えた時点で次へ進みます（指導者に任せた球団は待ちません）。締め切りまでに終わらなかったぶんは、最後に指示した内容で自動で行われます。'
      : '全員が4クール終えると次へ進みます（指導者に任せた球団は待ちません）。';
  if (phase.deadline)
    return mobile
      ? '全員が決定するか、締め切りで進みます。'
      : '全員が決定した時点で処理します（指導者に任せた球団は待ちません）。締め切りを過ぎると、未決定の球団は保存した下書き（無ければ標準案）で進みます。ほかに検討中の球団がいる間は、決定後も出し直せます。';
  return mobile
    ? '全員が決定すると進みます。'
    : '全員が決定した時点で処理します（指導者に任せた球団は待ちません）。この手続きに締め切りはありません。ほかに検討中の球団がいる間は、決定後も出し直せます。';
}

/**
 * 手続きの画面の文。
 *
 * @param phase  ビューの `phase`（`stove`・`oneShot`・`kind`・`deadline`・`submission` を読む）
 * @param opts.mobile       スマホの短い文にする
 * @param opts.othersReady  ほかの球団がみな決定済み（自分が決定するとすぐ処理される）
 * @returns
 *   - `rules`         決まりの文
 *   - `stoveStatus`   PC の見出しの下の、自分の進み具合（ストーブリーグだけ。ほかは null で「決定済み n/m球団」を出す）
 *   - `confirm`       スマホの決定の前の確認の文
 *   - `confirmButton` その確認の中の、決めるボタンの名前
 *   - `submitButton`  スマホの決める（確認を開く）ボタンの名前
 *   - `keepsDraft`    下書き（決定前の保存・決定の取り消し）がある手続きか
 */
export function phaseTexts(phase, { mobile = false, othersReady = false } = {}) {
  const stove = phase.stove ? (phase.oneShot ? STOVE_CONTRACT : STOVE_TRYOUT) : null;
  if (stove) return { ...stove, stoveStatus: stove.status(phase) };
  return {
    rules: plainRules(phase, mobile),
    stoveStatus: null,
    confirm: othersReady
      ? 'ほかの球団は決定済みです。決定するとすぐに処理され、取り消せません。'
      : '全員が決定した時点で処理され、そのあとは取り消せません。',
    confirmButton: '決定する',
    submitButton: 'この内容で決定',
    keepsDraft: true,
  };
}
