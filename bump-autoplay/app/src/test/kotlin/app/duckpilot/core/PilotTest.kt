package app.duckpilot.core

import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Random

abstract class PilotRuns(private val layout: FakeGame.Layout, private val fps: Double) {
    private class Result(val score: Int, val text: String)

    /** Rounds are replayed with the same pilot, as on the phone, so later ones use what it learned. */
    private fun play(seed: Long): Result {
        val rnd = Random(seed * 31)
        var pilot: Pilot? = null
        val scores = ArrayList<Int>()
        var clock = 0.0
        var tail = ""
        for (round in 0 until 4) {
            val game = FakeGame(seed, layout)
            val offset = clock
            val p = pilot ?: Pilot(game.w, game.h).also { pilot = it }
            var over = 0.0
            while (game.score < TARGET && over < 3.0) {
                val dt = 1 / fps * (if (rnd.nextInt(25) == 0) 2 else 1)
                game.advance(game.time + dt)
                if (game.dead) over += dt
                // Frames reach the pilot late and unevenly.
                val shot = offset + game.time
                val now = shot + 0.018 + rnd.nextDouble() * 0.012
                if (game.dead && over > 1.0) break
                if (p.onFrame(game.render(), shot, now, !game.dead).tap) game.tap(now - offset)
            }
            clock += game.time + 3
            scores.add(game.score)
            val q = p.physics.params
            tail = "g %.0f/%.0f flap %.0f/%.0f lag %.3f/%.3f speed %.0f/%.0f".format(
                q.gravity, game.gravity, q.flap, game.flap, q.latency, game.tapLag, p.scroll.speed, game.speed)
            if (game.score >= TARGET) break
            p.physics.restart()
        }
        return Result(scores.max(), "$layout ${fps.toInt()}fps seed $seed scores $scores learned/true $tail")
    }

    @Test
    fun reachesTarget() {
        val all = (1L..SEEDS).map { play(it).also { r -> println(r.text) } }
        assertTrue("some games never reached $TARGET", all.all { it.score >= TARGET })
    }

    private companion object { const val TARGET = 100; const val SEEDS = 4L }
}

class PairsTest : PilotRuns(FakeGame.Layout.PAIRS, 60.0)
class SinglesTest : PilotRuns(FakeGame.Layout.SINGLES, 60.0)
class MixedTest : PilotRuns(FakeGame.Layout.MIXED, 60.0)
class SlowCaptureTest : PilotRuns(FakeGame.Layout.PAIRS, 30.0)
