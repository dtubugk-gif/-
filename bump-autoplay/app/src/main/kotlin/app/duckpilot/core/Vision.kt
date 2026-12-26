package app.duckpilot.core

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** One captured screen, RGBA, scaled so that [w] is [Vision.WIDTH]. */
class Frame(val w: Int, val h: Int, val rgba: ByteArray, val stride: Int = w * 4)

/**
 * A pair of baguettes as seen in one frame. [top] is where the upper one ends and [bottom] where the
 * lower one begins. [left] is null once the front edge has reached the duck, and [top] when something
 * may be covering it. [right] is the back edge, null while that is not in the picture yet.
 */
class Seen(val left: Float?, val top: Float?, val bottom: Float?, val right: Float? = null)

/** What one frame shows. All coordinates are in frame pixels. */
class Scene(
    val duckVisible: Boolean,
    val duckX: Float,
    val duckY: Float,
    val floorY: Float,
    val ceilY: Float,
    val seen: List<Seen>,
    /** Height of the "Play again" button's centre while the "Game over" panel is up. */
    val againY: Float?,
)

/**
 * Finds the duck, the baguettes and the "Game over" panel.
 *
 * The obstacles always hang from the top or stand on the ground, which the clouds never do. What the
 * scenery looks like is learned while playing, so a sky that changes colour does not matter.
 */
class Vision(private val w: Int, private val h: Int) {
    private val u = w / WIDTH.toFloat()
    private val v = h / 780f
    private val floor = 603 * v
    private val ceil = 56 * v
    private lateinit var f: Frame

    /** The scenery behind the baguettes: red, green, blue per pixel; negative where not seen yet. */
    private val back = FloatArray(w * h * 3) { -1f }

    private var turn = 0
    private var duckAt: Float? = null
    /** Which columns had a baguette in them in the last frame. */
    private val wasCovered = BooleanArray(w)
    /** For how many frames on end each column has had something in it. */
    private val streak = IntArray(w)
    /** How bright every row is compared with the learned scenery: bands of light roll over the picture. */
    private val gain = FloatArray(h) { 1f }

    fun reset() { back.fill(-1f); wasCovered.fill(false); streak.fill(0) }

    private fun r(x: Int, y: Int) = f.rgba[y * f.stride + x * 4].toInt() and 255
    private fun g(x: Int, y: Int) = f.rgba[y * f.stride + x * 4 + 1].toInt() and 255
    private fun b(x: Int, y: Int) = f.rgba[y * f.stride + x * 4 + 2].toInt() and 255

    /** @param near where the duck should be, if that is known; wins over look-alikes further away. */
    fun analyze(frame: Frame, near: Float?): Scene {
        f = frame
        val again = playAgain()
        val duck = if (again != null) null else duck(near, 165) ?: near?.let { duck(it, 70) }
        return Scene(
            duck != null, 118 * u, duck ?: (330 * v), floor, ceil,
            if (again != null) emptyList() else { duckAt = duck; gates() }, again,
        )
    }

    /** Height of the duck's centre. It never moves sideways, so only its own column is searched. */
    private fun duck(near: Float?, bright: Int): Float? {
        val x0 = (101 * u).toInt(); val x1 = (136 * u).toInt()
        val need = 110 * u * v
        var best: Float? = null; var bestScore = 0f
        var n = 0; var sum = 0L; var gap = 0
        val end = (floor + 6 * v).toInt()
        for (y in ceil.toInt()..end + 8) {
            var c = 0
            if (y <= end) for (x in x0 until x1) if (isDuck(r(x, y), g(x, y), b(x, y), bright)) c++
            if (c >= 4) { n += c; sum += c.toLong() * y; gap = 0 }
            else if (++gap > 6 && n > 0) {
                if (n >= need) {
                    // The red hat is not counted, so the yellow part sits a little below the centre.
                    val at = sum.toFloat() / n - 4 * v
                    val score = if (near != null && abs(at - near) < 60 * v) n + 1e6f else n.toFloat()
                    if (score > bestScore && (bright > 100 || score > 1e6f)) { bestScore = score; best = at }
                }
                n = 0; sum = 0
            }
        }
        return best
    }

    /** Pure yellow to orange. Baguette crust is similar but always has more blue in it. */
    private fun isDuck(r: Int, g: Int, b: Int, bright: Int) = r > bright && b * 100 < r * 13 && g * 100 > r * 48 && g * 100 < r * 85

    /** Whether the scenery shows here. Obstacles may be blue too, so once it is known only a match counts. */
    private fun isSky(x: Int, y: Int): Boolean {
        val o = (y * w + x) * 3
        if (back[o] < 0) return b(x, y) - r(x, y) >= 45
        val k = gain[y]
        return abs(r(x, y) - back[o] * k) + abs(g(x, y) - back[o + 1] * k) + abs(b(x, y) - back[o + 2] * k) < 60 * k.coerceIn(0.5f, 1f)
    }

