package app.duckpilot.core

/** Turns frames into taps. Knows nothing about Android, so the whole thing runs in unit tests. */
class Pilot(private val w: Int, private val h: Int, start: Params = Params.guess(w)) {
    enum class Phase { NO_DUCK, WAITING, PLAYING, STUCK }

    class Step(val tap: Boolean, val phase: Phase, val crashed: Boolean, val scene: Scene)

    private val vision = Vision(w, h)
    private val planner = Planner(w, h)
    val physics = Physics(w, start)
    val scroll = Scroll(w, 0.45f * w)

    var phase = Phase.NO_DUCK
        private set
    var safeFor = 0f; private set
    private var phaseSince = 0.0
    private var lastTap = -10.0
    private var lastDuck = -10.0
    private var startTries = 0

    /** Called after the user presses play, so an earlier give-up is forgotten. */
    fun reset() {
        startTries = 0
        physics.restart(); scroll.restart(); vision.reset()
        enter(Phase.NO_DUCK, 0.0)
    }

    /**
     * @param shot when the frame was on screen, in seconds
     * @param now the current time on the same clock
     * @param mayStart whether a new round may be started when the game is waiting for a tap
     */
    fun onFrame(f: Frame, shot: Double, now: Double, mayStart: Boolean): Step {
        val s = vision.analyze(f, scroll.advance(shot))
        if (s.duckVisible) lastDuck = shot
        var crashed = false
        var tap = false

        if (!s.duckVisible) {
            if (shot - lastDuck > 0.4 && phase != Phase.NO_DUCK) {
                crashed = phase == Phase.PLAYING
                enter(Phase.NO_DUCK, shot)
            }
            return Step(false, phase, crashed, s)
        }

        physics.observe(shot, s.duckY, floating = phase != Phase.PLAYING)
        scroll.observe(shot, s.blobs, s.duckX + 76 * w / 360f)

        when (phase) {
            Phase.NO_DUCK -> enter(Phase.WAITING, shot)
            Phase.WAITING -> {
                if (physics.lastFlapSeen > phaseSince) {
                    startTries = 0
                    enter(Phase.PLAYING, shot)
                } else if (startTries >= MAX_START_TRIES) {
                    enter(Phase.STUCK, shot)
                } else if (mayStart && shot - phaseSince > START_DELAY && now - lastTap > START_DELAY) {
                    startTries++
                    tap = true
                }
            }
            Phase.PLAYING -> {
                // Taps that no longer move the duck, or a duck that no longer falls, mean game over.
                if (physics.ignoredTaps >= 3 || shot - physics.lastFlapSeen > 1.6) {
                    crashed = true
                    physics.restart(); scroll.restart(); vision.reset()
                    enter(Phase.WAITING, shot)
                }
            }
            Phase.STUCK -> {}
        }

        if (phase == Phase.PLAYING) {
            val p = physics.params
            val age = (now - shot).toFloat().coerceIn(0f, 0.15f) + p.latency
            val pending = physics.pendingTaps.map { (it - shot).toFloat() + p.latency }
            val plan = planner.plan(s, physics.y, physics.v, p, scroll.speed, age, pending)
            safeFor = plan.safeFor
            tap = plan.flapNow && now - lastTap > 0.08
        }
        if (tap) { lastTap = now; physics.tapped(now) }
        return Step(tap, phase, crashed, s)
    }

    private fun enter(p: Phase, at: Double) { phase = p; phaseSince = at }

    private companion object {
        const val START_DELAY = 1.4
        const val MAX_START_TRIES = 6
    }
}
