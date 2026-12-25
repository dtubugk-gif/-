package app.duckpilot.core

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** One captured screen, RGBA, scaled so that [w] is [Vision.WIDTH]. */
class Frame(val w: Int, val h: Int, val rgba: ByteArray, val stride: Int = w * 4)

/**
 * A pair of baguettes as seen in one frame. [top] is where the upper one ends and [bottom] where the
 * lower one begins. [left] is null once the front edge has reached
 * the duck, and [top] when something may be covering it.
 */
class Seen(val left: Float?, val top: Float?, val bottom: Float?)

/** What one frame shows. All coordinates are in frame pixels. */
class Scene(
    val duckVisible: Boolean,
    val duckX: Float,
    val duckY: Float,
    val floorY: Float,
    val ceilY: Float,
    val seen: List<Seen>,
    /** The "Game over" panel with its "Play again" button is up. */
    val gameOver: Boolean,
    /** Digits in the panel's "Best" number, when it can be read. */
    val bestDigits: Int?,
)

/**
 * Finds the duck, the baguettes and the "Game over" panel.
 *
 * The obstacles always hang from the top or stand on the ground, which the clouds never do. Clouds
 * are also grey, so where one is drawn right next to the end of a baguette the two can be told apart.
 */
class Vision(private val w: Int, private val h: Int) {
    private val u = w / WIDTH.toFloat()
    private val v = h / 780f
    private val floor = 603 * v
    private val ceil = 56 * v
    private lateinit var f: Frame

    private fun r(x: Int, y: Int) = f.rgba[y * f.stride + x * 4].toInt() and 255
    private fun g(x: Int, y: Int) = f.rgba[y * f.stride + x * 4 + 1].toInt() and 255
    private fun b(x: Int, y: Int) = f.rgba[y * f.stride + x * 4 + 2].toInt() and 255

    /** @param near where the duck should be, if that is known; wins over look-alikes further away. */
    fun analyze(frame: Frame, near: Float?): Scene {
        f = frame
        val over = panel()
        val duck = if (over) null else duck(near)
        return Scene(
            duck != null, 118 * u, duck ?: (330 * v), floor, ceil,
            if (over) emptyList() else gates(), over, if (over) bestDigits() else null,
        )
    }

    /** Height of the duck's centre. It never moves sideways, so only its own column is searched. */
    private fun duck(near: Float?): Float? {
        val x0 = (101 * u).toInt(); val x1 = (136 * u).toInt()
        val need = 110 * u * v
        var best: Float? = null; var bestScore = 0f
        var n = 0; var sum = 0L; var gap = 0
        val end = (floor + 6 * v).toInt()
        for (y in ceil.toInt()..end + 8) {
            var c = 0
            if (y <= end) for (x in x0 until x1) if (isDuck(r(x, y), g(x, y), b(x, y))) c++
            if (c >= 4) { n += c; sum += c.toLong() * y; gap = 0 }
            else if (++gap > 6 && n > 0) {
                if (n >= need) {
                    // The red hat is not counted, so the yellow part sits a little below the centre.
                    val at = sum.toFloat() / n - 4 * v
                    val score = if (near != null && abs(at - near) < 60 * v) n + 1e6f else n.toFloat()
                    if (score > bestScore) { bestScore = score; best = at }
                }
                n = 0; sum = 0
            }
        }
        return best
    }

    /** Pure yellow to orange. Baguette crust is similar but always has more blue in it. */
    private fun isDuck(r: Int, g: Int, b: Int) = r > 165 && b * 100 < r * 13 && g * 100 > r * 48 && g * 100 < r * 85

    private fun isSky(x: Int, y: Int) = b(x, y) - r(x, y) >= 45
    private fun isGrey(x: Int, y: Int) = abs(b(x, y) - r(x, y)) < 22