    /** Where the score is drawn over everything else. */
    private fun isScore(x: Int, y: Int) = x < 236 * u && y >= 132 * v && y <= 198 * v

    /** Works out [gain] from the columns that were free a moment ago. */
    private fun measureLight(a: Int, z: Int) {
        var cols = (a..z step 4).filter { !wasCovered[it] }
        if (cols.size < 12) cols = (a..z step 4).toList()
        val from = ceil.toInt(); val to = floor.toInt()
        val raw = FloatArray(h); val some = FloatArray(cols.size)
        var last = 1f
        for (y in from..to) {
            var n = 0
            for (x in cols) {
                val o = (y * w + x) * 3
                if (back[o] < 0 || isScore(x, y)) continue
                some[n++] = (r(x, y) + g(x, y) + b(x, y)) / max(1f, back[o] + back[o + 1] + back[o + 2])
            }
            if (n >= 8) { java.util.Arrays.sort(some, 0, n); last = some[n / 2] }
            raw[y] = last
        }
        // Bands are wide, single rows are noisy.
        val reach = (8 * v).toInt()
        var sum = 0f; var n = 0
        for (y in from..min(to, from + reach)) { sum += raw[y]; n++ }
        for (y in from..to) {
            gain[y] = (sum / n).coerceIn(0.3f, 2f)
            if (y + reach + 1 <= to) { sum += raw[y + reach + 1]; n++ }
            if (y - reach >= from) { sum -= raw[y - reach]; n-- }
        }
    }

    /** Takes column [x] as it is now into the learned scenery, all of it or just a little. */
    private fun learn(x: Int, share: Float, all: Boolean = false) {
        // The speed sticker rides along just above the duck and is not scenery either.
        val sticker = x < STICKER * u
        val d = duckAt
        if (sticker && d == null) return
        for (y in ceil.toInt()..floor.toInt()) {
            if (sticker && y > d!! - 100 * v && y < d + 25 * v) continue
            // The score is drawn over the sky; without this it would be learned as part of it.
            if (isScore(x, y)) continue
            val o = (y * w + x) * 3
            // What does not fit is probably just passing by, like sparks and feathers.
            val k = if (back[o] < 0) 1f else if (all || isSky(x, y)) share else share * 0.2f
            val l = 1 / gain[y]
            back[o] += (r(x, y) * l - back[o]) * k
            back[o + 1] += (g(x, y) * l - back[o + 1]) * k
            back[o + 2] += (b(x, y) * l - back[o + 2]) * k
        }
    }

    /**
     * The scenery changed all at once. Baguettes barely move between two frames, so they are where they
     * were; the scenery is read next to them and assumed to carry on behind them.
     */
    private fun relearn(a: Int, z: Int) {
        val from = (ceil + 8 * v).toInt(); val to = (floor - 14 * v).toInt()
        fun crust(x: Int, y: Int) = r(x, y) - b(x, y) > 60 && r(x, y) > g(x, y) && g(x, y) > b(x, y)
        fun crusty(x: Int) = (0..12 step 3).count { crust(x, from + it) } >= 4 || (0..12 step 3).count { crust(x, to - it) } >= 4
        val crusts = (a..z).count { crusty(it) }
        // In an orange sky everything looks like crust, which then says nothing.
        val telling = crusts < (z - a) * 0.6f
        val reach = (8 * u).toInt()
        val bread = BooleanArray(w) { x ->
            x in a..z && ((x - 2..x + reach).any { it in a..z && wasCovered[it] } || telling && crusty(x))
        }
        val open = (a..z).filter { !bread[it] }
        if (open.isEmpty()) return
        back.fill(-1f); gain.fill(1f)
        for (x in open) learn(x, 1f)
        // Whatever is still unknown, behind baguettes, the score or the sticker, comes from the same height
        // at the nearest place where it is known.
        for (y in ceil.toInt()..floor.toInt()) {
            val known = open.filter { back[(y * w + it) * 3] >= 0 }
            if (known.isEmpty()) continue
            for (x in a..z) if (back[(y * w + x) * 3] < 0) {
                val o = known.minByOrNull { abs(it - x) }!!
                for (c in 0..2) back[(y * w + x) * 3 + c] = back[(y * w + o) * 3 + c]
            }
        }
    }

    private fun isGrey(x: Int, y: Int) = abs(b(x, y) - r(x, y)) < 22

