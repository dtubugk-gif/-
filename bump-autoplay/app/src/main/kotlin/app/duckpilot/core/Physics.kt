package app.duckpilot.core

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** How the duck moves. Lengths are frame pixels, times are seconds, y grows downwards. */
data class Params(
    /** Fall acceleration. */
    val gravity: Float,
    /** Upward speed right after a flap. */
    val flap: Float,
    /** Time from sending a tap to seeing its effect in a captured frame. */
    val latency: Float,
) {
    /** Whether these are close enough to what was measured in the real game to start from. */
    fun plausible(w: Int): Boolean {
        val g = guess(w)
        return gravity / g.gravity in 0.75f..1.33f && flap / g.flap in 0.75f..1.33f && latency in 0.005f..0.12f
    }

    companion object {
        /** Measured in the real game on a 1080 px wide phone; refined while playing. */
        fun guess(w: Int) = Params(6.5f * w, 1.62f * w, 0.032f)
    }
}

/**
 * Tracks the duck and learns [Params] from what it does after each tap.
 *
 * Between flaps the duck is in free fall, so a parabola fitted to that stretch gives gravity, its
 * slope at the start gives the flap speed, and where it crosses the previous parabola gives the
 * moment the tap took effect.
 */
class Physics(private val w: Int, start: Params) {
    var params = start
        private set

    var y = 0f; private set
    var v = 0f; private set
    var lastFlapSeen = -1.0; private set
    /** Taps in a row that had no visible effect. */
    var ignoredTaps = 0; private set
    var flapsSeen = 0; private set

    private var pyy = 0f; private var pyv = 0f; private var pvv = 0f
    private var t = -1.0
    private var base = 0f
    private val pending = ArrayDeque<Double>()
    /** Time the game seems to have stood still so far; taps are not carried out meanwhile. */
    private var stood = 0.0
    /** [stood] when the first pending tap became the first. */
    private var stoodBefore = 0.0
    /** When the last tap that seemed to do nothing was sent. */
    private var written = -10.0

    private class Segment(val tap: Double) {
        val ts = ArrayList<Double>()
        val ys = ArrayList<Float>()
    }

    private var seg = Segment(-1.0)

    /** How things stood just before a flap was noticed, in case the next frame shows there was none. */
    private class Doubt(val at: Double, val y: Float, val v: Float, val seg: Segment, val pending: List<Double>, val written: Double, val stoodBefore: Double, val seen: Double)
    private var doubt: Doubt? = null
    private var prev: Fit? = null
    private val gs = Median(start.gravity)
    private val js = Median(start.flap)
    private val ls = Median(start.latency)

    val pendingTaps: List<Double> get() = pending

    /** How far past the usual delay a tap may be before it counts as lost. */
    private val patience: Double get() = ls.spread + SLACK

    /** How much later a flap comes if its tap gets lost: noticing, one more frame, and the usual delay. */
    val retryDelay: Float get() = patience.toFloat() + 0.03f + params.latency

    fun restart() {
        t = -1.0; pending.clear(); written = -10.0; ignoredTaps = 0; lastFlapSeen = -1.0
        seg = Segment(-1.0); prev = null; doubt = null
    }

    fun tapped(at: Double) { if (pending.isEmpty()) stoodBefore = stood; pending.addLast(at) }

    /** The tap sent at [at] was never carried out. */
    fun cancelled(at: Double) { pending.remove(at) }

