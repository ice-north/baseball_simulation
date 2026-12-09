package jp.icenorth.baseball.shared

import kotlinx.serialization.json.JsonElement

/**
 * 順位の推移グラフの計算（順位表の下。先方 Issue #29 の3）。
 * Web 版 src/online/standingsGap.js の `trendLines`・`dayRows`・`dayText`・`pickedDay`・`gapText` の写し
 * （答え合わせは `RecordsWebTest`、期待値は mobile/tools/expect-records.mjs）。画面は描くだけ。
 * 入力はビューの `standingsTrend[部]`（`{ days: [月*100+日], teams: { 球団: { r: [順位], w: [勝], l: [敗] } } }`）。
 * ⚠ 順位の並べ方はサーバーが今の順位表と同じ関数で決める。ここでは並べ直さない
 */
data class TrendTeam(val r: List<Int>, val w: List<Int>, val l: List<Int>)

data class TrendSeries(val days: List<Int>, val teams: Map<String, TrendTeam>)

/** ビューの1つの部の推移。日が無い・形が崩れている（配列の長さが合わない）なら null（古いサーバーでも落ちない） */
fun trendSeriesOf(e: JsonElement?): TrendSeries? {
    val days = e.at("days").list().mapNotNull { it.num()?.toInt() }
    if (days.isEmpty()) return null
    val ints = { v: JsonElement? -> v.list().mapNotNull { it.num()?.toInt() } }
    val teams = e.at("teams").obj().orEmpty().mapValues { (_, t) -> TrendTeam(ints(t.at("r")), ints(t.at("w")), ints(t.at("l"))) }
        .filterValues { it.r.size == days.size && it.w.size == days.size && it.l.size == days.size }
    if (teams.isEmpty()) return null
    return TrendSeries(days, teams)
}

/** 月*100+日 → 「4/12」 */
fun trendDayText(day: Int) = "${day / 100}/${day % 100}"

/** 押して選んだ日（選んだときの年と日の番号） */
data class TrendPick(val year: Int?, val index: Int)

/**
 * 選んだ日を、いまの日の並びの番号にする。選んでいない・年が変わった・範囲の外なら右端（いま）。
 * ⚠ 年は日では見分けられない（開幕日は毎年同じ）ので、選んだときの年を持つ（Web の監査25の直し）
 */
fun pickedDay(pick: TrendPick?, dayCount: Int, year: Int?): Int {
    val last = dayCount - 1
    if (pick == null || pick.year != year || pick.index < 0 || pick.index > last) return last
    return pick.index
}

data class TrendPoint(val x: Double, val y: Double, val rank: Int, val wins: Int, val losses: Int)

data class TrendLine(val team: String, val points: List<TrendPoint>)

data class TrendPad(val left: Double, val right: Double, val top: Double, val bottom: Double)

/** グラフの点。横は日の番号、縦は順位（1 が上）。並びは右端の順位の順 */
fun trendLines(series: TrendSeries, width: Double, height: Double, pad: TrendPad): List<TrendLine> {
    val n = series.days.size
    val count = series.teams.size
    val w = width - pad.left - pad.right
    val h = height - pad.top - pad.bottom
    val x = { i: Int -> pad.left + if (n == 1) w / 2 else w * i / (n - 1) }
    val y = { rank: Int -> pad.top + if (count == 1) h / 2 else h * (rank - 1) / (count - 1) }
    return series.teams.map { (team, s) ->
        TrendLine(team, (0 until n).map { i -> TrendPoint(x(i), y(s.r[i]), s.r[i], s.w[i], s.l[i]) })
    }.sortedBy { it.points[n - 1].rank }
}

/** その日の1行。`gap` はすぐ上の球団とのゲーム差（順位表の「差」と同じ。1位は null） */
data class TrendRow(val team: String, val rank: Int, val wins: Int, val losses: Int, val gap: Double?)

fun trendDayRows(series: TrendSeries, index: Int): List<TrendRow> {
    val rows = series.teams.map { (team, s) -> Triple(team, s, s.r[index]) }.sortedBy { it.third }
    return rows.mapIndexed { i, (team, s, rank) ->
        val above = rows.getOrNull(i - 1)?.second
        val gap = above?.let { (it.w[index] - s.w[index] + (s.l[index] - it.l[index])) / 2.0 }
        TrendRow(team, rank, s.w[index], s.l[index], gap)
    }
}

/** 差の見せ方。「—」・「0.0」・「1.5」・「-0.5」 */
fun trendGapText(gap: Double?): String {
    gap ?: return "—"
    val v = if (gap == 0.0) 0.0 else gap
    val tenths = kotlin.math.round(v * 10).toLong()
    val sign = if (tenths < 0) "-" else ""
    val a = kotlin.math.abs(tenths)
    return "$sign${a / 10}.${a % 10}"
}