    private fun gates(): List<Seen> {
        val a = (ZONE * u).toInt(); val z = (333 * u).toInt()
        val clean = (CLEAN * u).toInt()
        val out = ArrayList<Seen>()
        var start = -1; var miss = 0
        val tops = ArrayList<Float>(); val bottoms = ArrayList<Float>()
        for (x in a..z + 3) {
            val up = if (x <= z) run(x, (ceil + 8 * v).toInt(), 1) else 0
            val low = if (x <= z) run(x, (floor - 14 * v).toInt(), -1) else 0
            if (up > 0 || low > 0) {
                if (start < 0) start = x
                miss = 0
                if (x >= clean) tops.add(if (up > 0) up.toFloat() else ceil)
                bottoms.add(if (low > 0) low.toFloat() else floor)
            } else if (start >= 0 && ++miss > 2) {
                if (x - miss - start >= 5) out.add(Seen(
                    if (start > a + 1) start.toFloat() else null,
                    // The ends are rounded; the longest columns are the ones that matter.
                    tops.sorted().getOrNull(tops.size * 3 / 4), bottoms.sorted().getOrNull(bottoms.size / 4),
                ))
                start = -1; tops.clear(); bottoms.clear()
            }
        }
        return out
    }

    /** Follows a baguette along column [x] from the screen edge at [from]. @return its far end, or 0. */
    private fun run(x: Int, from: Int, dir: Int): Int {
        if (isSky(x, from) || isSky(x, from + dir * 4) || isSky(x, from + dir * 8)) return 0
        // Should there be grey obstacles too, grey cannot be used to tell clouds apart from them.
        val grey = isGrey(x, from) && isGrey(x, from + dir * 5) && isGrey(x, from + dir * 10)
        var y = from; var last = from; var gap = 0
        val lo = ceil.toInt(); val hi = floor.toInt()
        while (y in lo..hi && gap <= 7 * v) {
            if (isSky(x, y) || !grey && isGrey(x, y)) gap++ else { gap = 0; last = y }
            y += dir
        }
        return if (abs(last - from) >= 12 * v) last else 0
    }

    private fun isWhite(x: Int, y: Int) = r(x, y) > 222 && g(x, y) > 222 && b(x, y) > 222

    /** Looks for the wide white "Play again" button with the leaderboard button left of it. */
    private fun panel(): Boolean {
        fun white(x0: Int, x1: Int, y0: Int, y1: Int): Boolean {
            var n = 0; var c = 0
            for (y in (y0 * v).toInt()..(y1 * v).toInt() step 3) for (x in (x0 * u).toInt()..(x1 * u).toInt() step 3) {
                n++; if (isWhite(x, y)) c++
            }
            return c * 100 > n * 85
        }
        return white(130, 160, 565, 608) && white(270, 300, 565, 608) && white(56, 66, 565, 608)
    }

    /** Counts the separate orange digits after "Best". */
    private fun bestDigits(): Int? {
        val x0 = (170 * u).toInt(); val x1 = (264 * u).toInt()
        val y0 = (484 * v).toInt(); val y1 = (516 * v).toInt()
        val gw = x1 - x0; val gh = y1 - y0
        val ink = BooleanArray(gw * gh) {
            val x = x0 + it % gw; val y = y0 + it / gw
            r(x, y) > 215 && g(x, y) in 120..215 && b(x, y) < 110
        }
        var digits = 0
        val stack = ArrayDeque<Int>()
        for (s in ink.indices) {
            if (!ink[s]) continue
            var n = 0; var top = gh; var bottom = 0
            stack.addLast(s); ink[s] = false
            while (stack.isNotEmpty()) {
                val p = stack.removeLast(); n++
                val x = p % gw; val y = p / gw
                top = min(top, y); bottom = max(bottom, y)
                for (j in -1..1) for (i in -1..1) {
                    val q = (y + j) * gw + x + i
                    if (x + i in 0 until gw && y + j in 0 until gh && ink[q]) { ink[q] = false; stack.addLast(q) }
                }
            }
            if (n >= 18 && bottom - top >= 10 * v) digits++
        }
        return if (digits in 1..5) digits else null
    }

    companion object {
        const val WIDTH = 360
        /** Baguettes are looked for from just in front of the duck to the edge of the screen. */
        private const val ZONE = 143
        /** Left of this the score and the speed sticker can cover the end of an upper baguette. */
        private const val CLEAN = 234
        /** Centre of the "Play again" button, as fractions of the screen. */
        const val AGAIN_X = 0.6f
        const val AGAIN_Y = 0.754f
        /** Where flaps are sent: plain sky while playing, and an empty strip of the panel afterwards. */
        const val FLAP_X = 0.5f
        const val FLAP_Y = 0.695f
    }
}
