package app.duckpilot.core

import java.util.Random
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/**
 * Stand-in for the real game. Sizes, colours, speed and physics come from a recording of it and vary
 * a little with the seed; how far one gap can be from the next is a guess.
 */
class FakeGame(seed: Long, private val change: Change = Change.NONE) {
    /** What gets harder from the 20th baguette on. The real game's later stages are not known. */
    enum class Change { NONE, FASTER, MOVING, NARROWER, ALL, SUNSET, NIGHT, COLOURS }

    private fun has(c: Change) = change == c || change == Change.ALL
    private val late get() = ((score - 20) / 40f).coerceIn(0f, 1f)
    val w = 360
    val h = 780
    private val rnd = Random(seed)
    private fun near(x: Float, by: Float) = x * (1 + (rnd.nextFloat() * 2 - 1) * by)
    val gravity = near(2350f, 0.1f)
    val flap = near(585f, 0.07f)
    private val baseSpeed = near(180f, 0.08f)
    val speed get() = baseSpeed * (1 + score / 270f) * (if (has(Change.FASTER)) 1 + 0.8f * late else 1f)
    val tapLag = 0.012 + rnd.nextDouble() * 0.03

    private class Pipe(var x: Float, val base: Float, val gap: Float, val swing: Float, val phase: Float) {
        var top = base
        var passed = false
        /** Until it gets this far one of its ends is misread, for one in three. */
        var clearAt = 999f; var wrongTop = false; var wrong = 0f }
    private val pipes = ArrayList<Pipe>()
    private var nextIn = 60f
    private var duckY = 340f
    private var vy = 0f
    private val path = ArrayList<Float>()
    private val taps = ArrayList<Double>()
    /** For checking what is seen without having to play well. */
    var immortal = false
    /** Whether [glance] now and then takes a baguette for shorter than it is. */
    var misread = false
    val trueY get() = duckY
    val truth get() = pipes.map { floatArrayOf(it.x, it.top, it.top + it.gap) }
    var started = false; private set
    var dead = false; private set
    private var deadFor = 0.0
    /** How much lower the panel's buttons sit, as they might with a new record. */
    private val shift = rnd.nextInt(3) * 25
    val panel get() = deadFor > 1.0
    var playAgain = false; private set
    var score = 0; private set
    var time = 0.0; private set
    /** Starts over at once, as when the user presses the button before the panel has been noticed. */
    fun again() { pipes.clear(); path.clear(); taps.clear(); nextIn = 60f; duckY = 340f; vy = 0f; score = 0; dead = false; deadFor = 0.0 }

    fun tap(at: Double) { taps.add(at + tapLag); taps.sort() }
    fun pressButton() { if (panel) playAgain = true }

    /** While the phone stutters the game stands still too, and taps wait for it to go on. */
    fun stall(seconds: Double) { time += seconds; taps.indices.forEach { if (taps[it] < time) taps[it] = time } }

    fun advance(to: Double) {
        while (time < to) {
            val dt = min(1.0 / 480, to - time)
            time += dt
            if (dead) deadFor += dt
            if (taps.isNotEmpty() && taps.first() <= time) { taps.removeAt(0); started = true; if (!dead) vy = -flap }
            if (started) step(dt.toFloat())
        }
    }

    private fun step(dt: Float) {
        vy += gravity * dt
        duckY = min(duckY + vy * dt, 597f)
        path.add(duckY)
        if (dead) return
        for (p in pipes) { p.x -= speed * dt; p.top = p.base + p.swing * kotlin.math.sin(2.2 * time + p.phase).toFloat() }
        pipes.removeAll { it.x < -90 }
        nextIn -= speed * dt
        if (nextIn <= 0) { pipes.add(Pipe(345f, 120f + rnd.nextFloat() * 285, if (has(Change.NARROWER)) 156 - 25 * late else 156f,
            if (has(Change.MOVING)) 45 * late else 0f, rnd.nextFloat() * 6).also { if (rnd.nextInt(3) == 0) { it.clearAt = 320 - rnd.nextFloat() * 25; it.wrongTop = rnd.nextBoolean(); it.wrong = 30 + rnd.nextFloat() * 200 } }); nextIn = 299f }
        if (duckY >= 590 && !immortal) dead = true
        for (p in pipes) {
            val side = max(0f, max(p.x - DUCK_X, DUCK_X - p.x - 82))
            for (into in floatArrayOf(duckY - p.top, p.top + p.gap - duckY)) if (!immortal && hypot(side, max(0f, into)) < 18) dead = true
            if (!p.passed && p.x + 41 < DUCK_X) { p.passed = true; score++ }
        }
    }

