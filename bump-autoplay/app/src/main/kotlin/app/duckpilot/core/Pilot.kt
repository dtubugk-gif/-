package app.duckpilot.core

import kotlin.math.abs

/** Turns frames into taps. Knows nothing about Android, so the whole thing runs in unit tests. */
class Pilot(private val w: Int, private val h: Int, start: Params = Params.guess(w)) {
    enum class Phase { NO_DUCK, WAITING, PLAYING, GAME_OVER, STUCK }
    enum class Tap { NONE, FLAP, PLAY_AGAIN }

    class Step(val tap: Tap, val phase: Phase, val crashed: Boolean, val scene: Scene)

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
    private var tries = 0
    private var oddFrames = 0
    private val recent = ArrayDeque<Pair<Double, Float>>()

    /** Called after the user presses play, so an earlier give-up is forgotten. */
    fun reset() {
        tries = 0
        forget()
        enter(Phase.NO_DUCK, 0.0)
    }

    private fun forget() { physics.restart(); course.restart(); recent.clear(); oddFrames = 0 }

    /**
     * @param shot when the frame was on screen, in seconds
     * @param now the current time on the same clock
     * @param mayStart whether a new round may be started when the game is waiting for a tap
     */
    fun onFrame(f: Frame, shot: Double, now: Double, mayStart: Boolean): Step {
        val s = vision.analyze(f, if (phase == Phase.PLAYING) physics.y else null)
        var crashed = false

        if (s.gameOver) {
            if (phase != Phase.GAME_OVER && phase != Phase.STUCK) {
                crashed = phase == Phase.PLAYING
                forget()
                enter(Phase.GAME_OVER, shot)
            }
            // The panel needs a moment to slide in before its button works.
            if (phase == Phase.GAME_OVER && mayStart && shot - phaseSince > 0.8 && now - lastTap > 1.5) {
                if (tries >= MAX_TRIES) enter(Phase.STUCK, shot)
                else { tries++; lastTap = now; return Step(Tap.PLAY_AGAIN, phase, crashed, s) }
            }
            return Step(Tap.NONE, phase, crashed, s)
        }
        if (phase == Phase.GAME_OVER) enter(Phase.WAITING, shot)

        if (!s.duckVisible) {
            if (shot - lastDuck > 0.5 && phase != Phase.NO_DUCK && phase != Phase.STUCK) {
                crashed = phase == Phase.PLAYING
                forget()
                enter(Phase.NO_DUCK, shot)
            }
            return Step(Tap.NONE, phase, crashed, s)
        }
        lastDuck = shot

        val playing = phase == Phase.PLAYING
        course.advance(shot, s.duckX)
        course.observe(shot, s.seen)
        // A single sighting far from where the duck can be is a mistake; several in a row are not.
        if (playing && abs(s.duckY - physics.y) > 70 * h / 780f && ++oddFrames < 4) return Step(Tap.NONE, phase, false, s)
        oddFrames = 0
        physics.observe(shot, s.duckY, floating = !playing)

        when (phase) {
            Phase.NO_DUCK -> { recent.clear(); enter(Phase.WAITING, shot) }
            Phase.WAITING -> {
                recent.addLast(shot to s.duckY)
                while (shot - recent.first().first > 0.08) recent.removeFirst()
                val moved = abs(recent.last().second - recent.first().second)
                // "Play again" drops straight into a round, so a moving duck counts as started too.
                val moving = recent.size >= 4 && moved > 0.02f * w && shot - phaseSince > 0.05
                if (physics.lastFlapSeen > phaseSince || moving) {
                    tries = 0; recent.clear()
                    if (physics.lastFlapSeen <= phaseSince) physics.restart()
                    course.restartCount()
                    enter(Phase.PLAYING, shot)
                } else if (tries >= MAX_TRIES) {
                    if (now - lastTap > START_DELAY) enter(Phase.STUCK, shot)
                } else if (mayStart && shot - phaseSince > START_DELAY && now - lastTap > START_DELAY) {
                    tries++; lastTap = now
                    physics.tapped(now)
                    return Step(Tap.FLAP, phase, false, s)
                }
            }
            else -> {}
        }
        if (phase != Phase.PLAYING) return Step(Tap.NONE, phase, false, s)

        // Taps that do nothing mean the duck has hit something; the panel comes up shortly.
        if (physics.ignoredTaps >= 4) return Step(Tap.NONE, phase, false, s)

        val p = physics.params
        val age = (now - shot).toFloat().coerceIn(0f, 0.15f) + p.latency
        val pending = physics.pendingTaps.map { (it - shot).toFloat() + p.latency }
        val plan = planner.plan(s, course, physics.y, physics.v, p, age, pending)
        safeFor = plan.safeFor
        if (!plan.flapNow || now - lastTap < 0.07) return Step(Tap.NONE, phase, false, s)
        lastTap = now
        physics.tapped(now)
        return Step(Tap.FLAP, phase, false, s)
    }

    private fun enter(p: Phase, at: Double) { phase = p; phaseSince = at }

    private companion object {
        const val START_DELAY = 1.4
        const val MAX_TRIES = 6
    }
}
