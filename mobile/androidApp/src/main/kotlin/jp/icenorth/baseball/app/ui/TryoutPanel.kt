package jp.icenorth.baseball.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import jp.icenorth.baseball.app.AppViewModel
import jp.icenorth.baseball.shared.TeamFit
import jp.icenorth.baseball.shared.ABILITY_FILTERS
import jp.icenorth.baseball.shared.ABILITY_FILTER_MAX
import jp.icenorth.baseball.shared.AbilityFilter
import jp.icenorth.baseball.shared.passesAbilityFilters
import jp.icenorth.baseball.shared.teamFitRank
import jp.icenorth.baseball.shared.Commands
import jp.icenorth.baseball.shared.DEFAULT_WEIGHTS
import jp.icenorth.baseball.shared.ONLINE_ROSTER_TARGETS
import jp.icenorth.baseball.shared.ROSTER_GROUP_LABELS
import jp.icenorth.baseball.shared.TRYOUT_GROUPS
import jp.icenorth.baseball.shared.TRYOUT_SORT_KEYS
import jp.icenorth.baseball.shared.WEIGHTED_SORT_KEY
import jp.icenorth.baseball.shared.WEIGHT_FIELDS
import jp.icenorth.baseball.shared.WEIGHT_LEVELS
import jp.icenorth.baseball.shared.WEIGHT_MAX
import jp.icenorth.baseball.shared.TRYOUT_WISH_MAX
import jp.icenorth.baseball.shared.addToPlan
import jp.icenorth.baseball.shared.at
import jp.icenorth.baseball.shared.bool
import jp.icenorth.baseball.shared.inTryoutGroup
import jp.icenorth.baseball.shared.list
import jp.icenorth.baseball.shared.minimumShort
import jp.icenorth.baseball.shared.long
import jp.icenorth.baseball.shared.obj
import jp.icenorth.baseball.shared.overallScore
import jp.icenorth.baseball.shared.pid
import jp.icenorth.baseball.shared.planSummary
import jp.icenorth.baseball.shared.removeFromPlan
import jp.icenorth.baseball.shared.rosterCounts
import jp.icenorth.baseball.shared.shiftInPlan
import jp.icenorth.baseball.shared.signTotal
import jp.icenorth.baseball.shared.str
import jp.icenorth.baseball.shared.weightedRanked
import jp.icenorth.baseball.shared.weightedScore
import jp.icenorth.baseball.shared.freeAgentBlock
import jp.icenorth.baseball.shared.freeAgentOrder
import jp.icenorth.baseball.shared.int
import jp.icenorth.baseball.shared.positionLabel
import jp.icenorth.baseball.shared.wishLimit
import jp.icenorth.baseball.shared.fillsAutomatically
import jp.icenorth.baseball.shared.wishedCount
import jp.icenorth.baseball.shared.teamLabel
import jp.icenorth.baseball.shared.teamShort
import kotlinx.serialization.json.JsonObject
import kotlin.math.max
import kotlin.math.roundToInt

private const val PAGE = 12

/**
 * 初期編成・トライアウトの希望リスト（Web 版 TryoutPlanner と同じ規則）。
 *
 * - 上: 獲得する人数（−／＋）と、交渉する選手（20人まで。↑↓で順位、「やめる」で外す）
 * - 下: 候補（区分・並べ替え・名前で絞り、「交渉」で交渉する選手の末尾へ）
 * ⚠ 交渉する選手の並び＝サーバーが取りにいく順（目標構成で飛ばさない）。以前の「候補全員を並べて
 *    目標構成で飛ばす」形は Web 版でやめており、サーバーも上限を超える希望を受け付けない。
 * ⚠ 獲得する人数（`total`）は交渉した人数と別に持つ（先方指摘「指名選手の人数を決められない」
 *    「入団数と指名順位は別にする」）。交渉が多ければ上位から人数ぶん（取られたら下が繰り上がる）、
 *    少なければ交渉した人だけ（選んでいない選手は入れない）。標準案（人数を決めていない）だけ自動で埋める。
 * @param editable false なら読むだけ（指導者に任せた手続き）。人数・交渉・並べ替えと
 *    「重視する能力」を出さない。候補の絞り込み・並べ替え（見るだけの操作）は残す
 */
