package jp.icenorth.baseball.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import jp.icenorth.baseball.app.AppViewModel
import jp.icenorth.baseball.shared.COACH_ABILITY_ITEMS
import jp.icenorth.baseball.shared.SERVER_UPDATE_PENDING
import jp.icenorth.baseball.shared.CoachCard
import jp.icenorth.baseball.shared.Commands
import jp.icenorth.baseball.shared.LeagueView
import jp.icenorth.baseball.shared.OnlineJson
import jp.icenorth.baseball.shared.STAFF_ROLE_LABELS
import jp.icenorth.baseball.shared.StaffBrief
import jp.icenorth.baseball.shared.StaffEvent
import jp.icenorth.baseball.shared.StaffScale
import jp.icenorth.baseball.shared.StaffSeat
import jp.icenorth.baseball.shared.StaffView
import jp.icenorth.baseball.shared.TacticLine
import jp.icenorth.baseball.shared.TeamStaffView
import jp.icenorth.baseball.shared.delegationSettles
import jp.icenorth.baseball.shared.staffModeChanges
import jp.icenorth.baseball.shared.staffModesDoneText
import jp.icenorth.baseball.shared.teamLabel
import jp.icenorth.baseball.shared.teamShort
import kotlinx.serialization.json.JsonNull

/*
 * 指導者（監督・投手コーチ・野手コーチ）。編成の「指導者」の面。
 * ⚠ 中身と文は PC の「指導者」ページ（src/online/StaffPage.jsx）と同じ。文はサーバーが作る（server/coachView.mjs）。
 * ⚠ 席の入れ替えはキャンプの間だけ（サーバーが canEditSeats で知らせる）。
 */

private val ROLES = listOf("manager", "pitching", "batting")

@Composable
fun StaffPanel(model: AppViewModel, view: LeagueView) {
    val own = view.staff
    if (own == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Muted("指導者の情報がまだありません", Modifier.padding(24.dp)) }
        return
    }
    var team by rememberSaveable { mutableStateOf(view.teamName.orEmpty()) }
    val isOwn = team == view.teamName
    // 他球団はその場で読む（team の窓口の staff。人の球団の采配は届かない）
    var other by remember(team) { mutableStateOf<TeamStaffView?>(null) }
    var loaded by remember(team) { mutableStateOf(false) }
    var failure by remember(team) { mutableStateOf<String?>(null) }
    var attempt by remember(team) { mutableStateOf(0) }
    LaunchedEffect(team, view.revision, attempt) {
        if (isOwn) return@LaunchedEffect
        try {
            val result = model.read("team", mapOf("team" to team))
            // ⚠ 古いサーバー・指導者の無いリーグは staff が無い（null）
            other = result["staff"]?.takeUnless { it is JsonNull }?.let { OnlineJson.decodeFromJsonElement(TeamStaffView.serializer(), it) }
            loaded = true
            failure = null
        } catch (e: Exception) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            failure = model.describe(e)
        }
    }
    // 下は少しだけ空ける（TIPS の印は面の切り替えの右に出すので、行には重ならない）
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 12.dp, end = 12.dp, top = 12.dp, bottom = 80.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) { // 右下の TIPS の印に「任せ方を保存」が隠れないよう（監査16）
        TeamPicker(view, team) { team = it }
        if (isOwn) OwnStaff(model, view, own)
        else when {
            failure != null -> LoadFailed(failure.orEmpty(), onRetry = { failure = null; attempt += 1 })
            !loaded -> Muted("読み込んでいます…")
            else -> other?.let { OtherStaff(it) } ?: Muted("指導者の情報がありません")
        }
        view.leagueStaff?.let { league ->
            Section("各球団の監督") {
                Muted("球団名を押すとその球団の首脳陣、名前を押すと人物の小窓を開きます。")
                league.teams.forEach { t ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                        Text(view.teamShort(t.team), fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary, modifier = Modifier.width(56.dp).clickable { team = t.team })
                        Column(Modifier.weight(1f)) {
                            t.manager?.let { LeagueCoachName(model, t.team, it, "監督" + if (it.isNew) "（新）" else "") } ?: Text("監督なし")
                            t.manager?.color?.let { Muted(it) }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                t.pitching?.let { LeagueCoachName(model, t.team, it, "投手C", small = true) }
                                t.batting?.let { LeagueCoachName(model, t.team, it, "野手C", small = true) }
                            }
                        }
                    }
                }
            }
            Events("リーグの人事", league.events)
        }
    }
}

