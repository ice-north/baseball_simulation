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
}
