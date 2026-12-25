package app.duckpilot

import android.app.Activity
import android.content.Intent
import android.media.projection.MediaProjectionConfig
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

class MainActivity : Activity() {
    private lateinit var state: TextView
    private lateinit var service: Button
    private lateinit var restricted: Button
    private lateinit var start: Button
    private lateinit var share: Button

    override fun onCreate(saved: Bundle?) {
        super.onCreate(saved)
        val d = resources.displayMetrics.density
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding((24 * d).toInt(), (24 * d).toInt(), (24 * d).toInt(), (24 * d).toInt())
        }
        state = TextView(this).apply { textSize = 17f; setPadding(0, 0, 0, (20 * d).toInt()) }
        box.addView(state)
        service = add(box, "1. Turn on tapping") {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        }
        restricted = add(box, "Setting is greyed out? Open app info") {
            Toast.makeText(this, "Press ⋮ at the top right, then \"Allow restricted settings\"", Toast.LENGTH_LONG).show()
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
        }
        start = add(box, "") { if (Engine.capturing) CaptureService.stop(this) else ask() }
        share = add(box, "Share the best round's crash") { shareCrash() }
        setContentView(ScrollView(this).apply { addView(box) })
    }

    /** The service connects and capture starts in their own time, so the page keeps checking. */
    private val poll = object : Runnable {
        override fun run() { show(); state.postDelayed(this, 700) }
    }

    override fun onResume() {
        super.onResume()
        poll.run()
    }

    override fun onPause() {
        state.removeCallbacks(poll)
        super.onPause()
    }

    private fun add(box: LinearLayout, text: String, action: () -> Unit): Button =
        Button(this).also { b ->
            b.text = text
            b.isAllCaps = false
            b.setOnClickListener { action() }
            box.addView(b)
        }

    private fun show() {
        val on = TapService.instance != null
        state.text = when {
            !on -> "Plays the duck game in Bump, round after round, until you stop it.\n\nFirst, turn on Duck Pilot under Accessibility → Installed apps."
            Engine.capturing -> "Ready. Open the duck game in Bump and press the green button at the bottom."
            else -> "Tapping is on. Press start, allow screen sharing (entire screen), then open the duck game in Bump."
        }
        service.isEnabled = !on
        restricted.isEnabled = !on
        start.isEnabled = on
        start.text = if (Engine.capturing) "Stop" else "2. Start"
        share.isEnabled = Recorder.lastCrash(this) != null
    }

    private fun ask() {
        val m = getSystemService(MediaProjectionManager::class.java)
        @Suppress("DEPRECATION")
        startActivityForResult(
            if (Build.VERSION.SDK_INT >= 34) m.createScreenCaptureIntent(MediaProjectionConfig.createConfigForDefaultDisplay())
            else m.createScreenCaptureIntent(), 1)
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(request: Int, result: Int, data: Intent?) {
        if (request != 1 || result != RESULT_OK || data == null) return
        CaptureService.start(this, data)
        val bump = packageManager.getLaunchIntentForPackage(TapService.BUMP)
        if (bump != null) startActivity(bump)
        else Toast.makeText(this, "Bump is not installed", Toast.LENGTH_LONG).show()
    }

    private fun shareCrash() {
        val uri = Recorder.lastCrash(this) ?: return
        startActivity(Intent.createChooser(
            Intent(Intent.ACTION_SEND).setType("application/zip").putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null))
    }
}
