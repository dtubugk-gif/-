package com.fontmaker.app

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.inputmethodservice.InputMethodService
import android.os.SystemClock
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.view.inputmethod.InputMethodManager
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

/**
 * A keyboard that types in fancy text styles made of real Unicode letters.
 * Box mode: type into the keyboard's box, then "Send" puts the styled text into the message.
 * Direct mode: every key types the styled letter straight into the app.
 * Everything sent is real text — no pictures.
 */
class FontKeyboardService : InputMethodService() {

    private enum class Shift { OFF, ONCE, LOCK }
    private enum class Page { LETTERS, SYMBOLS, MORE }
    private enum class Kind { CHAR, SHIFT, BACK, SPACE, ENTER, PAGE }

    private class KeySpec(val kind: Kind, val value: String = "", val weight: Float = 1f, val page: Page? = null)

    /** Lets tests supply an input connection; normally the app's text field is used. */
    internal var connectionOverride: InputConnection? = null
    private val ic: InputConnection? get() = connectionOverride ?: currentInputConnection

    private val buffer = StringBuilder()
    private var directMode = false
    private var shift = Shift.OFF
    private var lastShiftTap = 0L
    private var page = Page.LETTERS
    private var style: TextStyle = TextStyles.ALL[1]

    private lateinit var store: FontStore
    private var font: HandFont? = null
    private var fontStamp = ""
    private val myFont get() = style.id == TextStyles.MY_FONT

    private var boxText: TextView? = null
    private var boxGlyphs: GlyphTextView? = null
    private var boxScroll: ScrollView? = null
    private var boxCard: View? = null
    private var modeButton: TextView? = null
    private var sendButton: View? = null
    private var clearButton: View? = null
    private var keysContainer: LinearLayout? = null
    private val chips = mutableListOf<Pair<TextStyle, TextView>>()
    private val keyViews = mutableListOf<KeyView>()
    private var cursorOn = true
    private val blink = object : Runnable {
        override fun run() {
            cursorOn = !cursorOn
            renderBox()
            boxText?.postDelayed(this, 530)
        }
    }

    private val prefs by lazy { getSharedPreferences("keyboard", Context.MODE_PRIVATE) }

    override fun onCreate() {
        super.onCreate()
        store = FontStore(this)
        directMode = prefs.getBoolean("direct", false)
        style = TextStyles.byId(prefs.getString("style", null))
    }

    override fun onEvaluateFullscreenMode(): Boolean = false

    override fun onCreateInputView(): View {
        reloadFont(force = true)
        return buildUi()
    }

    override fun onStartInputView(info: EditorInfo?, restarting: Boolean) {
        super.onStartInputView(info, restarting)
        reloadFont(force = false)
        refreshAll()
    }

    /** Picks up letters drawn in the app since the keyboard was last shown. */
    private fun reloadFont(force: Boolean) {
        val stamp = store.activeStamp()
        if (force || font == null || stamp != fontStamp) {
            font = store.active()
            fontStamp = store.activeStamp()
        }
    }

    // ---------------------------------------------------------------- UI

    private fun dp(v: Int) = Ui.dpi(this, v)

    private fun buildUi(): View {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(KB_BG)
            setPadding(dp(4), dp(6), dp(4), dp(6))
        }