    /** What [Vision] would make of the current picture, without the slow detour of drawing it. */
    fun glance(): Scene {
        fun shake(by: Float) = (rnd.nextFloat() * 2 - 1) * by
        val seen = pipes.filter { it.x < 328 && it.x + 82 > 146 }.map {
            val off = if (misread && it.x > it.clearAt) it.wrong else 0f
            Seen(it.x.takeIf { x -> x > 146 }?.plus(shake(1f)),
                if (it.x > 320) null else if (it.x > 234) max(56f, it.top + shake(1.5f) - if (it.wrongTop) off else 0f) else null,
                if (it.x > 320) null else min(603f, it.top + it.gap + shake(1.5f) + if (it.wrongTop) 0f else off),
                (it.x + 82).takeIf { x -> x in 146f..329f }?.plus(shake(1f)))
        }
        return Scene(true, DUCK_X, duckY + 2 + shake(1f), 603f, 56f, seen, null)
    }

    fun render(): Frame {
        val px = BACKDROP.copyOf()
        // The sky turns orange bit by bit, or dark from one frame to the next.
        val k = if (change == Change.SUNSET) (score - 15) / 15f else if (change == Change.NIGHT && score >= 20) 1f else 0f
        if (k > 0) for (i in 0 until 360 * 602) {
            val m = k.coerceAtMost(1f)
            for (c in 0..2) {
                val old = px[i * 4 + c].toInt() and 255
                val new = if (change == Change.SUNSET) old / 3 + intArrayOf(160, 80, 40)[c] else old / 6 + 10 + 8 * c
                px[i * 4 + c] = (old + (new - old) * m).toInt().toByte()
            }
        }
        for (p in pipes) { val tint = if (change == Change.COLOURS) TINTS[(p.base * 7).toInt() % TINTS.size] else null
        for (y in 40 until 603) if (y < p.top || y > p.top + p.gap) for (x in 0 until 82) {
            val k = (x * 7 + y * 3 + (x * y) % 13) % 60
            // Some end round, like the pickles in the real game.
            val deep = if (y < p.top) p.top - y else y - p.top - p.gap
            if (tint != null && deep < 40 && hypot(x - 40.5f, 40 - deep) > 41) continue
            if (tint == null) put(px, p.x.toInt() + x, y, 125 + k * 3 / 2, 62 + k * 5 / 4, 18 + k)
            else put(px, p.x.toInt() + x, y, (tint shr 16) * (60 + k) / 100, (tint shr 8 and 255) * (60 + k) / 100, (tint and 255) * (60 + k) / 100)
        } }
        val digits = score.toString().length
        box(px, 180 - 14 * digits, 180 + 14 * digits, 139, 191, 255, 255, 255); box(px, 186 - 14 * digits, 174 + 14 * digits, 146, 184, 0, 0, 0)
        for (y in -14..14) for (x in 24 until 104) {
            val at = path.getOrElse(path.size - 1 - ((DUCK_X - x) / speed * 480).toInt()) { duckY }
            val c = TRAIL[(y + 14) * TRAIL.size / 29]
            put(px, x, (at + y).toInt(), c shr 16, c shr 8 and 255, c and 255)
        }
        box(px, 72, 176, duckY.toInt() - 72, duckY.toInt() - 40, 245, 245, 250); box(px, 78, 158, duckY.toInt() - 66, duckY.toInt() - 46, 20, 90, 220)
        disc(px, DUCK_X, duckY + 7, 14f, 225, 148, 8); disc(px, DUCK_X - 9, duckY + 8, 10f, 210, 130, 6)
        disc(px, DUCK_X + 4, duckY - 7, 10f, 228, 160, 12); disc(px, DUCK_X + 3, duckY - 13, 8f, 190, 25, 25)
        for (y in 0 until h) for (x in 0 until w) if (x < 24 || x > 336 || y < 50) put(px, x, y, 160, 160, 160)
        if (panel) {
            box(px, 20, 340, 142, 638, 10, 40, 210); box(px, 50, 312, 290, 380, 250, 200, 20)
            box(px, 85, 275, 465, 533, 50, 130, 235)
            for (i in 0..1) box(px, 215 + i * 20, 230 + i * 20, 488, 510, 250, 165, 30)
            box(px, 52, 111, 557 + shift, 616 + shift, 250, 250, 250); box(px, 119, 308, 557 + shift, 616 + shift, 250, 250, 250)
        }
        // As on an old television, bands of light roll over the picture.
        if (change == Change.COLOURS) for (y in 0 until h) {
            val m = 1 + 0.1f * kotlin.math.sin(y / 60.0 + time * 25).toFloat()
            for (i in y * w * 4 until (y + 1) * w * 4) if (i % 4 != 3) px[i] = ((px[i].toInt() and 255) * m).toInt().coerceAtMost(255).toByte()
        }
        return Frame(w, h, px)
    }