    /** @param floating the round has not started, so the duck hovers instead of falling */
    fun observe(now: Double, my: Float, floating: Boolean) {
        if (floating) { hover(now, my); return }
        if (t < 0 || now - t > 0.25) {
            y = my; v = 0f; pyy = 4f; pyv = 0f; pvv = sq(params.flap); t = now; doubt = null
            seg = Segment(-1.0); prev = null
            seg.ts.add(now); seg.ys.add(my)
            return
        }
        val dt = (now - t).toFloat()
        if (dt <= 0f) return
        val g = params.gravity
        stood += (dt - FRAME).coerceAtLeast(0f)
        doubt?.let { d ->
            // A late picture of a falling duck looks like a flap. One frame on the two are far apart.
            val s = (now - d.at).toFloat()
            val fall = d.y + d.v * s + 0.5f * g * s * s
            val risen = y + v * dt + 0.5f * g * dt * dt
            if (abs(my - fall) < abs(my - risen)) {
                y = d.y; v = d.v; t = d.at; seg = d.seg; written = d.written; stoodBefore = d.stoodBefore; lastFlapSeen = d.seen
                val since = pending.toList(); pending.clear(); pending.addAll((d.pending + since).distinct())
                flapsSeen--; pyy = 30f; pyv = 0f; pvv = sq(params.flap * 0.15f)
                doubt = null
                observe(now, my, false)
                return
            }
            finishSegment(d.seg)
            doubt = null
        }
        val predicted = y + v * dt + 0.5f * g * dt * dt
        // A tap written off as lost may still have been carried out, just late.
        val oldest = pending.firstOrNull() ?: written.takeIf { now - it < 0.25 }
        val unit = w / 360f

        // A flap shows up as the duck being clearly higher than free fall allows.
        if (oldest != null && now - oldest > 0.004 && my < predicted - max(2.2f * unit, 0.10f * params.flap * dt) - abs(v) * JITTER) {
            doubt = Doubt(now, predicted, v + g * dt, seg, pending.toList(), written, stoodBefore, lastFlapSeen)
            // Too soon for the repeat, so it was the tap that had been given up on.
            if (pending.isNotEmpty() && (now - written > 0.25 || now - pending.first() > params.latency * 0.7)) next()
            else written = -10.0
            ignoredTaps = 0; flapsSeen++
            seg = Segment(oldest)
            // The flap happened somewhere since the last frame; solve for when from how high it got.
            var since = ((predicted - my) / max(1f, v + g * dt + params.flap)).coerceIn(0f, dt)
            since = ((predicted - my) / max(1f, v + g * (dt - since) + params.flap)).coerceIn(0f, dt)
            y = my; v = -params.flap + g * since
            pyy = 2f; pyv = 0f; pvv = sq(params.flap * 0.25f)
            lastFlapSeen = now
        } else {
            y = predicted; v += g * dt
            pyy += dt * (2 * pyv + dt * pvv) + 0.3f
            pyv += dt * pvv
            pvv += sq(params.flap * 0.6f) * dt
            // The faster the duck, the more it matters that pictures are not all equally old.
            val noise = NOISE + sq(v * if (dt > FRAME * 1.2f) 0.006f else 0.002f)
            val k = pyy / (pyy + noise); val kv = pyv / (pyy + noise)
            val r = my - y
            y += k * r; v += kv * r
            pvv -= kv * pyv; pyv *= 1 - k; pyy *= 1 - k
            while (pending.isNotEmpty() && now - pending.first() - (stood - stoodBefore) > params.latency + patience) {
                written = next(); ignoredTaps++
            }
        }
        seg.ts.add(now); seg.ys.add(my)
        t = now
    }

    private fun next(): Double { stoodBefore = stood; return pending.removeFirst() }

    /** Moves the estimate along for a frame in which the duck could not be found. */
    fun coast(now: Double) {
        if (t < 0) return
        var dt = (now - t).toFloat()
        if (dt <= 0f) return
        while (pending.isNotEmpty() && pending.first() + params.latency < now) {
            val part = (pending.removeFirst() + params.latency - t).toFloat().coerceIn(0f, dt)
            y += v * part + 0.5f * params.gravity * part * part
            v = -params.flap; t += part; dt -= part
            lastFlapSeen = now
        }
        y += v * dt + 0.5f * params.gravity * dt * dt; v += params.gravity * dt
        t = now
        doubt = null
        // The next sighting should count for much more than this guess.
        pyy = 60f; pyv = 0f; pvv = sq(params.flap * 0.3f)
        seg = Segment(-1.0); prev = null
    }

    private fun hover(now: Double, my: Float) {
        val tap = pending.firstOrNull()
        if (t < 0 || now - t > 0.25) base = my
        t = now; y = my; v = 0f
        if (tap == null) { base += (my - base) * 0.15f; return }
        if (my < base - 4f * w / 360f) {
            pending.clear(); ignoredTaps = 0; flapsSeen++; prev = null
            seg = Segment(tap); seg.ts.add(now); seg.ys.add(my)
            v = -params.flap * 0.9f
            pyy = 2f; pyv = 0f; pvv = sq(params.flap * 0.3f)
            lastFlapSeen = now
        } else if (now - tap > 0.5) pending.removeFirst()
    }

    private class Fit(val t0: Double, val a: Float, val b: Float, val c: Float) {
        fun y(at: Double): Float { val d = (at - t0).toFloat(); return a * d * d + b * d + c }
        fun v(at: Double): Float = 2 * a * (at - t0).toFloat() + b
    }

