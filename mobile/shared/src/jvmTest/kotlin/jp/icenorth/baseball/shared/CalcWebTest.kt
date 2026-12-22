package jp.icenorth.baseball.shared

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonObject
import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Web 版から写した計算のうち、ほかの `*WebTest`・`LogicTest`・`LookTest` が比べていないものが Web 版と同じ答えを出すか。
 * 場面（入力）と期待値は `mobile/tools/expect-calc.mjs` が Web 版の関数を呼んで書き出す（`calc-expected.json`）。
 * ⚠ ここで落ちたら、期待値を書き換えるのではなく Kotlin の写しを Web 版に合わせる（Web 版が正本）。
 */
class CalcWebTest {
    private val expected = OnlineJson.parseToJsonElement(
        CalcWebTest::class.java.getResource("/calc-expected.json")!!.readText(),
    ).jsonObject
    private val view = OnlineJson.decodeFromString<JsonObject>(
        CalcWebTest::class.java.getResource("/view-running.json")!!.readText(),
    )
    private val roster = view.at("roster").list().mapNotNull { it.obj() }

    /**
     * 期待値の節がそろっているか（監査27）。この検査の多くは `for (x in expected.at("…").list())` で、
     * 節が無いと空の一覧になって**何も比べずに通る**。Web 側（`expect-calc*.mjs`）で節の名前を変えたり
     * 消したりしたら、ここで落とす。節を足したら [SECTIONS] にも足す
     */
    @Test
    fun everyExpectedSectionIsFilled() {
        assertEquals(SECTIONS.sorted(), expected.keys.sorted(), "期待値の節が、この検査の読む節と合わない")
        fun filled(e: JsonElement?, path: String, depth: Int) {
            when (e) {
                is JsonObject -> {
                    assertTrue(e.isNotEmpty(), "期待値の $path が空")
                    if (depth < 2) e.forEach { (k, v) -> filled(v, "$path.$k", depth + 1) }
                }
                is JsonArray -> assertTrue(e.isNotEmpty(), "期待値の $path が空")
                else -> Unit
            }
        }
        for (key in SECTIONS) filled(expected[key], key, 1)
    }

    private companion object {
        val SECTIONS = listOf(
            "campGains", "notices", "settles", "doneTexts", "playerYears", "boards", "ageGrid", "turns", "abilities",
            "rates", "fixed", "labels", "labelTexts", "careers", "defense", "history", "summaryTimes", "chronicleTexts",
            "lineupEdit", "pitchingEdit", "campTargets", "campMenus", "viewParts", "contract", "tryout", "tradeSearch",
        )
    }

    private fun near(want: Double?, got: Double?, what: String) {
        assertEquals(want == null, got == null, "$what: 値の有無 want=$want got=$got")
        if (want != null && got != null) assertTrue(abs(want - got) < 1e-9, "$what: want=$want got=$got")
    }
    private fun JsonElement?.strs(): List<String?> = list().map { it.str() }
    private fun JsonElement?.ids(): List<Long?> = list().map { it.long() }
    private fun byId(id: Long?) = roster.first { it.at("id").long() == id }

    // ---- キャンプで伸びた能力のまとめ ----
    @Test
    fun campGainsMatchWeb() {
        val c = expected.at("campGains")!!
        val gains = c.at("gains").obj()
        val events = c.at("events").obj()
        fun check(want: List<JsonElement>, got: List<CampGainRow>, what: String) {
            assertEquals(want.map { it.at("id").long() }, got.map { it.player.at("id").long() }, "$what の並び")
            want.zip(got).forEach { (w, g) ->
                val id = w.at("id").long()
                assertEquals(w.at("items").list().map { it.list()[0].str() to it.list()[1].str() }, g.items.map { it.key to it.label }, "$what $id の項目")
                w.at("items").list().zip(g.items).forEach { (wi, gi) -> near(wi.list()[2].num(), gi.diff, "$what $id ${gi.key}") }
                near(w.at("sum").num(), g.sum, "$what $id の計")
                assertEquals(w.at("events").strs(), g.events, "$what $id の出来事")
            }
        }
        val rows = campGainRows(gains, roster, events)
        check(c.at("rows").list(), rows, "伸び")
        check(c.at("rowsNoEvents").list(), campGainRows(gains, roster), "伸び（出来事なし）")
        val totals = campGainTotals(gains)
        assertEquals(c.at("totals").list().map { it.list()[0].str() to it.list()[1].str() }, totals.map { it.key to it.label }, "球団の合計の並び")
        c.at("totals").list().zip(totals).forEach { (w, g) -> near(w.list()[2].num(), g.diff, "球団の合計 ${g.key}") }
        assertEquals(c.at("columns").list().map { it.list()[0].str() to it.list()[1].str() }, campGainColumns(rows), "表の列")
        for (s in c.at("sorted").list()) {
            val got = sortCampGainRows(rows, s.at("key").str()!!, s.at("dir").str() == "asc")
            assertEquals(s.at("ids").ids(), got.map { it.player.at("id").long() }, "並べ替え ${s.at("key").str()} ${s.at("dir").str()}")
        }
        for (f in c.at("formats").list()) assertEquals(f.list()[1].str(), formatGain(f.list()[0].num()!!), "伸びの書き方 ${f.list()[0]}")
        for (r in c.at("relevant").list())
            assertEquals(r.at("keys").strs(), relevantGains(byId(r.at("id").long()), r.at("changes").obj()).keys.toList(), "役に立つ項目 ${r.at("id")}")
        for (l in c.at("labels").list()) assertEquals(l.list()[1].str(), campGainLabel(l.list()[0].str()!!), "項目の名前")
    }

