package app.duckpilot.core

import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/**
 * Decides whether to flap now by looking ahead through every sensible sequence of flaps.
 *
 * States (height, speed) reachable at each future step are kept once each, with the cheapest way to
 * get there, so the search stays small however long the look-ahead is.
 */
class Planner(private val w: Int, private val h: Int) {
    private val u = w / 360f
    private val yBin = 2.5f * u
    private val vBin = 18f * u
    private val ny = (h / yBin).toInt() + 2
    private val nv = 160
    private val slot = IntArray(ny * nv)
    private val stamp = IntArray(ny * nv)
    private var tick = 0

    private var cur = Layer(ny * nv)
    private var next = Layer(ny * nv)

    private class Layer(cap: Int) {
        val y = FloatArray(cap); val v = FloatArray(cap); val cost = FloatArray(cap)
        /** Step of the first flap, or [NEVER]. */
        val first = IntArray(cap)
        var n = 0
    }

    class Plan(
        /** Seconds until the first flap of the best plan; null if it has none. */
        val flapIn: Float?,
        /** Seconds survived in the best plan. */
        val safeFor: Float,
    )

    /**
     * @param frameAge time from the frame until a tap sent now would take effect
     * @param pending when taps already sent will take effect, measured from the frame
     */
    fun plan(s: Scene, course: Course, y0: Float, v0: Float, p: Params, frameAge: Float, pending: List<Float>): Plan {
        val g = p.gravity
        // Up to the moment a new tap could matter the future is already decided.
        var y = y0; var v = v0; var t = 0f
        for (e in pending.sorted()) {
            if (e > frameAge) break
            val d = max(0f, e - t)
            y += v * d + 0.5f * g * d * d
            v = -p.flap; t += d
        }
        val d = frameAge - t
        y += v * d + 0.5f * g * d * d; v += g * d
        val late = pending.filter { it > frameAge }.map { it - frameAge }

        cur.n = 0
        put(cur, y, v, 0f, NEVER)
        var bestFirst = NEVER
        var alive = 0
        val steps = (HORIZON / DT).toInt()
        for (k in 0 until steps) {
            tick++
            next.n = 0
            val at = frameAge + (k + 1) * DT
            val forced = late.any { it >= k * DT && it < (k + 1) * DT }
            for (i in 0 until cur.n) {
                for (a in 0..1) {
                    val flap = a == 1
                    // Two flaps closer together than this add nothing.
                    if (flap && cur.v[i] < -p.flap + g * 0.09f) continue
                    if (forced && !flap && cur.v[i] >= -p.flap + g * 0.09f) continue
                    val sv = if (flap) -p.flap else cur.v[i]
                    val yy = cur.y[i] + sv * DT + 0.5f * g * DT * DT
                    val vv = sv + g * DT
                    // Checked at the midpoint too, so a fast duck cannot step over a corner.
                    val mid = cost(s, course, (cur.y[i] + yy) / 2, at - DT / 2)
                    if (mid < 0) continue
                    val c = cost(s, course, yy, at)
                    if (c < 0) continue
                    val total = cur.cost[i] + c + if (flap) 0.05f else 0f
                    offer(yy, vv, total, if (flap && cur.first[i] == NEVER) k else cur.first[i])
                }
            }
            if (next.n == 0) break
            alive = k + 1
            val x = cur; cur = next; next = x
        }
        // Be level with the gap ahead, or in the middle while the next one is not in sight.
        val ahead = course.gates.firstOrNull { it.left + course.width > s.duckX + course.speed * (frameAge + alive * DT) }
        val home = if (ahead != null) (ahead.top + ahead.bottom) / 2 else (s.ceilY + s.floorY) / 2
        if (cur.n > 0 && alive > 0) {
            var best = Float.MAX_VALUE
            for (i in 0 until cur.n) {
                val c = cur.cost[i] + 1.5f * abs(cur.y[i] - home) / (100f * u) + 0.3f * abs(cur.v[i]) / p.flap
                if (c < best) { best = c; bestFirst = cur.first[i] }
            }
        } else {
            bestFirst = if (y > home) 0 else NEVER
        }
        return Plan(if (bestFirst == NEVER) null else bestFirst * DT, frameAge + alive * DT)
    }

    /** @return a penalty for being at height [y] at time [t], or -1 for a crash. */
    private fun cost(s: Scene, course: Course, y: Float, t: Float): Float {
        val r = RADIUS * u
        val floorGap = s.floorY - r - y
        val ceilGap = y - r - s.ceilY
        if (floorGap < 0 || ceilGap < 0) return -1f
        var c = near(floorGap, MARGIN * u) + near(ceilGap, MARGIN * u)
        val moved = course.speed * t
        for (g in course.gates) {
            val l = g.left - moved
            val side = max(0f, max(l - s.duckX, s.duckX - l - course.width))
            if (side > r + MARGIN * u) continue
            // A slide is only trusted for a short while, as it may turn around.
            val slid = g.drift * min(t, 0.35f)
            for (into in floatArrayOf(y - g.top - slid, g.bottom + slid - y)) {
                val gap = (if (into <= 0) side else hypot(side, into)) - r
                if (gap < 0) return -1f
                c += near(gap, MARGIN * u)
            }
        }
        return c
    }

    private fun near(gap: Float, m: Float): Float {
        if (gap >= m) return 0f
        val k = (m - gap) / m
        return 2f * k * k
    }

    private fun put(l: Layer, y: Float, v: Float, c: Float, f: Int) {
        val i = l.n++
        l.y[i] = y; l.v[i] = v; l.cost[i] = c; l.first[i] = f
    }

    private fun offer(y: Float, v: Float, c: Float, f: Int) {
        val yi = (y / yBin).toInt().coerceIn(0, ny - 1)
        val vi = (v / vBin + nv / 3f).toInt().coerceIn(0, nv - 1)
        val o = yi * nv + vi
        if (stamp[o] != tick) {
            stamp[o] = tick; slot[o] = next.n
            put(next, y, v, c, f)
        } else {
            val i = slot[o]
            if (c < next.cost[i]) { next.y[i] = y; next.v[i] = v; next.cost[i] = c; next.first[i] = f }
        }
    }

    companion object {
        private const val NEVER = Int.MAX_VALUE
        private const val DT = 1f / 40
        private const val HORIZON = 1.5f
        /** Duck half-size at 360 px width. */
        private const val RADIUS = 20f
        private const val MARGIN = 26f
    }
}
