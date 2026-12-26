package app.duckpilot.core

import java.util.Random
import kotlin.math.abs

/**
 * Measures how many gaps the pilot passes per crash, over many games without drawing them:
 * `change condition seeds gapsPerSeed`. Conditions: smooth, stutter, lost, late, rough (all three),
 * janky (as recorded on a real phone: bursts in which the game and the pictures of it both lag, and
 * baguettes misread on the way in), misread (only the latter).
 * `-Dloss=40` loses one tap in 40, `-Dscores=1` prints how far every round got, `-Dwhy=1` the last frames before each crash.
 */
object Marathon {
    private val best = if (System.getProperty("scores") != null) ArrayList<List<Int>>() else null

    private fun run(seed: Long, change: FakeGame.Change, how: String, gaps: Int): Pair<Int, Int> {
        val rnd = Random(seed * 77)
        val stutter = how == "stutter" || how == "rough"; val lost = how == "lost" || how == "rough"; val late = how == "late" || how == "rough"
        val p = Pilot(360, 780)
        var clock = 0.0; var passed = 0; var crashes = 0; val scores = ArrayList<Int>()
        while (passed < gaps) {
            val game = FakeGame(seed * 1000 + crashes, change).also { it.misread = how == "janky" || how == "misread" }
            val note = if (System.getProperty("why") != null) ArrayDeque<String>() else null
            fun send(at: Double) { val gone = lost && rnd.nextInt(Integer.getInteger("loss", 150)) == 0; note?.addLast(if (gone) "LOST" else "tap"); if (!gone) game.tap(at + if (late) rnd.nextDouble() * 0.02 else 0.0) }
            p.reset()
            var planned: Double? = null
            val janky = how == "janky"; var burst = 0
            while (!game.dead && passed + game.score < gaps) {
                if (janky && burst == 0 && rnd.nextInt(400) == 0) burst = 3 + rnd.nextInt(6)
                val skip = if (burst > 0) { burst--; 1 + rnd.nextInt(3) + if (rnd.nextInt(5) == 0) 3 else 0 } else if (stutter && rnd.nextInt(200) == 0) 4 + rnd.nextInt(3) else if (rnd.nextInt(25) == 0) 2 else 1
                val next = game.time + skip / 60.0
                planned?.let { if (it < next + 0.012) { p.flapped(clock + it); send(it) } }
                if (burst > 0) {
                    // Somewhere on the way the game stops for part of the time.
                    val still = (next - game.time) * rnd.nextDouble() * 0.7
                    game.advance(next - still); game.stall(still)
                } else game.advance(if (janky) next - abs(rnd.nextGaussian()) * 0.002 else next)
                val now = clock + next + 0.012 + rnd.nextDouble() * 0.012
                if (skip > 3) note?.addLast("STALL$skip")
                val step = p.onScene(game.glance(), clock + next, now)
                planned = step.flapIn?.let { now - clock + it }
                if (step.tap == Pilot.Tap.FLAP) send(now - clock)
                note?.addLast("%.0f/%.0f%s%s".format(game.trueY - p.physics.y + 2, game.trueY, if (p.safeFor < 1.4f) "!%.2f".format(p.safeFor) else "", if (p.physics.ignoredTaps > 0) "i" else ""))
                while ((note?.size ?: 0) > 45) note!!.removeFirst()
            }
            scores.add(game.score); passed += game.score; clock += game.time + 1
            if (game.dead) { crashes++; note?.let { n -> println("at ${game.score}: " + n.joinToString(" ") + " | " + game.truth.joinToString { "%.0f %.0f-%.0f".format(it[0], it[1], it[2]) } + " | " + p.course.gates.joinToString { "%.0f %.0f-%.0f d%.0f".format(it.left, it.top, it.bottom, it.drift) }) } }
        }
        if (best != null) synchronized(best) { best.add(scores) }
        return passed to crashes
    }

    @JvmStatic fun main(a: Array<String>) {
        val t0 = System.nanoTime()
        val all = (1L..a[2].toLong()).toList().parallelStream().map { run(it, FakeGame.Change.valueOf(a[0]), a[1], a[3].toInt()) }.toList()
        best?.let { println("rounds: " + it.flatten().sorted()) }
        val gaps = all.sumOf { it.first }; val crashes = all.sumOf { it.second }
        println("%-9s %-8s %5d gaps %4d crashes = %.0f gaps per crash  (%.0fs)".format(a[0], a[1], gaps, crashes, gaps / maxOf(crashes, 1).toDouble(), (System.nanoTime() - t0) / 1e9))
    }
}
