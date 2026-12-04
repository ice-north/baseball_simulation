// ============================================================
// ビューの「開いたときに取りに行く」部分（監査 2026-12-04 の B1）。
//
// 【なぜ】ビュー（画面を開いたとき・ボタンを押すたびに返す全体）が上限 460KB の85%まで来ていた。
//   いちばん大きいのは、リーグの始まりの初期メンバー選択の20セット×24人（約350KB＝9割）と、
//   シーズン中の通算成績ランキング（`careerLeaders`。上位50人×12項目で約95KB＝3割）・
//   能力ランキング（`abilityLeaders`。上位10人×18項目で約55KB）。どれもその画面を開いたときにしか使わない。
//
// 【どうするか】端末が `lite=1` を付けて読んだら（`view` と `command` の返事）、この部分を外して返す
//   （`liteView`）。画面はその画面を開いたときに `?action=viewPart&part=<名前>` で取りに行く。
//   中身は同じビュー（サーバーが保存のたびに作った、その人のビュー）の同じ項目なので、並び・数は変わらない。
//
// ⚠ `lite` を付けない端末（更新していないアプリ）には今までどおり全部返す。
//    アプリは配った後に更新されないことがあるので、外すのは「付けてきた端末だけ」にする。
// ⚠ 外す部分を足すときは、その項目を読む画面（Web・アプリ）が全部取りに行く形になっているかを確かめる
//    （名前を grep する。紙面のように**ホームで使う**ものは外さない。外しても開いたらすぐ取りに行くので軽くならない）。
// ⚠ 能力ランキングは全国紙の「プロ注目」の記事も使う（`src/online/paper/national.js`、アプリの
//    `FrontPageNational.kt`。選ぶのは最速・パワー・走力・ミートの、25歳以下でいちばん上の1人）。
//    なので軽いビューにも**記事が選ぶ行だけ**を残す（`paperAbilityDigest`）。記事は同じものになる。
//    紙面の名前の印（アプリの `PaperNames.kt`）も、記事に出る名前はこの行に入っている。
// ============================================================

/**
 * 軽いビューで外して、開いたときに取りに行く部分。名前 → ビューの中の場所。
 * - `careerLeaders`・`abilityLeaders`: 選手タブ（リーグ史）のランキング
 * - `packs`・`pendingPacks`: 初期メンバー選択の20セットの選手（`phase.packs[].players`・`pendingPack.packs[].players`）。
 *   リーグの始まり（と途中参加の人）のこの手続きの間だけ、ビューの9割（約350KB）を占めていた。
 *   軽いビューでは**セットの要約（名前・特色・人数・平均年齢・取った人）は残し、選手（`players`）だけ外す**
 */
const PARTS = {
  careerLeaders: { path: ['careerLeaders'], strip: (v) => { delete v.careerLeaders; } },
  abilityLeaders: {
    path: ['abilityLeaders'],
    strip: (v) => { v.abilityLeaders = paperAbilityDigest(v.abilityLeaders); },
  },
  packs: {
    path: ['phase', 'packs'],
    strip: (v) => { v.phase = { ...v.phase, packs: v.phase.packs.map(packWithoutPlayers) }; },
  },
  pendingPacks: {
    path: ['pendingPack', 'packs'],
    strip: (v) => { v.pendingPack = { ...v.pendingPack, packs: v.pendingPack.packs.map(packWithoutPlayers) }; },
  },
};
export const LAZY_VIEW_PARTS = Object.freeze(Object.keys(PARTS));
const pick = (view, path) => path.reduce((at, key) => (at && typeof at === 'object' ? at[key] : undefined), view);
for (const part of Object.values(PARTS)) part.of = (view) => pick(view, part.path);

/** ビューの中の場所（保存先がビューから1項目だけ読むとき。`SupabaseStore.readViewPart`） */
export const viewPartPath = (name) => (isLazyPart(name) ? [...PARTS[name].path] : null);

// ⚠ 外すのは選手の配列だけ。代わりに年齢の幅（`ages: [いちばん若い, いちばん上]`）を残す。セット一覧の説明
//    「年齢は19〜32歳です」（`PackSelect.jsx` の `packAgeRange`）を、選手を取りに行く前から正しく出すため
const packWithoutPlayers = (pack) => {
  if (!pack || typeof pack !== 'object' || !Array.isArray(pack.players)) return pack;
  const { players, ...rest } = pack;
  const ages = players.map((p) => p?.age).filter(Number.isFinite);
  return ages.length ? { ...rest, ages: [Math.min(...ages), Math.max(...ages)] } : rest;
};

// 全国紙の「プロ注目」が見る能力の項目と年齢（`national.js` の `scout`。どちらかを変えたら両方を直す）
const PAPER_ABILITY_FIELDS = ['velocity', 'power', 'speed', 'meet'];
const PAPER_ABILITY_AGE = 25;

/**
 * 能力ランキングのうち、紙面の記事が選ぶ行だけ（項目ごとに、上から見て最初の25歳以下の1人）。
 * 形は能力ランキングと同じ（`{ id, label, side, rows }`）なので、紙面の書き手は手を入れずに読める。
 * ⚠ 能力ランキングの画面はこれを使わないこと（10人いない）。`lazyParts` に名前があれば取りに行く
 * ⚠ いまのサーバーの紙面はドラフトの気配（`proWatch`）があるのでこの記事を書かない。気配の無い古い形の
 *    ビューのときだけ使う。それでも同じ紙面になるよう残しておく（`online-view-parts-check` で照合）
 */
export function paperAbilityDigest(fields) {
  if (!Array.isArray(fields)) return fields;
  return fields
    .filter((f) => f && PAPER_ABILITY_FIELDS.includes(f.id))
    .map((f) => {
      const row = (Array.isArray(f.rows) ? f.rows : []).find((r) => (Number.isInteger(r?.age) ? r.age : 99) <= PAPER_ABILITY_AGE);
      return { id: f.id, label: f.label, side: f.side, rows: row ? [row] : [] };
    });
}

/** ビューの中のその部分（無ければ undefined） */
export const viewPartOf = (view, name) => (isLazyPart(name) && view ? PARTS[name].of(view) : undefined);

/** 軽いビュー。外した部分の名前を `lazyParts` に載せる（載っていない古いサーバーなら、画面はビューの中を読む） */
export function liteView(view) {
  if (!view || typeof view !== 'object' || Array.isArray(view)) return view;
  const present = LAZY_VIEW_PARTS.filter((name) => Array.isArray(PARTS[name].of(view)));
  if (!present.length) return view;
  const out = { ...view };
  for (const name of present) PARTS[name].strip(out);
  out.lazyParts = present;
  return out;
}

/** 返事（`view` そのもの、または命令の返事 `{ ok, view }`）を軽くする */
export function liteReply(action, value) {
  if (action === 'view') return liteView(value);
  if (action === 'command' && value?.view) return { ...value, view: liteView(value.view) };
  return value;
}

/** 取りに行ける部分の名前か */
export const isLazyPart = (name) => typeof name === 'string' && Object.hasOwn(PARTS, name);