        // The box you type into, showing exactly what will be sent.
        val tv = TextView(this).apply {
            textSize = 24f
            setTextColor(Ui.TEXT)
            setHintTextColor(0xFF9AA0A6.toInt())
            setPadding(dp(14), dp(8), dp(14), dp(8))
        }
        boxText = tv
        val scroll = ScrollView(this).apply {
            isVerticalScrollBarEnabled = false
            addView(tv)
        }
        boxScroll = scroll
        // Same box, drawn in your handwriting (used by the "My Font" style).
        val glyphs = GlyphTextView(this).apply {
            textSizePx = Ui.dp(context, 40f)
            minTextSizePx = Ui.dp(context, 20f)
            showCursor = true
            centerVertically = true
            setPadding(dp(12), dp(4), dp(12), dp(4))
        }
        boxGlyphs = glyphs
        val card = FrameLayout(this).apply {
            background = Ui.rounded(Color.WHITE, Ui.dp(context, 14f))
            addView(scroll, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
            addView(glyphs, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        }
        boxCard = card
        root.addView(card, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(76)).apply {
            setMargins(dp(4), 0, dp(4), dp(6))
        })

        // Style picker
        val chipRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        chips.clear()
        for (s in TextStyles.ALL) {
            val chip = TextView(this).apply {
                text = s.label
                textSize = 15f
                gravity = Gravity.CENTER
                setPadding(dp(12), 0, dp(12), 0)
                setOnClickListener {
                    it.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                    selectStyle(s)
                }
            }
            chips += s to chip
            chipRow.addView(chip, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.MATCH_PARENT).apply {
                setMargins(dp(2), 0, dp(2), 0)
            })
        }
        val chipScroll = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            addView(chipRow, FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, dp(36)))
        }
        root.addView(chipScroll, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(36)).apply {
            setMargins(0, 0, 0, dp(6))
        })

        // Toolbar
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        bar.addView(pill("🌐", KEY_SPECIAL) { pickKeyboard() }, barLp())
        modeButton = pill("", KEY_SPECIAL) { toggleMode() }
        bar.addView(modeButton, barLp())
        bar.addView(View(this), LinearLayout.LayoutParams(0, 1, 1f))
        clearButton = pill("✕", KEY_SPECIAL) { clearBox() }
        bar.addView(clearButton, barLp())
        sendButton = pill("Send ➤", SEND_BG, Color.WHITE) { send() }
        bar.addView(sendButton, barLp())
        root.addView(bar, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(40)).apply {
            setMargins(0, 0, 0, dp(4))
        })

        keysContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(keysContainer, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        buildKeys()
        refreshAll()
        tv.removeCallbacks(blink)
        tv.postDelayed(blink, 530)
        chipScroll.post {
            chips.firstOrNull { it.first == style }?.second?.let { chipScroll.scrollTo(maxOf(0, it.left - dp(40)), 0) }
        }
        return root
    }

    private fun barLp() = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.MATCH_PARENT).apply {
        setMargins(dp(3), 0, dp(3), 0)
    }

    private fun pill(text: String, bg: Int, fg: Int = Color.WHITE, onClick: () -> Unit) = TextView(this).apply {
        this.text = text
        gravity = Gravity.CENTER
        textSize = 15f
        typeface = Typeface.DEFAULT_BOLD
        setTextColor(fg)
        background = Ui.rounded(bg, Ui.dp(context, 10f))
        setPadding(dp(14), 0, dp(14), 0)
        setOnClickListener {
            it.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
            onClick()
        }
    }

    private fun rowsFor(p: Page): List<List<KeySpec>> {
        fun chars(s: String) = s.map { KeySpec(Kind.CHAR, it.toString()) }
        val bottom = { pageKey: KeySpec ->
            listOf(
                pageKey,
                KeySpec(Kind.CHAR, ","),
                KeySpec(Kind.SPACE, "space", 4.5f),
                KeySpec(Kind.CHAR, "."),
                KeySpec(Kind.ENTER, "⏎", 1.5f),
            )
        }
        return when (p) {
            Page.LETTERS -> listOf(
                chars("qwertyuiop"),
                listOf(KeySpec(Kind.CHAR, "", 0.5f)) + chars("asdfghjkl") + listOf(KeySpec(Kind.CHAR, "", 0.5f)),
                listOf(KeySpec(Kind.SHIFT, "⇧", 1.5f)) + chars("zxcvbnm") + listOf(KeySpec(Kind.BACK, "⌫", 1.5f)),
                bottom(KeySpec(Kind.PAGE, "?123", 1.5f, Page.SYMBOLS)),
            )
            Page.SYMBOLS -> listOf(
                chars("1234567890"),
                chars("@#$%&-+()/"),
                listOf(KeySpec(Kind.PAGE, "=\\<", 1.5f, Page.MORE)) + chars("*\"':;!?") + listOf(KeySpec(Kind.BACK, "⌫", 1.5f)),
                bottom(KeySpec(Kind.PAGE, "ABC", 1.5f, Page.LETTERS)),
            )
            Page.MORE -> listOf(
                chars("~_=<>[]{}^"),
                chars("\\|•°€£¥©♥✓"),
                listOf(KeySpec(Kind.PAGE, "?123", 1.5f, Page.SYMBOLS)) + chars("…«»¿¡§¶") + listOf(KeySpec(Kind.BACK, "⌫", 1.5f)),
                bottom(KeySpec(Kind.PAGE, "ABC", 1.5f, Page.LETTERS)),
            )
        }
    }

    private fun buildKeys() {
        val container = keysContainer ?: return
        container.removeAllViews()
        keyViews.clear()
        for (row in rowsFor(page)) {
            val r = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            for (spec in row) {
                if (spec.kind == Kind.CHAR && spec.value.isEmpty()) {
                    r.addView(View(this), LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, spec.weight))
                    continue
                }
                val kv = KeyView(this, spec)
                keyViews += kv
                r.addView(kv, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, spec.weight))
            }
            container.addView(r, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(54)))
        }
    }

    private fun refreshAll() {
        modeButton?.text = if (directMode) "abc Direct" else "✍ Box"
        boxCard?.alpha = if (directMode) 0.6f else 1f
        sendButton?.visibility = if (directMode) View.GONE else View.VISIBLE
        clearButton?.visibility = if (directMode) View.GONE else View.VISIBLE
        for ((s, chip) in chips) {
            val on = s == style
            chip.background = Ui.rounded(if (on) SEND_BG else KEY_SPECIAL, Ui.dp(this, 18f))
            chip.setTextColor(if (on) Color.WHITE else 0xFFD5D3E0.toInt())
        }
        renderBox()
        keyViews.forEach { it.invalidate() }
    }

    /** Shows the box contents exactly as they will be sent. */
    private fun renderBox() {
        val tv = boxText ?: return
        boxGlyphs?.let { g ->
            g.visibility = if (myFont) View.VISIBLE else View.GONE
            tv.visibility = if (myFont) View.INVISIBLE else View.VISIBLE
            if (myFont) {
                g.font = font
                g.text = if (directMode) "" else buffer.toString()
                g.hint = if (directMode) "Typing straight into the app" else "Type here – it's your handwriting"
                return
            }
        }
        if (directMode) {
            tv.text = ""
            tv.hint = "Typing straight into the app in ${style.name}"
            return
        }
        if (buffer.isEmpty()) {
            tv.text = ""
            tv.hint = style.apply("Type your message")
            return
        }
        val sp = SpannableStringBuilder(style.apply(buffer.toString()))
        val start = sp.length
        sp.append("|")
        sp.setSpan(ForegroundColorSpan(if (cursorOn) Ui.PRIMARY else Color.TRANSPARENT), start, sp.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        tv.text = sp
        boxScroll?.let { s -> s.post { s.scrollTo(0, maxOf(0, tv.height - s.height)) } }
    }

    /** What the box currently holds, in the chosen style (what Send will insert). */
    internal fun boxContents(): String = style.apply(buffer.toString())

    // ---------------------------------------------------------------- Actions

    private fun baseLabel(spec: KeySpec): String = when (spec.kind) {
        Kind.CHAR -> if (page == Page.LETTERS && shift != Shift.OFF) spec.value.uppercase() else spec.value
        Kind.SHIFT -> if (shift == Shift.LOCK) "⇪" else "⇧"
        else -> spec.value
    }

    private fun onKey(spec: KeySpec) {
        when (spec.kind) {
            Kind.CHAR -> {
                type(baseLabel(spec))
                if (shift == Shift.ONCE) { shift = Shift.OFF; refreshAll() }
            }
            Kind.SHIFT -> {
                val now = SystemClock.uptimeMillis()
                shift = when (shift) {
                    Shift.OFF -> Shift.ONCE
                    Shift.ONCE -> if (now - lastShiftTap < 400) Shift.LOCK else Shift.OFF
                    Shift.LOCK -> Shift.OFF
                }
                lastShiftTap = now
                refreshAll()
            }
            Kind.BACK -> backspace()
            Kind.SPACE -> type(" ")
            Kind.ENTER -> if (directMode) enterDirect() else type("\n")
            Kind.PAGE -> {
                page = spec.page ?: Page.LETTERS
                buildKeys()
                refreshAll()
            }
        }
    }

    private fun type(s: String) {
        if (directMode) {
            ic?.commitText(style.apply(s), 1)
        } else {
            if (buffer.length < 2000) buffer.append(s)
            cursorOn = true
            renderBox()
        }
    }

    private fun backspace() {
        if (directMode) {
            val conn = ic ?: return
            if (!conn.getSelectedText(0).isNullOrEmpty()) {
                conn.commitText("", 1)
                return
            }
            val before = conn.getTextBeforeCursor(4, 0)?.toString().orEmpty()
            if (before.isEmpty()) {
                conn.sendKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_DEL))
                conn.sendKeyEvent(KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_DEL))
                return
            }
            // Styled letters can be 2 code units, and strike/underline add a combining mark.
            val last = before.codePointBefore(before.length)
            val count = if (Character.getType(last) == Character.NON_SPACING_MARK.toInt() && before.length > Character.charCount(last)) 2 else 1
            conn.deleteSurroundingTextInCodePoints(count, 0)
            return
        }
        if (buffer.isEmpty()) return
        val cp = buffer.codePointBefore(buffer.length)
        buffer.setLength(buffer.length - Character.charCount(cp))
        renderBox()
    }

    private fun enterDirect() {
        val conn = ic ?: return
        val ei = currentInputEditorInfo
        val action = (ei?.imeOptions ?: 0) and EditorInfo.IME_MASK_ACTION
        val noEnterAction = ((ei?.imeOptions ?: 0) and EditorInfo.IME_FLAG_NO_ENTER_ACTION) != 0
        if (!noEnterAction && action != EditorInfo.IME_ACTION_NONE && action != EditorInfo.IME_ACTION_UNSPECIFIED) {
            conn.performEditorAction(action)
        } else {
            conn.commitText("\n", 1)
        }
    }

    private fun selectStyle(s: TextStyle) {
        style = s
        prefs.edit().putString("style", s.id).apply()
        refreshAll()
    }

    private fun clearBox() {
        buffer.clear()
        refreshAll()
    }

    private fun toggleMode() {
        directMode = !directMode
        prefs.edit().putBoolean("direct", directMode).apply()
        refreshAll()
    }

    private fun pickKeyboard() {
        getSystemService(InputMethodManager::class.java).showInputMethodPicker()
    }

    /** Puts the styled text into the app's message field as real text. */
    private fun send() {
        val plain = buffer.toString().trimEnd()
        if (plain.isBlank()) {
            toast("Type a message in the box first")
            return
        }
        val conn = ic
        if (conn == null || !conn.commitText(style.apply(plain), 1)) {
            toast("Tap the app's message box first")
            return
        }
        buffer.clear()
        refreshAll()
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()

    // ---------------------------------------------------------------- Key view

    @SuppressLint("ViewConstructor")
    private inner class KeyView(ctx: Context, val spec: KeySpec) : View(ctx) {
        private val rect = RectF()
        private val bg = Paint(Paint.ANTI_ALIAS_FLAG)
        private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textAlign = Paint.Align.CENTER
        }
        private var down = false
        private val repeater = object : Runnable {
            override fun run() {
                if (!down) return
                onKey(spec)
                postDelayed(this, 55)
            }
        }

        init {
            contentDescription = spec.value
        }

        override fun onDraw(canvas: Canvas) {
            val inset = Ui.dp(context, 3f)
            rect.set(inset, inset, width - inset, height - inset)
            val special = spec.kind != Kind.CHAR && spec.kind != Kind.SPACE
            bg.color = when {
                down -> KEY_PRESSED
                spec.kind == Kind.SHIFT && shift != Shift.OFF -> SEND_BG
                special -> KEY_SPECIAL
                else -> KEY_BG
            }
            canvas.drawRoundRect(rect, Ui.dp(context, 8f), Ui.dp(context, 8f), bg)

            val base = baseLabel(spec)
            val f = font
            val glyph = if (myFont && spec.kind == Kind.CHAR) f?.glyph(base) else null
            if (f != null && glyph != null) {
                val h = rect.height() * 0.62f
                val r = RectF(rect.centerX() - h, rect.centerY() - h / 2f, rect.centerX() + h, rect.centerY() + h / 2f)
                GlyphRenderer.drawGlyphInRect(canvas, f, glyph, r, Color.WHITE, centerOnInk = true)
                return
            }
            val label = when (spec.kind) {
                Kind.CHAR -> style.apply(base)
                Kind.SPACE -> style.name.removePrefix("✍ ")
                else -> base
            }
            text.textSize = when {
                spec.kind == Kind.SPACE -> Ui.dp(context, 13f)
                base.length > 2 -> Ui.dp(context, 14f)
                else -> Ui.dp(context, 21f)
            }
            text.typeface = if (spec.kind == Kind.CHAR) Typeface.DEFAULT else Typeface.DEFAULT_BOLD
            text.color = if (spec.kind == Kind.SPACE) 0xFF9AA0A6.toInt() else Color.WHITE
            canvas.drawText(label, rect.centerX(), rect.centerY() - (text.ascent() + text.descent()) / 2f, text)
        }

        @SuppressLint("ClickableViewAccessibility")
        override fun onTouchEvent(e: MotionEvent): Boolean {
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    down = true
                    performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                    onKey(spec)
                    if (spec.kind == Kind.BACK) postDelayed(repeater, 420)
                    invalidate()
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    down = false
                    removeCallbacks(repeater)
                    invalidate()
                }
            }
            return true
        }
    }

    companion object {
        private const val KB_BG = 0xFF1C1B22.toInt()
        private const val KEY_BG = 0xFF3A3846.toInt()
        private const val KEY_SPECIAL = 0xFF2A2933.toInt()
        private const val KEY_PRESSED = 0xFF5E5A72.toInt()
        private const val SEND_BG = 0xFF7C5CFF.toInt()
    }
}