    // ---- 手続きの数・途中参加の知らせ・任せ方 ----
    @Test
    fun noticesMatchWeb() {
        val cases = expected.at("notices").list()
        assertEquals(22, cases.size)
        cases.forEachIndexed { i, c ->
            val raw = c.at("view").obj()
            val want = c.at("pending").obj()
            val got = pendingProcedure(raw)
            assertEquals(want == null, got == null, "手続き $i の有無")
            if (want != null && got != null) {
                assertEquals(want.at("kind").str(), got.kind, "手続き $i の種類")
                assertEquals(want.at("label").str(), got.label, "手続き $i の名前")
                assertEquals(want.at("deadline").str(), got.deadline, "手続き $i の締め切り")
                assertEquals(want.at("progress").str(), got.progress, "手続き $i の進み")
            }
            assertEquals(c.at("trades").int(), waitingTradeCount(raw), "返事待ち $i")
            assertEquals(c.at("total").int(), noticeCount(raw), "数 $i")
            val w = c.at("waiting").obj()
            val g = packWaiting(raw)
            assertEquals(w == null, g == null, "待ち $i の有無")
            if (w != null && g != null) {
                assertEquals(w.at("packName").str(), g.packName, "待ち $i")
                assertEquals(w.at("feature").str(), g.feature, "待ち $i")
                assertEquals(w.at("joinsAt").str(), g.joinsAt, "待ち $i")
                assertEquals(w.at("seasonEnd").bool(), g.seasonEnd, "待ち $i")
                assertEquals(w.at("estimated").bool(), g.estimated, "待ち $i")
                assertEquals(w.at("afterStove").bool(), g.afterStove, "待ち $i")
                assertEquals(w.at("afterCamp").bool(), g.afterCamp, "待ち $i")
                assertEquals(w.at("lateText").str(), g.lateText, "待ち $i")
            }
            assertEquals(c.at("late").str(), packLateText(raw), "間に合わない文 $i")
        }
    }

    @Test
    fun delegationMatchesWeb() {
        fun viewOf(e: JsonElement?): LeagueView? = e.obj()?.let { OnlineJson.decodeFromJsonElement<LeagueView>(it) }
        fun mapOf(e: JsonElement?): Map<String, String> = e.obj().orEmpty().mapValues { it.value.str()!! }
        val settles = expected.at("settles").list()
        assertEquals(60, settles.size)
        settles.forEachIndexed { i, c ->
            assertEquals(c.at("name").str(), delegationSettles(viewOf(c.at("view"))!!, mapOf(c.at("changes"))), "その場で決まるか $i ${c.at("changes")}")
        }
        expected.at("doneTexts").list().forEachIndexed { i, c ->
            assertEquals(c.at("text").str(), staffModesDoneText(mapOf(c.at("changes")), viewOf(c.at("before")), viewOf(c.at("after"))), "保存のあとの知らせ $i")
        }
    }

    // ---- 選手の年ごとの推移 ----
    @Test
    fun playerYearsMatchWeb() {
        val c = expected.at("playerYears")!!
        for (d in c.at("diffs").list()) near(d.list()[2].num(), yearDiff(d.list()[0].num(), d.list()[1].num()), "差 $d")
        val first = c.at("tables").list().first()
        for (p in c.at("periods").list())
            assertEquals(p.list()[2].str(), periodForYear(first.at("periods").list().mapNotNull { it.obj() }, p.list()[0].int()!!, p.list()[1].int())?.at("id").str(), "その年の期間 $p")
        c.at("tables").list().forEachIndexed { i, t ->
            val got = playerYearTable(t.at("player").obj()!!, t.at("years").list().mapNotNull { it.obj() }, t.at("periods").list().mapNotNull { it.obj() }, 4)
            assertEquals(t.at("abilities").list().map { it.list()[0].str() to it.list()[1].str() }, got.abilities.map { it.key to it.label }, "能力の列 $i")
            assertEquals(t.at("stats").list().map { it.list()[0].str() to it.list()[1].str() }, got.stats.map { it.id to it.label }, "成績の列 $i")
            val rows = t.at("rows").list()
            assertEquals(rows.size, got.rows.size, "行の数 $i")
            rows.zip(got.rows).forEach { (w, g) ->
                assertEquals(w.at("year").int(), g.year)
                assertEquals(w.at("age").int(), g.age)
                assertEquals(w.at("teams").strs(), g.teams)
                w.at("abilities").list().zip(got.abilities).forEach { (cell, a) ->
                    near(cell.list()[0].num(), g.abilities.getValue(a.key).value, "能力 $i ${g.year} ${a.key}")
                    near(cell.list()[1].num(), g.abilities.getValue(a.key).diff, "能力の差 $i ${g.year} ${a.key}")
                }
                w.at("stats").list().zip(got.stats).forEach { (v, s) -> near(v.num(), g.stats[s.id], "成績 $i ${g.year} ${s.id}") }
            }
        }
    }

