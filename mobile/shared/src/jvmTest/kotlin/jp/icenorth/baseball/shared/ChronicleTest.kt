package jp.icenorth.baseball.shared

import kotlinx.serialization.json.JsonObject
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * 年代記（節目・引退・裏の大会・マジック・球団史）の紙面と文。
 * 窓口の答えは mobile/tools/chronicle-fixtures.mjs で作ったもの（resources/chronicle/）。
 * 作った紙面は build/chronicle-pages.txt に書き出す（文面を目で確かめる用）
 */
class ChronicleTest {
    private fun res(name: String) = javaClass.getResource("/chronicle/$name")!!.readText()
    private val late = OnlineJson.decodeFromString<LeagueView>(res("view-late.json"))
    private val lateRaw = OnlineJson.decodeFromString<JsonObject>(res("view-late.json"))
    private val off = OnlineJson.decodeFromString<LeagueView>(res("view-offseason.json"))
    private val offRaw = OnlineJson.decodeFromString<JsonObject>(res("view-offseason.json"))
    private val team = OnlineJson.decodeFromString<JsonObject>(res("team.json"))

    private fun dump(page: FrontPage): String = buildString {
        appendLine("【${page.title}】 ${page.issue}  ${page.team} ${page.standing}")
        appendLine("■ ${page.headline}")
        page.articles.forEach { appendLine("- <${it.kicker}> ${it.title}\n    ${it.body}") }
    }

    private fun noHoles(page: FrontPage) {
        for (a in page.articles) for (text in listOf(a.title, a.body))
            assertTrue("null" !in text && "\${" !in text, "穴がある: $text")
    }

    @Test
    fun readsChronicle() {
        assertTrue(late.races.isNotEmpty(), "マジックが無い")
        assertTrue(late.chronicle.milestones.isNotEmpty(), "節目が無い")
        assertTrue(off.chronicle.retired.isNotEmpty(), "引退が無い")
        assertTrue(off.chronicle.world.any { it.kind == "koshien" } && off.chronicle.world.any { it.kind == "grand" }, "裏の大会が無い")
        val c = OnlineJson.decodeFromJsonElement(TeamChronicle.serializer(), team.at("chronicle")!!)
        assertTrue(c.seasons.isNotEmpty() && c.records.isNotEmpty())
        assertTrue(c.seasons.first().line.contains("勝"), c.seasons.first().line)
    }

    @Test
    fun papersCarryChronicle() {
        val localLate = buildFrontPage(late, lateRaw)
        val nationalLate = buildNationalPage(late, lateRaw, localLate)
        val localOff = buildFrontPage(off, offRaw)
        val nationalOff = buildNationalPage(off, offRaw, localOff)
        File("build/chronicle-pages.txt").writeText(listOf(localLate, nationalLate, localOff, nationalOff).joinToString("\n") { dump(it) })
        listOf(localLate, nationalLate, localOff, nationalOff).forEach(::noHoles)
        // 終盤: 戦線にマジック、リーグ全体の記録
        assertTrue(nationalLate.articles.any { it.kicker.endsWith("戦線") && ("マジック" in it.body || "決定" in it.body) }, "戦線にマジックが無い")
        assertTrue(nationalLate.articles.any { it.kicker == "記録" }, "全国紙に節目が無い")
        // 甲子園（8月）は同じ年のうちは載る。年度更新のあとは載せない（去年の話になる）
        assertTrue(nationalLate.articles.any { it.kicker == "高校野球" }, "全国紙に高校野球が無い")
        assertTrue(nationalOff.articles.none { it.kicker == "高校野球" }, "年をまたいだ高校野球が載っている")
        // オフ: 引退
        assertTrue(nationalOff.articles.any { it.kicker == "引退" }, "全国紙に引退が無い")
        assertTrue(nationalOff.articles.first { it.kicker == "引退" }.body.contains("の打撃コーチとして"), "引退後の役職の書き方")
        // 今季総括号（年度更新のあと〜開幕前。サーバーの seasonReview の記事をそのまま載せる）
        val review = assertNotNull(off.seasonReview, "今季総括号が無い")
        assertTrue(nationalOff.headline.startsWith("今季総括号"), nationalOff.headline)
        assertEquals(review.lead, nationalOff.lead)
        assertTrue(nationalOff.articles.any { it.kicker == "頂点" }, "総括号に頂点が無い")
        assertTrue(late.seasonReview == null, "シーズン中に総括号が出ている")
    }

