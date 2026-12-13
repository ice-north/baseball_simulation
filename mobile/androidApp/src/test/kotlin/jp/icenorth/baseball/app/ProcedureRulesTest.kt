package jp.icenorth.baseball.app

import jp.icenorth.baseball.app.ui.rulesText
import org.junit.Assert.assertEquals
import org.junit.Test

/** 手続きの決まりの文（Web 版 phaseTexts.js の決まりの文 `rules` のスマホの文と同じ） */
class ProcedureRulesTest {
    private val deadline = "2026-11-11T15:00:00Z"

    @Test fun shortTextWithoutRepeatingTheDeadlineShownAbove() {
        // ⚠ 以前は PC 向けの長い文で、締め切りの日時も上の帯と二重に出ていた
        assertEquals("全員が決定するか、締め切りで進みます。", rulesText("contract", deadline, showDate = false))
        assertEquals("締め切り 11/12(木) 0:00。全員が決定するか、締め切りで進みます。", rulesText("contract", deadline, showDate = true))
        assertEquals("全員が決定すると進みます。", rulesText("contract", null, showDate = true))
    }

    @Test fun stoveLeagueTellsItsOwnRules() {
        // ストーブリーグ（監査26）: 前の流れの文（全員が決定するか、締め切りで進みます）を出さない。Web 版 phaseTexts.js の `rules` と同じ文
        val contract = rulesText("contract", deadline, showDate = false, stove = true, oneShot = true)
        assertEquals(
            "契約更改とトライアウトは1つの手続きです（土 0:00〜24:00）。契約更改を確定するとすぐトライアウトへ進みます。確定した契約更改は取り消せません（解雇した選手の一部は、ほかの球団のトライアウトの受験者に加わります）。確定しなければ締め切りで保存した下書き（無ければ標準案）になります。",
            contract,
        )
        val tryout = rulesText("tryout", deadline, showDate = false, stove = true, oneShot = false)
        assertEquals(
            "トライアウトのリストは締め切り（土 24:00）まで何度でも出し直せます。出すたびにその内容が使われます。ほかの球団が契約更改で解雇した選手の一部が、受験者に随時加わります（「新」の札）。全員が出し終えても締め切りまでは閉じません。",
            tryout,
        )
        // 日時を足さない（文の中に「土 24:00」がある）
        assertEquals(tryout, rulesText("tryout", deadline, showDate = true, stove = true))
    }

    @Test fun campKeepsWhatHappensToUnfinishedRounds() {
        assertEquals(
            "全員が4クール終えた時点で次へ進みます（指導者に任せた球団は待ちません）。締め切りまでに終わらなかったぶんは、最後に指示した内容で自動で行われます。",
            rulesText("camp", deadline, showDate = false),
        )
        assertEquals("全員が4クール終えると次へ進みます（指導者に任せた球団は待ちません）。", rulesText("camp", null, showDate = false))
    }
}