    // ---- スコアボードの R・H・E ----
    @Test
    fun scoreBoardMatchesWeb() {
        expected.at("boards").list().forEachIndexed { i, b ->
            val game = b.at("game").obj()!!
            assertEquals(b.at("rows").list()[0].strs(), scoreBoardTotals(game, "away"), "先攻 $i")
            assertEquals(b.at("rows").list()[1].strs(), scoreBoardTotals(game, "home"), "後攻 $i")
        }
    }

    // ---- 年齢 × 守備位置の図 ----
    @Test
    fun ageGridMatchesWeb() {
        val c = expected.at("ageGrid")!!
        assertEquals(c.at("groups").strs(), AGE_GRID_GROUPS)
        assertEquals(c.at("top").int(), AGE_GRID_TOP)
        assertEquals(c.at("bottom").int(), AGE_GRID_BOTTOM)
        c.at("cases").list().forEachIndexed { i, case ->
            val people = case.at("people").list().map { OnlineJson.decodeFromJsonElement<AgeGridPerson>(it) }
            val got = ageGridRows(people, case.at("later").bool() == true)
            val want = case.at("rows").list()
            assertEquals(want.map { it.list()[0].str() }, got.map { it.label }, "段 $i")
            want.zip(got).forEach { (w, g) ->
                assertEquals(w.list()[1].list().map { it.ids() }, g.cells.map { cell -> cell.map { it.id } }, "枠 $i ${g.label}")
            }
        }
    }

    // ---- 日付とターン・能力の物差し・打率の書き方・球団名の引き直し・経歴 ----
    @Test
    fun textMatchesWeb() {
        for (t in expected.at("turns").list()) {
            val d = t.at("date")!!
            val date = GameDate(d.at("year").int()!!, d.at("month").int()!!, d.at("day").int()!!)
            val n = t.at("turns").int()
            val what = "$date / $n"
            assertEquals(t.at("turn").int(), if (n == null) turnOfDate(date) else turnOfDate(date, n), "ターン $what")
            assertEquals(t.at("label").str(), if (n == null) turnLabel(date) else turnLabel(date, n), "ターンの書き方 $what")
            assertEquals(t.at("head").str(), if (n == null) formatTurn(date) else formatTurn(date, n), "見出しのターン $what")
        }
        for (a in expected.at("abilities").list()) {
            val v = a.at("value").int()!!
            val velocity = a.at("velocity").bool() == true
            val stamina = a.at("stamina").bool() == true
            near(a.at("normalized").num(), normalizedAbility(v, velocity, stamina), "物差し $a")
            near(a.at("bar").num()!! / 100.0, abilityBarFraction(v, velocity, stamina).toDouble().let { Math.round(it * 100) / 100.0 }, "バー $a")
            assertEquals(a.at("rank").str(), abilityRank(v, velocity, stamina).toString(), "段位 $a")
        }
        for (r in expected.at("rates").list()) {
            val v = r.list()[0].num() ?: continue // 値の無いときの印は Web「—」・アプリ「-」（画面の字の違い。比べない）
            assertEquals(r.list()[1].str(), rate3(v), "率 $v")
        }
        for (f in expected.at("fixed").list())
            assertEquals(f.list()[1].strs(), (0..3).map { jsFixed(f.list()[0].num()!!, it) }, "小数の字 ${f.list()[0]}")
        val labels = expected.at("labels").obj()!!.mapValues { OnlineJson.decodeFromJsonElement<TeamLabel>(it.value) }
        val v = LeagueView(teamLabels = labels)
        for (t in expected.at("labelTexts").list()) assertEquals(t.list()[1].str(), v.teamLabelText(t.list()[0].str()!!), "球団名の引き直し ${t.list()[0]}")
        for (c in expected.at("careers").list()) {
            val history = c.at("history").list()
            val kept = withoutPlaceholderHighSchool(history, { it.at("type").str() }, { it.at("label").str() })
            assertEquals(c.at("kept").list().map { it.int() }, kept.map { history.indexOf(it) }, "経歴 $history")
        }
    }