    private fun finishSegment(s: Segment) {
        if (s.tap < 0 || s.ts.size < 6) { prev = null; return }
        val span = (s.ts.last() - s.ts.first()).toFloat()
        var g = params.gravity
        if (span > 0.18f && s.ts.size >= 8) {
            val q = quadratic(s)
            if (q != null) {
                val sample = 2 * q.a
                if (sample > 0.6f * w && sample < 14f * w) { gs.add(sample); g = gs.value }
            }
        }
        // With gravity fixed the remaining two unknowns are a straight-line fit.
        val t0 = s.ts.first()
        var n = 0; var st = 0f; var sy = 0f; var stt = 0f; var sty = 0f
        for (i in s.ts.indices) {
            val d = (s.ts[i] - t0).toFloat()
            if (d > 0.35f) break
            val e = s.ys[i] - 0.5f * g * d * d
            n++; st += d; sy += e; stt += d * d; sty += d * e
        }
        val den = n * stt - st * st
        if (n < 5 || den <= 0f) { prev = null; return }
        val b = (n * sty - st * sy) / den
        val fit = Fit(t0, g / 2, b, (sy - b * st) / n)
        val before = prev
        if (before != null) {
            // Same gravity on both sides, so the gap between the two curves closes linearly.
            val dv = before.v(t0) - fit.v(t0)
            if (dv > 0.2f * w) {
                val te = t0 - (before.y(t0) - fit.y(t0)) / dv
                val lag = (te - s.tap).toFloat()
                val up = -fit.v(te)
                if (lag in 0.0f..0.3f && abs(te - t0) < 0.08) ls.add(lag)
                if (up > 0.25f * w && up < 4f * w) js.add(up)
            }
        } else {
            val up = -fit.v(t0) + g * 0.008f
            if (up > 0.25f * w && up < 4f * w) js.add(up)
        }
        prev = fit
        params = Params(gs.value, js.value, ls.value)
    }

    private fun quadratic(s: Segment): Fit? {
        val t0 = s.ts.first()
        // Normal equations in time scaled to 0..1 for conditioning.
        val end = min(s.ts.size, s.ts.indexOfFirst { it - t0 > 0.45 }.let { if (it < 0) s.ts.size else it })
        val span = s.ts[end - 1] - t0
        if (end < 8 || span <= 0) return null
        val m = Array(3) { DoubleArray(4) }
        for (i in 0 until end) {
            val x = (s.ts[i] - t0) / span
            val p = doubleArrayOf(x * x, x, 1.0)
            for (r in 0 until 3) { for (c in 0 until 3) m[r][c] += p[r] * p[c]; m[r][3] += p[r] * s.ys[i] }
        }
        for (c in 0 until 3) {
            val pv = (c until 3).maxByOrNull { abs(m[it][c]) }!!
            val tmp = m[c]; m[c] = m[pv]; m[pv] = tmp
            if (abs(m[c][c]) < 1e-9) return null
            for (r in 0 until 3) if (r != c) {
                val k = m[r][c] / m[c][c]
                for (j in c until 4) m[r][j] -= k * m[c][j]
            }
        }
        val a = m[0][3] / m[0][0]; val b = m[1][3] / m[1][1]; val c = m[2][3] / m[2][2]
        return Fit(t0, (a / span / span).toFloat(), (b / span).toFloat(), c.toFloat())
    }

    /** Median of the last few measurements; the starting guess counts until three have arrived. */
    private class Median(private val initial: Float) {
        private val xs = ArrayDeque<Float>()
        val value: Float get() = (if (xs.size < 3) xs + initial else xs).sorted().let { s ->
            if (s.size % 2 == 1) s[s.size / 2] else (s[s.size / 2 - 1] + s[s.size / 2]) / 2
        }
        /** How much later than usual the latest of them were. */
        val spread: Float get() = if (xs.size < 5) 0.02f else xs.sorted()[xs.size - 2] - value
        fun add(x: Float) { xs.addLast(x); if (xs.size > 11) xs.removeFirst() }
    }

    private companion object {
        const val NOISE = 1.0f
        const val SLACK = 0.01
        /** Longer than this between two pictures means that the phone is stuttering. */
        const val FRAME = 0.026f
        /** How much the age of pictures varies, in seconds. */
        const val JITTER = 0.002f
        fun sq(x: Float) = x * x
    }
}
