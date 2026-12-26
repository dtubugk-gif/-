package app.duckpilot.core

import kotlin.math.abs
import kotlin.math.max

/** Turns frames into taps. Knows nothing about Android, so the whole thing runs in unit tests. */
class Pilot(private val w: Int, private val h: Int, start: Params = Params.guess(w)) {
    enum class Phase { NO_DUCK, WAITING, PLAYING, GAME_OVER }
    enum class Tap { NONE, FLAP, PLAY_AGAIN }

    /**
     * @property flapIn when to flap, in seconds, should no newer frame have arrived by then. Capture
     * stalls for several frames now and then, and the duck cannot wait for it.
     */
    class Step(val tap: Tap, val phase: Phase, val crashed: Boolean, val scene: Scene, val flapIn: Float? = null)

    private val vision = Vision(w, h)
    private val planner = Planner(w, h)
    val physics = Physics(w, start)
    val course = Course(w)

    var phase = Phase.NO_DUCK
        private set
    var safeFor = 0f; private set
    private var phaseSince = 0.0
    private var lastTap = -10.0
    private var lastDuck = -10.0
    /** When the duck was last seen anywhere but on the ground, where it only lies after a crash. */
    private var offGround = 0.0
    private var tries = 0
    private var oddFrames = 0
    private val recent = ArrayDeque<Pair<Double, Float>>()

    /** Called when the user presses play. */
    fun reset() {
        tries = 0
        vision.reset()
        forget()
        enter(Phase.NO_DUCK, 0.0)
    }

    private fun forget() { physics.restart(); course.restart(); recent.clear(); oddFrames = 0 }

    /**
     * @param shot when the frame was on screen, in seconds
     * @param now the current time on the same clock
     */
    fun onFrame(f: Frame, shot: Double, now: Double): Step =
        onScene(vision.analyze(f, if (phase == Phase.PLAYING) physics.y else null), shot, now)

    /** The same for a frame that has already been looked at. */
    fun onScene(s: Scene, shot: Double, now: Double): Step {
        fun idle(crashed: Boolean = false) = Step(Tap.NONE, phase, crashed, s)

        if (s.againY != null) {
            var crashed = false
            if (phase != Phase.GAME_OVER) {
                crashed = phase == Phase.PLAYING
                forget()
                enter(Phase.GAME_OVER, shot)
            }
            // The panel needs a moment to slide in before its button works.
            if (shot - phaseSince < 0.6 || now - lastTap < pause(1.2)) return idle(crashed)
            tries++; lastTap = now
            return Step(Tap.PLAY_AGAIN, phase, crashed, s)
        }
        if (phase == Phase.GAME_OVER) enter(Phase.WAITING, shot)

        if (s.duckVisible) lastDuck = shot
        val playing = phase == Phase.PLAYING
        if (!s.duckVisible && !(playing && shot - lastDuck < 0.35)) {
            // Long enough for the recording to show what came up instead.
            if (shot - lastDuck > 2.5 && phase != Phase.NO_DUCK) {
                forget()
                enter(Phase.NO_DUCK, shot)
                return idle(playing)
            }
            return idle()
        }

        course.advance(shot, s.duckX)
        course.observe(shot, s.seen)
        // One sighting far from where the duck can be is a mistake; several in a row are not.
        val odd = playing && s.duckVisible && abs(s.duckY - physics.y) > 70 * h / 780f && ++oddFrames < 4
        if (!odd && s.duckVisible) {
            oddFrames = 0
            physics.observe(shot, s.duckY, floating = !playing)
        } else physics.coast(shot)

        when (phase) {
            Phase.NO_DUCK -> { recent.clear(); enter(Phase.WAITING, shot) }
            Phase.WAITING -> {
                recent.addLast(shot to s.duckY)
                // Judged by speed, so that it works however few frames per second arrive.
                while (shot - recent.first().first > 0.4) recent.removeFirst()
                val from = recent.lastOrNull { shot - it.first > 0.045 }
                val moved = if (from == null) 0f else abs(s.duckY - from.second)
                // "Play again" drops straight into a round, so a moving duck counts as started too.
                val moving = from != null && recent.size >= 3 && moved > 0.02f * w && moved > 0.25f * w * (shot - from.first)
                if (physics.lastFlapSeen > phaseSince || moving) {
                    tries = 0; recent.clear()
                    if (physics.lastFlapSeen <= phaseSince) physics.restart()
                    course.restartCount()
                    offGround = shot
                    enter(Phase.PLAYING, shot)
                } else if (shot - phaseSince > 1.4 && now - lastTap > pause(1.4)) {
                    tries++; lastTap = now
                    physics.tapped(now)
                    return Step(Tap.FLAP, phase, false, s)
                }
            }
            else -> {}
        }
        if (phase != Phase.PLAYING) return idle()

        // Taps that do nothing mean the duck has hit something; the panel comes up shortly.
        // Should it not be recognised, or the user be quicker, a new round is noticed like the first one.
        if (!s.duckVisible || s.duckY < s.floorY - 12 * h / 780f) offGround = shot
        if (physics.ignoredTaps >= 8 || shot - offGround > 0.3) {
            forget()
            enter(Phase.WAITING, shot)
            return idle(crashed = true)
        }

        val p = physics.params
        val age = (now - shot).toFloat().coerceIn(0f, 0.15f) + p.latency
        val pending = physics.pendingTaps.map { (it - shot).toFloat() + p.latency }
        val plan = planner.plan(s, course, physics.y, physics.v, p, age, pending, physics.retryDelay)
        safeFor = plan.safeFor
        val wait = max(plan.flapIn ?: return idle(), (lastTap + 0.07 - now).toFloat())
        if (wait > 0.004f) return Step(Tap.NONE, phase, false, s, wait.takeIf { it < 0.2f })
        flapped(now)
        return Step(Tap.FLAP, phase, false, s)
    }

    /** Must be called when a flap is sent because of [Step.flapIn]. */
    fun flapped(at: Double) { lastTap = at; physics.tapped(at) }

    /** Must be called when a flap sent at [at] turns out not to have been carried out. */
    fun cancelled(at: Double) { physics.cancelled(at); if (lastTap == at) lastTap = at - 0.07 }

    /** Never gives up, but after a few taps without effect it slows down. */
    private fun pause(normal: Double) = if (tries < 6) normal else 5.0

    private fun enter(p: Phase, at: Double) { phase = p; phaseSince = at }
}
