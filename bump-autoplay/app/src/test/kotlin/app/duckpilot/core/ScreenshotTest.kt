package app.duckpilot.core

import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.awt.RenderingHints
import java.awt.image.BufferedImage
import java.io.File
import javax.imageio.ImageIO

/** Runs on a real screenshot: BUMP_SCREENSHOT=/path/to/image ./gradlew test */
class ScreenshotTest {
    private fun shot(): BufferedImage {
        val path = System.getenv("BUMP_SCREENSHOT")
        assumeTrue("BUMP_SCREENSHOT not set", path != null)
        return ImageIO.read(File(path!!))
    }

    @Test
    fun findsDuckGroundAndClouds() {
        val img = shot()
        val h = Vision.WIDTH * img.height / img.width
        val small = BufferedImage(Vision.WIDTH, h, BufferedImage.TYPE_INT_RGB)
        small.createGraphics().apply {
            setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR)
            drawImage(img, 0, 0, Vision.WIDTH, h, null)
        }
        val px = ByteArray(Vision.WIDTH * h * 4)
        for (y in 0 until h) for (x in 0 until Vision.WIDTH) {
            val c = small.getRGB(x, y); val o = (y * Vision.WIDTH + x) * 4
            px[o] = (c shr 16).toByte(); px[o + 1] = (c shr 8).toByte(); px[o + 2] = c.toByte(); px[o + 3] = -1
        }
        val s = Vision(Vision.WIDTH, h).analyze(Frame(Vision.WIDTH, h, px), 0f)
        println("duck ${s.duckVisible} ${s.duckX},${s.duckY} floor ${s.floorY}")
        s.blobs.forEach { println("blob x ${it.left}..${it.right} y ${it.top}..${it.bottom} hard=${it.hard}") }
        assertTrue(s.duckVisible)
        assertEquals(118f, s.duckX, 6f)
        assertEquals(357f, s.duckY, 6f)
        assertEquals(602f, s.floorY, 8f)
        assertTrue("sharp cloud", s.blobs.any { it.hard && it.left in 225..235 && it.top < 280 })
        assertTrue("blurred cloud", s.blobs.any { !it.hard && it.left < 40 && it.right in 95..125 })
        assertEquals("nothing else is an obstacle", 1, s.blobs.count { it.hard && it.left > 160 })
    }

    @Test
    fun countsDigitsOfBest() {
        val img = shot()
        val x0 = (img.width * BestScore.X0).toInt(); val x1 = (img.width * BestScore.X1).toInt()
        val y0 = (img.height * BestScore.Y0).toInt(); val y1 = (img.height * BestScore.Y1).toInt()
        val w = x1 - x0; val h = y1 - y0
        val px = img.getRGB(x0, y0, w, h, null, 0, w)
        assertEquals(2, BestScore.digits(px, w, h))
        // The same label with its last digit drawn once more, as "BEST 288".
        val from = 440 + 146 - x0; val step = 21
        val wide = px.copyOf()
        for (y in 0 until h) for (x in 0 until step) wide[y * w + from + step + x] = px[y * w + from + x]
        assertEquals(3, BestScore.digits(wide, w, h))
    }
}
