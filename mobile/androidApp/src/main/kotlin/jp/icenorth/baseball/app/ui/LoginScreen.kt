package jp.icenorth.baseball.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.unit.sp
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import jp.icenorth.baseball.app.AppViewModel
import jp.icenorth.baseball.app.BuildConfig
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.input.pointer.pointerInput

@Composable
fun LoginScreen(model: AppViewModel) {
    var email by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var showServer by rememberSaveable { mutableStateOf(false) }
    var showPassword by rememberSaveable { mutableStateOf(false) }
    val local = model.endpoint != BuildConfig.DEFAULT_ENDPOINT
    var devTools by rememberSaveable { mutableStateOf(false) }
    Surface(Modifier.fillMaxSize()) {
        // ⚠ 時計・電池の字は白のまま。上の濃紺の面をその後ろまで広げる
        Column(Modifier.imePadding().verticalScroll(rememberScrollState())) {
            // 一人用のタイトル・Web のログインと同じ、斜めの割りと3つの球界の色
            Column(
                Modifier.fillMaxWidth().drawBehind {
                    val cut = 44.dp.toPx()
                    val band = 9.dp.toPx()
                    fun edge(x: Float, up: Float) = size.height - up - cut * (x / size.width)
                    drawPath(Path().apply { moveTo(0f, 0f); lineTo(size.width, 0f); lineTo(size.width, edge(size.width, band)); lineTo(0f, edge(0f, band)); close() }, Night)
                    listOf(Amber, Color(0xFF2F7FD6), Color(0xFF1F9D6B)).forEachIndexed { i, c ->
                        val l = size.width * i / 3
                        val r = size.width * (i + 1) / 3
                        drawPath(Path().apply { moveTo(l, edge(l, band)); lineTo(r, edge(r, band)); lineTo(r, edge(r, 0f)); lineTo(l, edge(l, 0f)); close() }, c)
                    }
                }.statusBarsPadding().padding(start = 24.dp, end = 24.dp, top = 56.dp, bottom = 84.dp),
            ) {
                // Web 版の見出し（OnlineApp.jsx の「NEXT STAGE オンラインペナント」）と揃える
                Text(
                    "NEXT\nSTAGE",
                    style = lookTypography(MaterialTheme.typography).displayLarge,
                    fontSize = 60.sp,
                    lineHeight = 64.sp,
                    color = PaperWhite,
                    modifier = Modifier.pointerInput(Unit) { detectTapGestures(onLongPress = { devTools = true }) },
                )
                Text("オンラインペナント", style = MaterialTheme.typography.titleMedium, color = PaperWhite, modifier = Modifier.padding(top = 10.dp))
            }
        Column(
            Modifier.navigationBarsPadding().padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                // ⚠ 同時に操作できるのはブラウザ1台とアプリ1台（server/sessions.mjs）。外れるのは同じ種類の前の端末だけ
                "Web 版と同じアカウントでログインします。ブラウザとアプリはそれぞれ1台まで同時に使えます（別のスマホでこのアプリにログインすると、前のスマホは操作できなくなります）。",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(8.dp))
            if (!local) {
                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = { Text("メールアドレス") },
                    singleLine = true,
                    // Google のパスワード マネージャーに覚えさせ、次から自動で入れられるようにする
                    modifier = Modifier.fillMaxWidth().semantics { contentType = ContentType.Username + ContentType.EmailAddress },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next, autoCorrectEnabled = false, capitalization = KeyboardCapitalization.None),
                )
                OutlinedTextField(
                    value = password,
                    onValueChange = { password = it },
                    label = { Text("パスワード") },
                    singleLine = true,
                    visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                    trailingIcon = { TextButton(onClick = { showPassword = !showPassword }) { Text(if (showPassword) "隠す" else "表示") } },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done, autoCorrectEnabled = false),
                    keyboardActions = KeyboardActions(onDone = { model.login(email, password) }),
                    modifier = Modifier.fillMaxWidth().semantics { contentType = ContentType.Password },
                )
                Button(
                    onClick = { model.login(email, password) },
                    enabled = !model.busy && email.isNotBlank() && password.isNotEmpty(),
                    modifier = Modifier.fillMaxWidth().height(52.dp),
                ) { Text(if (model.busy) "ログイン中…" else "ログイン") }
            } else {
                Text("開発用サーバーの参加者でログイン", style = MaterialTheme.typography.titleSmall)
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    listOf("player1", "player2").forEach { user ->
                        OutlinedButton(onClick = { model.localLogin(user) }, enabled = !model.busy) { Text(user) }
                    }
                }
            }
            model.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            // ⚠ 接続先の変更は開発用なので、ふだんは出さない（遊ぶ人が触ると本番につながらなくなる）。
            //    題字の「NEXT STAGE」を長押しすると出る。本番以外につながっている間は、戻せるようにいつも出す
            //    （配っているのも debug ビルドなので、BuildConfig.DEBUG では分けられない）
            if (devTools || local) TextButton(onClick = { showServer = !showServer }) { Text(if (showServer) "接続先を閉じる" else "接続先を変える（開発用）") }
            if (showServer) {
                var draft by rememberSaveable { mutableStateOf(model.endpoint) }
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    label = { Text("接続先") },
                    supportingText = { Text("エミュレーターから PC の開発サーバーへは http://10.0.2.2:3002/") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Button(onClick = { model.changeEndpoint(draft) }) { Text("この接続先にする") }
                    OutlinedButton(onClick = {
                        draft = BuildConfig.DEFAULT_ENDPOINT
                        model.changeEndpoint(draft)
                    }) { Text("本番に戻す") }
                }
            }
        }
    }
    }
}
