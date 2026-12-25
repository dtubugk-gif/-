package app.duckpilot.core

import kotlin.math.max
import kotlin.math.min

/** One captured screen, RGBA, scaled so that [w] is [Vision.WIDTH]. */
class Frame(val w: Int, val h: Int, val rgba: ByteArray, val stride: Int = w * 4)

/** A cloud (or anything else that is not sky) seen in the play area. */
class Blob(val left: Int, val right: Int, val top: Int, val bottom: Int, val hard: Boolean)

/** What one frame shows. All coordinates are in frame pixels. */
class Scene(
    val duckVisible: Boolean,
    val duckX: Float,
    val duckY: Float,
    val floorY: Float,
    val ceilY: Float,
    val blobs: List<Blob>,
    /** Distance, in frame pixels, to the closest in-focus obstacle. Half resolution, row major. */
    val clearance: FloatArray,
    /** Non-zero where an out-of-focus cloud is drawn. Half resolution. */
    val soft: ByteArray,
    val gridW: Int,
    val gridH: Int,
)

/**
 * Finds the duck, the ground and the clouds.
 *
 * Sky is the only strongly blue thing on screen (blue minus red is above ~90 everywhere, and near 0
 * on clouds), so obstacles are "whatever is not sky" rather than a specific sprite. Clouds in front
 * of or behind the duck's plane are drawn blurred; they are told apart by how wide their edge is.
 */
class Vision(private val w: Int, private val h: Int) {
    private val gw = w / 2
    private val gh = h / 2
    private val left = (w * 0.075f).toInt()
    private val right = (w * 0.925f).toInt()
    private val top = (h * 0.075f).toInt()
    private val blue = ShortArray(w * h)
    private val mask = ByteArray(gw * gh)
    private val tmp = ByteArray(gw * gh)
    private val label = IntArray(gw * gh)
    private val stack = IntArray(gw * gh)
    private var hardGrid = ByteArray(gw * gh)
    private var prevHard = ByteArray(gw * gh)
    private var softGrid = ByteArray(gw * gh)
    private var carry = 0f
    private var floor = h * 0.772f

    fun reset() {
        prevHard.fill(0)
        carry = 0f
        floor = h * 0.772f
    }

    /** @param shift how far, in frame pixels, the obstacles moved left since the previous call. */
    fun analyze(f: Frame, shift: Float): Scene {
        val px = f.rgba
        val lastRow = min(h - 1, (h * 0.82f).toInt())
        for (y in top..lastRow) {
            var i = y * f.stride + left * 4
            var o = y * w + left
            for (x in left until right) {
                blue[o++] = ((px[i + 2].toInt() and 255) - (px[i].toInt() and 255)).toShort()
                i += 4
            }
        }
        findFloor()

        // Duck: yellow pixels in the column band it is pinned to.
        val x0 = (w * 0.26f).toInt()
        val x1 = (w * 0.41f).toInt()
        var bestN = 0; var bestSx = 0L; var bestSy = 0L
        var n = 0; var sx = 0L; var sy = 0L; var gap = 0
        for (y in top..min(lastRow, (floor + 8).toInt())) {
            var c = 0; var rx = 0
            var i = y * f.stride + x0 * 4
            for (x in x0 until x1) {
                val r = px[i].toInt() and 255
                val g = px[i + 1].toInt() and 255
                val b = px[i + 2].toInt() and 255
                if (r > 140 && g * 100 > r * 58 && g < r && b < 100 && r - b > 90) { c++; rx += x }
                i += 4
            }
            if (c >= 5) {
                n += c; sx += rx; sy += c.toLong() * y; gap = 0
            } else if (++gap > 5) {
                if (n > bestN) { bestN = n; bestSx = sx; bestSy = sy }
                n = 0; sx = 0; sy = 0
            }
        }
        if (n > bestN) { bestN = n; bestSx = sx; bestSy = sy }
        val visible = bestN >= w * w / 650
        val dx = if (visible) bestSx.toFloat() / bestN else w * 0.33f
        // The red hat is not counted, so the yellow centroid sits a little below the sprite centre.
        val dy = if (visible) bestSy.toFloat() / bestN - w * 0.011f else h * 0.45f

        buildMask()
        open(2)
        val blobs = split()
        if (visible) patchBehindDuck(dx, dy, shift)
        val clear = distance()
        val t = prevHard; prevHard = hardGrid; hardGrid = t
        return Scene(visible, dx, dy, floor, top + 0f, blobs, clear, softGrid.copyOf(), gw, gh)
    }

