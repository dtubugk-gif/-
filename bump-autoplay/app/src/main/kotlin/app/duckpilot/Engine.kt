package app.duckpilot

import android.content.Context
import android.media.Image
import android.os.Handler
import app.duckpilot.core.Frame
import app.duckpilot.core.Params
import app.duckpilot.core.Pilot
import app.duckpilot.core.Vision
import kotlin.math.abs

/** Connects captured frames to the pilot and the pilot to the taps. Frames arrive on one thread. */
object Engine {
    @Volatile var capturing = false
    @Volatile var playing = false
        private set
    @Volatile var status = "Start autoplay"
        private set

    private lateinit var app: Context
    /** Holds nothing but the next planned flap, so that it can be cleared. */
    private lateinit var timer: Handler
    private lateinit var events: Handler
    private var pilot: Pilot? = null
    private var recorder: Recorder? = null
    private var buf = ByteArray(0)
    private var screenW = 0
    private var screenH = 0
    private var round = 0

    @Volatile private var resetWanted = false

    /** @param timer runs on the thread that delivers the frames */
    fun begin(context: Context, timer: Handler, w: Int, h: Int, screenW: Int, screenH: Int) {
        app = context.applicationContext
        this.timer = timer; events = Handler(timer.looper)
        this.screenW = screenW; this.screenH = screenH
        val saved = app.getSharedPreferences("physics", Context.MODE_PRIVATE)
        val guess = Params.guess(w)
        val known = Params(
            saved.getFloat("gravity", guess.gravity),
            saved.getFloat("flap", guess.flap),
            saved.getFloat("latency", guess.latency),
        )
        pilot = Pilot(w, h, if (known.plausible(w)) known else guess)
        recorder = Recorder(app)
        round = 0
        capturing = true
        say("Start autoplay")
        TapService.instance?.showButton()
    }

    fun end() {
        setPlaying(false)
        capturing = false
        TapService.instance?.hideButton()
    }

    fun setPlaying(on: Boolean) {
        if (on == playing) return
        if (on) { resetWanted = true; round = 0; recorder?.newSession() }
        playing = on
        say(if (on) "Looking for the duck…" else "Start autoplay")
    }

    private fun say(s: String) {
        if (s == status) return
        status = s
        TapService.instance?.refresh()
    }

    private fun flap(taps: TapService, p: Pilot, at: Double) {
        if (!taps.tap(screenW * Vision.FLAP_X, screenH * Vision.FLAP_Y, events) { p.cancelled(at) }) p.cancelled(at)
    }

    fun onImage(image: Image) {
        val p = pilot ?: return
        val taps = TapService.instance
        if (!playing || taps == null) return
        if (!taps.bumpInFront) { say("Paused: open the duck game in Bump"); resetWanted = true; return }
        if (resetWanted) { resetWanted = false; p.reset() }

        val plane = image.planes[0]
        val size = plane.buffer.remaining()
        if (buf.size < size) buf = ByteArray(plane.rowStride * image.height)
        plane.buffer.get(buf, 0, size)
        val frame = Frame(image.width, image.height, buf, plane.rowStride)
        val shotNs = image.timestamp.let { if (abs(System.nanoTime() - it) < 500_000_000L) it else System.nanoTime() }

        timer.removeCallbacksAndMessages(null)
        val before = p.phase
        val score = p.course.passed
        val now = System.nanoTime() / 1e9
        val step = p.onFrame(frame, shotNs / 1e9, now)
        when (step.tap) {
            Pilot.Tap.FLAP -> flap(taps, p, now)
            Pilot.Tap.PLAY_AGAIN -> taps.tap(screenW * Vision.AGAIN_X, screenH * step.scene.againY!! / frame.h, events)
            Pilot.Tap.NONE -> {}
        }
        step.flapIn?.let { wait ->
            timer.postDelayed({
                val at = System.nanoTime() / 1e9
                if (playing) { p.flapped(at); flap(taps, p, at) }
            }, (wait * 1000).toLong())
        }
        recorder?.add(frame, shotNs / 1e9, step, p)

        if (step.phase == Pilot.Phase.PLAYING && before != Pilot.Phase.PLAYING) round++
        if (step.crashed) {
            recorder?.save(score)
            val q = p.physics.params
            app.getSharedPreferences("physics", Context.MODE_PRIVATE).edit()
                .putFloat("gravity", q.gravity).putFloat("flap", q.flap).putFloat("latency", q.latency).apply()
        }
        when (step.phase) {
            Pilot.Phase.PLAYING -> say("Playing · round $round")
            Pilot.Phase.NO_DUCK -> say("Looking for the duck…")
            Pilot.Phase.WAITING, Pilot.Phase.GAME_OVER -> say("Next round…")
        }
    }
}
