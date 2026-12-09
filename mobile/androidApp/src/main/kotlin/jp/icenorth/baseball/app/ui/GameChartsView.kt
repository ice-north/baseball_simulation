package jp.icenorth.baseball.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import jp.icenorth.baseball.shared.BattedBall
import jp.icenorth.baseball.shared.FIELD_BASES
import jp.icenorth.baseball.shared.LeagueView
import jp.icenorth.baseball.shared.SPRAY_REACH
import jp.icenorth.baseball.shared.at
import jp.icenorth.baseball.shared.ballsOf
import jp.icenorth.baseball.shared.battedBalls
import jp.icenorth.baseball.shared.fieldAt
import jp.icenorth.baseball.shared.fieldFenceOf
import jp.icenorth.baseball.shared.hasPlateGrid
import jp.icenorth.baseball.shared.placeOf
import jp.icenorth.baseball.shared.plateGrid
import jp.icenorth.baseball.shared.str
import jp.icenorth.baseball.shared.teamShort
import kotlinx.serialization.json.JsonObject
import kotlin.math.hypot
import kotlin.math.roundToInt

// ============================================================
// 試合結果の図（先方 Issue #29 の4）。試合の詳細の「個人成績」の下に、押して開く2つの図:
//   打席ごとの結果のマス目（安打は赤・四死球は青・アウトは灰・失策は茶、点が入った打席は枠を太く）と
//   この試合の打球図（安打は塗り・アウトは白抜き・本塁打はフェンスの外の星。点を押すと打者と結果）。
// 計算は共通部の `GameCharts.kt`（Web の src/online/gamePlays.js の写し）。色は Web の試合の図と同じ。
// ⚠ 押して開く（試合の詳細が長くなりすぎないように。Web と同じ）。記録の無い古い試合ではボタンごと出さない
// ============================================================

private val ToneColors = mapOf(
    "hit" to Color(0xFFDC2626),
    "walk" to Color(0xFF2563EB),
    "error" to Color(0xFF7C5A2A),
    "out" to Color(0xFF475569),
)
private val Grass = Color(0xFF14351F)
private val Dirt = Color(0xFF6B4A2A)
private val Chalk = Color(0xFFF4F1DE)
private val Fence = Color(0xFFFBBF24)
private val BallHit = Color(0xFFEF4444)
private val BallError = Color(0xFFB45309)
private val BallOut = Color.White
private val BallEdge = Color(0xFF0B1722)
private val Picked = Color(0xFFFFD84D)

@Composable
internal fun GameChartsSection(view: LeagueView, game: JsonObject) {
    val balls = remember(game) { battedBalls(game) }
    val grid = remember(game) { hasPlateGrid(game) }
    if (!grid && balls.isEmpty()) return
    var open by rememberSaveable { mutableStateOf(false) }
    TextButton(onClick = { open = !open }, modifier = Modifier.testTag("game-charts-toggle")) {
        Text(if (open) "打席ごとの結果・打球図を閉じる" else "打席ごとの結果・打球図を見る")
    }
    if (!open) return
    PlateGridSection(view, game, grid)
    GameSpraySection(view, game, balls)
}