/**
 * 各球団の指導者の名前（押すと人物の小窓）。カードはその球団の読み込み（team の窓口の staff）から
 * 同じ id の人を探す（ビューの leagueStaff は名前だけで軽くしてある）。⚠ PC の LeagueCoachButton と同じ
 */
@Composable
private fun LeagueCoachName(model: AppViewModel, team: String, brief: StaffBrief, suffix: String, small: Boolean = false) {
    // ⚠ 人が替わったら（監督の交代など）前の人のカードを捨てる。キーなしで持つと、同じ席の名前を押すと
    //   前の人の小窓が開いた（2026-11-20 監査）
    val who: Any = brief.id ?: brief.name
    var open by remember(team, who) { mutableStateOf(false) }
    var card by remember(team, who) { mutableStateOf<CoachCard?>(null) }
    var failure by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(open, team, who) {
        if (!open || card != null) return@LaunchedEffect
        try {
            val staff = model.read("team", mapOf("team" to team))["staff"]?.takeUnless { it is JsonNull }
                ?.let { OnlineJson.decodeFromJsonElement(TeamStaffView.serializer(), it) }
            card = staff?.seats?.mapNotNull { it.coach }?.firstOrNull { c -> if (brief.id != null) c.id == brief.id else c.name == brief.name }
            if (card == null) { failure = "この指導者の情報が見つかりませんでした"; open = false }
        } catch (e: Exception) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            failure = model.describe(e)
            open = false
        }
    }
    failure?.let { message -> LaunchedEffect(message) { model.message = message; failure = null } }
    Text(
        "${if (small) brief.shortName.ifBlank { brief.name } else brief.name}$suffix",
        style = if (small) MaterialTheme.typography.bodySmall else MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.primary,
        modifier = Modifier.clickable { open = true },
    )
    val shown = card
    if (open && shown != null) CoachDialog(shown) { open = false }
}

