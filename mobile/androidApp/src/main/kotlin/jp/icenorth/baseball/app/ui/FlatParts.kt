package jp.icenorth.baseball.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.GenericShape
import androidx.compose.material3.ButtonColors
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.material3.Text
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

// 「紙の白に濃紺」の見た目の部品（斜めの面・見出しの帯・ボタン）。Web の `paper.css` と同じ形。
// ⚠ ボタンはこのファイルのものを使う（material3 の Button を import しない。丸いままになる）

/** 右へ傾いた四角（ずれは高さの約1/4、上限 [cut]） */
fun slant(cut: Dp = 9.dp): Shape = GenericShape { size, dir ->
    val d = minOf(size.height * 0.26f, size.width * 0.3f, cut.value * 3f)
    moveTo(d, 0f)
    lineTo(size.width, 0f)
    lineTo(size.width - d, size.height)
    lineTo(0f, size.height)
    close()
}

/** 見出しの頭の、球団の色の斜めの印 */
internal fun DrawScope.slantMark(color: Color, width: Float, height: Float, top: Float) {
    val d = height * 0.28f
    drawPath(
        Path().apply {
            moveTo(d, top)
            lineTo(width + d, top)
            lineTo(width, top + height)
            lineTo(0f, top + height)
            close()
        },
        color,
    )
}

/** 画面の上の濃紺の帯（中に球団の選択・操作・[SectionTabs]）。下の端に球団の色の線 */
@Composable
fun HeadBand(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    val team = MaterialTheme.colorScheme.primaryContainer
    Column(modifier.fillMaxWidth().background(Night)) {
        BoardTheme { content() }
        Box(
            Modifier.fillMaxWidth().height(4.dp).background(PaperWhite).drawBehind {
                drawRect(team, size = Size(size.width * 0.72f, size.height))
                drawRect(Amber, topLeft = androidx.compose.ui.geometry.Offset(size.width * 0.72f, 0f), size = Size(size.width * 0.28f, size.height))
            },
        )
    }
}

/** 押して決めるボタン（琥珀の斜めの面） */
@Composable
fun Button(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    shape: Shape = slant(),
    colors: ButtonColors = ButtonDefaults.buttonColors(
        containerColor = Amber,
        contentColor = Deep,
        disabledContainerColor = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.1f),
        disabledContentColor = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.5f),
    ),
    contentPadding: PaddingValues = ButtonDefaults.ContentPadding,
    content: @Composable RowScope.() -> Unit,
) = androidx.compose.material3.Button(onClick, modifier, enabled, shape, colors, elevation = null, contentPadding = contentPadding, content = content)

/** ふつうのボタン（平らな面に細い枠） */
@Composable
fun OutlinedButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    shape: Shape = MaterialTheme.shapes.small,
    colors: ButtonColors = ButtonDefaults.outlinedButtonColors(
        containerColor = MaterialTheme.colorScheme.surfaceContainerHighest,
        contentColor = MaterialTheme.colorScheme.onSurface,
        disabledContentColor = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.45f),
    ),
    border: BorderStroke? = BorderStroke(1.dp, MaterialTheme.colorScheme.onSurface.copy(alpha = if (enabled) 0.35f else 0.15f)),
    contentPadding: PaddingValues = ButtonDefaults.ContentPadding,
    content: @Composable RowScope.() -> Unit,
) = androidx.compose.material3.OutlinedButton(onClick, modifier, enabled, shape, colors, border = border, contentPadding = contentPadding, content = content)

/** 字だけのボタン。紙の上で埋もれないように太く */
@Composable
fun TextButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    shape: Shape = MaterialTheme.shapes.small,
    colors: ButtonColors = ButtonDefaults.textButtonColors(),
    contentPadding: PaddingValues = ButtonDefaults.TextButtonContentPadding,
    content: @Composable RowScope.() -> Unit,
) = androidx.compose.material3.TextButton(onClick, modifier, enabled, shape, colors, contentPadding = contentPadding) {
    ProvideTextStyle(LocalTextStyle.current.copy(fontWeight = FontWeight.Bold)) { content() }
}

/** 下のタブの1つ。選んでいるものは紙の斜めの札 */
@Composable
fun RowScope.BottomTab(label: String, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier, icon: @Composable () -> Unit) {
    val ink = if (selected) Deep else BoardSub
    Column(
        modifier
            .weight(1f)
            // ⚠ fillMaxHeight にしない。下の帯が画面いっぱいに伸びて中身を隠す
            .heightIn(min = 72.dp)
            .selectable(selected = selected, role = Role.Tab, onClick = onClick)
            .padding(vertical = 6.dp)
            .background(if (selected) PaperWhite else Color.Transparent, slant(4.dp)),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterVertically),
    ) {
        CompositionLocalProvider(LocalContentColor provides ink) { icon() }
        // 長い名前（「手続き・交渉」）は1行に収まるよう少し小さく（狭い端末で2行に折れないように）
        Text(label, color = ink, maxLines = 1, softWrap = false, fontWeight = FontWeight.Bold, fontSize = if (label.length > 4) 10.sp else 12.sp, lineHeight = 14.sp)
    }
}
