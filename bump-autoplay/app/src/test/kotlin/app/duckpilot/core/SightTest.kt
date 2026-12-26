package app.duckpilot.core

import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

/** Compares the tracked gaps with the real ones through every kind of scenery, however the duck fares. */
class SightTest {
    private fun wrong(change: FakeGame.Change, seed: Long): Float {
        val game = FakeGame(seed, change).apply { immortal = true }
        val eye = Vision(360, 780); val course = Course(360)
        var up = -1.0; var looks = 0; var bad = 0
        val where = sortedMapOf<Int, Int>()
        while (game.score < 45 && game.time < 200) {
            game.advance(game.time + 1 / 30.0)
            // Hops through the real gaps, so that the duck and its sticker cover what they would in a game.
            val ahead = game.truth.firstOrNull { it[0] > 20 }
            val aim = if (ahead != null && ahead[0] < 330) (ahead[1] + ahead[2]) / 2 + 25 else 330f
            if ((!game.started || game.trueY > aim) && game.time - up > 0.15) { game.tap(game.time); up = game.time }
            val s = eye.analyze(game.render(), null)
            if (!s.duckVisible || abs(s.duckY - game.trueY) > 6) { bad++; where.merge(1000 + game.score, 1, Int::plus) }
            course.advance(game.time, 118f); course.observe(game.time, s.seen)
            // By the time a pair is this close it has to be known well.
            for (t in game.truth) if (t[0] in 40f..280f) {
                looks++
                val g = course.gates.minByOrNull { abs(it.left - t[0]) }
                if (g == null || abs(g.left - t[0]) > 14 || abs(g.top - t[1]) > 12 || abs(g.bottom - t[2]) > 12) {
                    bad++; where.merge(game.score, 1, Int::plus)
                }
            }
            if (course.gates.size > game.truth.size + 1) { bad++; where.merge(-game.score, 1, Int::plus) }
        }
        println("$change seed $seed: $bad of $looks looks wrong, by score $where")
        return bad / looks.toFloat()
    }

    private fun check(change: FakeGame.Change) =
        assertTrue(listOf(1L, 2L, 3L).all { wrong(change, it) < 0.01f })

    @Test fun plain() = check(FakeGame.Change.NONE)
    @Test fun sunset() = check(FakeGame.Change.SUNSET)
    @Test fun night() = check(FakeGame.Change.NIGHT)
    @Test fun colours() = check(FakeGame.Change.COLOURS)
    @Test fun moving() = check(FakeGame.Change.MOVING)
}
