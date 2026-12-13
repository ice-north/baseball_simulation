package jp.icenorth.baseball.shared

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Web 版の `src/online/notices.js` と同じ数え方になっていること */
class NoticesTest {
    private fun view(json: String): JsonObject = Json.parseToJsonElement(json).jsonObject

    @Test
    fun packSelectionCountsUntilChosen() {
        val waiting = view("""{"pendingPack":{"packs":[],"chosen":null},"phase":{"kind":"contract"}}""")
        assertEquals("pack_select", pendingProcedure(waiting)?.kind, "初期メンバー待ちの間はリーグの手続きを出さない")
        assertNull(pendingProcedure(view("""{"pendingPack":{"packs":[],"chosen":"pack-3"},"phase":{"kind":"contract"}}""")))
    }

    @Test
    fun campCountsUntilAllRoundsAreDone() {
        val half = pendingProcedure(view("""{"phase":{"kind":"camp","deadline":"2026-11-08T00:00:00Z","camp":{"rounds":1,"total":4}}}"""))
        assertEquals("第2クール / 全4クール", half?.progress)
        assertEquals("第2/4クール", half?.shortProgress)
        assertEquals("2026-11-08T00:00:00Z", half?.deadline)
        // ⚠ キャンプには「決定」が無い。4クール終えたら済み
        assertNull(pendingProcedure(view("""{"phase":{"kind":"camp","camp":{"rounds":4,"total":4}}}""")))
    }

    @Test
    fun otherProceduresCountUntilDecided() {
        val open = pendingProcedure(view("""{"phase":{"kind":"contract"},"phaseDeadline":"2026-11-09T00:00:00Z"}"""))
        assertEquals("契約更改", open?.label)
        assertEquals("2026-11-09T00:00:00Z", open?.deadline, "締め切りはビューの側にもある")
        assertNull(pendingProcedure(view("""{"phase":{"kind":"contract","submission":{"ready":true}}}""")))
        assertNull(pendingProcedure(view("""{"phase":null}""")))
        assertNull(pendingProcedure(null))
    }

    @Test
    fun delegatedProceduresAreNotOurs() {
        // ⚠ 指導者に任せた手続きはサーバーが決定を待たない（Web 版と同じ。`leagueEngine` の `waitsFor`）
        assertNull(pendingProcedure(view("""{"phase":{"kind":"tryout","delegated":true}}""")))
        assertNull(pendingProcedure(view("""{"phase":{"kind":"camp","delegated":true,"camp":{"rounds":0,"total":4}}}""")))
        assertEquals("tryout", pendingProcedure(view("""{"phase":{"kind":"tryout","delegated":false}}"""))?.kind)
    }

    @Test
    fun countAddsWaitingTrades() {
        val raw = view("""{"phase":{"kind":"tryout"},"trades":[{"id":"a","myTurn":true},{"id":"b","myTurn":false},{"id":"c","myTurn":true}]}""")
        assertEquals(2, waitingTradeCount(raw))
        assertEquals(3, noticeCount(raw))
        assertEquals(0, noticeCount(view("""{}""")))
    }

    @Test
    fun packWaitingShowsWhenTheTeamStarts() {
        // 選ぶ前は出さない（手続きの帯のほう）
        assertNull(packWaiting(view("""{"pendingPack":{"packs":[],"chosen":null}}""")))
        assertNull(packWaiting(view("""{"phase":{"kind":"camp"}}""")))
        // キャンプの前は見込み
        val before = packWaiting(view("""{"pendingPack":{"packs":[{"id":"pack-3","name":"セット3","feature":"投手厚め・少数精鋭"}],"chosen":"pack-3","joinsAt":"2026-11-08T15:00:00.000Z","joinsInCamp":false}}"""))
        assertEquals(PackWaiting("セット3", "投手厚め・少数精鋭", "2026-11-08T15:00:00.000Z", estimated = true), before)
        // キャンプの最中は締め切りが決まっている
        val inCamp = packWaiting(view("""{"pendingPack":{"packs":[{"id":"pack-3","name":"セット3"}],"chosen":"pack-3","joinsAt":"2026-11-08T15:00:00.000Z","joinsInCamp":true}}"""))
        assertEquals(false, inCamp?.estimated)
        assertNull(inCamp?.feature)
        assertEquals(false, inCamp?.afterStove)
        // ストーブリーグが開いている間に参加した人は、その年の契約更改・トライアウトに間に合わない（監査26。Web 版と同じ文）
        val lateRaw = view("""{"pendingPack":{"packs":[{"id":"pack-3","name":"セット3"}],"chosen":"pack-3","joinsAt":"2026-11-07T15:00:00.000Z","joinsInCamp":true,"afterStove":true},"phase":{"kind":"contract","stove":true}}""")
        assertEquals(true, packWaiting(lateRaw)?.afterStove)
        assertEquals(PACK_AFTER_STOVE_TEXT, packWaiting(lateRaw)?.lateText)
        assertEquals(PACK_AFTER_STOVE_TEXT, packLateText(lateRaw))
        assertNull(packLateText(view("""{"pendingPack":{"packs":[],"chosen":null}}""")))
        assertNull(packLateText(view("""{"phase":{"kind":"contract","stove":true}}""")))
        assertNull(inCamp?.lateText)
        // キャンプが開いている間に参加した人は、その年のキャンプに間に合わない（セットが入るのはキャンプの終わり）
        val campRaw = view("""{"pendingPack":{"packs":[{"id":"pack-3","name":"セット3"}],"chosen":"pack-3","joinsAt":"2026-11-08T15:00:00.000Z","joinsInCamp":true,"afterCamp":true},"phase":{"kind":"camp"}}""")
        assertEquals(true, packWaiting(campRaw)?.afterCamp)
        assertEquals(PACK_AFTER_CAMP_TEXT, packWaiting(campRaw)?.lateText)
        assertEquals(PACK_AFTER_CAMP_TEXT, packLateText(campRaw))
        assertEquals(
            "今年のキャンプには間に合いません。選んだセットはキャンプの後に名簿へ入り、開幕から自分の球団として戦います。",
            PACK_AFTER_CAMP_TEXT,
        )
        assertEquals(
            "今年のストーブリーグ（契約更改・トライアウト）には間に合いません。選んだセットはストーブリーグの後に名簿へ入り、キャンプから自分で決められます。",
            PACK_AFTER_STOVE_TEXT,
        )
    }
}
