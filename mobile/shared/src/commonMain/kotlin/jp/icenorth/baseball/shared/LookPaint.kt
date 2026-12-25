package jp.icenorth.baseball.shared

import kotlin.math.pow
import kotlin.math.roundToInt

// 画面の球団の色（面の塗り・その上の字・紙の上の字と線）。Web 版 `src/online/look/teamPaint.js` の写し。
// ⚠ 帽子・ロゴの色（[TeamLook] の c1〜c3）は変えず、画面の面の塗り方だけを決める。答え合わせは `LookTest`

/** @property team 面の塗り @property onTeam その上の字 @property accent 紙の上の字と線 */
data class TeamPaint(val team: String, val onTeam: String, val accent: String)

private const val INK = "#0e2438"
private const val WHITE = "#ffffff"

/** 紙のいちばん暗い段。字の色はこの上で読めること */
const val PAPER_LOW = "#dad5c7"

private fun rgbOf(hex: String) = listOf(1, 3, 5).map { hex.substring(it, it + 2).toInt(16).toDouble() }
private fun hexOf(c: List<Double>) = "#" + c.joinToString("") { it.roundToInt().toString(16).padStart(2, '0') }
private fun lumOf(hex: String): Double {
    val (r, g, b) = rgbOf(hex).map { v -> if (v / 255 <= 0.03928) v / 255 / 12.92 else ((v / 255 + 0.055) / 1.055).pow(2.4) }
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** 2つの色の明るさの差（WCAG の比） */
fun colorContrast(a: String, b: String): Double {
    val x = lumOf(a)
    val y = lumOf(b)
    return (maxOf(x, y) + 0.05) / (minOf(x, y) + 0.05)
}

private fun chroma(hex: String) = rgbOf(hex).let { it.max() - it.min() }

/** [on] の上で [need] 倍の差が付くまで暗くする */
private fun darken(hex: String, on: String, need: Double): String {
    var c = rgbOf(hex)
    var i = 0
    while (i < 40 && colorContrast(hexOf(c), on) < need) {
        c = c.map { it * 0.93 }
        i++
    }
    return hexOf(c)
}

/** 球団の面の色。3つの色のうち、いちばん鮮やかな色を使う。リーグの外（null）は決まった青 */
fun teamPaint(look: TeamLook?): TeamPaint {
    if (look == null) return TeamPaint("#2f6ea5", WHITE, "#1c5480")
    val team = listOf(look.c1, look.c2, look.c3).reduce { a, b -> if (chroma(b) > chroma(a)) b else a }
    val onTeam = if (colorContrast(team, WHITE) >= 4.5) WHITE else INK
    val face = if (colorContrast(team, onTeam) >= 4.5) team else darken(team, WHITE, 4.5)
    return TeamPaint(face, if (face == team) onTeam else WHITE, darken(team, PAPER_LOW, 4.5))
}
