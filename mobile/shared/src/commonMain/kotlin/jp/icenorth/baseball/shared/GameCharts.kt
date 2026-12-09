package jp.icenorth.baseball.shared

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * 試合結果の図（打席ごとの結果のマス目・この試合の打球図。先方 Issue #29 の4）。
 * Web 版 src/online/gamePlays.js の `plateGrid`・`hasPlateGrid`・`battedBalls`・`placeOf`・`ballsOf` と、
 * 球場の寸法 src/online/look/motionField.js の `at`・`fenceOf`・`BASES` の写し
 * （答え合わせは `RecordsWebTest`、期待値は mobile/tools/expect-records.mjs）。画面は描くだけ。
 * 行の形は [打者の番号, 記号, 点, アウト, 塁, 守備位置, 向き, 飛距離, 角度, カウント]。
 * ⚠ 前からある試合には `plays` か打球の記録が無い。そのときは図を出さない
 */

/** 記号 → 画面の文（Web の `PLAY_TEXT`） */
val PLAY_TEXT: Map<String, String> = mapOf(
    "本" to "ホームラン", "三" to "三塁打", "二" to "二塁打", "安" to "安打", "四" to "四球", "死" to "死球",
    "振" to "三振", "犠" to "犠打", "併" to "併殺打", "失" to "失策で出塁", "凡" to "凡退",
    "走" to "走者が進んで得点", "刺" to "走者がアウト",
)

private val HIT_CODES = setOf("本", "三", "二", "安")
private val WALK_CODES = setOf("四", "死")
/** マス目に書く1字（塁打は数字、そのほかは記号） */
private val CELL_TEXT = mapOf("三" to "3", "二" to "2")

/** マスの色の種類: 安打＝`hit`・四死球＝`walk`・アウト＝`out`・失策出塁＝`error` */
fun cellTone(code: String) = when {
    code in HIT_CODES -> "hit"
    code in WALK_CODES -> "walk"
    code == "失" -> "error"
    else -> "out"
}

data class GridCell(val inning: Int, val code: String, val text: String, val label: String, val tone: String, val runs: Int)

data class GridRow(val index: Int, val name: String, val order: Int, val first: Int, val cells: List<GridCell>)

private data class HalfKey(val key: String, val inning: Int, val half: Char)

/** 半回の鍵を試合の順に並べる（「1t」「1b」「2t」…）。数で始まらない鍵は捨てる（Web の parseInt と同じ） */
private fun halfKeys(plays: JsonObject?): List<HalfKey> = plays.orEmpty().keys
    .mapNotNull { key ->
        val inning = key.takeWhile { it.isDigit() }.toIntOrNull() ?: return@mapNotNull null
        val half = key.last()
        if (half != 't' && half != 'b') null else HalfKey(key, inning, half)
    }
    .sortedWith(compareBy<HalfKey> { it.inning }.thenBy { if (it.half == 't') 0 else 1 })

/** 打席の行（配列で、1つ目が打者の番号）。打者の居ない行（走・刺）や形の崩れた行は null */
private fun batterRow(e: JsonElement): JsonArray? {
    val row = e as? JsonArray ?: return null
    if (row.isEmpty() || row[0] is JsonNull) return null
    return row
}

private fun number(e: JsonElement?): Double = e.num()?.takeIf { !it.isNaN() } ?: 0.0

private fun playersOf(game: JsonObject, team: String) = game.at("teams", team).list()

/**
 * 打席ごとの結果のマス目。球団ごとに、打者を打順（出た順）に並べ、打席の順にマスを付ける。
 * 途中で退いた選手（箱の打順が 0）は「初めて打席に立ったのが何人目か」から 1〜9 に直す
 */
fun plateGrid(game: JsonObject): Map<String, List<GridRow>> {
    val away = game.at("away").str().orEmpty()
    val home = game.at("home").str().orEmpty()
    data class Entry(val index: Int, val name: String, val order: Int, val first: Int, val cells: MutableList<GridCell>)
    val result = linkedMapOf(away to linkedMapOf<Int, Entry>(), home to linkedMapOf())
    val seen = mutableMapOf(away to 0, home to 0)
    val plays = game.at("plays").obj()
    for ((key, inning, half) in halfKeys(plays)) {
        val team = if (half == 'b') home else away
        val players = playersOf(game, team)
        for (e in plays.at(key).list()) {
            val row = batterRow(e) ?: continue
            val index = row[0].num()?.toInt() ?: continue
            val code = row.getOrNull(1).str().orEmpty()
            val slot = (seen.getValue(team) % 9) + 1
            seen[team] = seen.getValue(team) + 1
            val map = result.getValue(team)
            val entry = map.getOrPut(index) {
                val p = players.getOrNull(index)
                val order = p.at("battingOrder").num()?.takeIf { it > 0 }?.toInt() ?: slot
                Entry(index, p.at("name").str()?.takeIf { it.isNotEmpty() } ?: "（記録なし）", order, map.size, mutableListOf())
            }
            entry.cells += GridCell(inning, code, CELL_TEXT[code] ?: code, PLAY_TEXT[code] ?: code, cellTone(code), number(row.getOrNull(2)).toInt())
        }
    }
    return result.mapValues { (_, map) ->
        map.values.sortedWith(compareBy<Entry> { it.order }.thenBy { it.first }).map { GridRow(it.index, it.name, it.order, it.first, it.cells) }
    }
}

