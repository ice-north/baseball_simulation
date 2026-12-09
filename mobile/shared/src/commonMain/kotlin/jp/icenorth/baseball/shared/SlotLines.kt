package jp.icenorth.baseball.shared

import kotlinx.serialization.json.JsonElement

/**
 * 打順・守備位置ごとの試合数の2行（選手シート。選手の期間の `slots`。先方 Issue #29）。
 * Web 版 src/online/playerInfo.js の写し（`slotLinesOf`。答え合わせは `RecordsWebTest`、期待値は mobile/tools/expect-records.mjs）。
 * 多い順に並べ、同じ数なら打順は若い順・守備は捕手から右翼、最後に指名打者。0 の項目は出さない
 */
data class SlotLines(val order: String?, val pos: String?)

/** 守備位置の並び（捕手から右翼、最後に DH） */
private val SLOT_POS = listOf("catcher", "first", "second", "third", "short", "left", "center", "right", "dh")

private fun gamesText(n: Double) = if (n % 1.0 == 0.0) n.toLong().toString() else n.toString()

private fun slotPosName(pos: String) = if (pos == "dh") "指名打者" else POSITION_NAMES[pos] ?: pos

/** ⚠ 数え始めたのは 2026-12-03 の更新から。成績の「試合」はそれより前も数えるので、合わなく見えないように断る */
const val SLOT_NOTE = "打順・守備は数え始めてからの試合だけ"

/** 期間の `slots`。どちらも無ければ null（記録を始める前の年・古いサーバー） */
fun slotLinesOf(slots: JsonElement?): SlotLines? {
    val o = slots.obj() ?: return null
    val count = { e: JsonElement? -> e.num()?.takeIf { it > 0 } }
    val orders = o.at("order").obj().orEmpty().mapNotNull { (k, v) ->
        val n = count(v) ?: return@mapNotNull null
        k.toIntOrNull()?.takeIf { it in 1..9 }?.let { it to n }
    }.sortedWith(compareByDescending<Pair<Int, Double>> { it.second }.thenBy { it.first })
    val positions = o.at("pos").obj().orEmpty().mapNotNull { (k, v) -> count(v)?.let { k to it } }
        .sortedWith(compareByDescending<Pair<String, Double>> { it.second }.thenBy { SLOT_POS.indexOf(it.first) })
    if (orders.isEmpty() && positions.isEmpty()) return null
    return SlotLines(
        order = orders.takeIf { it.isNotEmpty() }?.joinToString("・") { (k, n) -> "${k}番 ${gamesText(n)}試合" },
        pos = positions.takeIf { it.isNotEmpty() }?.joinToString("・") { (k, n) -> "${slotPosName(k)} ${gamesText(n)}試合" },
    )
}
