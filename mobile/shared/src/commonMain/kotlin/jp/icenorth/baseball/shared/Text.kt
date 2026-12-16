package jp.icenorth.baseball.shared

/**
 * Web 版と同じ表記。出どころ: src/online/api.js / shared.js / src/utils/constants.js / src/game/condition.js
 * ⚠ SEASON_TURNS・SEASON_START_MONTH・POSITION_LABELS・STATUS_LABELS・CONDITION_ICONS・ABILITY_RANKS は Tables.kt（gen-tables.mjs が Web 版から書き出す）
 */

/** リーグの名前（"A" → "1部"）。階層リーグの表（[PYRAMID_LEAGUES]）から作る */
val LEAGUE_NAMES: Map<String, String> = PYRAMID_LEAGUES.associate { it.id to it.name }

fun positionLabel(pos: String?): String = POSITION_LABELS[pos] ?: (pos ?: "")

/** 調子（0〜4）の顔。表は Tables.kt の CONDITION_ICONS（Web 版 condition.js から書き出す） */
fun conditionIcon(condition: Int?): String = CONDITION_ICONS[condition] ?: ""

/** 能力を0〜100の物差しにそろえる（球速は km/h、スタミナは0〜200）。Web 版 `normalizeAbility` と同じ */
fun normalizedAbility(value: Int, velocity: Boolean = false, stamina: Boolean = false): Double = when {
    velocity -> (value - 115) * 2.5
    stamina -> value / 2.0
    else -> value.toDouble()
}

/**
 * 能力のデータバーの長さ（0〜1）。段位と同じ物差し（[normalizedAbility]）。
 * ⚠ Web 版の `abilityBarPercent`（src/online/playerInfo.js）と同じ式（先方指摘 2026-11-16: 数字だけで見づらい）
 */
fun abilityBarFraction(value: Int, velocity: Boolean = false, stamina: Boolean = false): Float =
    // ⚠ 丸めは Web の Math.round と同じ [jsRound]（kotlin.math.round は .5 を偶数へ丸めるので、スタミナが奇数・
    //    球速が 115 から奇数だけ離れた選手のバーが Web より1%短かった。2026-12-16 Web との照合）
    (jsRound(normalizedAbility(value, velocity, stamina)) / 100.0).coerceIn(0.0, 1.0).toFloat()

/** 能力値のランク（S〜F）。球速は (v-115)×2.5、投手スタミナは v/2 に直してから測る（getAbilityRank） */
fun abilityRank(value: Int, velocity: Boolean = false, stamina: Boolean = false): Char {
    val v = normalizedAbility(value, velocity, stamina)
    // 境目は Tables.kt の ABILITY_RANKS（Web 版 getAbilityRank から書き出す）。下の段より低い値は一番下の段
    return ABILITY_RANKS.firstOrNull { v >= it.first }?.second ?: ABILITY_RANKS.last().second
}

/** シーズンの何ターン目か。範囲外は null（shared.js の turnOfDate） */
fun turnOfDate(date: GameDate?, turns: Int = SEASON_TURNS): Int? {
    date ?: return null
    val turn = (daysFromCivil(date.year.toLong(), date.month, date.day) - daysFromCivil(date.year.toLong(), SEASON_START_MONTH, 1)).toInt() + 1
    return if (turn in 1..turns) turn else null
}

/**
 * 一覧に出すターンの表記（「第23ターン」）。範囲の外なら「開幕前」「シーズン終了」（Web の shared.js の turnLabel）。
 * ⚠ アプリの日付の表示は、新聞の紙面（日付とターンを並べる）のほかはこれにそろえる（いしだ 2026-12-09「アプリ版の日付表示をターン表示に」）
 */
fun turnLabel(date: GameDate?, turns: Int = SEASON_TURNS): String {
    date ?: return ""
    val turn = turnOfDate(date, turns)
    return when {
        turn != null -> "第${turn}ターン"
        date.month < SEASON_START_MONTH -> "開幕前"
        else -> "シーズン終了"
    }
}

/** 見出し用（「第23ターン / 160」「開幕前」「シーズン終了」） */
fun formatTurn(date: GameDate?, turns: Int = SEASON_TURNS): String {
    date ?: return ""
    val turn = turnOfDate(date, turns)
    return when {
        turn != null -> "第${turn}ターン / $turns"
        date.month < SEASON_START_MONTH -> "開幕前"
        else -> "シーズン終了"
    }
}

fun LeagueView.teamLabel(name: String): String = teamLabels[name]?.label ?: name

/**
 * 文の中の球団の内部名を表示名に替える（`teamLabel` は名前ちょうどのときだけ）。
 * 経歴には「新潟ブルズ入団」のように内部名に語を足した文で残るものがあり、名前を変えても古い名前のまま出ていた
 * （いしだ 2026-11-30）。長い名前から先に替える。Web 版 `src/online/gameText.js` の `teamLabelText` と同じ。
 */
