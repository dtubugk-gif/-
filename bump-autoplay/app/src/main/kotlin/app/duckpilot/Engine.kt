package app.duckpilot

import android.content.Context
import android.media.Image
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
    private var pilot: Pilot? = null
    private var recorder: Recorder? = null
    private var buf = ByteArray(0)
    private var screenW = 0
    private var screenH = 0
    private var round = 0

    @Volatile private var resetWanted = false
    /** Null until BEST has been looked at since the last round ended. */
    @Volatile private var bestChecked = false
    @Volatile private var checking = false

    fun begin(context: Context, w: Int, h: Int, screenW: Int, screenH: Int) {
        app = context.applicationContext
        this.screenW = screenW; this.screenH = screenH
        val saved = app.getSharedPreferences("physics", Context.MODE_PRIVATE)
        val guess = Params.guess(w)
        pilot = Pilot(w, h, Params(
            saved.getFloat("gravity", guess.gravity),
            saved.getFloat("flap", guess.flap),
            saved.getFloat("latency", guess.latency),
        ))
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
        if (on) { resetWanted = true; bestChecked = false; round = 0 }
        playing = on
        say(if (on) "Looking for the duck…" else "Start autoplay")
    }

    private fun finish(message: String) {
        playing = false
        say(message)
    }

    private fun say(s: String) {
        if (s == status) return
        status = s
        TapService.instance?.refresh()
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

        val before = p.phase
        val step = p.onFrame(frame, shotNs / 1e9, System.nanoTime() / 1e9, bestChecked)
        if (step.tap) taps.tap(screenW * 0.5f, screenH * 0.68f)
        recorder?.add(frame, shotNs / 1e9, step, p)

        if (step.phase == Pilot.Phase.PLAYING && before != Pilot.Phase.PLAYING) round++
        if (step.crashed) {
            bestChecked = false
            recorder?.save()
            val q = p.physics.params
            app.getSharedPreferences("physics", Context.MODE_PRIVATE).edit()
                .putFloat("gravity", q.gravity).putFloat("flap", q.flap).putFloat("latency", q.latency).apply()
        }
        when (step.phase) {
            Pilot.Phase.PLAYING -> say("Playing · round $round")
            Pilot.Phase.NO_DUCK -> say("Looking for the duck…")
            Pilot.Phase.WAITING -> { say("Next round…"); checkBest(taps) }
            Pilot.Phase.STUCK -> finish("Can't start a round. Tap to retry")
        }
    }

    /** Between rounds: stop if BEST has three digits, otherwise allow the next round. */
    private fun checkBest(taps: TapService) {
        if (bestChecked || checking) return
        checking = true
        taps.readBest { digits ->
            checking = false
            if (digits != null && digits >= 3) finish("Done: BEST is 100 or more")
            else bestChecked = true
        }
    }
}