    /** The ground is the lowest place where a good part of the row is still sky. */
    private fun findFloor() {
        val lo = (h * 0.70f).toInt()
        val hi = (h * 0.81f).toInt()
        var y = hi
        while (y > lo) {
            var c = 0
            val o = y * w
            for (x in left until right) if (blue[o + x] > SKY) c++
            if (c * 2 > right - left) break
            y--
        }
        if (y > lo) floor += (y - floor) * 0.1f
    }

    private fun buildMask() {
        mask.fill(0)
        val yEnd = min(gh, (floor / 2).toInt() - 1)
        for (gy in top / 2 + 1 until yEnd) {
            val a = gy * 2 * w
            for (gx in left / 2 + 1 until right / 2) {
                val o = a + gx * 2
                // Averaging two rows evens out the CRT scan lines.
                val v = blue[o] + blue[o + 1] + blue[o + w] + blue[o + w + 1]
                if (v < SKY * 4) mask[gy * gw + gx] = 1
            }
        }
    }

    /** Morphological opening: removes thin things such as "Tap to flap" and keeps cloud-sized ones. */
    private fun open(r: Int) {
        sweep(mask, tmp, r, true, horizontal = true); sweep(tmp, mask, r, true, horizontal = false)
        sweep(mask, tmp, r, false, horizontal = true); sweep(tmp, mask, r, false, horizontal = false)
    }

    private fun sweep(src: ByteArray, dst: ByteArray, r: Int, erode: Boolean, horizontal: Boolean) {
        val len = if (horizontal) gw else gh
        val lines = if (horizontal) gh else gw
        val step = if (horizontal) 1 else gw
        val lineStep = if (horizontal) gw else 1
        // Past the play area counts as "same as the edge", so clouds entering from the right survive.
        val a = if (horizontal) left / 2 + 1 else top / 2 + 1
        val b = if (horizontal) right / 2 - 1 else min(gh, (floor / 2).toInt() - 1) - 1
        for (l in 0 until lines) {
            val base = l * lineStep
            for (i in 0 until len) {
                val o = base + i * step
                if (i < a || i > b) { dst[o] = 0; continue }
                var v = if (erode) 1 else 0
                for (k in max(a, i - r)..min(b, i + r)) {
                    val s = src[base + k * step].toInt()
                    if (erode) { if (s == 0) { v = 0; break } } else if (s != 0) { v = 1; break }
                }
                dst[o] = v.toByte()
            }
        }
    }

    private fun split(): List<Blob> {
        label.fill(0); hardGrid.fill(0); softGrid.fill(0)
        val out = ArrayList<Blob>()
        var id = 0
        for (s in mask.indices) {
            if (mask[s].toInt() == 0 || label[s] != 0) continue
            id++
            var sp = 0; var count = 0
            var l = gw; var r = 0; var t = gh; var b = 0
            stack[sp++] = s; label[s] = id
            while (sp > 0) {
                val p = stack[--sp]
                count++
                val x = p % gw; val y = p / gw
                if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y
                for (d in 0 until 4) {
                    val q = when (d) { 0 -> p - 1; 1 -> p + 1; 2 -> p - gw; else -> p + gw }
                    if (q in mask.indices && mask[q].toInt() != 0 && label[q] == 0) { label[q] = id; stack[sp++] = q }
                }
            }
            if (count < 60) continue
            val hard = isSharp(id, l, r, t, b)
            val g = if (hard) hardGrid else softGrid
            for (y in t..b) for (x in l..r) if (label[y * gw + x] == id) g[y * gw + x] = 1
            out.add(Blob(l * 2, r * 2 + 1, t * 2, b * 2 + 1, hard))
        }
        return out
    }

