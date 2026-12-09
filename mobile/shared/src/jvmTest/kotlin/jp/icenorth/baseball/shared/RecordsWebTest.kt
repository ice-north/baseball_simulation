package jp.icenorth.baseball.shared

import kotlinx.serialization.json.jsonObject
import kotlin.test.Test
import kotlin.test.assertEquals

/** オンラインの記録の見せ方（打順・守備位置ごとの試合数など）が Web 版と同じか（期待値は mobile/tools/expect-records.mjs が書き出す） */
class RecordsWebTest {
    private val expected = OnlineJson.parseToJsonElement(
        RecordsWebTest::class.java.getResource("/records-expected.json")!!.readText(),
    ).jsonObject

    @Test
    fun slotLinesMatchWeb() {
        val cases = expected.at("slots").list()
        assertEquals(8, cases.size)
        for (c in cases) {
            val want = c.at("lines").obj()
            val got = slotLinesOf(c.at("slots"))
            assertEquals(want?.at("order").str(), got?.order, "order ${c.at("slots")}")
            assertEquals(want?.at("pos").str(), got?.pos, "pos ${c.at("slots")}")
            assertEquals(want == null, got == null, "null ${c.at("slots")}")
        }
        assertEquals(expected.at("slotNote").str(), SLOT_NOTE)
    }

    @Test
    fun standingsTrendMatchesWeb() {
        val t = expected.at("trend")!!
        val series = trendSeriesOf(t.at("series"))!!
        val single = trendSeriesOf(t.at("single"))!!
        val lines = t.at("lines").list()
        listOf(series, single).forEachIndexed { k, s ->
            val want = lines[k].at("teams").list()
            val got = trendLines(s, 320.0, 190.0, TrendPad(8.0, 8.0, 10.0, 10.0))
            assertEquals(want.map { it.at("team").str() }, got.map { it.team }, "並び $k")
            want.zip(got).forEach { (w, g) ->
                w.at("points").list().zip(g.points).forEach { (wp, gp) ->
                    val a = wp.list()
                    assertEquals(a[0].num()!!, gp.x, 0.001, "x ${g.team}")
                    assertEquals(a[1].num()!!, gp.y, 0.001, "y ${g.team}")
                    assertEquals(listOf(a[2], a[3], a[4]).map { it.num()!!.toInt() }, listOf(gp.rank, gp.wins, gp.losses))
                }
            }
        }
        // 日が無い・ビューに無い部は描かない
        assertEquals(null, lines[2].obj())
        assertEquals(null, trendSeriesOf(t.at("nothing")))
        t.at("rows").list().forEachIndexed { i, rows ->
            val got = trendDayRows(series, i).map { listOf(it.team, it.rank.toString(), it.wins.toString(), it.losses.toString(), trendGapText(it.gap)) }
            val want = rows.list().map { r -> r.list().map { v -> v.str() ?: v.num()!!.toInt().toString() } }
            assertEquals(want, got, "その日の順位 $i")
        }
        assertEquals(t.at("dayText").list().map { it.str() }, listOf(403, 1012, 930, 1101).map { trendDayText(it) })
        for (c in t.at("picked").list()) {
            val p = c.at("pick").obj()?.let { TrendPick(it.at("year").num()?.toInt(), it.at("i").num()!!.toInt()) }
            assertEquals(c.at("at").num()!!.toInt(), pickedDay(p, series.days.size, c.at("year").num()?.toInt()), "選んだ日 $p")
        }
    }

    @Test
    fun gameChartsMatchWeb() {
        val c = expected.at("charts")!!
        val game = c.at("game").obj()!!
        val grid = plateGrid(game)
        val want = c.at("grid").obj()!!
        assertEquals(want.keys.toList(), grid.keys.toList())
        for ((team, rows) in want) {
            val got = grid.getValue(team)
            assertEquals(rows.list().size, got.size, "打者の数 $team")
            rows.list().zip(got).forEach { (w, g) ->
                assertEquals(listOf(w.at("index").num()!!.toInt(), w.at("order").num()!!.toInt(), w.at("first").num()!!.toInt()), listOf(g.index, g.order, g.first), "打者 ${g.name}")
                assertEquals(w.at("name").str(), g.name)
                val cells = w.at("cells").list().map { x -> listOf(x.at("inning").num()!!.toInt().toString(), x.at("code").str(), x.at("text").str(), x.at("label").str(), x.at("tone").str(), x.at("runs").num()!!.toInt().toString()) }
                assertEquals(cells, g.cells.map { listOf(it.inning.toString(), it.code, it.text, it.label, it.tone, it.runs.toString()) }, "マス ${g.name}")
            }
        }
        val has = c.at("hasGrid").list().map { it.bool() }
        assertEquals(has, listOf(hasPlateGrid(game), hasPlateGrid(kotlinx.serialization.json.JsonObject(game + ("plays" to kotlinx.serialization.json.JsonObject(emptyMap())))), hasPlateGrid(kotlinx.serialization.json.JsonObject(game + ("plays" to kotlinx.serialization.json.JsonNull)))))
        val balls = battedBalls(game)
        val wantBalls = c.at("balls").list()
        assertEquals(wantBalls.size, balls.size, "打球の数")
        wantBalls.zip(balls).forEach { (w, b) ->
            assertEquals(listOf(w.at("team").str(), w.at("name").str(), w.at("code").str(), w.at("text").str(), w.at("kind").str(), w.at("half").str()), listOf(b.team, b.name, b.code, b.text, b.kind, b.half.toString()))
            assertEquals(listOf(w.at("dir").num(), w.at("dist").num(), w.at("la").num(), w.at("inning").num()), listOf(b.dir, b.dist, b.la, b.inning.toDouble()))
        }
        c.at("places").list().zip(balls).forEach { (w, b) ->
            val (x, y) = placeOf(b)
            assertEquals(w.list()[0].num()!!, x, 0.001, "x ${b.name}")
            assertEquals(w.list()[1].num()!!, y, 0.001, "y ${b.name}")
        }
        assertEquals(c.at("counts").list().map { it.num()!!.toInt() }, listOf("all", "佐世保", "瀬戸内").map { ballsOf(balls, it).size })
        assertEquals(c.at("reach").num(), SPRAY_REACH)
        assertEquals(c.at("playText").obj()!!.mapValues { it.value.str() }, PLAY_TEXT)
    }

    @Test
    fun freeAgentsMatchWeb() {
        val f = expected.at("freeAgents")!!
        val roster = OnlineJson.parseToJsonElement(RecordsWebTest::class.java.getResource("/view-running.json")!!.readText()).at("roster").list().mapNotNull { it.obj() }
        val players = roster.take(10) + kotlinx.serialization.json.JsonObject(roster[3] + ("id" to kotlinx.serialization.json.JsonPrimitive(9001)))
        val got = freeAgentOrder(players)
        val want = f.at("order").list()
        assertEquals(want.map { it.list()[0].num()!!.toLong() }, got.map { it.first.at("id").num()!!.toLong() })
        want.zip(got).forEach { (w, g) -> assertEquals(w.list()[1].num()!!, g.second, 0.00001) }
        for (c in f.at("blocks").list()) {
            assertEquals(c.at("block").str(), freeAgentBlock(c.at("fa").obj()!!, c.at("player").obj()), "${c.at("fa")} ${c.at("player")}")
        }
        assertEquals("""{"playerId":12}""", Commands.freeAgentClaim(12).toString())
        assertEquals("""{"withdraw":true}""", Commands.freeAgentClaim(null).toString())
    }
}
