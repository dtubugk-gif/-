package app.duckpilot.core

import kotlin.math.abs
import kotlin.math.min

/** A gap between two baguettes that the duck has to go through. */
class Gate(var left: Float) {
    internal val ends = ArrayDeque<Float>()
    internal val heights = ArrayList<Float>()
    internal val endTs = ArrayDeque<Double>()
    internal val ts = ArrayDeque<Double>()
    internal val xs = ArrayDeque<Float>()
    internal var counted = false
    /** Readings in a row that did not fit the ones before. */
    internal var odd = 0
    var top = 0f; internal set
    var bottom = 1e4f; internal set
    /** How fast the whole pair moves down, or up if negative. */
    var drift = 0f; internal set
    /** How fast [drift] itself changes. */
    var bend = 0f; internal set

    /** How far the pair will have moved down [t] seconds from now. */
    fun slide(t: Float): Float {
        if (drift == 0f) return 0f
        val s = min(t, LONGEST)
        return drift * s + bend * s * s / 2
    }

    private companion object {
        /** Predicting a slide for longer than this does more harm than good. */
        const val LONGEST = 0.8f
    }
}

/**
 * Remembers the baguettes as they move left and measures how fast they do.
 *
 * The lower one is followed all the way to the duck, since some pairs may slide up and down. The
 * upper one can be hidden by the score, so its end is worked out from the height of the gap.
 */
class Course(private val w: Int) {
    private val u = w / 360f
    val width = 83 * u
    val gates = ArrayList<Gate>()
    var speed = 180 * u; private set
    /** Baguettes passed this round, which is the score. */
    var passed = 0; private set
    private var last = -1.0
    /** Height of the latest gap; the starting value is the real game's. */
    private var height = 165 * u

    fun restart() { gates.clear(); last = -1.0; passed = 0 }
    fun restartCount() { passed = 0 }

    fun advance(now: Double, duckX: Float) {
        if (last >= 0) { val d = (speed * (now - last)).toFloat(); for (g in gates) g.left -= d }
        last = now
        for (g in gates) if (!g.counted && g.left + width / 2 < duckX) { g.counted = true; passed++ }
        gates.removeAll { it.left + width < duckX - 45 * u }
    }

    fun observe(now: Double, seen: List<Seen>) {
        for (s in seen) {
            // An edge this close to the duck may just be the rest of a pair that is passing it.
            val x = s.left?.takeIf { it > 155 * u }
            // Without a visible front edge it is the one that is already leaving the measuring zone.
            val g = if (x == null) gates.lastOrNull { it.left < 165 * u && it.left + width > 143 * u } ?: continue
                else gates.filter { abs(it.left - x) < 45 * u }.minByOrNull { abs(it.left - x) }
                    // New ones only ever come in from the right.
                    ?: if (x > 230 * u) Gate(x).also { gates.add(it) } else continue
            if (x != null) {
                g.left += (x - g.left) * 0.4f
                g.ts.addLast(now); g.xs.addLast(x)
                while (now - g.ts.first() > 0.6) { g.ts.removeFirst(); g.xs.removeFirst() }
                slope(g)?.let { if (it > 60 * u && it < 900 * u) speed += (it - speed) * 0.08f }
            }
            if (s.bottom == null) continue
            if (s.top != null && s.bottom - s.top > 60 * u && g.heights.size < 40) g.heights.add(s.bottom - s.top)
            // Baguettes do not jump; only believe it if it keeps saying so.
            if (g.ends.size >= 4) {
                val expected = g.bottom + g.drift * (now - g.endTs.last()).toFloat()
                if (abs(s.bottom - expected) > 16 * u && ++g.odd < 8) continue
                if (g.odd >= 8) { g.ends.clear(); g.endTs.clear() }
            }
            g.odd = 0
            g.ends.addLast(s.bottom); g.endTs.addLast(now)
            while (now - g.endTs.first() > WINDOW) { g.ends.removeFirst(); g.endTs.removeFirst() }
            settle(g)
        }
    }

    /** Works out where the ends are now and whether they are sliding. */
    private fun settle(g: Gate) {
        fun median(xs: List<Float>) = xs.sorted()[xs.size / 2]
        val n = g.ends.size
        val span = (g.endTs.last() - g.endTs.first()).toFloat()
        g.drift = 0f; g.bend = 0f
        if (n >= 8 && span > 0.12f) {
            // The median over pairs half a window apart shrugs off a bad reading.
            val half = n / 2
            val m = median((0 until n - half).map { i ->
                (g.ends[i + half] - g.ends[i]) / (g.endTs[i + half] - g.endTs[i]).toFloat()
            })
            if (abs(m) > 10 * u) { g.drift = m; if (n >= 10 && span > 0.16f && curve(g)) return }
        }
        val now = g.endTs.last()
        g.bottom = median(g.ends.indices.map { g.ends[it] + g.drift * (now - g.endTs[it]).toFloat() })
        if (g.heights.isNotEmpty()) height = median(g.heights)
        g.top = g.bottom - height
    }

    /** Follows a sliding pair more closely, as a parabola through the latest readings. */
    private fun curve(g: Gate): Boolean {
        val end = g.endTs.last(); val n = g.ends.size
        // Sums for the normal equations, with time counted back from now.
        val t = DoubleArray(5); val y = DoubleArray(3)
        for (i in 0 until n) {
            val d = g.endTs[i] - end; var p = 1.0
            for (k in 0..4) { t[k] += p; if (k < 3) y[k] += p * g.ends[i]; p *= d }
        }
        val det = t[0] * (t[2] * t[4] - t[3] * t[3]) - t[1] * (t[1] * t[4] - t[3] * t[2]) + t[2] * (t[1] * t[3] - t[2] * t[2])
        if (abs(det) < 1e-12) return false
        val at = (y[0] * (t[2] * t[4] - t[3] * t[3]) - t[1] * (y[1] * t[4] - t[3] * y[2]) + t[2] * (y[1] * t[3] - t[2] * y[2])) / det
        val v = (t[0] * (y[1] * t[4] - y[2] * t[3]) - y[0] * (t[1] * t[4] - t[3] * t[2]) + t[2] * (t[1] * y[2] - y[1] * t[2])) / det
        val a = (t[0] * (t[2] * y[2] - t[3] * y[1]) - t[1] * (t[1] * y[2] - y[1] * t[2]) + y[0] * (t[1] * t[3] - t[2] * t[2])) / det
        g.bottom = at.toFloat(); g.drift = v.toFloat()
        g.bend = (2 * a).toFloat().coerceIn(-300 * u, 300 * u)
        if (g.heights.isNotEmpty()) height = g.heights.sorted()[g.heights.size / 2]
        g.top = g.bottom - height
        return true
    }

    private fun slope(g: Gate): Float? {
        val n = g.ts.size
        if (n < 7 || g.ts.last() - g.ts.first() < 0.15) return null
        val t0 = g.ts.first()
        var st = 0f; var sx = 0f; var stt = 0f; var stx = 0f
        for (i in 0 until n) {
            val d = (g.ts[i] - t0).toFloat()
            st += d; sx += g.xs[i]; stt += d * d; stx += d * g.xs[i]
        }
        val den = n * stt - st * st
        return if (den <= 0f) null else -(n * stx - st * sx) / den
    }

    private companion object {
        /** Seconds of readings that a slide is worked out from. */
        const val WINDOW = 0.45
    }
}
