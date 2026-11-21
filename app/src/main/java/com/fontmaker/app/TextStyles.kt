package com.fontmaker.app

/**
 * Text styles made of real Unicode characters (no pictures). Whatever you send in one of these
 * looks the same on the other person's phone, because the style is part of the letters themselves.
 */
class TextStyle(val id: String, val name: String, private val mapper: (Int) -> String?) {
    fun apply(text: String): String {
        val sb = StringBuilder(text.length * 2)
        var i = 0
        while (i < text.length) {
            val cp = text.codePointAt(i)
            sb.append(mapper(cp) ?: String(Character.toChars(cp)))
            i += Character.charCount(cp)
        }
        return sb.toString()
    }

    /** The style's own name, written in the style. */
    val label: String get() = apply(name)
}

object TextStyles {
    private fun str(cp: Int) = String(Character.toChars(cp))

    private fun math(upper: Int, lower: Int, digits: Int? = null, exceptions: Map<Char, Int> = emptyMap()): (Int) -> String? = { cp ->
        val c = if (cp < 0x10000) cp.toChar() else null
        when {
            c != null && exceptions.containsKey(c) -> str(exceptions.getValue(c))
            cp in 'A'.code..'Z'.code -> str(upper + cp - 'A'.code)
            cp in 'a'.code..'z'.code -> str(lower + cp - 'a'.code)
            digits != null && cp in '0'.code..'9'.code -> str(digits + cp - '0'.code)
            else -> null
        }
    }

    private fun lettersOnly(upper: Int, lowerToUpper: Boolean, lower: Int = 0, digit0: Int? = null, digit1: Int? = null): (Int) -> String? = { cp ->
        when {
            cp in 'A'.code..'Z'.code -> str(upper + cp - 'A'.code)
            cp in 'a'.code..'z'.code -> if (lowerToUpper) str(upper + cp - 'a'.code) else str(lower + cp - 'a'.code)
            cp == '0'.code && digit0 != null -> str(digit0)
            cp in '1'.code..'9'.code && digit1 != null -> str(digit1 + cp - '1'.code)
            else -> null
        }
    }

    private fun combining(mark: Char): (Int) -> String? = { cp ->
        if (cp == ' '.code || cp == '\n'.code) null else str(cp) + mark
    }

    private const val SMALL_CAPS = "ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ"

    const val MY_FONT = "my_font"

    val ALL: List<TextStyle> = listOf(
        // Plain letters, shown in your hand-drawn font on the keyboard (and everywhere, once it's your phone font).
        TextStyle(MY_FONT, "✍ My Font") { null },
        TextStyle("normal", "Normal") { null },
        TextStyle("script", "Script", math(0x1D49C, 0x1D4B6, exceptions = mapOf(
            'B' to 0x212C, 'E' to 0x2130, 'F' to 0x2131, 'H' to 0x210B, 'I' to 0x2110, 'L' to 0x2112,
            'M' to 0x2133, 'R' to 0x211B, 'e' to 0x212F, 'g' to 0x210A, 'o' to 0x2134,
        ))),
        TextStyle("bold_script", "Bold Script", math(0x1D4D0, 0x1D4EA)),
        TextStyle("bold", "Bold", math(0x1D400, 0x1D41A, 0x1D7CE)),
        TextStyle("italic", "Italic", math(0x1D434, 0x1D44E, exceptions = mapOf('h' to 0x210E))),
        TextStyle("bold_italic", "Bold Italic", math(0x1D468, 0x1D482)),
        TextStyle("sans_bold", "Sans Bold", math(0x1D5D4, 0x1D5EE, 0x1D7EC)),
        TextStyle("sans_italic", "Sans Italic", math(0x1D608, 0x1D622)),
        TextStyle("gothic", "Gothic", math(0x1D504, 0x1D51E, exceptions = mapOf(
            'C' to 0x212D, 'H' to 0x210C, 'I' to 0x2111, 'R' to 0x211C, 'Z' to 0x2128,
        ))),
        TextStyle("bold_gothic", "Bold Gothic", math(0x1D56C, 0x1D586)),
        TextStyle("outline", "Outline", math(0x1D538, 0x1D552, 0x1D7D8, mapOf(
            'C' to 0x2102, 'H' to 0x210D, 'N' to 0x2115, 'P' to 0x2119, 'Q' to 0x211A, 'R' to 0x211D, 'Z' to 0x2124,
        ))),
        TextStyle("mono", "Typewriter", math(0x1D670, 0x1D68A, 0x1D7F6)),
        TextStyle("circled", "Bubble", lettersOnly(0x24B6, false, 0x24D0, 0x24EA, 0x2460)),
        TextStyle("dark_bubble", "Dark Bubble", lettersOnly(0x1F150, true, digit0 = 0x24FF, digit1 = 0x2776)),
        TextStyle("squared", "Squares", lettersOnly(0x1F130, true)),
        TextStyle("dark_squares", "Dark Squares", lettersOnly(0x1F170, true)),
        TextStyle("small_caps", "Small Caps") { cp ->
            if (cp in 'a'.code..'z'.code) SMALL_CAPS[cp - 'a'.code].toString() else null
        },
        TextStyle("wide", "Wide") { cp ->
            when {
                cp == ' '.code -> "　"
                cp in 0x21..0x7E -> str(cp + 0xFEE0)
                else -> null
            }
        },
        TextStyle("strike", "Strikethrough", combining('̶')),
        TextStyle("underline", "Underline", combining('̲')),
    )

    fun byId(id: String?): TextStyle = ALL.firstOrNull { it.id == id } ?: ALL[0]
}