@Composable
private fun TeamPicker(view: LeagueView, team: String, onPick: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        OutlinedButton(onClick = { open = true }) { Text(view.teamLabel(team) + (if (team == view.teamName) "（自球団）" else "") + " ▾") }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            val names = listOfNotNull(view.teamName) + view.standings.map { it.team }.filter { it != view.teamName }
            names.distinct().forEach { name ->
                DropdownMenuItem(text = { Text(view.teamLabel(name) + if (name == view.teamName) "（自球団）" else "") }, onClick = { open = false; onPick(name) })
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun OwnStaff(model: AppViewModel, view: LeagueView, staff: StaffView) {
    val canWrite = view.writable && !model.busy
    // ⚠ 済んだ知らせは操作ごとに書く（以前は解任・呼ぶ・入れ替えのどれも「指導者を入れ替えました」だった）
    val act: (String, String, String?, CoachCard?) -> Unit = { action, role, other, coach ->
        model.command("staff", Commands.staff(action, role, other, coach?.id), done = staffDoneText(action, role, other, coach?.name))
    }
    // ⚠ 解任と市場から呼ぶのは確かめてから（押し間違えると、解任した人はほかの球団に呼ばれることがある）
    var ask by remember { mutableStateOf<StaffAsk?>(null) }
    ask?.let { a ->
        AlertDialog(
            onDismissRequest = { ask = null },
            title = { Text(a.title) },
            text = { Text(a.text) },
            confirmButton = {
                TextButton(onClick = {
                    ask = null
                    when (a) {
                        is StaffAsk.Release -> act("release", a.seat.role, null, a.seat.coach)
                        is StaffAsk.Hire -> act("hire", a.role, null, a.coach)
                    }
                }) { Text(a.confirm) }
            },
            dismissButton = { TextButton(onClick = { ask = null }) { Text("やめる") } },
        )
    }
    Section("首脳陣", trailing = {
        InfoButton("指導者", listOf(
            "監督・投手コーチ・野手コーチの考え方と性格で、采配の「AI判断」やトライアウト・退団・キャンプの案、トレードの返事が変わります。能力は上がりません。",
            "入れ替えられるのは年度更新のすぐ後のキャンプの間です（契約更改でも、年度更新に向けて監督の退任・コーチの昇格・退任を決められます）。何もしなければ留任です。",
            "監督の「任せ度」は、投手・野手の判断でコーチの考えをどれだけ使うかです（ワンマン 0%〜任せる 100%）。",
        ))
    }) {
        if (staff.canEditSeats) Muted("キャンプの間は、解任・役職の入れ替え・市場から呼ぶことができます。")
        // 年度更新で動く人事（契約更改で決めた異動・コーチ打診。Web 版 StaffPage と同じ文）
        if (staff.scheduled.isNotEmpty()) {
            Text("年度更新で動く人事", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.tertiary)
            staff.scheduled.forEach { Text(it, style = MaterialTheme.typography.bodySmall) }
        }
        staff.seats.forEach { seat ->
            CoachBlock(seat.roleLabel, seat.coach)
            if (staff.canEditSeats) SeatActions(seat, staff.seats, canWrite, onRelease = { ask = StaffAsk.Release(seat) }) { other -> act("swap", seat.role, other, null) }
            HorizontalDivider()
        }
    }
    Section("任せ方", trailing = {
        InfoButton("任せ方", listOf(
            "「意見を聞く」は決めるのはあなたで、指導者の案が標準案になります（采配の「AI判断」は指導者の考えで動きます）。",
            "「任せる」は指導者が決めます（トライアウト・退団・キャンプは、あなたの決定を待たずに進みます）。",
            "全部「自分で」なら指導者を入れる前と同じです。",
        ))
    }) {
        // ⚠ まとめて変えて「任せ方を保存」で1回だけ送る（いしだ指摘 2026-11-10: 1つ押すたびに保存が走るのは微妙）。
        //    下書きは画面ではなく model に置く（編成の別のタブへ移っても消えない）
        val draft = model.staffModesDraft
        val changes = staffModeChanges(staff.modes, draft)
        // 保存すると手続きがその場で決まるときの確認（決まる手続きの名前）
        var settling by remember { mutableStateOf<String?>(null) }
        val saveModes: (Map<String, String>) -> Unit = { sent ->
            val before = model.view
            // 済んだ知らせは送った後のビューで言い分ける（手続きが替わっていれば「〇〇は指導者の案で決まりました」）
            model.command("staffModes", Commands.staffModes(sent)) {
                model.staffModesDraft = emptyMap()
                model.message = staffModesDoneText(sent, before, model.view)
            }
        }
        staff.modes.forEach { area ->
            val shown = if (area.locked) area.effective else draft[area.key] ?: area.effective
            Text(
                "${area.label}（${area.ownerLabel}）" + if (area.key in changes) " 未保存" else "",
                style = MaterialTheme.typography.labelLarge,
                color = if (area.key in changes) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurface,
            )
            ChoiceRow(staff.modeOptions.map { it.value to it.label }, shown, enabled = canWrite && !area.locked) { mode ->
                val current = model.staffModesDraft
                model.staffModesDraft = if (mode == area.effective) current - area.key else current + (area.key to mode)
            }
            area.note?.let { Muted(it) }
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                if (changes.isEmpty()) "保存済み" else "保存していない変更があります（${changes.size}件）",
                style = MaterialTheme.typography.bodySmall,
                color = if (changes.isEmpty()) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.secondary,
                modifier = Modifier.weight(1f),
            )
            TextButton(onClick = { model.staffModesDraft = emptyMap() }, enabled = changes.isNotEmpty() && !model.busy) { Text("変更を取り消す") }
            Button(
                onClick = { delegationSettles(view, changes)?.let { settling = it } ?: saveModes(changes) },
                enabled = canWrite && changes.isNotEmpty(),
            ) { Text("任せ方を保存") }
        }
        // ⚠ **待たれている最後の1人が手続きの分野を「任せる」にすると、保存した瞬間にその手続きが指導者の案で決まる**
        //    （server/leagueEngine.mjs の updateStaffModes。キャンプなら残りのクールが回って人事の期間も終わる）。
        //    取り消せないので確認を1段挟む。以前は確認が無く、知らせも「任せ方を変えました」だけだった。
        //    条件と文は Web の「指導者」ページ（src/online/StaffPage.jsx・notices.js の delegationSettles）と同じ
        settling?.let { label ->
            AlertDialog(
                onDismissRequest = { settling = null },
                text = { Text(delegationQuestion(label)) },
                confirmButton = {
                    TextButton(
                        onClick = { settling = null; saveModes(changes) },
                        enabled = canWrite && changes.isNotEmpty(),
                        modifier = Modifier.testTag("delegation-confirm"),
                    ) { Text("任せる") }
                },
                dismissButton = { TextButton(onClick = { settling = null }) { Text("やめる") } },
            )
        }
    }
    // ⚠ 自球団の「試合中の采配（実際の動き）」はここに出さない。編成の「作戦」の各項目の下に同じ内容
    //    （AI判断の中身）が出ていて、2か所で読むことになっていた。他球団を見るときだけ出す（[TacticsLines]）
    if (staff.canEditSeats) {
        val empty = staff.seats.filter { it.coach == null }.map { it.role }
        Section("市場（呼べる指導者）") {
            Muted("空いた席に呼べます（先に解任して席を空けてください）。CPU球団はキャンプの終わりに市場から埋めるので、早い者勝ちです。勇退・辞任で空いた席は、その席に任せている分野があれば（おるすばん中も）、呼ばなくてもキャンプの終わりに市場から迎えます。")
            if (staff.market.isEmpty()) Muted("いま市場にいる人はいません。")
            staff.market.forEach { coach ->
                CoachBlock(if (coach.fromPlayer) "引退したばかり" else "浪人中", coach)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    ROLES.forEach { role ->
                        TextButton(onClick = { ask = StaffAsk.Hire(coach, role) }, enabled = canWrite && role in empty) { Text("${STAFF_ROLE_LABELS[role]}に呼ぶ") }
                    }
                }
                HorizontalDivider()
            }
        }
    }
    Events("うちの球団の人事", staff.events)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SeatActions(seat: StaffSeat, seats: List<StaffSeat>, enabled: Boolean, onRelease: () -> Unit, onSwap: (String) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        if (seat.coach != null) TextButton(onClick = onRelease, enabled = enabled) { Text("解任する") }
        ROLES.filter { it != seat.role }.forEach { other ->
            val otherCoach = seats.firstOrNull { it.role == other }?.coach
            if (seat.coach != null || otherCoach != null)
                TextButton(onClick = { onSwap(other) }, enabled = enabled) { Text("${STAFF_ROLE_LABELS[other]}と入れ替える") }
        }
    }
}