    /** 決着の記事は11月の手続きの間も残るので、時期によらない文にする（「プレーオフに臨む」と書かない） */
    @Test
    fun decidedRaceReadsTheSameAfterTheSeason() {
        val team = late.teamName!!
        val decided = Race(league = late.teamLeagues[team], leagueName = "1部", kind = "first", team = team, clinched = true)
        val contract = late.copy(phase = Phase(kind = "contract"), races = listOf(decided))
        val article = buildFrontPage(contract, lateRaw).articles.first { it.kicker == "決定" }
        assertEquals("レギュラーシーズン1位の座を手にした。", article.body)
        // 決定の文はどれも先の予定（プレーオフ・開幕）を言わない
        for (kind in listOf("first", "promotion", "survive", "relegated"))
            assertTrue("臨む" !in raceText(decided.copy(kind = kind), { it })!!.body, kind)
    }

    /** 球団史・記録の行: 歴代記録は PC と同じ上位10人まで、年は「N年目」 */
    @Test
    fun teamChronicleLines() {
        val c = OnlineJson.decodeFromJsonElement(TeamChronicle.serializer(), team.at("chronicle")!!)
        val hr = c.records.first { it.stat == "homeruns" }
        assertEquals(10, TEAM_RECORD_ROWS)
        // 見本の JSON は3人まで返していた頃のもの。サーバーは10人まで返し、アプリも全部並べる
        assertTrue(hr.season.size in 3..TEAM_RECORD_ROWS, "${hr.season.size}")
        val lines = hr.season.take(TEAM_RECORD_ROWS).mapIndexed { i, x -> seasonRecordLine(i + 1, x) }
        assertTrue(lines[0].startsWith("1位　${hr.season[0].name}（1年目"), lines[0])
        assertTrue(lines[2].startsWith("3位　"), lines[2])
        assertEquals("1位　山田（2年目・今季）　32", seasonRecordLine(1, RecordRow("山田", 2, 32, current = true)))
        assertEquals("2位　山田（現役）　120", careerRecordLine(2, RecordRow("山田", null, 120, active = true)))
        assertTrue(c.seasons.first().historyLine().startsWith("1年目　"), c.seasons.first().historyLine())
        assertEquals("2年目 8月28日　山田　シーズン30本塁打に到達", milestoneLine(Milestone(year = 2, month = 8, day = 28, label = "シーズン30本塁打", name = "山田")))
        assertEquals("3年目　山田（36歳）　殿堂入り", retiredHead(Retired(year = 3, name = "山田", age = 36, hallOfFame = true)))
    }

    @Test
    fun raceWording() {
        val short = { n: String -> n.take(2) }
        assertEquals("宮崎、昇格へマジック3", raceText(Race(leagueName = "2部", kind = "promotion", team = "宮崎アトラス", magic = 3, rival = "新潟ブルズ", left = 5), short)!!.head)
        assertEquals("宮崎、1部1位が決定", raceText(Race(leagueName = "1部", kind = "first", team = "宮崎アトラス", clinched = true), short)!!.head)
        assertEquals("通算100安打に到達（このリーグで）", milestoneText(Milestone(kind = "career", label = "通算100安打")))
        assertNotNull(worldText(WorldNews(kind = "koshien", champion = "A高"), short))
        // 日本一決定戦の優勝はこのリーグの球団なら内部名。いまの球団名に引き直す（2026-11-24 監査）
        val label = { n: String -> if (n == "三河ハリケーンズ") "新名フェニックス" else n }
        assertEquals(
            "独立リーグ日本一は新名フェニックス（四国）",
            worldText(WorldNews(kind = "grand", champion = "三河ハリケーンズ", championLeague = "四国", ours = "三河ハリケーンズ", oursResult = "優勝"), short, label)!!.head,
        )
    }
}
