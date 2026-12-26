package app.duckpilot.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Random

abstract class PilotRuns {
    /** Plays rounds back to back with one pilot, pressing "Play again" in between, as on the phone. */
    protected fun play(seed: Long, fps: Double, change: FakeGame.Change, rough: Boolean): List<Int> {
        val rnd = Random(seed * 31)
        // Now and then the phone swallows a tap or takes longer over it.
        fun send(game: FakeGame, at: Double) {
            if (!rough || rnd.nextInt(150) > 0) game.tap(at + if (rough) rnd.nextDouble() * 0.02 else 0.0)
        }
        val scores = ArrayList<Int>()
        val p = Pilot(360, 780)
        var clock = 0.0
        while (scores.size < 5 && (scores.maxOrNull() ?: 0) < TARGET) {
            val game = FakeGame(seed * 100 + scores.size, change)
            // After "Play again" the real game starts with the duck already flapping.
            if (scores.isNotEmpty()) game.tap(0.0)
            var planned: Double? = null
            while (!game.playAgain && game.score < TARGET && game.time < 400) {
                val skip = if (rough && rnd.nextInt(200) == 0) 4 + rnd.nextInt(3) else if (rnd.nextInt(25) == 0) 2 else 1
                val next = game.time + skip / fps
                // Nothing new to look at in time: the planned flap goes out by itself.
                planned?.let { if (it < next + 0.012) { p.flapped(clock + it); send(game, it) } }
                game.advance(next)
                val shot = clock + game.time
                val now = shot + 0.012 + rnd.nextDouble() * 0.012
                val step = p.onFrame(game.render(), shot, now)
                planned = step.flapIn?.let { now - clock + it }
                if (step.tap == Pilot.Tap.FLAP) send(game, now - clock)
                if (step.tap == Pilot.Tap.PLAY_AGAIN) game.pressButton()
            }
            clock += game.time
            scores.add(game.score)
        }
        val q = p.physics.params
        println("$change${if (rough) " rough" else ""} ${fps.toInt()}fps seed $seed scores $scores counted ${p.course.passed} speed %.0f g %.0f flap %.0f lag %.3f".format(p.course.speed, q.gravity, q.flap, q.latency))
        return scores
    }

    protected fun check(fps: Double, change: FakeGame.Change, vararg seeds: Long, rough: Boolean = false) {
        val all = seeds.toList().parallelStream().map { play(it, fps, change, rough) }.toList()
        assertTrue("some games never reached $TARGET", all.all { it.max() >= TARGET })
    }

    private companion object { const val TARGET = 100 }
}

class PilotTest : PilotRuns() {
    @Test fun reachesTarget() = check(60.0, FakeGame.Change.NONE, 1, 2, 3, 4)
    @Test fun copesWithFaster() = check(60.0, FakeGame.Change.FASTER, 1, 2)
    @Test fun copesWithMoving() = check(60.0, FakeGame.Change.MOVING, 1, 2)
    @Test fun copesWithNarrower() = check(60.0, FakeGame.Change.NARROWER, 1, 2)
}

class AllChangesTest : PilotRuns() {
    @Test fun copesWithAll() = check(60.0, FakeGame.Change.ALL, 1, 2)
}

class SlowCaptureTest : PilotRuns() {
    @Test fun reachesTargetWithSlowCapture() = check(35.0, FakeGame.Change.NONE, 5, 6)
}

/** Measured on a real phone: a late picture looked like a flap, and the second tap that followed ended the round. */
class LatePictureTest {
    private val seen = doubleArrayOf(
        0.7022, 252.7, 0.7194, 250.3, 0.7354, 248.5, 0.7606, 246.6, 0.7772, 246.7,
        0.8023, 247.8, 0.8292, 250.6, 0.8533, 254.1, 0.8860, 261.5, 0.9109, 269.1,
        0.9443, 280.8, 0.9701, 291.9, 0.9957, 304.0, 1.0204, 317.7, 1.0450, 332.8,
        1.0695, 349.9, 1.1206, 388.4, 1.1445, 410.1, 1.1694, 433.2, 1.2028, 457.6,
        1.2541, 484.7, 1.2946, 460.8)

    @Test fun waitsForTheTapInsteadOfRepeatingIt() {
        val p = Physics(360, Params(2359f, 580f, 0.044f))
        for (i in seen.indices step 2) {
            p.observe(seen[i], seen[i + 1].toFloat(), false)
            if (seen[i] == 1.1694) p.tapped(1.1694)
            if (seen[i] == 1.2541) { assertEquals(1, p.flapsSeen); assertTrue("${p.v}", p.v < -400) }
        }
        assertEquals(1, p.flapsSeen); assertEquals(0, p.ignoredTaps)
    }
}

/** "Play again" drops straight into a round, which has to be noticed at any frame rate. */
class RestartTest {
    private fun flapsAfterRestart(fps: Double): Double? {
        val p = Pilot(360, 780)
        val game = FakeGame(1)
        game.tap(0.0)
        while (game.time < 1.2 && !game.dead) {
            game.advance(game.time + 1 / fps)
            if (p.onScene(game.glance(), game.time, game.time + 0.015).let { it.tap == Pilot.Tap.FLAP || it.flapIn != null }) return game.time
        }
        return null
    }

    @Test fun noticesTheRoundInTime() {
        for (fps in listOf(120.0, 60.0, 35.0, 24.0, 15.0)) {
            val at = flapsAfterRestart(fps)
            println("$fps fps: first flap planned after $at s")
            assertTrue("$fps fps: $at", at != null && at < 0.5)
        }
    }
}

class ScenerySwitchTest : PilotRuns() {
    @Test fun copesWithSunset() = check(60.0, FakeGame.Change.SUNSET, 1, 2)
    @Test fun copesWithNight() = check(60.0, FakeGame.Change.NIGHT, 1, 2)
}

/** Stutters of a tenth of a second and lost taps. */
class RoughTest : PilotRuns() {
    @Test fun copesWithStutter() = check(60.0, FakeGame.Change.NONE, 1, 2, 3, 4, rough = true)
}
