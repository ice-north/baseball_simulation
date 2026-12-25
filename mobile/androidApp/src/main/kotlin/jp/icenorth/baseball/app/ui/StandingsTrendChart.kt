package jp.icenorth.baseball.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import jp.icenorth.baseball.shared.TrendPad
import jp.icenorth.baseball.shared.TrendPick
import jp.icenorth.baseball.shared.TrendSeries
import jp.icenorth.baseball.shared.pickedDay
import jp.icenorth.baseball.shared.trendDayRows
import jp.icenorth.baseball.shared.trendDayText
import jp.icenorth.baseball.shared.trendGapText
import jp.icenorth.baseball.shared.teamPaint
import jp.icenorth.baseball.shared.trendLines

// ============================================================
// 順位の推移（先方 Issue #29 の3）。順位表の部ごとの下に、押して開く折れ線を出す。
// Web 版の順位表の下の「順位の推移」と同じ形。計算は共通部の `StandingsTrend.kt`
// （Web の src/online/standingsGap.js の写し）。ここは描くだけ。
// ⚠ 押して開く（順位表の高さを動かさない）。線は球団の色、自球団だけ太く。グラフを押すとその日の順位
// ============================================================

/** グラフの形（Web の viewBox 320×190 と同じ割合。余白も同じ） */
private const val TREND_W = 320.0
private const val TREND_H = 190.0
private val TREND_PAD = TrendPad(8.0, 8.0, 10.0, 10.0)
private val TrendNeutral = Color(0xFF64748B)

@Composable
internal fun StandingsTrendChart(series: TrendSeries, ownTeam: String?, year: Int?, shortOf: (String) -> String = { it }) {
    var open by rememberSaveable { mutableStateOf(false) }
    // 選んだ日（選んだときの年と番号）。年が変わったら右端（いま）に戻る（`pickedDay`）
    var pickYear by rememberSaveable { mutableStateOf<Int?>(null) }
    var pickIndex by rememberSaveable { mutableStateOf<Int?>(null) }
    val last = series.days.size - 1
    val at = pickedDay(pickIndex?.let { TrendPick(pickYear, it) }, series.days.size, year)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        TextButton(onClick = { open = !open }, modifier = Modifier.testTag("standings-trend-toggle")) {
            Text(if (open) "順位の推移を閉じる" else "順位の推移を見る")
        }
        if (!open) return@Column
        val look = LocalLook.current
        val muted = MaterialTheme.colorScheme.onSurfaceVariant
        val lines = trendLines(series, TREND_W, TREND_H, TREND_PAD)
        Canvas(
            Modifier
                .fillMaxWidth()
                .aspectRatio((TREND_W / TREND_H).toFloat())
                .testTag("standings-trend-chart")
                .semantics { contentDescription = "順位の推移（縦が順位、横が日付）" }
                .pointerInput(series, year) {
                    detectTapGestures { tap ->
                        val u = (tap.x / size.width).coerceIn(0f, 1f)
                        pickYear = year
                        pickIndex = kotlin.math.floor(u * last + 0.5f).toInt() // Web の Math.round と同じ（.5 は上へ）
                    }
                },
        ) {
            val sx = size.width / TREND_W.toFloat()
            val sy = size.height / TREND_H.toFloat()
            // 自球団は最後に描く（ほかの線の下に隠れない）
            lines.sortedBy { it.team == ownTeam }.forEach { line ->
                val own = line.team == ownTeam
                val color = look.teamLook(line.team)?.let { lookColor(teamPaint(it).accent) } ?: TrendNeutral
                val path = Path()
                line.points.forEachIndexed { i, p ->
                    val o = Offset(p.x.toFloat() * sx, p.y.toFloat() * sy)
                    if (i == 0) path.moveTo(o.x, o.y) else path.lineTo(o.x, o.y)
                }
                drawPath(path, color.copy(alpha = if (own) 1f else 0.75f), style = Stroke(width = (if (own) 3.2f else 1.4f) * sx, join = StrokeJoin.Round))
            }
            val cx = lines.first().points[at].x.toFloat() * sx
            drawLine(muted.copy(alpha = 0.7f), Offset(cx, (TREND_PAD.top - 4).toFloat() * sy), Offset(cx, (TREND_H - TREND_PAD.bottom + 4).toFloat() * sy), strokeWidth = 1.2f * sx)
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("${trendDayText(series.days[at])}の順位${if (at == last) "（いま）" else ""}　", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Bold)
            Text("グラフを押すと日を選べます", fontSize = 10.sp, color = muted)
        }
        Column(Modifier.testTag("standings-trend-list"), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            trendDayRows(series, at).forEach { row ->
                val own = row.team == ownTeam
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("${row.rank}", fontWeight = FontWeight.Bold, modifier = Modifier.width(18.dp))
                    TeamMark(row.team, size = 16.dp)
                    Text(shortOf(row.team), fontWeight = if (own) FontWeight.Bold else FontWeight.Normal, maxLines = 1, modifier = Modifier.weight(1f))
                    Text("${row.wins}勝${row.losses}敗　差${trendGapText(row.gap)}", fontSize = 12.sp, color = muted)
                }
            }
        }
    }
}
