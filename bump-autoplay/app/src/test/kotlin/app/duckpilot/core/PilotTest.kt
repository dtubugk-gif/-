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

/** Seen on a real phone: a pickle whose round end seemed to sink while it passed, until the duck flew into it. */
class RoundEndTest {
    private val seen = "0.217 295 220 374;0.234 290 221 374;0.242 289 221 373;0.259 283 221 374;0.276 279 219 374;0.284 277 218 374;0." +
        "301 272 214 374;0.317 269 216 374;0.326 267 217 374;0.342 263 215 374;0.359 259 215 373;0.367 258 214 373;0.38" +
        "4 252 215 374;0.401 248 216 374;0.417 244 218 373;0.434 240 219 374;0.451 236 219 374;0.467 232 219 374;0.484 " +
        "228 218 373;0.501 225 218 373;0.509 223 218 374;0.526 219 218 373;0.543 215 218 373;0.559 211 219 373;0.576 20" +
        "8 218 374;0.593 204 219 373;0.609 200 218 374;0.626 196 218 374;0.643 192 217 374;0.651 190 216 374;0.668 186 " +
        "214 374;0.684 182 213 374;0.704 178 210 374;0.718 174 206 374;0.726 172 205 374;0.743 168 200 374;0.761 164 19" +
        "3 374;0.776 160 180 374;0.793 156 - 373;0.810 152 - 373;0.827 148 - 374;0.843 - - 374;0.851 - - 374;0.868 - - " +
        "373;0.885 - - 373;0.893 - - 373;0.910 - - 373;0.927 - - 373;0.935 - - 373;0.951 - - 373;0.960 - - 373;0.976 - " +
        "- 373;0.993 - - 373;1.002 - - 373;1.018 - - 374;1.027 - - 374;1.043 - - 380;1.051 - - 382;1.060 - - 382;1.068 " +
        "- - 388;1.077 - - 385;1.093 - - 386;1.101 - - 386;1.110 - - 386;1.118 - - 390;1.127 - - 392;1.135 - - 397;1.14" +
        "3 - - 403;1.152 - - 419"

    @Test fun staysWhereItWas() {
        val c = Course(360)
        for (row in seen.split(";")) {
            val (t, left, top, bottom) = row.split(" ").map { it.toFloatOrNull() }
            c.advance(t!!.toDouble(), 118f); c.observe(t.toDouble(), listOf(Seen(left, top, bottom)))
            if (t > 0.5f) assertEquals("$t", 374f, c.gates.single().bottom, 4f)
        }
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

/** A round that starts without the "Game over" panel having been seen must be played, and counted anew. */
class QuickRestartTest {
    @Test fun playsOn() {
        val p = Pilot(360, 780); val game = FakeGame(4)
        var before = 0; var restarted = false; var planned: Double? = null; var crashes = 0
        while (game.time < 60 && !(restarted && game.score >= 5)) {
            val next = game.time + 1 / 60.0
            planned?.let { if (it < next) { p.flapped(it); game.tap(it) } }
            game.advance(next)
            val step = p.onScene(game.glance(), next, next + 0.015)
            if (step.crashed) crashes++
            planned = step.flapIn?.let { next + 0.015 + it }
            // Lets the duck fall in the first round.
            if (!restarted && game.score >= 5) { planned = null; if (game.dead) { before = p.course.passed; game.advance(game.time + 0.01) } }
            else if (step.tap == Pilot.Tap.FLAP) game.tap(next + 0.015)
            if (game.panel) { game.again(); restarted = true }
        }
        println("counted $before, then ${p.course.passed}, crashes $crashes")
        assertTrue("${game.score}", restarted && game.score >= 5)
        assertTrue("${p.course.passed}", p.course.passed in 4..6)
    }
}

class ScenerySwitchTest : PilotRuns() {
    @Test fun copesWithSunset() = check(60.0, FakeGame.Change.SUNSET, 1, 2)
    @Test fun copesWithColours() = check(60.0, FakeGame.Change.COLOURS, 1, 2)
    @Test fun copesWithNight() = check(60.0, FakeGame.Change.NIGHT, 1, 2)
}

/** Stutters of a tenth of a second and lost taps. */
class RoughTest : PilotRuns() {
    @Test fun copesWithStutter() = check(60.0, FakeGame.Change.NONE, 1, 2, 3, 4, rough = true)
}