/** 確かめてから行う指導者の操作 */
private sealed interface StaffAsk {
    val title: String
    val text: String
    val confirm: String

    data class Release(val seat: StaffSeat) : StaffAsk {
        override val title get() = "${seat.coach?.name.orEmpty()}${seat.roleLabel}を解任しますか"
        override val text get() = "市場に出るので、ほかの球団に呼ばれることがあります（このキャンプの間なら、市場に残っていれば呼び戻せます）。"
        override val confirm get() = "解任する"
    }

    data class Hire(val coach: CoachCard, val role: String) : StaffAsk {
        override val title get() = "${coach.name}を${STAFF_ROLE_LABELS[role].orEmpty()}に呼びますか"
        override val text get() = "空いている${STAFF_ROLE_LABELS[role].orEmpty()}の席に就きます。"
        override val confirm get() = "呼ぶ"
    }
}

/** 任せ方を保存すると [label]（「キャンプ」など）がその場で決まるときの問い（Web と同じ文） */
internal fun delegationQuestion(label: String): String =
    "いま決めていないのはあなただけです。任せると、この場で${label}が指導者の案で決まり、取り消せません。任せますか？"

/** 指導者の操作が済んだときの知らせ */
internal fun staffDoneText(action: String, role: String, other: String?, name: String?): String {
    val label = STAFF_ROLE_LABELS[role].orEmpty()
    return when (action) {
        "release" -> "${name.orEmpty()}${label}を解任しました"
        "hire" -> "${name.orEmpty()}を${label}に呼びました"
        "swap" -> "${label}と${STAFF_ROLE_LABELS[other].orEmpty()}を入れ替えました"
        else -> "指導者を入れ替えました"
    }
}

@Composable
private fun OtherStaff(staff: TeamStaffView) {
    Section("首脳陣") {
        staff.front?.let { Muted("球団の期待: ${it.ambition} · 我慢強さ: ${it.patience}") }
        staff.seats.forEach { seat ->
            CoachBlock(seat.roleLabel, seat.coach)
            HorizontalDivider()
        }
    }
    staff.tactics?.let { TacticsLines(it) } ?: Section { Muted("人の球団の采配は見られません。") }
    Events("この球団の人事", staff.events)
}