@Composable
private fun PlateGridSection(view: LeagueView, game: JsonObject, has: Boolean) {
    val away = game.at("away").str().orEmpty()
    val home = game.at("home").str().orEmpty()
    var team by rememberSaveable { mutableStateOf(if (view.teamName == home) home else away) }
    Section("打席ごとの結果") {
        if (!has) {
            Muted("この試合には打席の記録がありません。")
            return@Section
        }
        ChoiceRow(listOf(away to view.teamShort(away), home to view.teamShort(home)), team) { team = it }
        val rows = remember(game) { plateGrid(game) }[team].orEmpty()
        val width = maxOf(4, rows.maxOfOrNull { it.cells.size } ?: 0)
        val ink = MaterialTheme.colorScheme.onSurfaceVariant
        Row(Modifier.horizontalScroll(rememberScrollState()).testTag("plate-grid")) {
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text("打者", fontSize = 11.sp, color = ink, modifier = Modifier.width(88.dp))
                rows.forEach { Text(it.name, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.width(88.dp).size(88.dp, 26.dp)) }
            }
            (0 until width).forEach { i ->
                Column(verticalArrangement = Arrangement.spacedBy(3.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("${i + 1}", fontSize = 11.sp, color = ink, textAlign = TextAlign.Center, modifier = Modifier.width(30.dp))
                    rows.forEach { row ->
                        val cell = row.cells.getOrNull(i)
                        Box(
                            Modifier
                                .size(26.dp)
                                .then(
                                    if (cell == null) Modifier
                                    else Modifier
                                        .background(ToneColors[cell.tone] ?: ToneColors.getValue("out"), RoundedCornerShape(4.dp))
                                        .then(if (cell.runs > 0) Modifier.border(BorderStroke(2.5.dp, Picked), RoundedCornerShape(4.dp)) else Modifier)
                                        .semantics { contentDescription = "${i + 1}打席目 ${cell.inning}回 ${cell.label}${if (cell.runs > 0) "（${cell.runs}点）" else ""}" },
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            if (cell != null) Text(cell.text, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Color.White)
                        }
                    }
                }
            }
        }
        Muted("赤＝安打　青＝四死球　灰＝アウト　茶＝失策　（枠が太い＝点が入った打席）")
    }
}

/** 打球の場所の文（「3回裏 田中 二塁打（105m）」。Web の打球図と同じ書き方） */
private fun ballText(b: BattedBall) = "${b.inning}回${if (b.half == 'b') "裏" else "表"} ${b.name} ${b.text}（${b.dist.roundToInt()}m）"

@Composable
private fun GameSpraySection(view: LeagueView, game: JsonObject, balls: List<BattedBall>) {
    val away = game.at("away").str().orEmpty()
    val home = game.at("home").str().orEmpty()
    var team by rememberSaveable { mutableStateOf("all") }
    // ⚠ 球団を替えたら選び直し（`onSelect` で null に戻す。鍵で作り直すと、点の当たり判定が前の state に書いていた）
    var picked by rememberSaveable { mutableStateOf<Int?>(null) }
    Section("この試合の打球図") {
        if (balls.isEmpty()) {
            Muted("この試合には打球の記録がありません。")
            return@Section
        }
        ChoiceRow(listOf("all" to "両チーム", away to view.teamShort(away), home to view.teamShort(home)), team) { team = it; picked = null }
        val shown = ballsOf(balls, team)
        SprayField(shown, picked) { picked = if (picked == it) null else it }
        Text(picked?.let { shown.getOrNull(it) }?.let(::ballText) ?: "点を押すと打者と結果が出ます。", style = MaterialTheme.typography.bodySmall, modifier = Modifier.testTag("spray-caption"))
        Muted("赤＝安打　白＝アウト　茶＝失策　星＝本塁打（外野の外）")
    }
}

/** 図の範囲（Web の viewBox と同じ。本塁が下の中央、1メートル＝1） */
private const val SPRAY_W = SPRAY_REACH * 2
private const val SPRAY_H = SPRAY_REACH + 10

@Composable
private fun SprayField(balls: List<BattedBall>, picked: Int?, onPick: (Int) -> Unit) {
    val places = remember(balls) { balls.map(::placeOf) }
    Canvas(
        Modifier
            .fillMaxWidth()
            .aspectRatio((SPRAY_W / SPRAY_H).toFloat())
            .testTag("game-spray")
            .semantics { contentDescription = "この試合の打球図（${balls.size}球）" }
            .pointerInput(balls) {
                detectTapGestures { tap ->
                    val s = size.width / SPRAY_W
                    // 押した所にいちばん近い点（指の太さぶん、14m 以内）
                    places.withIndex()
                        .map { (i, p) -> i to hypot(tap.x / s - (p.first + SPRAY_REACH), tap.y / s - (SPRAY_REACH - p.second)) }
                        .filter { it.second < 14 }
                        .minByOrNull { it.second }
                        ?.let { onPick(it.first) }
                }
            },
    ) {
        val s = (size.width / SPRAY_W).toFloat()
        fun pt(p: Pair<Double, Double>) = Offset(((p.first + SPRAY_REACH) * s).toFloat(), ((SPRAY_REACH - p.second) * s).toFloat())
        val home = pt(0.0 to 0.0)
        val fence = (-45..45).map { pt(fieldAt(it.toDouble(), fieldFenceOf(it.toDouble()))) }
        drawPath(Path().apply { moveTo(home.x, home.y); fence.forEach { lineTo(it.x, it.y) }; close() }, Grass)
        drawLine(Chalk, home, fence.first(), strokeWidth = 0.8f * s)
        drawLine(Chalk, home, fence.last(), strokeWidth = 0.8f * s)
        drawPath(Path().apply { moveTo(fence[0].x, fence[0].y); fence.drop(1).forEach { lineTo(it.x, it.y) } }, Fence, style = Stroke(1.4f * s))
        val diamond = Path().apply { FIELD_BASES.map(::pt).forEachIndexed { i, o -> if (i == 0) moveTo(o.x, o.y) else lineTo(o.x, o.y) }; close() }
        drawPath(diamond, Dirt)
        drawPath(diamond, Chalk, style = Stroke(0.8f * s))
        balls.forEachIndexed { i, b ->
            val c = pt(places[i])
            val edge = if (picked == i) Picked else BallEdge
            val edgeWidth = (if (picked == i) 2f else 1f) * s
            if (b.kind == "homer") {
                val star = listOf(0.0 to -5.5, 1.6 to -1.8, 5.5 to -1.7, 2.5 to 0.8, 3.6 to 4.7, 0.0 to 2.5, -3.6 to 4.7, -2.5 to 0.8, -5.5 to -1.7, -1.6 to -1.8)
                val path = Path().apply { star.forEachIndexed { k, (x, y) -> val o = Offset(c.x + x.toFloat() * s, c.y + y.toFloat() * s); if (k == 0) moveTo(o.x, o.y) else lineTo(o.x, o.y) }; close() }
                drawPath(path, Fence)
                drawPath(path, edge, style = Stroke(edgeWidth))
            } else {
                val fill = when (b.kind) { "hit" -> BallHit; "error" -> BallError; else -> BallOut }
                drawCircle(fill, 3.6f * s, c)
                drawCircle(edge, 3.6f * s, c, style = Stroke(edgeWidth))
            }
        }
    }
}
