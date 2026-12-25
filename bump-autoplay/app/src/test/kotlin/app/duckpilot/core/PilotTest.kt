package app.duckpilot.core

import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Random

abstract class PilotRuns {
    /** Plays rounds back to back with one pilot, pressing "Play again" in between, as on the phone. */
    private fun play(seed: Long, fps: Double, change: FakeGame.Change): List<Int> {
        val rnd = Random(seed * 31)
        val scores = ArrayList<Int>()
        val p = Pilot(360, 780)
        var clock = 0.0
        while (scores.size < 5 && (scores.maxOrNull() ?: 0) < TARGET) {
            val game = FakeGame(seed * 100 + scores.size, change)
            // After "Play again" the real game starts with the duck already flapping.
            if (scores.isNotEmpty()) game.tap(0.0)
            while (!game.playAgain && game.score < TARGET && game.time < 400) {
                game.advance(game.time + 1 / fps * (if (rnd.nextInt(25) == 0) 2 else 1))
                val shot = clock + game.time
                val now = shot + 0.012 + rnd.nextDouble() * 0.012
                when (p.onFrame(game.render(), shot, now, true).tap) {
                    Pilot.Tap.FLAP -> game.tap(now - clock)
                    Pilot.Tap.PLAY_AGAIN -> game.pressButton()
                    Pilot.Tap.NONE -> {}
                }
            }
            clock += game.time
            scores.add(game.score)
        }
        val q = p.physics.params
        println("$change ${fps.toInt()}fps seed $seed scores $scores counted ${p.course.passed} speed %.0f g %.0f flap %.0f lag %.3f".format(p.course.speed, q.gravity, q.flap, q.latency))
        return scores
    }

    protected fun check(fps: Double, change: FakeGame.Change, vararg seeds: Long) {
        val all = seeds.toList().parallelStream().map { play(it, fps, change) }.toList()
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
