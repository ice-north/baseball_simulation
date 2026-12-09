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
}