fun LeagueView.teamLabelText(text: String): String {
    teamLabels[text]?.label?.let { return it }
    val shown = teamLabels.entries
        .mapNotNull { (name, label) -> label.label?.takeIf { it.isNotEmpty() && it != name }?.let { name to it } }
        .sortedByDescending { it.first.length }
    if (shown.isEmpty()) return text
    // ⚠ 1回で替える（監査 2026-12-02。Web と同じ）。1つずつ替えると、替えた後の表示名に別の球団の名前が
    //    入っているときもう一度替わっていた。長い順に並べた1本の式にする
    val byName = shown.toMap()
    val pattern = Regex(shown.joinToString("|") { Regex.escape(it.first) })
    return pattern.replace(text) { byName.getValue(it.value) }
}
fun LeagueView.teamShort(name: String): String = teamLabels[name]?.short ?: name

/**
 * JS の `value.toFixed(digits)` と同じ字（小数 [digits] 桁。ちょうど半分は 0 から遠い方へ）。
 * ⚠ Web の成績の字はどれも `toFixed`（`statsView.js` の `formatStat`・`gameText.js` の `formatRate`）。アプリは前は
 *    場所ごとに丸めを書いていて、`kotlin.math.round`（半分は偶数へ）の所は 16打数5安打（.3125）が Web「.313」・
 *    アプリ「.312」と食い違っていた（2026-12-16 Web との照合）。成績の字はここを通す。
 * ⚠ `toFixed` は2進の値そのものを丸める（0.2995 は 0.29949999… なので「0.299」）。`value * 1000` を先に計算すると
 *    掛け算の誤差で半分ちょうどに化けることがあるので、仮数を整数のまま掛けて比べる。
 */
fun jsFixed(value: Double, digits: Int): String {
    if (value.isNaN() || value.isInfinite()) return value.toString()
    val x = kotlin.math.abs(value)
    var scale = 1L
    repeat(digits) { scale *= 10 }
    val n = halfUpScaled(x, scale)
    val text = if (digits == 0) "$n" else "${n / scale}.${(n % scale).toString().padStart(digits, '0')}"
    return if (value < 0) "-$text" else text
}

/** `x * scale` をちょうど半分は切り上げで整数に丸める（x は 0 以上） */
private fun halfUpScaled(x: Double, scale: Long): Long {
    val bits = x.toRawBits()
    val exponent = ((bits ushr 52) and 0x7ff).toInt()
    val fraction = bits and 0xFFFFFFFFFFFFFL
    val mantissa = if (exponent == 0) fraction else fraction or (1L shl 52)
    // x = mantissa / 2^shift
    val shift = 1075 - (if (exponent == 0) 1 else exponent)
    // 整数のまま持てない範囲（とても大きい・とても小さい・桁が多い）は、ふつうの計算で足りる
    if (shift <= 0 || shift > 62 || mantissa > Long.MAX_VALUE / scale) return kotlin.math.floor(x * scale + 0.5).toLong()
    val product = mantissa * scale
    val whole = product ushr shift
    val rest = product and ((1L shl shift) - 1)
    return if (rest >= (1L shl (shift - 1))) whole + 1 else whole
}

/** 打率などの表記（.312）。打席が無ければ「-」。丸めは Web の `formatRate` と同じ（[jsFixed]） */
fun rate3(value: Double?): String {
    value ?: return "-"
    return if (value >= 1.0) "1.000" else jsFixed(value, 3).removePrefix("0")
}

/** OPS の表記（.812 / 1.054）。打率と違って 1 を超えるので [rate3] だと 1.000 で止まる */
fun ops3(value: Double?): String {
    value ?: return "-"
    return jsFixed(value, 3).let { if (it.startsWith("0.")) it.substring(1) else it }
}

/** 成績の特徴ラベルの短い形（行に1行で収めるため。いしだ指定:「アベヒ」のように縮める） */
private val SHORT_LABELS = mapOf(
    "アベレージヒッター" to "アベヒ", "パワーヒッター" to "パワヒ", "長打型" to "長打", "出塁型" to "出塁",
    "選球眼" to "選球", "固め打ち" to "固め", "粘り打ち" to "粘り", "対左投手B" to "対左B", "対左投手F" to "対左F",
    "制球安定" to "制球", "尻上がり" to "尻上",
)

fun shortLabel(text: String): String = SHORT_LABELS[text] ?: if (text.length > 5) text.take(4) else text

/** 生成のときに積んでいた仮の高校の名前。Web 版 `src/utils/careerHistory.js` の `PLACEHOLDER_HIGH_SCHOOL` と同じ */
const val PLACEHOLDER_HIGH_SCHOOL = "高校卒"

/**
 * 経歴から、名前の付いた高校と並んでいる仮の「高校卒」を外す（Web 版 `withoutPlaceholderHighSchool` の写し）。
 * ⚠ 古いリーグには「〇〇高 → 高校卒」と2つ並んだ経歴が残っている（保存は直さず、出すときに外す）。
 *    高校が仮の1つだけなら残す。
 */
fun <T> withoutPlaceholderHighSchool(history: List<T>, type: (T) -> String?, label: (T) -> String?): List<T> {
    val placeholder = { h: T -> type(h) == "highschool" && label(h) == PLACEHOLDER_HIGH_SCHOOL }
    val named = history.any { type(it) == "highschool" && !placeholder(it) }
    return if (named) history.filterNot(placeholder) else history
}