/** マス目を出せる試合か（打席の記録がある試合） */
fun hasPlateGrid(game: JsonObject?): Boolean = game.at("plays").obj().orEmpty().values.any { it.list().isNotEmpty() }

data class BattedBall(
    val team: String,
    val name: String,
    val code: String,
    val text: String,
    /** `homer`（本塁打）・`hit`（安打）・`error`（失策で出塁）・`out`（アウト） */
    val kind: String,
    val dir: Double,
    val dist: Double,
    val la: Double,
    val inning: Int,
    val half: Char,
)

/** この試合の打球（前へ飛んだ打席）。打席の記録の6〜9個目（守備位置・向き・飛距離・角度）がある行だけ */
fun battedBalls(game: JsonObject?): List<BattedBall> {
    game ?: return emptyList()
    val away = game.at("away").str().orEmpty()
    val home = game.at("home").str().orEmpty()
    val plays = game.at("plays").obj()
    val balls = mutableListOf<BattedBall>()
    for ((key, inning, half) in halfKeys(plays)) {
        val team = if (half == 'b') home else away
        val players = playersOf(game, team)
        for (e in plays.at(key).list()) {
            val row = batterRow(e) ?: continue
            val pos = row.getOrNull(5).num()?.takeIf { it % 1.0 == 0.0 } ?: continue
            val dir = row.getOrNull(6).num()?.takeIf { it.isFinite() } ?: continue
            val dist = row.getOrNull(7).num()?.takeIf { it.isFinite() } ?: continue
            val index = row[0].num()?.toInt()
            val code = row.getOrNull(1).str().orEmpty()
            balls += BattedBall(
                team = team,
                name = index?.let { players.getOrNull(it) }.at("name").str()?.takeIf { it.isNotEmpty() } ?: "（記録なし）",
                code = code,
                text = PLAY_TEXT[code] ?: code,
                kind = when {
                    code == "本" -> "homer"
                    code in HIT_CODES -> "hit"
                    code == "失" -> "error"
                    else -> "out"
                },
                dir = dir,
                dist = dist,
                la = number(row.getOrNull(8)),
                inning = inning,
                half = half,
            )
        }
    }
    return balls
}

/** 球団の絞り込み（`all` なら全部） */
fun ballsOf(balls: List<BattedBall>, team: String) = if (team == "all") balls else balls.filter { it.team == team }

/** 図の外側の距離（メートル）。本塁打はフェンスの外、ここまでに収める */
const val SPRAY_REACH = 135.0

/** 向き（-45 三塁線 … 45 一塁線）と距離 → 座標（本塁が原点・一塁側が +x・外野方向が +y） */
fun fieldAt(dir: Double, dist: Double): Pair<Double, Double> {
    val r = dir * PI / 180
    return dist * sin(r) to dist * cos(r)
}

/** フェンスまでの距離（両翼100m・中堅122m） */
fun fieldFenceOf(dir: Double): Double = 100 + 22 * cos(abs(dir) * PI / 90)

private const val BASE_HALF = 27.43 / 1.4142135623730951
/** 本塁・一塁・二塁・三塁 */
val FIELD_BASES: List<Pair<Double, Double>> = listOf(0.0 to 0.0, BASE_HALF to BASE_HALF, 0.0 to BASE_HALF * 2, -BASE_HALF to BASE_HALF)

/** 打球の点の位置。本塁打はフェンスの少し外（飛距離がフェンスより長ければその距離）。ほかはフェンスの内側 */
fun placeOf(ball: BattedBall): Pair<Double, Double> {
    val fence = fieldFenceOf(ball.dir)
    val dist = if (ball.kind == "homer") min(SPRAY_REACH, max(ball.dist, fence + 6)) else max(0.0, min(ball.dist, fence - 1))
    return fieldAt(ball.dir, dist)
}
