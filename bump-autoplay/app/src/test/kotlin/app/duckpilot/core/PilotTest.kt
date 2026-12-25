package app.duckpilot.core

import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Random

class PilotTest {
    /** Plays rounds back to back with one pilot, pressing "Play again" in between, as on the phone. */
    private fun play(seed: Long, fps: Double): List<Int> {
        val rnd = Random(seed * 31)
        val scores = ArrayList<Int>()
        val p = Pilot(360, 780)
        var clock = 0.0
        while (scores.size < 5 && (scores.maxOrNull() ?: 0) < TARGET) {
            val game = FakeGame(seed * 100 + scores.size)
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
        println("${fps.toInt()}fps seed $seed scores $scores counted ${p.course.passed} speed %.0f g %.0f flap %.0f lag %.3f".format(p.course.speed, q.gravity, q.flap, q.latency))
        return scores
    }

    private fun check(fps: Double, vararg seeds: Long) {
        val all = seeds.toList().parallelStream().map { play(it, fps) }.toList()
        assertTrue("some games never reached $TARGET", all.all { it.max() >= TARGET })
    }

    @Test fun reachesTarget() = check(60.0, 1, 2, 3, 4)
    @Test fun reachesTargetWithSlowCapture() = check(35.0, 5, 6)

    private companion object { const val TARGET = 100 }
}