    // ---- 守備範囲・球団の歩み ----
    @Test
    fun teamAnalysisMatchesWeb() {
        val d = expected.at("defense")!!
        assertEquals(d.at("grades").list().map { it.list()[0].str() }, DEFENSE_GRADES.map { it.label })
        d.at("grades").list().zip(DEFENSE_GRADES).forEach { (w, g) ->
            near(w.list()[1].num(), g.min.takeIf { it.isFinite() }, "境目 ${g.label}")
            assertEquals(w.list()[2].str()!!.removePrefix("#").lowercase(), (g.color and 0xFFFFFF).toString(16).padStart(6, '0'), "色 ${g.label}")
        }
        for (g in d.at("gradeAt").list()) assertEquals(g.list()[1].str(), defenseGrade(g.list()[0].num()!!).label, "ランク $g")
        for (p in d.at("players").list()) {
            val player = p.at("player").obj()!!
            for (a in p.at("at").list()) {
                val pos = a.list()[0].str()!!
                assertEquals(a.list()[1].int(), fitnessAt(player, pos), "適性 ${player.at("id")} $pos")
                near(a.list()[2].num(), defenseRange(player, pos), "守備範囲 ${player.at("id")} $pos")
            }
        }
        val h = expected.at("history")!!
        for (s in h.at("slots").list())
            assertEquals(s.list()[1].int(), historySlot(s.list()[0].at("league").str(), s.list()[0].at("rank").int()), "縦軸の位置 $s")
        h.at("current").list().forEachIndexed { i, c ->
            val lv = OnlineJson.decodeFromJsonElement<LeagueView>(c.at("view")!!)
            val got = historyPoints(emptyList(), lv, c.at("team").str()).singleOrNull()
            val want = c.at("row").obj()
            assertEquals(want == null, got == null, "今季の点 $i の有無")
            if (want != null && got != null) {
                assertEquals(want.at("year").int(), got.year, "今季の点 $i")
                assertEquals(want.at("league").str(), got.league, "今季の点 $i")
                assertEquals(want.at("rank").int(), got.rank, "今季の点 $i の順位")
                assertEquals(listOf(want.at("wins").int(), want.at("losses").int(), want.at("draws").int()), listOf(got.wins, got.losses, got.draws), "今季の点 $i")
                assertEquals(true, got.current)
            }
        }
    }

    @Test
    fun yearSummaryTimeMatchesWeb() {
        for (c in expected.at("summaryTimes").list()) {
            val a = c.list()
            assertEquals(a[3].bool(), isYearSummaryTime(a[0].int(), a[1].int(), a[2].int()), "まとめの時期 $c")
        }
    }

    // ---- 年代記の文 ----
    @Test
    fun chronicleTextsMatchWeb() {
        val c = expected.at("chronicleTexts")!!
        val short = { n: String -> "[$n]" }
        val label = { n: String -> "<$n>" }
        fun same(want: JsonElement?, got: ChronicleText?, what: String) {
            assertEquals(want.obj()?.let { it.at("head").str() to it.at("body").str() }, got?.let { it.head to it.body }, what)
        }
        for (r in c.at("races").list()) same(r.at("text"), raceText(OnlineJson.decodeFromJsonElement<Race>(r.at("race")!!), short), "マジック ${r.at("race")}")
        for (r in c.at("ranks").list()) assertEquals(r.list()[1].str(), draftRankText(OnlineJson.decodeFromJsonElement<ProDrafted>(r.list()[0])), "指名順位 $r")
        for (m in c.at("milestones").list()) assertEquals(m.list()[1].str(), milestoneText(OnlineJson.decodeFromJsonElement<Milestone>(m.list()[0])), "節目 $m")
        for (w in c.at("worlds").list()) same(w.at("text"), worldText(OnlineJson.decodeFromJsonElement<WorldNews>(w.at("world")!!), short, label), "裏の大会 ${w.at("world")}")
    }
}

/** [CalcWebTest] の続き: 編成の編集・キャンプの対象・契約更改の表・トライアウトの評価・トレードの探し方 */
class CalcWebEditTest {
    private val expected = OnlineJson.parseToJsonElement(
        CalcWebEditTest::class.java.getResource("/calc-expected.json")!!.readText(),
    ).jsonObject
    private val view = OnlineJson.decodeFromString<JsonObject>(
        CalcWebEditTest::class.java.getResource("/view-running.json")!!.readText(),
    )
    private val rawRoster = view.at("roster").list().mapNotNull { it.obj() }
    private val roster = rawRoster.map { OnlineJson.decodeFromJsonElement<Player>(it) }
    private val lineup = view.at("lineup").obj()!!

    private fun near(want: Double?, got: Double?, what: String) {
        assertEquals(want == null, got == null, "$what: 値の有無 want=$want got=$got")
        if (want != null && got != null) assertTrue(abs(want - got) < 1e-9, "$what: want=$want got=$got")
    }
    private fun JsonElement?.strs(): List<String?> = list().map { it.str() }
    private fun JsonElement?.ids(): List<Long> = list().map { it.long()!! }
    private fun JsonElement?.players(): List<Player> = list().map { OnlineJson.decodeFromJsonElement<Player>(it) }
    private fun slotsOf(slots: List<BatterSlot>) = slots.map { (if (it.isEmpty) null else it.playerId) to it.position }
    private fun JsonElement?.order() = list().map { it.list()[0].long() to it.list()[1].str() }
    private fun withKeys(base: JsonObject, extra: JsonObject?): JsonObject = JsonObject(base + extra.orEmpty())

