package app.duckpilot.core

import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File

/** Runs on a real screenshot saved as binary PPM: BUMP_SCREENSHOT=/path/to/shot.ppm gradle test */
class ScreenshotTest {
    private class Img(val width: Int, val height: Int, val rgb: IntArray)

    private fun shot(): Img {
        val path = System.getenv("BUMP_SCREENSHOT")
        assumeTrue("BUMP_SCREENSHOT not set", path != null)
        val b = File(path!!).readBytes()
        val w: Int; val h: Int
        String(b, 0, 40, Charsets.ISO_8859_1).split(Regex("\\s+")).let { w = it[1].toInt(); h = it[2].toInt() }
        val o = b.size - w * h * 3
        fun c(i: Int) = b[o + i].toInt() and 255
        return Img(w, h, IntArray(w * h) { (c(it * 3) shl 16) or (c(it * 3 + 1) shl 8) or c(it * 3 + 2) })
    }

    /** Bilinear, reading only 2x2 pixels as the phone's compositor does. */
    private fun sample(m: Img, x: Float, y: Float, shift: Int): Int {
        val x0 = x.toInt().coerceIn(0, m.width - 2); val y0 = y.toInt().coerceIn(0, m.height - 2)
        val fx = x - x0; val fy = y - y0
        fun p(i: Int, j: Int) = (m.rgb[(y0 + j) * m.width + x0 + i] shr shift) and 255
        return ((p(0, 0) * (1 - fx) + p(1, 0) * fx) * (1 - fy) + (p(0, 1) * (1 - fx) + p(1, 1) * fx) * fy).toInt()
    }

    @Test
    fun findsDuckGroundAndClouds() {
        val img = shot()
        val h = Vision.WIDTH * img.height / img.width
        val k = img.width / Vision.WIDTH.toFloat()
        val px = ByteArray(Vision.WIDTH * h * 4)
        for (y in 0 until h) for (x in 0 until Vision.WIDTH) for (i in 0 until 3) {
            px[(y * Vision.WIDTH + x) * 4 + i] = sample(img, (x + 0.5f) * k - 0.5f, (y + 0.5f) * k - 0.5f, 16 - 8 * i).toByte()
        }
        val s = Vision(Vision.WIDTH, h).analyze(Frame(Vision.WIDTH, h, px), 0f)
        println("duck ${s.duckVisible} ${s.duckX},${s.duckY} floor ${s.floorY}")
        s.blobs.forEach { println("blob x ${it.left}..${it.right} y ${it.top}..${it.bottom} hard=${it.hard}") }
        assertTrue(s.duckVisible)
        assertEquals(118f, s.duckX, 6f)
        assertEquals(357f, s.duckY, 6f)
        assertEquals(602f, s.floorY, 8f)
        assertTrue("sharp cloud", s.blobs.any { it.hard && it.left in 225..235 && it.top < 280 })
        assertTrue("blurred cloud", s.blobs.any { !it.hard && it.right in 95..125 && it.bottom < 280 })
        assertEquals("nothing else is an obstacle", 1, s.blobs.count { it.hard && it.left > 160 })
    }

    @Test
    fun countsDigitsOfBest() {
        val img = shot()
        val x0 = (img.width * BestScore.X0).toInt(); val x1 = (img.width * BestScore.X1).toInt()
        val y0 = (img.height * BestScore.Y0).toInt(); val y1 = (img.height * BestScore.Y1).toInt()
        val w = x1 - x0; val h = y1 - y0
        val px = IntArray(w * h) { img.rgb[(y0 + it / w) * img.width + x0 + it % w] }
        assertEquals(2, BestScore.digits(px, w, h))
        // The same label with its last digit drawn once more, as "BEST 288".
        val from = 440 + 146 - x0; val step = 23
        val wide = px.copyOf()
        for (y in 0 until h) for (x in 0 until step) wide[y * w + from + step + x] = px[y * w + from + x]
        assertEquals(3, BestScore.digits(wide, w, h))
    }
}