    companion object {
        const val DUCK_X = 118f
        private val TINTS = intArrayOf(0x1040f0, 0x20c0f0, 0x20d0b0, 0x7030f0, 0x30b030, 0xb0b0b0, 0xe03030)
        private val TRAIL = intArrayOf(0xc010f0, 0x9010f0, 0x3010f0, 0x10b0e0, 0x20e040, 0x60e020)

        private fun put(px: ByteArray, x: Int, y: Int, r: Int, g: Int, b: Int) {
            if (x !in 0 until 360 || y !in 0 until 780) return
            val o = (y * 360 + x) * 4
            px[o] = r.toByte(); px[o + 1] = g.toByte(); px[o + 2] = b.toByte(); px[o + 3] = -1
        }

        private fun box(px: ByteArray, x0: Int, x1: Int, y0: Int, y1: Int, r: Int, g: Int, b: Int) {
            for (y in y0 until y1) for (x in x0 until x1) put(px, x, y, r, g, b)
        }

        private fun disc(px: ByteArray, cx: Float, cy: Float, rad: Float, r: Int, g: Int, b: Int) {
            for (y in (cy - rad).toInt()..(cy + rad).toInt()) for (x in (cx - rad).toInt()..(cx + rad).toInt()) {
                if (hypot(x - cx, y - cy) <= rad) put(px, x, y, r, g, b)
            }
        }

        private val BACKDROP = ByteArray(360 * 780 * 4).also { px ->
            for (y in 0 until 780) for (x in 0 until 360) {
                val scan = if (y % 3 == 0) 12 else 0
                when {
                    y >= 640 -> put(px, x, y, 30, 18, 12)
                    y >= 602 -> put(px, x, y, 70 + (x * 7 + y * 3) % 50, 110 + (x * 5) % 40, 50)
                    (x / 90 + y / 130) % 2 == 0 -> put(px, x, y, 75 - scan / 2, 160 - scan, 235 - scan)
                    else -> put(px, x, y, 20 - scan / 2, 110 - scan, 220 - scan)
                }
            }
            for ((x, y, r) in listOf(Triple(45f, 235f, 28f), Triple(80f, 240f, 24f), Triple(265f, 340f, 34f), Triple(310f, 320f, 50f))) disc(px, x, y, r, 165, 165, 166)
        }
    }
}