    private fun gates(): List<Seen> {
        val a = (ZONE * u).toInt(); val z = (333 * u).toInt()
        val clean = (CLEAN * u).toInt()
        val out = ArrayList<Seen>()
        // A notification can cover the first of these and the speed sticker either of them, but not both.
        val rim = (ceil + 8 * v).toInt(); val high = (104 * v).toInt(); val low = (floor - 14 * v).toInt()
        measureLight(a, z)
        val up = BooleanArray(z + 4); val down = BooleanArray(z + 4)
        fun look() = (a..z).count { x -> up[x] = starts(x, high, 1) && starts(x, rim, 1); down[x] = starts(x, low, -1); up[x] || down[x] }
        // Baguettes never fill the view, so if everything seems covered the scenery itself changed.
        if (look() > (z - a) * 0.6f) { relearn(a, z); look() }
        for (x in a..z) {
            wasCovered[x] = up[x] || down[x]
            // Obstacles move on; what stays is scenery that was learned wrongly.
            streak[x] = if (wasCovered[x]) streak[x] + 1 else 0
            if (streak[x] > STUCK) { learn(x, 1f, all = true); streak[x] = 0 }
        }
        // A few columns per frame are plenty, and keep this quick.
        turn = (turn + 1) % 6
        val near = (4 * u).toInt()
        for (x in a..z) if (x % 6 == turn && (max(a, x - near)..min(z, x + near)).none { wasCovered[it] }) learn(x, 0.5f)
        // Every pair is equally wide, so whatever is seen within that belongs to it, even with holes.
        val wide = (86 * u).toInt()
        var x = a
        while (x <= z) {
            if (!up[x] && !down[x]) { x++; continue }
            val end = (min(z, x + wide) downTo x).first { up[it] || down[it] }
            if (end - x >= 5) {
                val from = max(x, clean)
                // Grass grows around the lower one, so the upper one tells better where the pair begins.
                val edge = (x..min(end, x + (10 * u).toInt())).firstOrNull { up[it] } ?: x
                // The first sliver at the rim of the picture is too dark and bent to be measured.
                val sliver = end - x < 10 * u && end > z - 4 * u
                out.add(Seen(
                    if (x > a + 1) edge.toFloat() else null,
                    if (sliver || end < clean || (from..end).none { up[it] }) null else follow(from, end, high, 1),
                    if (sliver) null else if ((x..end).none { down[it] }) floor else follow(x, end, low, -1),
                    (end downTo max(x, end - (30 * u).toInt())).firstOrNull { up[it] }?.takeIf { it < z - 3 }?.plus(1f),
                ))
            }
            x = end + 1
        }
        return out
    }

    /** Whether something other than scenery fills column [x] from the screen edge at [from] on. */
    private fun starts(x: Int, from: Int, dir: Int): Boolean {
        val n = (14 * v).toInt()
        var free = 0
        for (i in 0..n) if (isSky(x, from + dir * i) && ++free * 10 > n * 3) return false
        // Before the scenery is known, grey may just as well be a cloud.
        return back[(from * w + x) * 3] >= 0 || !isGrey(x, from) || isGrey(x, from + dir * 5) && isGrey(x, from + dir * 10)
    }

    /**
     * Follows the obstacle between columns [x0] and [x1] from the screen edge at [from] to its far end.
     * Row by row most of it has to differ from the scenery; single spots may well look the same.
     */
    private fun follow(x0: Int, x1: Int, from: Int, dir: Int): Float {
        val step = if (x1 - x0 > 30 * u) 2 else 1
        var y = from; var last = from; var gap = 0
        while (y >= ceil && y <= floor && gap <= 8 * v) {
            var n = 0; var other = 0
            for (x in x0..x1 step step) {
                n++
                if (!isSky(x, y) && (back[(y * w + x) * 3] >= 0 || !isGrey(x, y))) other++
            }
            if (other * 10 >= n * 3) { last = y; gap = 0 } else gap++
            y += dir
        }
        return last.toFloat()
    }

    private fun isWhite(x: Int, y: Int) = r(x, y) > 222 && g(x, y) > 222 && b(x, y) > 222

    /**
     * Looks for the wide white "Play again" button with the small leaderboard button left of it, at any
     * height, since the panel may be taller when there is more to show.
     */
    private fun playAgain(): Float? {
        fun white(x0: Int, x1: Int, y: Int): Boolean {
            var n = 0; var c = 0
            for (x in (x0 * u).toInt()..(x1 * u).toInt() step 3) { n++; if (isWhite(x, y)) c++ }
            return c * 100 > n * 85
        }
        var rows = 0
        for (y in (430 * v).toInt()..(730 * v).toInt()) {
            if (white(130, 160, y) && white(270, 300, y) && white(56, 66, y)) rows++
            else {
                if (rows in (40 * v).toInt()..(90 * v).toInt()) return y - rows / 2f
                rows = 0
            }
        }
        return null
    }

    companion object {
        const val WIDTH = 360
        /** Baguettes are looked for from just in front of the duck to the edge of the screen. */
        private const val ZONE = 143
        /** Left of this the score and the speed sticker can cover the end of an upper baguette. */
        private const val CLEAN = 234
        /** How far right the speed sticker reaches, with room to spare. */
        private const val STICKER = 200
        /** Frames after which something that does not move must be scenery; a crash scene stays for less. */
        private const val STUCK = 150
        /** Centre of the "Play again" button, as a fraction of the screen width. */
        const val AGAIN_X = 0.6f
        /** Where flaps are sent: plain sky while playing, and an empty strip of the panel afterwards. */
        const val FLAP_X = 0.5f
        const val FLAP_Y = 0.695f
    }
}
