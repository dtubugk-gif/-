package com.fontmaker.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class TextStylesTest {
    private fun style(id: String) = TextStyles.ALL.first { it.id == id }

    @Test
    fun knownMappings() {
        assertEquals("𝐇𝐞𝐥𝐥𝐨 𝟏𝟐", style("bold").apply("Hello 12"))
        assertEquals("ℋℯ𝓁𝓁ℴ", style("script").apply("Hello"))
        assertEquals("𝓗𝓮𝓵𝓵𝓸", style("bold_script").apply("Hello"))
        assertEquals("ℌ𝔢𝔩𝔩𝔬", style("gothic").apply("Hello"))
        assertEquals("ℍ𝕖𝕝𝕝𝕠", style("outline").apply("Hello"))
        assertEquals("Ⓗⓔⓛⓛⓞ ①⓪", style("circled").apply("Hello 10"))
        assertEquals("ʜᴇʟʟᴏ", style("small_caps").apply("hello"))
        assertEquals("Ｈｉ！", style("wide").apply("Hi!"))
        assertEquals("h̶i̶ x̶", style("strike").apply("hi x"))
        assertEquals("Hello, world!", style("normal").apply("Hello, world!"))
        assertEquals("Hello, world!", style(TextStyles.MY_FONT).apply("Hello, world!"))
    }

    @Test
    fun everyLetterMapsToARealCharacter() {
        val input = ('A'..'Z').joinToString("") + ('a'..'z').joinToString("") + "0123456789"
        for (s in TextStyles.ALL) {
            val out = s.apply(input)
            var i = 0
            while (i < out.length) {
                val cp = out.codePointAt(i)
                assertTrue("${s.id}: U+${Integer.toHexString(cp)} is not an assigned character", Character.isDefined(cp))
                i += Character.charCount(cp)
            }
            if (s.id != "normal" && s.id != TextStyles.MY_FONT) assertNotEquals(s.id, input, out)
        }
    }

    @Test
    fun punctuationAndEmojiPassThrough() {
        assertEquals("𝐎𝐊? 👍", style("bold").apply("OK? 👍"))
    }
}
