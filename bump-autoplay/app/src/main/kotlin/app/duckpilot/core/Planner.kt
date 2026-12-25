package app.duckpilot.core

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Decides when to flap next.
 *
 * Works backwards from [STEPS] steps ahead: for every height and speed the duck could have at each
 * step it finds out how badly things can be expected to go when playing on as well as possible. Taps
 * sometimes get lost, so flapping counts as a small chance of falling on until that has been noticed.
 * That makes it flap where there is still time to repeat the tap.
 *
 * Speeds are spaced by what gravity adds in one step, so falling always leads from one speed on the
 * grid to the next and only heights need interpolating.
 */
class Planner(private val w: Int, private val h: Int) {
    private val u = w / 360f
    private val cell = 3f * u
    private var rows = 0
    private var top = 0f
    private var speeds = 0
    /** Steps until a lost tap has been noticed and repeated. */
    private var retry = 4

    /** Penalties for every height at every half step. */
    private var chart = FloatArray(0)
    /** Expected penalty from each step on, by speed and height. */
    private var worth = Array(0) { FloatArray(0) }
    /** The same for falling on because a tap got lost. */
    private var lostWorth = Array(0) { FloatArray(0) }

    class Plan(
        /** Seconds until the next flap; null if none is needed within the look-ahead. */
        val flapIn: Float?,
        /** Seconds survived if everything goes as planned. */
        val safeFor: Float,
    )

    /**
     * @param frameAge time from the frame until a tap sent now would take effect
     * @param pending when taps already sent will take effect, measured from the frame
     * @param retryDelay how much later a flap comes if its tap gets lost
     */
    fun plan(s: Scene, course: Course, y0: Float, v0: Float, p: Params, frameAge: Float, pending: List<Float>, retryDelay: Float): Plan {
        retry = (retryDelay / DT + 0.5f).toInt().coerceIn(2, 8)
        val g = p.gravity
        // Up to the moment a new tap could matter the future is already decided.
        var y = y0; var v = v0; var t = 0f
        for (e in pending.sorted()) {
            val d = (min(e, frameAge) - t).coerceAtLeast(0f)
            y += v * d + 0.5f * g * d * d
            v = -p.flap; t += d
        }
        val d = frameAge - t
        y += v * d + 0.5f * g * d * d; v += g * d

        size(s, p)
        chart(s, course, frameAge)
        solve(s, course, p, frameAge, v)

        // Play it through from where the duck will be.
        val gain = g * DT
        var flapAt = -1; var alive = STEPS
        for (k in 0 until STEPS) {
            val coast = step(k, y, v, p, false); val flap = FLAP_COST + step(k, y, v, p, true) * (1 - LOSS) + LOSS * lost(k, y, v, p)
            val up = flap < coast
            if (up && flapAt < 0) flapAt = k
            if (up) v = -p.flap
            val yy = y + v * DT + 0.5f * g * DT * DT
            if (alive == STEPS && (at(2 * k, (y + yy) / 2) >= HIT || at(2 * k + 1, yy) >= HIT)) alive = k
            y = yy; v += gain
            if (alive < STEPS && flapAt >= 0) break
        }
        return Plan(if (flapAt < 0) null else flapAt * DT, frameAge + alive * DT)
    }

    private fun size(s: Scene, p: Params) {
        val n = ceil((s.floorY - s.ceilY) / cell).toInt() + 1
        val m = ceil((p.flap + 800 * u) / (p.gravity * DT)).toInt() + 1
        top = s.ceilY
        if (n == rows && m == speeds) return
        rows = n; speeds = m
        chart = FloatArray(rows * 2 * STEPS)
        worth = Array(STEPS + 1) { FloatArray(rows * speeds) }
        lostWorth = Array(STEPS) { FloatArray(rows * speeds) }
    }

    private fun solve(s: Scene, course: Course, p: Params, frameAge: Float, v0: Float) {
        val g = p.gravity; val gain = g * DT
        // At the end, be level with the gap ahead, or in the middle while the next one is not in sight.
        val ahead = course.gates.firstOrNull { it.left + course.width > s.duckX + course.speed * (frameAge + STEPS * DT) }
        val home = if (ahead != null) (ahead.top + ahead.bottom) / 2 else (s.ceilY + s.floorY) / 2
        for (j in 0 until speeds) for (i in 0 until rows) {
            val e = 1.5f * abs(top + i * cell - home) / (100f * u) + 0.3f * abs(-p.flap + j * gain) / p.flap
            worth[STEPS][j * rows + i] = e
        }
        // While falling on for a lost tap, only the way there and the state afterwards matter.
        val wait = retry * DT
        val start = floor((v0 + p.flap) / gain).toInt()
        for (k in STEPS - 1 downTo 0) {
            val out = worth[k]; val lost = lostWorth[k]
            val later = min(k + retry, STEPS)
            // After a flap the height changes by the same amount from any speed.
            aim(k, k + 1, -p.flap * DT + 0.5f * g * DT * DT)
            move(worth[k + 1], min(1, speeds - 1), flapped, 0)
            for (j in 0 until speeds) {
                // Only speeds that falling since now or since a flap after now can have led to.
                if (j > k + 1 && (j < start + k || j > start + k + 1) && j < speeds - 2) continue
                val o = j * rows; val sv = -p.flap + j * gain
                aim(k, k + 1, sv * DT + 0.5f * g * DT * DT)
                move(worth[k + 1], min(j + 1, speeds - 1), out, o)
                val span = if (later == k + retry) wait else (later - k) * DT
                aim(k, later, sv * span + 0.5f * g * span * span)
                move(worth[later], min(j + later - k, speeds - 1), lost, o)
                for (i in 0 until rows) {
                    val flap = FLAP_COST + flapped[i] * (1 - LOSS) + LOSS * lost[o + i]
                    val c = out[o + i]
                    out[o + i] = if (flap < c) flap else c
                }
            }
        }
    }

