package jp.icenorth.baseball.app.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import jp.icenorth.baseball.app.AppViewModel
import jp.icenorth.baseball.shared.at
import jp.icenorth.baseball.shared.int
import jp.icenorth.baseball.shared.isLazyPart
import jp.icenorth.baseball.shared.list
import jp.icenorth.baseball.shared.obj
import jp.icenorth.baseball.shared.viewPartIn
import kotlinx.serialization.json.JsonObject

/**
 * ビューの「開いたときに取りに行く」部分の読み込み（名前と場所は shared の `ViewParts.kt`。サーバーは Web 版の
 * `src/online/viewParts.js`）。`items` は取り終えるまで null（外されていなければ、すぐビューの中を返す）。
 */
internal class ViewPart(val items: List<JsonObject>?, val failure: String?, val retry: () -> Unit)

/**
 * ⚠ 版（ビューの `revision`）が上がるたびに読み直す。読み直す間は前の答えを出したままにする（一瞬「読み込み中」に戻さない）。
 * 答えは `model.read` が版ごとに覚えている（開き直しても取りに行かない）
 */
@Composable
internal fun rememberViewPart(model: AppViewModel, raw: JsonObject?, name: String): ViewPart {
    val lazy = isLazyPart(raw, name)
    val revision = raw?.at("revision").int()
    var loaded by remember { mutableStateOf<List<JsonObject>?>(null) }
    var failure by remember { mutableStateOf<String?>(null) }
    var attempt by remember { mutableStateOf(0) }
    LaunchedEffect(lazy, name, revision, attempt) {
        if (!lazy) return@LaunchedEffect
        try {
            val reply = model.read("viewPart", mapOf("part" to name))
            loaded = reply.at("value").list().mapNotNull { it.obj() }
            failure = null
        } catch (e: Exception) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            failure = model.describe(e)
        }
    }
    val items = if (lazy) loaded else viewPartIn(raw, name).list().mapNotNull { it.obj() }
    return ViewPart(items, failure) { failure = null; attempt += 1 }
}