    /** Compares the steepest 4 px of each side edge with the whole transition from sky to cloud. */
    private fun isSharp(id: Int, l: Int, r: Int, t: Int, b: Int): Boolean {
        var sharp = 0; var blurred = 0
        for (gy in t..b) {
            var a = l
            while (a <= r && label[gy * gw + a] != id) a++
            if (a > r) continue
            var c = r
            while (label[gy * gw + c] != id) c--
            when (edge(gy * 2, a * 2, -1)) { 1 -> sharp++; -1 -> blurred++ }
            when (edge(gy * 2, c * 2 + 1, 1)) { 1 -> sharp++; -1 -> blurred++ }
        }
        return sharp + blurred < 4 || sharp * 5 >= (sharp + blurred) * 2
    }

    private fun edge(y: Int, x: Int, dir: Int): Int {
        val a = x - dir * 9
        val z = x + dir * 9
        if (min(a, z) < left || max(a, z) >= right) return 0
        val total = level(y, z) - level(y, a)
        if (total < 60) return 0
        var steep = 0
        var i = -9
        while (i + 4 <= 9) {
            steep = max(steep, level(y, x + dir * (i + 4)) - level(y, x + dir * i))
            i++
        }
        return if (steep * 100 >= total * 62) 1 else -1
    }

    private fun level(y: Int, x: Int): Int = (blue[y * w + x] + blue[(y + 1) * w + x]) / 2

    /**
     * The duck, its trail and the speed sticker above it hide whatever is behind them. There the
     * previous picture, moved along with the scenery, is used in place of what the camera sees.
     */
    private fun patchBehindDuck(dx: Float, dy: Float, shift: Float) {
        carry += shift / 2
        val s = carry.toInt()
        carry -= s
        val u = w / 360f
        fill(0f, dx + 27 * u, dy - 30 * u, dy + 30 * u, s)
        fill(dx - 45 * u, dx + 72 * u, dy - 80 * u, dy - 30 * u, s)
    }

    private fun fill(x0: Float, x1: Float, y0: Float, y1: Float, s: Int) {
        for (y in max(0, (y0 / 2).toInt())..min(gh - 1, (y1 / 2).toInt())) {
            for (x in max(0, (x0 / 2).toInt())..min(gw - 1, (x1 / 2).toInt())) {
                val from = x + s
                hardGrid[y * gw + x] = if (from < gw) prevHard[y * gw + from] else 0
                softGrid[y * gw + x] = 0
            }
        }
    }

    /** Two-pass chamfer distance transform. */
    private fun distance(): FloatArray {
        val d = FloatArray(gw * gh) { if (hardGrid[it].toInt() != 0) 0f else 1e4f }
        for (y in 0 until gh) for (x in 0 until gw) {
            val o = y * gw + x
            var v = d[o]
            if (v == 0f) continue
            if (x > 0) v = min(v, d[o - 1] + 2f)
            if (y > 0) {
                v = min(v, d[o - gw] + 2f)
                if (x > 0) v = min(v, d[o - gw - 1] + 2.83f)
                if (x < gw - 1) v = min(v, d[o - gw + 1] + 2.83f)
            }
            d[o] = v
        }
        for (y in gh - 1 downTo 0) for (x in gw - 1 downTo 0) {
            val o = y * gw + x
            var v = d[o]
            if (v == 0f) continue
            if (x < gw - 1) v = min(v, d[o + 1] + 2f)
            if (y < gh - 1) {
                v = min(v, d[o + gw] + 2f)
                if (x < gw - 1) v = min(v, d[o + gw + 1] + 2.83f)
                if (x > 0) v = min(v, d[o + gw - 1] + 2.83f)
            }
            d[o] = v
        }
        return d
    }

    companion object {
        const val WIDTH = 360
        private const val SKY = 45
    }
}
