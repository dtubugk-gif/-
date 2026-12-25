package app.duckpilot

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.view.Display
import android.view.Gravity
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.widget.TextView
import app.duckpilot.core.BestScore

/** Sends the taps, knows which app is in front, and shows the start/stop button. */
class TapService : AccessibilityService() {
    private val main = Handler(Looper.getMainLooper())
    private val watcher = HandlerThread("watcher").apply { start() }
    private val watch = Handler(watcher.looper)
    private var button: TextView? = null

    /** Whether Bump is the app in front. Nothing is ever tapped otherwise. */
    @Volatile var bumpInFront = false
        private set
    private var lastSeen = 0L

    override fun onServiceConnected() {
        instance = this
        watch.post(::checkFront)
        if (Engine.capturing) showButton()
    }

    override fun onDestroy() {
        if (instance === this) instance = null
        bumpInFront = false
        Engine.setPlaying(false)
        hideButton()
        watcher.quitSafely()
        super.onDestroy()
    }

    override fun onInterrupt() {}
    override fun onAccessibilityEvent(event: AccessibilityEvent?) {}

    private fun checkFront() {
        if (Engine.capturing) {
            // Only the package name is looked at.
            val name = runCatching { rootInActiveWindow?.packageName?.toString() }.getOrNull()
            val now = System.nanoTime()
            if (name != null) { lastSeen = now; bumpInFront = name == BUMP }
            else if (now - lastSeen > 2_000_000_000L) bumpInFront = false
        } else bumpInFront = false
        watch.postDelayed(::checkFront, 250)
    }

    fun tap(x: Float, y: Float): Boolean {
        if (!bumpInFront) return false
        val path = Path().apply { moveTo(x, y) }
        return dispatchGesture(
            GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(path, 0, 12)).build(),
            null, null,
        )
    }

    /** Takes one full-resolution screenshot and counts the digits after "BEST". */
    fun readBest(done: (Int?) -> Unit) {
        takeScreenshot(Display.DEFAULT_DISPLAY, mainExecutor, object : TakeScreenshotCallback {
            override fun onSuccess(shot: ScreenshotResult) {
                val digits = runCatching {
                    val hw = Bitmap.wrapHardwareBuffer(shot.hardwareBuffer, shot.colorSpace)!!
                    val bmp = hw.copy(Bitmap.Config.ARGB_8888, false)
                    val x0 = (bmp.width * BestScore.X0).toInt(); val x1 = (bmp.width * BestScore.X1).toInt()
                    val y0 = (bmp.height * BestScore.Y0).toInt(); val y1 = (bmp.height * BestScore.Y1).toInt()
                    val w = x1 - x0; val h = y1 - y0
                    val px = IntArray(w * h)
                    bmp.getPixels(px, 0, w, x0, y0, w, h)
                    BestScore.digits(px, w, h)
                }.getOrNull()
                shot.hardwareBuffer.close()
                done(digits)
            }

            override fun onFailure(errorCode: Int) = done(null)
        })
    }

    fun showButton() = main.post {
        if (button != null) return@post
        val d = resources.displayMetrics.density
        val b = TextView(this).apply {
            setTextColor(Color.WHITE)
            textSize = 15f
            gravity = Gravity.CENTER
            setPadding((18 * d).toInt(), (10 * d).toInt(), (18 * d).toInt(), (10 * d).toInt())
            setOnClickListener { Engine.setPlaying(!Engine.playing) }
        }
        // Sits on the dark soil under the grass, clear of everything the pilot looks at.
        val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            y = (resources.displayMetrics.heightPixels * 0.05f).toInt()
        }
        getSystemService(WindowManager::class.java).addView(b, lp)
        button = b
        refresh()
    }

    fun hideButton() = main.post {
        button?.let { getSystemService(WindowManager::class.java).removeView(it) }
        button = null
    }

    fun refresh() = main.post {
        val b = button ?: return@post
        b.text = if (Engine.playing) "■  ${Engine.status}" else "▶  ${Engine.status}"
        b.background = GradientDrawable().apply {
            cornerRadius = 100f
            setColor(if (Engine.playing) 0xE6C62828.toInt() else 0xE6207A3C.toInt())
        }
    }

    companion object {
        const val BUMP = "co.amo.android.location"

        @Volatile var instance: TapService? = null
            private set
    }
}