@Composable
fun TryoutPanel(
    model: AppViewModel,
    raw: JsonObject,
    phase: JsonObject,
    plan: JsonObject,
    setPlan: (JsonObject) -> Unit,
    editable: Boolean = true,
    onReset: () -> Unit,
) {
    val candidates = remember(phase) { phase.at("candidates").list().mapNotNull { it.obj() } }
    val roster = remember(raw) { raw.at("roster").list().mapNotNull { it.obj() } }
    val byId = remember(candidates) { candidates.associateBy { it.pid } }
    // ⚠ 候補に居ない選手（古い下書き）は数えない。上限を超える古い下書きも上限で切る
    val maxCount = rosterRoom(raw)
    val limit = wishLimit(maxCount)
    val ranked = plan.at("rankedIds").list().mapNotNull { it.long() }.filter { it in byId }.take(limit)
    val total = signTotal(plan, maxCount, rosterFill(raw))
    val count = wishedCount(ranked, total)
    // ⚠ 自動で埋めるのは人数を決めていない案（標準案）だけ（Web 版と同じ `fillsAutomatically`）
    val autoFill = if (fillsAutomatically(plan)) (total - count).coerceAtLeast(0) else 0
    val summary = planSummary(ranked, candidates, count, roster)
    val weights = model.tryoutWeights
    val scores = remember(candidates, weights) { candidates.associate { it.pid to weightedScore(it, weights) } }
    // ⚠ お知らせは出したときの希望順と組で持つ（希望順が外から変わったら出さない）
    var noticeState by remember { mutableStateOf<Pair<String, List<Long>>?>(null) }
    val notice = noticeState?.takeIf { it.second == ranked }?.first
    val setRanked: (List<Long>) -> Unit = { ids -> setPlan(Commands.withTryout(plan, ids.take(limit), total)) }
    val setTotal: (Int) -> Unit = { n -> setPlan(Commands.withTryout(plan, ranked.take(limit), n.coerceIn(0, maxCount))) }

    // ⚠ 「交渉する選手」と「候補」を切り替える（候補を見ている間は交渉の中身が見えず、行き来に長いスクロールが要った）
    var side by rememberSaveable { mutableStateOf("plan") }
    ChoiceRow(listOf("plan" to "交渉 ${ranked.size}人", "pool" to "候補 ${candidates.size}人"), side) { side = it }

    if (side == "plan") Section(
        "獲得する人数",
        trailing = {
            InfoButton(
                "トライアウト",
                listOf(
                    "「交渉」を押した順が1位〜${TRYOUT_WISH_MAX}位です。1位から順に取りにいきます。",
                    "同じ選手を他球団も希望したときは、前年の順位が上の球団が獲得します（取られたぶんは下から繰り上がります）。",
                    "候補の右の球団の札は、その選手をリストに入れている球団です。赤はあなたより先に指名する球団、「?」はCPU球団の狙いの見込みです。",
                    "獲得するのは「獲得する人数」まで。交渉した選手しか取りません。獲得する人数より多く並べておくと、取られたときに下が繰り上がります。交渉した人が尽きたら、人数に届かなくてもそこで止めます。",
                    "0人にしても、投手・捕手・野手が最低限に届かないときは足りない位置だけ補います。",
                    "「重視する能力」の重みから評価（0〜100）を出し、おすすめの${TRYOUT_WISH_MAX}人を選べます。「軽視〜最重視」を0.6〜1.6倍で重み付けした平均で、投手と野手は別の能力で計算します。重みはこの端末に覚えます。",
                ),
            )
        },
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (editable) OutlinedButton(onClick = { setTotal(total - 1) }, enabled = total > 0) { Text("−") }
            Text("${total}人", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            if (editable) OutlinedButton(onClick = { setTotal(total + 1) }, enabled = total < maxCount) { Text("＋") }
            Muted("空き枠${maxCount}人（標準${raw.at("roster").list().size + rosterFill(raw)}人・上限${raw.at("roster").list().size + maxCount}人）")
        }
        Text(
            when {
                total == 0 -> "今年は獲得しません（最低限に届かないときだけ、足りない位置を補います）。"
                ranked.size > total -> "交渉した${ranked.size}人のうち、上位から${total}人を取ります。取られたら下位が繰り上がります。"
                autoFill > 0 -> "標準案です。交渉した${count}人に、自動で${autoFill}人を足して${total}人獲得します。"
                ranked.size < total -> "交渉した${count}人しか並んでいないので、獲得は多くても${count}人です（${total}人に届きません）。取られたときの控えも並べておくと繰り上がります。"
                else -> "交渉した${count}人を獲得します。他球団に取られたら、そのぶんは減ります。"
            // ⚠ 最低限（投1・捕1・野8）に届かないぶんはサーバーが人数を超えて補うので、その分も足す（Web 版と同じ）
            } + "獲得後の名簿は${roster.size + max(count + autoFill, summary.picked.size + minimumShort(roster, summary.picked))}人です。",
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.SemiBold,
        )
        if (editable) Row {
            if (total < maxCount) TextButton(onClick = { setTotal(maxCount) }) { Text("枠いっぱいにする") }
            TextButton(onClick = onReset) { Text("標準案に戻す") }
        }
    }

    if (side == "plan" && editable) WeightsSection(model, candidates, roster, limit) { next ->
        setRanked(next)
        noticeState = "評価の高い順に、投・捕・内・外の目標人数を守って${next.size}人選び直しました。" to next
    }

    val after = rosterCounts(roster + summary.picked)
    val afterLine = "獲得後の名簿 投${after["pitcher"]}/${ONLINE_ROSTER_TARGETS["pitcher"]} 捕${after["catcher"]}/${ONLINE_ROSTER_TARGETS["catcher"]} 内${after["infielder"]}/${ONLINE_ROSTER_TARGETS["infielder"]} 外${after["outfielder"]}/${ONLINE_ROSTER_TARGETS["outfielder"]}（交渉した人まで）"
    if (side == "plan") Section("交渉する選手 ${ranked.size} / ${limit}人") {
        Muted(afterLine)
        if (summary.blocking.isNotEmpty()) Text("交渉した選手だけでは足りません: ${summary.blocking.joinToString(" / ")}。足りない守備位置は自動で補います（希望どおりにしたいなら、その位置の選手と交渉してください）。", color = MaterialTheme.colorScheme.error)
        if (summary.warnings.isNotEmpty()) Text("${summary.warnings.joinToString("。")}。人数が足りない位置は自動で埋められます。", color = MaterialTheme.colorScheme.secondary)
        notice?.let { Text(it, color = MaterialTheme.colorScheme.secondary) }
        if (ranked.isEmpty()) Muted(if (limit > 0) "「候補」で「交渉」を押すと、ここに1位から並びます。${limit}人まで選べます。" else "名簿に空きがありません。")
        ranked.forEachIndexed { i, id ->
            val p = byId[id] ?: return@forEachIndexed
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("${i + 1}", fontWeight = FontWeight.Bold, modifier = Modifier.width(24.dp))
                Box(Modifier.weight(1f)) {
                    PlayerSummary(p, { model.openPlayer = it }) {
                        Column(horizontalAlignment = Alignment.End) {
                            Score(scores[p.pid])
                            Fit(teamFitRank(p, roster, weights))
                            // 獲得する人数より下は「取られたときの繰り上がり」
                            if (i >= total) Tag("繰り上がり用", MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            // ⚠ 並べ替え・外すは下の行に、押せる大きさ（48dp）で置く（名前の横に詰めると押し間違えやすい）
            if (editable) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                TextButton(onClick = { setRanked(shiftInPlan(ranked, i, -1)) }, enabled = i > 0) { Text("↑ 上へ") }
                TextButton(onClick = { setRanked(shiftInPlan(ranked, i, 1)) }, enabled = i < ranked.size - 1) { Text("↓ 下へ") }
                TextButton(onClick = { setRanked(removeFromPlan(ranked, id)) }) { Text("やめる") }
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        }
    }

    var group by rememberSaveable { mutableStateOf("all") }
    var sortKey by rememberSaveable { mutableStateOf(WEIGHTED_SORT_KEY) }
    var query by rememberSaveable { mutableStateOf("") }
    // 能力で絞り込む条件（先方要望 2026-11-23。Web 版 TryoutPlanner の `AbilityFilters`）。この画面の間だけ
    var abilityFilters by remember { mutableStateOf(listOf<AbilityFilter>()) }
    // 何人まで出しているか（「続きを表示」で増やす。絞り込み・並べ替えを変えたら最初に戻す）
    var shownCount by rememberSaveable { mutableStateOf(PAGE) }
    val scoreOf: (JsonObject) -> Double = if (sortKey == WEIGHTED_SORT_KEY) { p -> scores[p.pid] ?: 0.0 } else TRYOUT_SORT_KEYS.firstOrNull { it.key == sortKey }?.of ?: ::overallScore
    val pool = candidates
        .filter { inTryoutGroup(it, group) && (query.isBlank() || it.at("name").str().orEmpty().contains(query.trim())) && passesAbilityFilters(it, abilityFilters) }
        .sortedWith(compareByDescending<JsonObject> { scoreOf(it) }.thenBy { it.pid })
    val shown = pool.take(shownCount)
    if (side == "pool") Section("候補 ${candidates.size}人") {
        Muted("交渉中 ${ranked.size} / ${limit}人・$afterLine")
        notice?.let { Text(it, color = MaterialTheme.colorScheme.secondary) }
        ChoiceRow(TRYOUT_GROUPS, group) { group = it; shownCount = PAGE }
        ChoiceRow(listOf(WEIGHTED_SORT_KEY to "評価") + TRYOUT_SORT_KEYS.map { it.key to it.label }, sortKey) { sortKey = it; shownCount = PAGE }
        OutlinedTextField(query, { query = it; shownCount = PAGE }, label = { Text("名前で探す") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        AbilityFilters(abilityFilters) { abilityFilters = it; shownCount = PAGE }
        if (pool.isEmpty()) Muted("条件に合う候補がいません（守備位置・名前・能力の条件をゆるめてください）")
        shown.forEach { p ->
            val at = ranked.indexOf(p.pid)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) {
                    PlayerSummary(p, { model.openPlayer = it }) {
                        Column(horizontalAlignment = Alignment.End) {
                            Score(scores[p.pid])
                            // 絞り込みの条件にした能力のうち、この選手のふだんの行に無いもの（投手のミートなど）
                            val ownSide = if (p.at("position").str() == "pitcher") "pitcher" else "fielder"
                            val extra = abilityFilters.mapNotNull { f -> ABILITY_FILTERS.firstOrNull { it.key == f.key } }.distinct().filter { it.side != ownSide }
                            if (extra.isNotEmpty()) Text(
                                extra.joinToString(" ") { "${it.label}${it.get(p).toInt()}" },
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.tertiary,
                            )
                            Fit(teamFitRank(p, roster, weights))
                            Koshien(p)
                            ListedByChips(p) { model.view?.teamShort(it) ?: it }
                            originOf(p) { model.view?.teamLabel(it) ?: it }?.let { Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                            if (at >= 0) Tag("交渉中 ${at + 1}位", MaterialTheme.colorScheme.primary)
                        }
                    }
                }
                // ⚠ 操作の欄は幅を決めておく（字で幅が変わると右の評価の列がずれる）
                // ⚠ ボタンは1つだけ（Web 版と同じ。以前は「＋予定」「最優先」の2つで、どちらを押すか毎回迷った）
                if (editable) Box(Modifier.width(ActionWidth), contentAlignment = Alignment.CenterEnd) {
                    if (at < 0) {
                        TextButton(onClick = {
                            // ⚠ 黙って何も起きない、を作らない。満員のときは理由を出す
                            if (ranked.size >= limit) {
                                noticeState = (if (limit == 0) "名簿に空きがないので、交渉できません。" else "交渉できるのは${limit}人までです。誰かの交渉をやめてから選んでください。") to ranked
                            } else setRanked(addToPlan(ranked, p.pid, limit))
                        }) { Text("交渉") }
                    } else {
                        TextButton(onClick = { setRanked(removeFromPlan(ranked, p.pid)) }) { Text("やめる") }
                    }
                }
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        }
        // ⚠ ページ送りをやめ、続きを下に足す（以前は12人ごとに「前へ／次へ」で、見ていた所に戻れなかった）
        if (pool.size > shown.size) {
            OutlinedButton(onClick = { shownCount += PAGE * 2 }, modifier = Modifier.fillMaxWidth()) { Text("続きを表示（残り${pool.size - shown.size}人）") }
        }
    }
}

/** 能力を選んだときの最初の下限（球速は km/h、スタミナは 0〜200 なので別の数から） */
private fun defaultMin(key: String): Int = when (key) {
    "velocity" -> 140
    "stamina" -> 100
    else -> 50
}

/**
 * 能力で絞り込む（先方要望 2026-11-23）。条件は「能力」と「何以上」の組で、すべてを満たす人だけ出す。
 * 投手・野手を問わず全員から探す（投手の野手能力・野手の投手能力も）。⚠ Web 版 TryoutPlanner の `AbilityFilters`
 */
@Composable
private fun AbilityFilters(filters: List<AbilityFilter>, onChange: (List<AbilityFilter>) -> Unit) {
    Text("能力で絞り込む", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
    if (filters.isEmpty()) Muted("投手の野手能力（ミートなど）・野手の投手能力（球速など）も、全員から探せます")
    // ⚠ 行ごとの開閉は key で行に結びつける（前の行を外すと、開いた状態が次の行へずれていた）
    filters.forEachIndexed { i, f -> key(i, f.key) {
        val def = ABILITY_FILTERS.firstOrNull { it.key == f.key }
        var open by remember { mutableStateOf(false) }
        fun set(next: AbilityFilter) = onChange(filters.mapIndexed { j, x -> if (j == i) next else x })
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box {
                OutlinedButton(onClick = { open = true }) { Text(def?.label ?: f.key) }
                DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                    listOf("fielder" to "野手の能力", "pitcher" to "投手の能力").forEach { (side, title) ->
                        Text(title, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(horizontal = 12.dp))
                        ABILITY_FILTERS.filter { it.side == side }.forEach { d ->
                            DropdownMenuItem(text = { Text(d.label) }, onClick = { open = false; set(AbilityFilter(d.key, defaultMin(d.key))) })
                        }
                    }
                }
            }
            TextButton(onClick = { set(f.copy(min = (f.min - 5).coerceAtLeast(0))) }) { Text("−") }
            Text("${f.min}${def?.unit.orEmpty()}以上", fontWeight = FontWeight.Bold)
            TextButton(onClick = { set(f.copy(min = f.min + 5)) }) { Text("＋") }
            TextButton(onClick = { onChange(filters.filterIndexed { j, _ -> j != i }) }) { Text("外す") }
        }
    } }
    if (filters.size < ABILITY_FILTER_MAX) TextButton(onClick = { onChange(filters + AbilityFilter("meet", defaultMin("meet"))) }) { Text("＋ 条件を足す") }
}

/**
 * いまの名簿の同じ区分で何番手にあたるか（Web 版のトライアウト画面と同じ）。
 * ⚠ いしだ指摘: 候補が自分のチームに合っているか分からない
 */
@Composable
private fun Fit(fit: TeamFit) {
    Text(
        "うちの${ROSTER_GROUP_LABELS[fit.group]}で${fit.rank}番手",
        style = MaterialTheme.typography.labelSmall,
        color = if (fit.rank <= 2) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
        fontWeight = if (fit.rank <= 2) FontWeight.Bold else FontWeight.Normal,
    )
}

/**
 * 出身（高校・大学・元の球団）。⚠ Web 版 TryoutPlanner.jsx の originOf と同じ順で選ぶ
 * ⚠ 元の球団は内部名で入っているので、いまの球団名に引き直す（`label`。名前を変えた球団が
 *    変える前の名前で出ていた。2026-11-24 監査。Web 版も同じ）
 */
private fun originOf(p: JsonObject, label: (String) -> String): String? {
    fun of(key: String) = p.at("origin", key).str()?.takeIf { it.isNotBlank() }
    return of("previousTeam")?.let { "元${label(it)}" } ?: of("university") ?: of("highSchool")
}

/**
 * ほかの球団がこの選手をリストに入れているか（サーバーの `listedBy`。先方要望 2026-11-21）。
 * 自分より先に指名する球団は赤、後の球団は灰色。CPU球団は狙いの見込み（「?」）。⚠ Web 版は TryoutPlanner.jsx の `ListedBy`
 */
@Composable
private fun ListedByChips(p: JsonObject, short: (String) -> String) {
    val rows = p.at("listedBy").list().mapNotNull { it.obj() }
    // ストーブリーグの途中で加わった受験者（ほかの球団が解雇した選手。サーバーの `addedAt`）の「新」の札（Web の NewMark と同じ）
    val fresh = p.at("addedAt").str() != null
    if (rows.isEmpty() && !fresh) return
    // ⚠ 折り返さない行なので、札は先に指名する球団（赤）から3枚まで、残りは「+N」（監査 2026-11-21）。
    //    CPU はどこも同じ選び方で標準案を作るので、上位の候補にはほぼ全球団の札が付き、名前を押し潰していた。
    //    Web 版は折り返して全部出す
    val sorted = rows.sortedByDescending { it.at("first").bool() == true }
    val shown = sorted.take(LISTED_BY_MAX)
    Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        if (fresh)
            Text(
                "新",
                modifier = Modifier.background(Color(0xFFF59E0B), RoundedCornerShape(3.dp)).padding(horizontal = 3.dp),
                fontSize = 9.sp,
                lineHeight = 12.sp,
                fontWeight = FontWeight.Bold,
                color = Color(0xFF1F2937),
                maxLines = 1,
            )
        shown.forEach { r ->
            val first = r.at("first").bool() == true
            Text(
                short(r.at("team").str().orEmpty()) + if (r.at("cpu").bool() == true) "?" else "",
                modifier = Modifier
                    .background(if (first) Color(0xFFDC2626) else Color(0xFFE5E7EB), RoundedCornerShape(3.dp))
                    .padding(horizontal = 3.dp),
                fontSize = 9.sp,
                lineHeight = 12.sp,
                fontWeight = FontWeight.Bold,
                color = if (first) Color.White else Color(0xFF374151),
                maxLines = 1,
            )
        }
        if (rows.size > shown.size)
            Text("+${rows.size - shown.size}", fontSize = 9.sp, lineHeight = 12.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
    }
}

private const val LISTED_BY_MAX = 3

/** 甲子園で名を上げた人（「2年目の夏の甲子園 ○○高のエース（ベスト4）」。サーバーが付ける。`koshienNoteOf`） */
@Composable
private fun Koshien(p: JsonObject) {
    val note = p.at("koshien").str() ?: return
    Text(note, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.tertiary)
}

@Composable
private fun Score(value: Double?) {
    value ?: return
    Text("評価${value.roundToInt()}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.secondary, fontWeight = FontWeight.Bold)
}

/** 重視する能力（評価値の重み）。端末に覚え、サーバーには送らない */
@Composable
private fun WeightsSection(model: AppViewModel, candidates: List<JsonObject>, roster: List<JsonObject>, limit: Int, onRanked: (List<Long>) -> Unit) {
    var open by rememberSaveable { mutableStateOf(false) }
    val weights = model.tryoutWeights
    Section("重視する能力（評価値の重み）", trailing = { TextButton(onClick = { open = !open }) { Text(if (open) "閉じる" else "開く") } }) {
        if (!open) return@Section
        listOf("fielder" to "野手", "pitcher" to "投手", "common" to "共通").forEach { (side, title) ->
            Text(title, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
            WEIGHT_FIELDS.filter { it.group == side }.forEach { f ->
                val level = weights[f.key] ?: 2
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(f.label, modifier = Modifier.width(64.dp))
                    Slider(
                        value = level.toFloat(),
                        onValueChange = { v -> model.changeWeights(weights + (f.key to v.roundToInt())) },
                        valueRange = 0f..WEIGHT_MAX.toFloat(),
                        steps = WEIGHT_MAX - 1,
                        modifier = Modifier.weight(1f),
                    )
                    Text(WEIGHT_LEVELS.getOrNull(level)?.first.orEmpty(), modifier = Modifier.width(64.dp).padding(start = 6.dp), style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = { onRanked(weightedRanked(candidates, weights, roster, limit)) }) { Text("この重みで${limit}人選ぶ") }
            TextButton(onClick = { model.changeWeights(DEFAULT_WEIGHTS) }) { Text("標準に戻す") }
        }
    }
}

/** 候補の行の操作（「交渉」「やめる」）の欄の幅 */
private val ActionWidth = 84.dp

/**
 * 自由契約の選手（シーズン中の獲得。手続き・交渉の「補強」の切り替え。先方 Issue #29 の1）。公式戦の間だけ（ビューの `freeAgents`）。
 * Web 版の手続きの「自由契約の選手」と同じ形: 1人だけ申し込め、出し直すと差し替え。決まるのは次の定期進行で、
 * 同じ選手に重なったら前年の順位が下の球団が獲る。押せない理由と並びは共通部の `freeAgentBlock`・`freeAgentOrder`
 * （Web の src/online/tryoutPlan.js の写し）。行はトライアウトの候補と同じ部品（[PlayerSummary]・評価・番手）
 */
@Composable
fun FreeAgentPanel(model: AppViewModel, raw: JsonObject) {
    val fa = raw["freeAgents"].obj() ?: return
    val roster = remember(raw) { raw.at("roster").list().mapNotNull { it.obj() } }
    val all = remember(fa) { freeAgentOrder(fa.at("players").list().mapNotNull { it.obj() }) }
    val claim = fa.at("claim").long()
    val claimed = claim?.let { id -> all.firstOrNull { it.first.pid == id }?.first }
    var group by rememberSaveable { mutableStateOf("all") }
    var shownCount by rememberSaveable { mutableStateOf(PAGE) }
    val send: (Long?) -> Unit = { id ->
        model.command("freeAgentClaim", Commands.freeAgentClaim(id), done = if (id == null) "申し込みを取り下げました" else "申し込みました")
    }
    Section(
        "自由契約の選手",
        Modifier.testTag("free-agents"),
        trailing = {
            InfoButton(
                "自由契約の選手",
                listOf(
                    "解雇された元プロの選手を、公式戦の間に獲得できます。",
                    "申し込みは次のターンの進行でまとめて決まり、同じ選手に申し込みが重なったら前年の順位が下の球団が獲ります。結果は「あなたへのお知らせ」に届きます。",
                    "獲った選手はその年はトレードの価値がありません（CPU球団は対価として数えません）。",
                ),
            )
        },
    ) {
        Text(
            "今週の獲得 ${if (fa.at("weekUsed").bool() == true) 1 else 0}/1 · " +
                (claimed?.let { "申し込み中: ${it.at("name").str()}（${positionLabel(it.at("position").str()).ifEmpty { "?" }}）" } ?: "申し込みはありません（1人だけ申し込めます。出し直すと差し替え）"),
            style = MaterialTheme.typography.bodyMedium,
        )
        if (claimed != null) OutlinedButton(onClick = { send(null) }, enabled = !model.busy) { Text("取り下げる") }
        if (all.isEmpty()) {
            Muted("いま獲得できる自由契約の選手はいません。")
            return@Section
        }
        ChoiceRow(listOf("all" to "すべて", "pitcher" to "投手", "fielder" to "野手"), group) { group = it; shownCount = PAGE }
        val pool = all.filter { (p, _) -> group == "all" || (if (p.at("position").str() == "pitcher") "pitcher" else "fielder") == group }
        pool.take(shownCount).forEach { (p, score) ->
            val mine = claim == p.pid
            val blocked = freeAgentBlock(fa, p)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) {
                    PlayerSummary(p, { model.openPlayer = it }) {
                        Column(horizontalAlignment = Alignment.End) {
                            Score(score)
                            Fit(teamFitRank(p, roster, DEFAULT_WEIGHTS))
                            Text("自由契約${p.at("yearsFree").int() ?: 1}年目", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            if (blocked != null && !mine) Text(blocked, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
                Box(Modifier.width(ActionWidth), contentAlignment = Alignment.CenterEnd) {
                    if (mine) TextButton(onClick = { send(null) }, enabled = !model.busy) { Text("申し込み中") }
                    else TextButton(onClick = { send(p.pid) }, enabled = !model.busy && blocked == null) { Text("申し込む") }
                }
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        }
        if (pool.size > shownCount) {
            OutlinedButton(onClick = { shownCount += PAGE }, modifier = Modifier.fillMaxWidth()) { Text("続きを表示（残り${pool.size - shownCount}人）") }
        }
    }
}