    // ---- 打順・守備の編集 ----
    @Test
    fun lineupEditMatchesWeb() {
        val c = expected.at("lineupEdit")!!
        c.at("orders").list().forEachIndexed { i, o ->
            val draft = LineupDraft.from(JsonObject(mapOf("battingOrder" to o.at("battingOrder")!!)))
            assertEquals(o.at("order").order(), slotsOf(draft.slots), "保存から作る打順 $i")
        }
        var draft = LineupDraft.from(lineup)
        c.at("orderSteps").list().forEachIndexed { i, s ->
            val a = s.at("a").int()!!
            draft = when (s.at("kind").str()) {
                "swap" -> draft.swapBatters(a, s.at("b").int()!!)
                "positions" -> draft.swapPositions(a, s.at("b").int()!!)
                else -> draft.replaceBatter(a, s.at("b").long()!!)
            }
            assertEquals(s.at("order").order(), slotsOf(draft.slots), "打順の操作 $i ${s.at("kind").str()}")
        }
        val fatigue = c.at("benchFatigue").list().associate { it.list()[0].long()!! to it.list()[1].int()!! }
        val bench = roster.filter { it.id in fatigue }.map { it.copy(fatigue = fatigue.getValue(it.id)) }
        for (row in c.at("candidates").list())
            assertEquals(row.list()[1].ids(), bench.candidatesFor(row.list()[0].str()!!).map { it.id }, "交代の候補 ${row.list()[0]}")
        for (row in c.at("playable").list()) {
            val p = roster.first { it.id == row.list()[0].long() }
            assertEquals(row.list()[1].strs(), p.subPositions(), "守れる位置 ${p.id}")
        }
        c.at("problems").list().forEachIndexed { i, p ->
            val plan = PlanDraft.from(withKeys(lineup, JsonObject(mapOf("battingOrder" to p.at("battingOrder")!!))), roster)
            assertEquals(p.at("stops").bool(), plan.problem(roster) != null, "送る前の確かめ $i（${plan.problem(roster)}）")
        }
    }

    // ---- 投手起用の編集 ----
    @Test
    fun pitchingEditMatchesWeb() {
        val c = expected.at("pitchingEdit")!!
        val staff = c.at("roster").players()
        fun same(want: JsonElement?, got: PitchingState, what: String) {
            assertEquals(want.at("starters").ids(), got.starters, "$what の先発")
            assertEquals(want.at("roles").list().map { it.list()[0].str()!!.toLong() to it.list()[1].str() }, got.roles.toList().sortedBy { it.first }, "$what の役割")
            assertEquals(want.at("order").ids(), got.order, "$what の救援の順")
        }
        c.at("states").list().forEachIndexed { i, s ->
            same(s.at("state"), PlanDraft.from(s.at("lineup").obj()!!, staff).pitching, "保存から作る投手起用 $i")
        }
        val start = PlanDraft.from(lineup, staff)
        var state = start.pitching
        c.at("steps").list().forEachIndexed { i, s ->
            val what = "投手起用の操作 $i ${s.at("kind").str()} ${s.at("a")} ${s.at("b")}"
            val a = s.at("a").long()!!
            state = when (s.at("kind").str()) {
                "swapStarters" -> state.swapStarters(a.toInt(), s.at("b").int()!!)
                "setRole" -> state.setRole(a, s.at("b").str()!!, s.at("at").int())
                "swap" -> state.swap(a, s.at("b").long()!!)
                "add" -> state.addToStaff(staff.first { it.id == a })
                else -> state.removeFromStaff(a, staff)
            }
            same(s.at("state"), state, what)
            assertEquals(s.at("candidates").ids(), state.staffCandidates(staff).map { it.id }, "$what の加える候補")
            assertEquals(
                s.at("groups").list().map { it.list()[0].str() to it.list()[1].ids() },
                state.reliefGroups(staff).map { (role, players) -> role to players.map { it.id } },
                "$what の救援の括り",
            )
            assertEquals(s.at("stops").bool(), start.withPitching(state).problem(staff) != null, "$what の確かめ")
        }
        c.at("problems").list().forEachIndexed { i, p ->
            val plan = PlanDraft.from(withKeys(lineup, p.at("lineup").obj()), staff)
            assertEquals(p.at("stops").bool(), plan.problem(staff) != null, "投手起用の確かめ $i（${plan.problem(staff)}）")
        }
        for (r in c.at("roleLabels").list()) assertEquals(r.list()[1].str(), roleLabel(r.list()[0].str()), "役割の名前")
    }