/** 指導者1人。詳しい考え方・性格・履歴は押して開く */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CoachBlock(roleLabel: String, coach: CoachCard?) {
    if (coach == null) {
        Column {
            Caption(roleLabel)
            Text("空席", fontWeight = FontWeight.Bold)
            Muted("いません。受け持ちの分野は自分で決めます。")
        }
        return
    }
    var open by rememberSaveable(coach.id) { mutableStateOf(false) }
    // 名前を押すと人物の小窓（詳細能力・これまでの指導チームと役職・主な指導選手。先方要望 2026-11-20）
    var profile by rememberSaveable(coach.id) { mutableStateOf(false) }
    if (profile) CoachDialog(coach) { profile = false }
    Column(Modifier.fillMaxWidth().clickable { open = !open }, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Caption(roleLabel)
        Row(verticalAlignment = Alignment.CenterVertically) {
            StaffFace(coach, size = 44.dp, modifier = Modifier.padding(end = 8.dp))
            Text(
                coach.name,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.testTag("coach-name").clickable { profile = true },
            )
            Text("  ${coach.age}歳 · ${coach.origin}${if (coach.legend) " · 名選手" else ""}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
            TextButton(onClick = { profile = true }) { Text("人物 ›") }
        }
        // 称号（通算の記録から。最大2つ）
        if (coach.titles.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) { coach.titles.forEach { Tag(it, MaterialTheme.colorScheme.tertiary) } }
        Text(coach.headline.ifBlank { coach.color }, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold)
        if (coach.pitch.isNotBlank()) Muted("「${coach.pitch}」")
        if (coach.vision.isNotBlank()) Fact("ビジョン", coach.vision)
        if (coach.growth.isNotBlank()) Fact("育成観", coach.growth)
        Fact("性格", coach.personality)
        // 監督がコーチの考えをどれだけ使うか。下の「任せ方」（自分がコーチに任せる分野）と別の話。ラベルの幅（64dp）に収まる5文字（Web と同じ名前）
        coach.delegation?.let { Fact("コーチ任せ", it) }
        coach.keyPlayers?.let { Fact("軸の選手", it) }
        Fact("通算", coach.career)
        coach.mentor?.let { Fact("恩師", it) }
        coach.playerLine?.let { Fact("現役時代", it) }
        if (open) {
            if (coach.prefs.isNotBlank()) Fact("好む選手", coach.prefs)
            coach.views.forEach { ScaleRow(it) }
            coach.traits.forEach { ScaleRow(it) }
            if (coach.history.isEmpty()) Muted("指導者としての履歴はまだありません。")
            coach.history.forEach { h -> Text("${h.year}年 ${h.teamLabel.orEmpty()} ${h.roleLabel.orEmpty()} ${h.text}", style = MaterialTheme.typography.bodySmall) }
        } else Muted("押すと考え方・性格・好む選手・履歴")
    }
}

/**
 * 指導者の人物の小窓（名前を押すと開く）。PC の CoachDialog（src/online/StaffPage.jsx）と同じ並び。
 * ⚠ 文はサーバーが作る（server/coachView.mjs）。画面で言い換えない。詳細能力は表示だけで、どこにも効かない
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CoachDialog(coach: CoachCard, onClose: () -> Unit) {
    val trust = coach.traits.firstOrNull { it.key == "trust" }
    AlertDialog(
        onDismissRequest = onClose,
        confirmButton = { TextButton(onClick = onClose) { Text("閉じる") } },
        title = {
            Column {
                StaffFace(coach, size = 64.dp, modifier = Modifier.padding(bottom = 6.dp))
                Text(coach.name, fontWeight = FontWeight.Bold)
                Text(
                    listOfNotNull(
                        coach.roleLabel.takeIf { it.isNotBlank() },
                        "${coach.age}歳",
                        coach.origin.takeIf { it.isNotBlank() },
                        if (coach.legend) "名選手" else null,
                    ).joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()).testTag("coach-dialog"), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                if (coach.titles.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) { coach.titles.forEach { Tag(it, MaterialTheme.colorScheme.tertiary) } }
                Text(coach.headline.ifBlank { coach.color }, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold)
                if (coach.pitch.isNotBlank()) Muted("「${coach.pitch}」")
                if (coach.vision.isNotBlank()) Fact("ビジョン", coach.vision)
                if (coach.growth.isNotBlank()) Fact("育成観", coach.growth)
                if (coach.personality.isNotBlank()) Fact("性格", coach.personality)
                trust?.let { Fact("任せ方", it.text) }
                coach.delegation?.let { Fact("コーチ任せ", it) }
                if (coach.prefs.isNotBlank()) Fact("好む選手", coach.prefs)
                if (coach.career.isNotBlank()) Fact("通算", coach.career)
                coach.mentor?.let { Fact("恩師", it) }
                coach.playerLine?.let { Fact("現役時代", it) }
                coach.abilities?.let { abilities ->
                    Caption("詳細能力")
                    Muted("人物の目安です。試合や育成の強さには効きません（采配やキャンプの案を変えるのはビジョン・考え方・性格です）。")
                    // 2列に並べる（8項目）
                    COACH_ABILITY_ITEMS.chunked(2).forEach { pair ->
                        Row(Modifier.fillMaxWidth()) {
                            pair.forEach { item ->
                                Row(Modifier.weight(1f).padding(vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Text(item.label, style = MaterialTheme.typography.bodySmall, modifier = Modifier.width(84.dp))
                                    AbilityNum(null, abilities[item.key])
                                }
                            }
                            if (pair.size == 1) Box(Modifier.weight(1f))
                        }
                    }
                }
                Caption("これまでの指導チームと役職")
                // ⚠ 項目が無い（null＝古いサーバー）のと空（まだ指導していない）を分ける（判断6、2026-11-20 監査）
                val stints = coach.stints
                when {
                    stints == null -> Muted(SERVER_UPDATE_PENDING)
                    stints.isEmpty() -> Muted("まだ指導した球団はありません。")
                    else -> stints.forEach { Text(it.text, style = MaterialTheme.typography.bodySmall) }
                }
                Caption("主な指導選手")
                val pupils = coach.pupils
                when {
                    pupils == null -> Muted(SERVER_UPDATE_PENDING)
                    pupils.isEmpty() -> Muted("まだいません（このリーグで指導した年の記録から挙げます）。")
                    else -> pupils.forEach { Text(it.text, style = MaterialTheme.typography.bodySmall) }
                }
                if (coach.views.isNotEmpty() || coach.traits.isNotEmpty()) {
                    Caption("考え方・性格")
                    coach.views.forEach { ScaleRow(it) }
                    coach.traits.forEach { ScaleRow(it) }
                }
                if (coach.history.isNotEmpty()) {
                    Caption("年ごとの成績")
                    coach.history.forEach { h -> Text("${h.year}年 ${h.teamLabel.orEmpty()} ${h.roleLabel.orEmpty()} ${h.text}", style = MaterialTheme.typography.bodySmall) }
                }
            }
        },
    )
}

@Composable
private fun Fact(label: String, value: String) {
    Row {
        Text(label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.width(64.dp))
        Text(value, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
    }
}

/**
 * 考え方の目盛り（-2〜2 の5段。片側だけのものは右半分を薄く）。
 * ⚠ 2行に分ける（1行に項目名・両端の言葉・目盛り・いまの言葉を並べると、スマホの幅では詰まって切れていた）
 */
@Composable
private fun ScaleRow(item: StaffScale) {
    Column(Modifier.padding(vertical = 2.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(item.label, style = MaterialTheme.typography.bodySmall, modifier = Modifier.width(88.dp))
            Text(item.text, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
        }
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(start = 88.dp)) {
            Text(item.low, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(Modifier.padding(horizontal = 4.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                (-2..2).forEach { v ->
                    val color = when {
                        v == item.value -> MaterialTheme.colorScheme.primary
                        item.oneSided && v > 0 -> MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f)
                        else -> MaterialTheme.colorScheme.surfaceVariant
                    }
                    Box(Modifier.size(width = 10.dp, height = 7.dp).clip(RoundedCornerShape(2.dp)).background(color))
                }
            }
            Text(item.high, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun TacticsLines(lines: List<TacticLine>) {
    if (lines.isEmpty()) return
    Section("試合中の采配（実際の動き）") {
        Muted("「AI判断」の項目に指導者が入れている中身と、決めた人です。")
        lines.forEach { Text(it.text, style = MaterialTheme.typography.bodySmall, fontWeight = if (it.by != null) FontWeight.SemiBold else FontWeight.Normal) }
    }
}

@Composable
private fun Events(title: String, events: List<StaffEvent>) {
    if (events.isEmpty()) return
    Section(title) {
        events.forEach { e -> Text("${e.year}年 ${e.text}", style = MaterialTheme.typography.bodySmall) }
    }
}

/** 方針・采配の各項目の下に出す「AI判断の中身: 積極的（山田監督）」。指導者が決めていなければ出さない */
@Composable
fun StaffActual(view: LeagueView, field: String, key: String) {
    val line = view.staff?.tactic(field, key)?.takeIf { it.by != null } ?: return
    Text("AI判断の中身: ${line.resolvedLabel ?: line.valueLabel}（${line.by}）", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
}