    private val flapped = FloatArray(h)
    private var shift = 0
    private var part = 0f
    private var lo = 0
    private var hi = 0
    private var midRow = 0
    private var endRow = 0

    /** Prepares [move] for going [dy] down between the starts of steps [k] and [to]. */
    private fun aim(k: Int, to: Int, dy: Float) {
        val d = dy / cell
        shift = floor(d).toInt(); part = d - shift
        // Halfway is checked too, so a fast duck cannot step over a corner.
        val a = floor(d / 2 + 0.5f).toInt(); val b = floor(d + 0.5f).toInt()
        midRow = (k + to - 1) * rows + a; endRow = (2 * to - 1) * rows + b
        lo = max(max(0, -shift), max(-a, -b)); hi = min(min(rows, rows - 1 - shift), rows - max(0, max(a, b)))
    }

    /** What to expect after that when [then] tells how it goes on, for every height. */
    private fun move(then: FloatArray, speed: Int, out: FloatArray, at: Int) {
        val o = speed * rows + shift; val f = part; val e = 1 - f; val m = midRow; val n = endRow; val c = chart
        val from = min(lo, rows); val end = max(from, hi)
        java.util.Arrays.fill(out, at, at + from, OUTSIDE); java.util.Arrays.fill(out, at + end, at + rows, OUTSIDE)
        for (i in from until end) out[at + i] = c[m + i] + c[n + i] + then[o + i] * e + then[o + i + 1] * f
    }

    private fun blend(a: FloatArray, speed: Int, at: Float): Float {
        val i = at.toInt(); if (at < 0 || i >= rows - 1) return OUTSIDE
        val f = at - i; val o = speed * rows + i
        return a[o] * (1 - f) + a[o + 1] * f
    }

    private fun blend(a: FloatArray, v: Float, y: Float, p: Params): Float {
        val j = ((v + p.flap) / (p.gravity * DT)).coerceIn(0f, speeds - 1.001f)
        val n = j.toInt(); val f = j - n; val at = (y - top) / cell
        return blend(a, n, at) * (1 - f) + blend(a, n + 1, at) * f
    }

    private fun step(k: Int, y: Float, v: Float, p: Params, flap: Boolean): Float {
        val sv = if (flap) -p.flap else v
        val yy = y + sv * DT + 0.5f * p.gravity * DT * DT
        return at(2 * k, (y + yy) / 2) + at(2 * k + 1, yy) + blend(worth[k + 1], sv + p.gravity * DT, yy, p)
    }

    private fun lost(k: Int, y: Float, v: Float, p: Params) = blend(lostWorth[k], v, y, p)

    private fun at(half: Int, y: Float) = chart(half, (y - top) / cell)

    private fun chart(half: Int, at: Float): Float {
        val i = (at + 0.5f).toInt()
        return if (at < -0.5f || i >= rows) OUTSIDE else chart[half * rows + i]
    }

    /** Fills [chart] with a penalty for every height at every half step, at least [HIT] where it hits something. */
    private fun chart(s: Scene, course: Course, frameAge: Float) {
        val r = RADIUS * u; val m = MARGIN * u
        for (k in 0 until 2 * STEPS) {
            val t = frameAge + (k + 1) * DT / 2
            val row = k * rows
            for (i in 0 until rows) {
                val y = top + i * cell
                chart[row + i] = near(s.floorY - r - y, m) + near(y - r - s.ceilY, m)
            }
            val moved = course.speed * t
            for (g in course.gates) {
                val l = g.left - moved
                val side = max(0f, max(l - s.duckX, s.duckX - l - course.width))
                if (side > r + m + if (g.drift == 0f) 0f else MOST * u) continue
                val slid = g.slide(t)
                val hi = g.top + slid; val lo = g.bottom + slid
                // The longer it slides on, the less certain it is where to, so keep further away.
                val m = if (g.drift == 0f) m else m + min(UNSURE * t * t, MOST) * u
                for (i in 0 until rows) {
                    val y = top + i * cell
                    chart[row + i] += near(clear(side, y - hi) - r, m) + near(clear(side, lo - y) - r, m)
                }
            }
        }
    }

    private fun clear(side: Float, into: Float) =
        if (into <= 0) side else if (side == 0f) into else sqrt(side * side + into * into)

    private fun near(gap: Float, m: Float): Float {
        if (gap >= m) return 0f
        // Deeper is worse, so that there is a best way out even when it looks too late.
        if (gap < 0) return NEAR + HIT - gap / u * DEEPER
        val k = (m - gap) / m
        return NEAR * k * k
    }

    companion object {
        private const val DT = 1f / 40
        private const val STEPS = 60
        /** Penalty per half step inside something, and what every unit further in adds. */
        private const val HIT = 10f
        private const val DEEPER = 0.5f
        /** Extra distance to keep from sliding ones: this times the seconds ahead squared, and its limit. */
        private const val UNSURE = 150f
        private const val MOST = 15f
        private const val OUTSIDE = 500f
        private const val FLAP_COST = 0.03f
        /** Share of taps to allow for getting lost. More caution than this costs more than it saves. */
        private const val LOSS = 0.002f
        private const val NEAR = 6f
        /** Duck half-size at 360 px width. */
        private const val RADIUS = 20f
        private const val MARGIN = 17f
    }
}