    // ---- キャンプのサブ練習の対象 ----
    @Test
    fun campTargetsMatchWeb() {
        val cases = expected.at("campTargets").list()
        assertTrue(cases.size > 60)
        for (c in cases) {
            val player = c.at("player").obj()!!
            assertEquals(c.at("bats").str(), currentBats(player), "打席 $player")
            assertEquals(c.at("stance").str(), battingStanceOf(player), "打撃フォーム $player")
            for (k in c.at("kinds").list()) assertEquals(k.list()[1].str(), campTargetKind(k.list()[0].str(), player), "対象の種類 ${k.list()[0]} $player")
        }
    }

    // ---- キャンプで選べる練習・開いたときに取りに行く部分・任せ方の分野 ----
    @Test
    fun campMenusAndViewPartsMatchWeb() {
        val c = expected.at("campMenus")!!
        for (m in c.at("main").list())
            assertEquals(m.list()[1].strs(), campMenusFor(m.list()[0].bool()!!).map { it.key }, "メイン練習 投手=${m.list()[0]}")
        for (p in c.at("players").list()) {
            val player = p.at("player").obj()!!
            assertEquals(p.at("sub").strs(), campSubMenusFor(player).map { it.key }, "サブ練習 $player")
            for (k in p.at("clampMain").list()) assertEquals(k.list()[1].str(), clampMenu(k.list()[0].str(), player), "メインの直し ${k.list()[0]} $player")
            for (k in p.at("clampSub").list()) assertEquals(k.list()[1].str(), clampSub(k.list()[0].str(), player), "サブの直し ${k.list()[0]} $player")
        }
        val v = expected.at("viewParts")!!
        assertEquals(v.at("paths").list().associate { it.list()[0].str()!! to it.list()[1].strs() }, VIEW_PART_PATHS, "部分の場所")
        assertEquals(v.at("stable").strs().toSet(), STABLE_VIEW_PARTS, "変わらない部分")
        for (x in v.at("values").list()) {
            val want = x.list()[1].takeIf { it !is kotlinx.serialization.json.JsonNull }
            assertEquals(want, viewPartIn(v.at("view").obj(), x.list()[0].str()!!), "部分の中身 ${x.list()[0]}")
        }
        assertEquals(v.at("staffAreas").obj()!!.mapValues { it.value.str() }, PHASE_STAFF_AREA, "手続きと任せ方の分野")
    }

    // ---- 契約更改の表 ----
    @Test
    fun contractTableMatchesWeb() {
        val c = expected.at("contract")!!
        val players = c.at("roster").list().map { e -> e.obj() ?: rawRoster.first { it.at("id").long() == e.long() } }
        val columns = contractColumns()
        assertEquals(c.at("labels").strs(), columns.map { it.label }, "列")
        c.at("values").list().zip(players).forEach { (row, p) ->
            row.list().zip(columns).forEach { (v, col) -> near(v.num(), col.get(p), "値 ${p.at("id")} ${col.label}") }
        }
        val sorts = listOf<StatColumn?>(null) + columns
        val want = c.at("sorted").list()
        assertEquals(sorts.size * 2, want.size)
        sorts.forEachIndexed { i, col ->
            listOf(false, true).forEachIndexed { k, ascending ->
                assertEquals(want[i * 2 + k].ids(), sortContractRoster(players, col, ascending).map { it.at("id").long()!! }, "並べ替え ${col?.label} 昇順=$ascending")
            }
        }
        assertEquals(c.at("hands").strs(), players.map { handLabel(it) }, "投打")
        assertEquals(c.at("seasonLines").strs(), players.map { seasonLine(it) }, "今季の1行")
    }

