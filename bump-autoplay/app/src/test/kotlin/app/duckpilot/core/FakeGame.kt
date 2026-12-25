package app.duckpilot.core

import java.util.Random
import kotlin.math.max
import kotlin.math.min

/**
 * Stand-in for the real game, drawn with the colours and proportions measured from a screenshot.
 *
 * The real rules are not published, so the physics, cloud layout and speed-up are guesses that vary
 * with the seed. The pilot is told none of them.
 */
class FakeGame(seed: Long, private val layout: Layout) {
    enum class Layout { PAIRS, SINGLES, MIXED }

    val w = 360
    val h = 780
    private val rnd = Random(seed)
    val gravity = 850f + rnd.nextFloat() * 700
    val flap = 270f + rnd.nextFloat() * 130
    val tapLag = 0.015 + rnd.nextDouble() * 0.05
    val baseSpeed = 120f + rnd.nextFloat() * 60

    private class Puff(var x: Float, val y: Float, val r: Float)
    private class Cloud(var x: Float, val puffs: List<Puff>, val width: Float, val counts: Boolean) { var passed = false }

    private val clouds = ArrayList<Cloud>()
    private val hazes = ArrayList<Cloud>()
    private var nextIn = 260f
    private var hazeIn = 80f
    private var gapY = 330f
    private var duckY = 357f
    private var vy = 0f
    private val path = ArrayList<Float>()
    private val taps = ArrayList<Double>()
    var started = false; private set
    var dead = false; private set
    var score = 0; private set
    var time = 0.0; private set
    val speed get() = baseSpeed + min(score, 100) * 1.1f

    fun tap(at: Double) { taps.add(at + tapLag) }

    fun advance(to: Double) {
        while (time < to) {
            val dt = min(1.0 / 240, to - time)
            time += dt
            if (taps.isNotEmpty() && taps.first() <= time) {
                taps.removeAt(0); started = true
                if (!dead) vy = -flap
            }
            if (started && !dead) step(dt.toFloat())
        }
    }

    private fun step(dt: Float) {
        vy += gravity * dt; duckY += vy * dt
        path.add(duckY)
        val d = speed * dt
        for (c in clouds) c.x -= d
        for (c in hazes) c.x -= d * 1.3f
        clouds.removeAll { it.x + it.width < 0 }
        hazes.removeAll { it.x + it.width < -40 }
        nextIn -= d
        if (nextIn <= 0) spawn()
        hazeIn -= d
        if (hazeIn <= 0) {
            hazes.add(cloud(400f, 110f + rnd.nextFloat() * 380, 90f, 45f, false)); hazeIn = 250f + rnd.nextFloat() * 300
        }
        if (duckY > 602 - 15 || duckY < 55) dead = true
        for (c in clouds) {
            for (p in c.puffs) {
                val dx = c.x + p.x - DUCK_X; val dy = p.y - duckY
                if (dx * dx + dy * dy < (p.r + 15) * (p.r + 15)) dead = true
            }
            if (c.counts && !c.passed && c.x + c.width < DUCK_X - 15) { c.passed = true; score++ }
        }
    }

    private fun spawn() {
        val pair = layout == Layout.PAIRS || layout == Layout.MIXED && rnd.nextBoolean()
        val width = 70f + rnd.nextFloat() * 60
        if (pair) {
            val gap = 165f
            gapY = (gapY + (rnd.nextFloat() - 0.5f) * 260).coerceIn(190f, 480f)
            val up = gapY - gap / 2; val down = gapY + gap / 2
            clouds.add(cloud(380f, up - 55, width, 55f, true))
            if (up > 170) clouds.add(cloud(380f, up - 135, width, 60f, false))
            clouds.add(cloud(380f, down + 55, width, 55f, false))
            if (down < 480) clouds.add(cloud(380f, down + 135, width, 60f, false))
        } else {
            clouds.add(cloud(380f, 150f + rnd.nextFloat() * 370, width, 40f + rnd.nextFloat() * 25, true))
        }
        // Always leaves room to get from one gap to the next.
        nextIn = clouds.maxOf { it.x + it.width } - 380 + 150 + rnd.nextFloat() * 70
    }

