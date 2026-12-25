package app.duckpilot.core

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