    // ---- トライアウトの評価・名簿の確かめ ----
    @Test
    fun tryoutMatchesWeb() {
        val c = expected.at("tryout")!!
        val players = expected.at("contract", "roster").list().map { e -> e.obj() ?: rawRoster.first { it.at("id").long() == e.long() } }
        fun weightsOf(e: JsonElement?): Map<String, Int> = e.obj().orEmpty().mapValues { it.value.int()!! }
        fun byIds(e: JsonElement?) = e.ids().map { id -> rawRoster.first { it.at("id").long() == id } }
        for (w in c.at("wishLimits").list()) assertEquals(w.list()[1].int(), wishLimit(w.list()[0].int()!!), "交渉できる人数 $w")
        for (f in c.at("fills").list()) assertEquals(f.list()[1].bool(), fillsAutomatically(f.list()[0].obj()), "自動で埋めるか $f")
        for (v in c.at("velocity").list()) {
            near(v.list()[1].num(), normalizedVelocity(v.list()[0].num()), "球速の物差し $v")
            near(v.list()[2].num(), normalizedStamina(v.list()[0].num()), "スタミナの物差し $v")
        }
        c.at("overall").list().zip(players).forEach { (v, p) -> near(v.num(), overallScore(p), "総合 ${p.at("id")}") }
        assertEquals(c.at("sortKeys").list().map { it.list()[0].str() to it.list()[1].str() }, TRYOUT_SORT_KEYS.map { it.key to it.label }, "並べ替えの鍵")
        c.at("sortKeys").list().zip(TRYOUT_SORT_KEYS).forEach { (w, k) ->
            w.list()[2].list().zip(players).forEach { (v, p) -> near(v.num(), k.of(p), "並べ替えの値 ${k.key} ${p.at("id")}") }
        }
        for (s in c.at("sanitized").list())
            assertEquals(weightsOf(s.list()[1]), sanitizeWeights(s.list()[0].obj()?.let { weightsOf(it) }), "重みの整え ${s.list()[0]}")
        val keys = WEIGHT_FIELDS.map { it.key } + "nazo"
        c.at("abilities").list().zip(players).forEach { (row, p) ->
            row.list().zip(keys).forEach { (v, key) -> near(v.num(), abilityValue(p, key), "能力の値 ${p.at("id")} $key") }
        }
        for (w in c.at("weighted").list())
            w.at("scores").list().zip(players).forEach { (v, p) -> near(v.num(), weightedScore(p, weightsOf(w.at("weights"))), "重み付きの評価 ${p.at("id")}") }
        for (f in c.at("filters").list()) {
            val filters = f.at("filters").list().map { AbilityFilter(it.at("key").str()!!, it.at("min").int()!!) }
            assertEquals(f.at("pass").list().map { it.bool() }, players.map { passesAbilityFilters(it, filters) }, "能力で絞り込む ${f.at("filters")}")
        }
        val odd = rawRoster.filterIndexed { i, _ -> i % 2 == 1 }
        val even = rawRoster.filterIndexed { i, _ -> i % 2 == 0 }
        for (f in c.at("fit").list()) {
            val got = even.map { teamFitRank(it, odd, weightsOf(f.at("weights"))) }
            assertEquals(f.at("ranks").list().map { Triple(it.list()[0].str(), it.list()[1].int(), it.list()[2].int()) }, got.map { Triple(it.group, it.rank, it.of) }, "何番手か")
        }
        for (g in c.at("groups").list()) assertEquals(g.list()[1].str(), rosterGroup(g.list()[0].str()), "区分 $g")
        for (n in c.at("counts").list())
            assertEquals(n.list()[1].obj()!!.mapValues { it.value.int() }, rosterCounts(byIds(n.list()[0])).toMap(), "区分ごとの人数")
        c.at("shortfalls").list().forEachIndexed { i, s ->
            assertEquals(s.at("problems").strs(), rosterShortfall(byIds(s.at("ids"))), "名簿の確かめ $i")
        }
        c.at("after").list().forEachIndexed { i, a ->
            val give = a.at("give").ids().toSet()
            val get = a.at("get").ids().toSet()
            val got = rostersAfterTrade(odd, even, give, get)
            assertEquals(a.at("mine").ids(), got.mine.map { it.pid }, "交換の後の自球団 $i")
            assertEquals(a.at("theirs").ids(), got.theirs.map { it.pid }, "交換の後の相手 $i")
            assertEquals(a.at("problems").strs(), dealProblems(odd, even, give, get), "交換の確かめ $i")
        }
    }

