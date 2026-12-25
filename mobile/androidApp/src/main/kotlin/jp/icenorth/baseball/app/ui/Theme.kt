package jp.icenorth.baseball.app.ui

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import jp.icenorth.baseball.shared.TeamPaint
import jp.icenorth.baseball.shared.abilityRank
import jp.icenorth.baseball.shared.normalizedAbility
import jp.icenorth.baseball.shared.teamPaint

// 見た目は Web（`src/online/look/paper.css`）と同じ「紙の白に濃紺の字」（2026-12-25 いしだ「アプリもそろえて」）。
//  - 画面の色は `MaterialTheme.colorScheme` から取る。primary は自球団の色（紙の上で読める濃さ。`teamPaint`）、
//    primaryContainer は球団の面の色
//  - 濃紺のまま残す盤（見出しの帯・下のタブ・スコアボード・打席速報・場面）は [BoardTheme] で包むか、下の色を使う

/** 濃紺（深い・ふつう）・紙・琥珀（押すボタン） */
internal val Deep = Color(0xFF0E2438)
internal val Night = Color(0xFF143250)
internal val PaperWhite = Color(0xFFF4F1E8)
internal val Amber = Color(0xFFFFB020)

/** 濃紺の盤の上の控えめな字 */
internal val BoardSub = Color(0xFFCBD8E4)

/** 紙の上の、良い・注意・熱い（Web の `--t-good`・`--t-warn`・`--t-hot`） */
internal val GoodInk = Color(0xFF0F6236)
internal val WarnInk = Color(0xFF704900)
internal val HotInk = Color(0xFF8F3B05)

internal val PlainPaint: TeamPaint = teamPaint(null)

/** 紙の上の色の組。[paint] の球団の色を入れる */
internal fun paperScheme(paint: TeamPaint) = lightColorScheme(
    primary = lookColor(paint.accent)!!,
    onPrimary = Color.White,
    primaryContainer = lookColor(paint.team)!!,
    onPrimaryContainer = lookColor(paint.onTeam)!!,
    secondary = WarnInk,
    onSecondary = Color.White,
    // 選んだチップ・届いた知らせ
    secondaryContainer = Night,
    onSecondaryContainer = PaperWhite,
    tertiary = Color(0xFF0A566B),
    onTertiary = Color.White,
    // 決めるのを待っている手続きの帯
    tertiaryContainer = Amber,
    onTertiaryContainer = Deep,
    background = Color(0xFFE0DACB),
    onBackground = Deep,
    surface = Color(0xFFE0DACB),
    onSurface = Deep,
    surfaceTint = Color(0xFFE0DACB),
    surfaceBright = PaperWhite,
    surfaceDim = Color(0xFFDAD5C7),
    surfaceContainerLowest = Color(0xFFFAF8F1),
    surfaceContainerLow = PaperWhite,
    surfaceContainer = Color(0xFFF1EDE2),
    surfaceContainerHigh = Color(0xFFECE8DD),
    surfaceContainerHighest = Color(0xFFDAD5C7),
    surfaceVariant = Color(0xFFDAD5C7),
    onSurfaceVariant = Color(0xFF465666),
    outline = Color(0xFF6E7B88),
    outlineVariant = Color(0xFFC3BCAA),
    inverseSurface = Night,
    inverseOnSurface = PaperWhite,
    inversePrimary = Amber,
    error = Color(0xFFB3261E),
    onError = Color.White,
)

/** 濃紺の盤の上の色の組 */
private val BoardScheme = paperScheme(PlainPaint).copy(
    primary = Amber,
    onPrimary = Deep,
    secondary = Amber,
    background = Night,
    onBackground = PaperWhite,
    surface = Night,
    onSurface = PaperWhite,
    surfaceContainerLowest = Deep,
    surfaceContainerLow = Night,
    surfaceContainer = Color(0xFF1C4063),
    surfaceContainerHigh = Color(0xFF1C4063),
    surfaceContainerHighest = Color(0xFF23496E),
    onSurfaceVariant = BoardSub,
    outline = Color(0xFF7F9BB5),
    outlineVariant = Color(0xFF3C5F80),
    error = Color(0xFFFFB4AB),
    onError = Deep,
)

/** 角は立てる。小さい札だけわずかに丸める */
private val Flat = Shapes(
    extraSmall = RoundedCornerShape(0.dp),
    small = RoundedCornerShape(2.dp),
    medium = RoundedCornerShape(0.dp),
    large = RoundedCornerShape(0.dp),
    extraLarge = RoundedCornerShape(0.dp),
)

/** 能力のランク色（紙の上の字。Web 版 `paper.css` の「評価の色」と同じ） */
fun rankColor(rank: Char): Color = when (rank) {
    'S' -> Color(0xFFA3216C)
    'A' -> Color(0xFFB3261E)
    'B' -> Color(0xFF974006)
    'C' -> Color(0xFF755000)
    'D' -> GoodInk
    'E' -> Color(0xFF1C4BB0)
    else -> Color(0xFF4B5C6D)
}

/**
 * 能力値の色。S〜E は段位の色（[rankColor]）、F（40未満）は明るさで3段に分ける（Web 版 `lowTone` と同じ境目）。
 * ⚠ F は0〜39と幅が広く、初期メンバーセットの表示値の4割強が入る。1色だと「3」と「39」が同じに見える
 *   （監査 2026-11-13: Web だけ分けていた）。低いほど沈ませて、良い値を浮き上がらせる。
 */
fun abilityColor(value: Int, velocity: Boolean = false, stamina: Boolean = false): Color {
    val rank = abilityRank(value, velocity, stamina)
    if (rank != 'F') return rankColor(rank)
    val v = normalizedAbility(value, velocity, stamina)
    return when {
        v >= 30 -> Color(0xFF3B4D5F)
        v >= 20 -> Color(0xFF4F5F6F)
        else -> Color(0xFF657280)
    }
}

val WinColor = Color(0xFFB3261E)
val LoseColor = Color(0xFF1C4BB0)

@Composable
fun BaseballTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = paperScheme(PlainPaint), shapes = Flat, content = content)
}

/** 濃紺の盤の中（見出しの帯など）。中の部品の字と枠が、濃紺の上で読める色になる */
@Composable
fun BoardTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = BoardScheme) {
        androidx.compose.runtime.CompositionLocalProvider(androidx.compose.material3.LocalContentColor provides PaperWhite, content = content)
    }
}
