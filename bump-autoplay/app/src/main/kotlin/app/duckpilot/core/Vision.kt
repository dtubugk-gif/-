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
    private val raw = ByteArray(gw * gh)
    private var vote = FloatArray(gw * gh)
    private var prevVote = FloatArray(gw * gh)
    private var softGrid = ByteArray(gw * gh)
    private var carry = 0f
    private var floor = h * 0.772f

    fun reset() {
        prevHard.fill(0)
        prevVote.fill(0f)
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
        if (visible) hidden(dx, dy) { mask[it] = 0 }
        carry += shift / 2
        val moved = carry.toInt()
        carry -= moved
        classify(moved)
        val blobs = ArrayList<Blob>()
        group(hardGrid, true, blobs); group(softGrid, false, blobs)
        // Behind the duck the previous picture, moved along with the scenery, stands in for the camera.
        if (visible) hidden(dx, dy) {
            val known = it % gw + moved < gw
            hardGrid[it] = if (known) prevHard[it + moved] else 0
            vote[it] = if (known) prevVote[it + moved] else 0f
            softGrid[it] = 0
        }
        val clear = distance()
        val t = prevHard; prevHard = hardGrid; hardGrid = t
        val v = prevVote; prevVote = vote; vote = v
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

    /**
     * Decides for every covered cell whether it belongs to a sharp cloud or a blurred one.
     *
     * Each cell asks the edges directly left, right, above and below it. Clouds often overlap, so
     * judging a whole connected shape at once would turn walls into scenery and scenery into walls.
     * Verdicts are averaged with the neighbours and with the previous frame.
     */
    private fun classify(moved: Int) {
        raw.fill(0)
        for (gy in 0 until gh) scan(gy * gw, gw, 1) { at, dir -> edge(at * 2, gy * 2, dir, 0) }
        for (gx in 0 until gw) scan(gx, gh, gw) { at, dir -> edge(gx * 2, at * 2, 0, dir) }
        hardGrid.fill(0); softGrid.fill(0)
        for (gy in 0 until gh) for (gx in 0 until gw) {
            val o = gy * gw + gx
            if (mask[o].toInt() == 0) { vote[o] = 0f; continue }
            var sum = 0; var n = 0
            for (j in -2..2) for (i in -2..2) {
                val y = gy + j * 2; val x = gx + i * 2
                if (y !in 0 until gh || x !in 0 until gw) continue
                val q = y * gw + x
                if (mask[q].toInt() != 0) { sum += raw[q]; n++ }
            }
            val now = sum.toFloat() / n
            val old = if (gx + moved < gw) prevVote[o + moved] else 0f
            // Something clearly seen as a wall stays one for a while, even if a blur drifts over it.
            val k = if (old > 0.8f && now < old) 0.06f else 0.3f
            val v = if (old == 0f) now else old + (now - old) * k
            vote[o] = v
            // Undecided counts as a wall.
            if (v > -0.8f) hardGrid[o] = 1 else softGrid[o] = 1
        }
    }

    /** Walks one row or column and gives each covered stretch the verdict of its two ends. */
    private inline fun scan(base: Int, len: Int, step: Int, judge: (Int, Int) -> Int) {
        var i = 0
        while (i < len) {
            if (mask[base + i * step].toInt() == 0) { i++; continue }
            val a = i
            while (i < len && mask[base + i * step].toInt() != 0) i++
            val v = judge(a, -1) + judge(i - 1, 1)
            for (k in a until i) { val o = base + k * step; raw[o] = (raw[o] + v).toByte() }
        }
    }

    /** Collects connected cells of [grid]; specks are dropped from it. */
    private fun group(grid: ByteArray, hard: Boolean, out: MutableList<Blob>) {
        label.fill(0)
        for (s in grid.indices) {
            if (grid[s].toInt() == 0 || label[s] != 0) continue
            var sp = 0; var end = 0
            var l = gw; var r = 0; var t = gh; var b = 0
            stack[end++] = s; label[s] = 1
            while (sp < end) {
                val p = stack[sp++]
                val x = p % gw; val y = p / gw
                if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y
                for (d in 0 until 4) {
                    val q = when (d) { 0 -> p - 1; 1 -> p + 1; 2 -> p - gw; else -> p + gw }
                    if (q in grid.indices && grid[q].toInt() != 0 && label[q] == 0) { label[q] = 1; stack[end++] = q }
                }
            }
            if (end < 40) { for (i in 0 until end) grid[stack[i]] = 0; continue }
            out.add(Blob(l * 2, r * 2 + 1, t * 2, b * 2 + 1, hard))
        }
    }

    /**
     * Looks across a cloud's edge at (x, y), where (dx, dy) points out to the sky, and compares the
     * steepest 4 px with the whole transition. @return 1 sharp, -1 blurred, 0 can't tell
     */
    private fun edge(x: Int, y: Int, dx: Int, dy: Int): Int {
        val ax = x - dx * 9; val zx = x + dx * 9
        val ay = y - dy * 9; val zy = y + dy * 9
        if (min(ax, zx) < left || max(ax, zx) >= right - 1) return 0
        if (min(ay, zy) < top || max(ay, zy) >= floor.toInt() - 2) return 0
        val total = level(zx, zy) - level(ax, ay)
        if (total < 60) return 0
        var steep = 0
        for (i in -9..5) {
            val d = level(x + dx * (i + 4), y + dy * (i + 4)) - level(x + dx * i, y + dy * i)
            if (d > steep) steep = d
        }
        return if (steep * 100 >= total * 62) 1 else -1
    }

    private fun level(x: Int, y: Int): Int {
        val o = y * w + x
        return (blue[o] + blue[o + 1] + blue[o + w] + blue[o + w + 1]) / 4
    }

    /** Visits every cell the trail (which can bend, so at any height), duck or sticker may cover. */
    private inline fun hidden(dx: Float, dy: Float, visit: (Int) -> Unit) {
        val u = w / 360f
        val behind = ((dx - 21 * u) / 2).toInt()
        val duckEnd = ((dx + 27 * u) / 2).toInt()
        val stickerEnd = ((dx + 72 * u) / 2).toInt()
        for (y in 0 until gh) {
            val d = y * 2 - dy
            val end = if (d in -80 * u..-30 * u) stickerEnd else if (d in -30 * u..30 * u) duckEnd else behind
            for (x in 0..min(end, gw - 1)) visit(y * gw + x)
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