    // ---- トレードの探し方 ----
    @Test
    fun tradeSearchMatchesWeb() {
        val c = expected.at("tradeSearch")!!
        val mine = c.at("mine").players()
        val others = c.at("others").obj()!!.mapValues { it.value.players() }
        val everyone = mine + others.values.flatten()
        val usages = c.at("lineups").list().map { TeamUsage.from(it.obj()) }
        assertEquals(
            c.at("slots").list().map { s -> listOf(s.list()[0].str(), s.list()[1].str(), s.list()[2].bool().toString()) },
            TRADE_SLOTS.map { listOf(it.key, it.label, it.pitcher.toString()) },
            "持ち場",
        )
        assertEquals(c.at("filters").list().map { it.list()[0].str() to it.list()[1].str() }, TRADE_FILTERS.map { it.key to it.label }, "絞り込み")
        c.at("filters").list().zip(TRADE_FILTERS).forEach { (w, f) ->
            assertEquals(w.list()[2].bool(), f.pitcher, "絞り込みの向き ${f.key}")
            assertEquals(w.list()[3].ids(), everyone.filter { f.test(it) }.map { it.id }, "絞り込みに合う選手 ${f.key}")
        }
        c.at("strengths").list().zip(everyone).forEach { (w, p) ->
            assertEquals(w.list()[0].long(), p.id)
            near(w.list()[1].num(), battingPower(p), "打つ力 ${p.id}")
            w.list()[2].list().zip(TRADE_SLOTS).forEach { (v, s) -> near(v.num(), slotStrength(p, s.key), "持ち場の力 ${p.id} ${s.key}") }
            assertEquals(w.list()[3].str(), bestSlot(p)?.first?.key, "いちばんの持ち場 ${p.id}")
        }
        fun same(want: JsonElement?, got: Map<String, SlotScore>, what: String) {
            want.list().forEach { row ->
                val key = row.list()[0].str()!!
                near(row.list()[1].num(), got[key]?.score ?: 0.0, "$what $key の力")
                assertEquals(row.list()[2].long(), got[key]?.holder?.id, "$what $key の一番手")
            }
        }
        c.at("rosterScores").list().zip(listOf(mine) + others.values).forEachIndexed { i, (w, r) ->
            same(w.at("scores"), rosterSlotScores(r), "名簿から見た力 $i")
            same(w.at("tops"), rosterTops(r), "一番手 $i")
        }
        c.at("own").list().zip(usages).forEachIndexed { i, (w, u) -> same(w, ownSlotScores(mine, u), "自球団の力 $i") }
        c.at("reinforce").list().zip(usages).forEachIndexed { i, (w, u) ->
            val got = reinforcePoints(mine, u, others)
            assertEquals(w.list().map { it.list()[0].str() }, got.map { it.slot.key }, "補強ポイントの並び $i")
            w.list().zip(got).forEach { (row, g) ->
                val a = row.list()
                assertEquals(a[1].long(), g.holder?.id, "補強ポイント $i ${g.slot.key} の一番手")
                near(a[2].num(), g.score, "補強ポイント $i ${g.slot.key} の力")
                assertEquals(listOf(a[3].int(), a[4].int()), listOf(g.rank, g.teams), "補強ポイント $i ${g.slot.key} の順位")
                assertEquals(a[5].bool(), g.noBackup, "補強ポイント $i ${g.slot.key} の控え")
            }
        }
        for (case in c.at("candidates").list()) {
            val slot = case.at("slot").str()!!
            val filter = case.at("filter").str()?.let { key -> TRADE_FILTERS.first { it.key == key } }
            val got = tradeCandidates(slot, mine, usages[0], others, filter)
            val want = case.at("rows").list()
            assertEquals(want.map { it.list()[0].str() to it.list()[1].long() }, got.map { it.team to it.player.id }, "候補の並び $slot ${filter?.key}")
            want.zip(got).forEach { (w, g) ->
                near(w.list()[2].num(), g.strength, "候補の力 $slot ${g.player.id}")
                near(w.list()[3].num(), g.diff, "候補の差 $slot ${g.player.id}")
                assertEquals(w.list()[4].bool(), g.theirStarter, "相手の一番手か $slot ${g.player.id}")
            }
        }
        c.at("surplus").list().zip(usages).forEachIndexed { i, (w, u) ->
            val got = surplusPlayers(mine, u, others)
            assertEquals(w.list().map { it.list()[0].long() to it.list()[1].str() }, got.map { it.player.id to it.slot.key }, "余りの並び $i")
            w.list().zip(got).forEach { (row, g) ->
                near(row.list()[2].num(), g.strength, "余りの力 $i ${g.player.id}")
                assertEquals(row.list()[3].strs(), g.wantedBy, "欲しがる球団 $i ${g.player.id}")
            }
        }
        val west = others.getValue("西")
        c.at("playing").list().zip(mine).forEach { (v, p) -> near(v.num(), playingTimeShare(west, p), "出番の割合 ${p.id}") }
        val north = others.getValue("北")
        for (v in c.at("values").list()) {
            val getting = v.at("getting").ids().map { id -> north.first { it.id == id } }
            val giving = v.at("giving").ids().map { id -> mine.first { it.id == id } }
            v.at("values").list().zip(gettingTradeValues(north, getting, giving)).forEach { (w, g) -> near(w.num(), g, "CPU球団が出す選手の値段 ${v.at("getting")}") }
        }
        for (r in c.at("rules").list()) {
            val want = r.list()[1].obj()
            val got = CpuTradeRule.from(r.list()[0].obj())
            assertEquals(want == null, got == null, "CPUの判断の数字 $r")
            if (want != null && got != null) {
                near(want.at("margin").num(), got.margin, "margin")
                near(want.at("eyeLimit").num(), got.eyeLimit, "eyeLimit")
                assertEquals(want.at("eyeNote").str(), got.eyeNote)
                near(want.at("gapLimit").num(), got.gapLimit, "gapLimit")
            }
        }
        for (o in c.at("odds").list()) {
            val rule = CpuTradeRule(o.at("rule", "margin").num()!!, o.at("rule", "eyeLimit").num()!!, null)
            val give = o.at("give").list().map { it.num()!! }
            val get = o.at("get").list().map { it.num()!! }
            assertEquals(o.at("odds").str(), tradeOdds(give, get, rule).name.lowercase(), "見込み $o")
            near(o.at("ratio").num(), tradeRatio(give, get), "釣り合い $o")
            val (lo, hi) = tradeOddsBounds(rule)
            near(o.at("bounds").list()[0].num(), lo, "境目")
            near(o.at("bounds").list()[1].num(), hi, "境目")
        }
        for (t in c.at("tiers").list()) {
            val tier = valueTiers(t.at("values").list().map { it.num()!! })
            for (a in t.at("at").list()) assertEquals(a.list()[1].str(), tier(a.list()[0].num()), "値段の段 ${t.at("values")} ${a.list()[0]}")
        }
    }
}