    private fun cloud(x: Float, y: Float, width: Float, half: Float, counts: Boolean): Cloud {
        val n = 3 + rnd.nextInt(3)
        val puffs = (0 until n).map {
            val r = half * (0.7f + 0.3f * rnd.nextFloat())
            Puff(width * it / (n - 1), y + (half - r) * (rnd.nextFloat() * 2 - 1), r)
        }
        val l = puffs.minOf { it.x - it.r }
        for (p in puffs) p.x -= l
        return Cloud(x, puffs, puffs.maxOf { it.x + it.r }, counts)
    }

    fun render(): Frame {
        val px = BACKDROP.copyOf()
        for (c in hazes) for (p in c.puffs) disc(px, c.x + p.x, p.y, p.r, 7f, 205, 207, 212)
        for (c in clouds) for (p in c.puffs) disc(px, c.x + p.x, p.y, p.r, 1.2f, 165, 165, 166)
        // Trail, sticker, duck.
        for (y in -14..14) for (x in 24 until DUCK_X.toInt() - 8) {
            val c = TRAIL[(y + 14) * TRAIL.size / 29]
            // The trail shows where the duck was, so it bends with every flap.
            val ago = ((DUCK_X - x) / speed * 240).toInt()
            val at = if (path.size > ago) path[path.size - 1 - ago] else duckY
            put(px, x, (at + 2 + y).toInt(), c shr 16, c shr 8 and 255, c and 255)
        }
        val ly = (duckY - 69).toInt()
        for (y in ly until ly + 30) for (x in 89 until 149) {
            val rim = y < ly + 3 || y > ly + 26 || x % 20 < 5
            if (rim) put(px, x, y, 245, 245, 250) else put(px, x, y, 10, 90, 215)
        }
        disc(px, DUCK_X, duckY + 7, 14f, 1f, 235, 175, 20)
        disc(px, DUCK_X - 10, duckY + 8, 9f, 1f, 225, 165, 15)
        disc(px, DUCK_X + 5, duckY - 7, 10f, 1f, 240, 190, 40)
        disc(px, DUCK_X + 3, duckY - 13, 8f, 1f, 190, 25, 25)
        if (!started) text(px)
        frame(px)
        return Frame(w, h, px)
    }

    private fun text(px: ByteArray) {
        for (i in 0 until 8) for (y in 445 until 467) for (x in 0 until 11) {
            if (x < 4 || y < 449) put(px, 118 + i * 16 + x, y, 255, 255, 255)
        }
    }

    private fun frame(px: ByteArray) {
        for (y in 0 until h) for (x in 0 until w) if (x < 24 || x > 336 || y < 49) put(px, x, y, 160, 160, 160)
    }

    private fun disc(px: ByteArray, cx: Float, cy: Float, r: Float, soft: Float, cr: Int, cg: Int, cb: Int) {
        val e = r + soft
        for (y in max(0, (cy - e).toInt())..min(601, (cy + e).toInt())) {
            for (x in max(0, (cx - e).toInt())..min(w - 1, (cx + e).toInt())) {
                val d = kotlin.math.hypot(x - cx, y - cy)
                val a = ((e - d) / (2 * soft)).coerceIn(0f, 1f)
                if (a <= 0) continue
                val o = (y * w + x) * 4
                fun mix(i: Int, c: Int) { px[o + i] = ((px[o + i].toInt() and 255) * (1 - a) + c * a).toInt().toByte() }
                mix(0, cr); mix(1, cg); mix(2, cb)
            }
        }
    }

    private fun put(px: ByteArray, x: Int, y: Int, r: Int, g: Int, b: Int) = Companion.put(px, x, y, r, g, b)

    companion object {
        const val DUCK_X = 118f
        private val TRAIL = intArrayOf(0x4fa080, 0xe07010, 0xf01020, 0xf010d0, 0x3010f0, 0x20c0e0, 0x30b080)

        private fun put(px: ByteArray, x: Int, y: Int, r: Int, g: Int, b: Int) {
            if (x !in 0 until 360 || y !in 0 until 780) return
            val o = (y * 360 + x) * 4
            px[o] = r.toByte(); px[o + 1] = g.toByte(); px[o + 2] = b.toByte(); px[o + 3] = -1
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
        }
    }
}
