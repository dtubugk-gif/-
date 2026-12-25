package app.duckpilot.core

import kotlin.math.abs

/** A gap between two baguettes that the duck has to go through. */
class Gate(var left: Float) {
    internal val tops = ArrayDeque<Float>()
    internal val bottoms = ArrayDeque<Float>()
    internal val ts = ArrayDeque<Double>()
    internal val xs = ArrayDeque<Float>()
    internal var counted = false
    var top = 0f; internal set
    var bottom = 1e4f; internal set
}

/**
 * Remembers the baguettes as they move left and measures how fast they do.
 *
 * Their ends are read while they are on the right of the screen, where nothing covers them. After
 * that they are carried along at the measured speed.
 */
class Course(private val w: Int) {
    private val u = w / 360f
    val width = 83 * u
    val gates = ArrayList<Gate>()
    var speed = 180 * u; private set
    /** Baguettes passed this round, which is the score. */
    var passed = 0; private set
    private var last = -1.0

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
            val x = s.left
            // Without a visible front edge it is the one that is already leaving the measuring zone.
            val g = if (x == null) gates.lastOrNull { it.left < 206 * u && it.left + width > 190 * u } ?: continue
                else gates.filter { abs(it.left - x) < 45 * u }.minByOrNull { abs(it.left - x) } ?: Gate(x).also { gates.add(it) }
            if (x != null) {
                g.left += (x - g.left) * 0.4f
                g.ts.addLast(now); g.xs.addLast(x)
                while (now - g.ts.first() > 0.6) { g.ts.removeFirst(); g.xs.removeFirst() }
                slope(g)?.let { if (it > 60 * u && it < 900 * u) speed += (it - speed) * 0.08f }
            }
            if (s.top != null && s.bottom != null && s.bottom - s.top > 60 * u) {
                g.tops.addLast(s.top); g.bottoms.addLast(s.bottom)
                if (g.tops.size > 15) { g.tops.removeFirst(); g.bottoms.removeFirst() }
                g.top = g.tops.sorted()[g.tops.size / 2]
                g.bottom = g.bottoms.sorted()[g.bottoms.size / 2]
            }
        }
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
}
