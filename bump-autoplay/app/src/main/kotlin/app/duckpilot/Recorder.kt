package app.duckpilot

import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.os.Handler
import android.os.HandlerThread
import android.provider.MediaStore
import app.duckpilot.core.Frame
import app.duckpilot.core.Pilot
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/**
 * Keeps the last few seconds of a round and writes them to Downloads when the duck crashes, so the
 * crash can be looked at afterwards. Only the best round since pressing play is kept. Nothing leaves
 * the phone unless the user shares the file.
 */
class Recorder(private val context: Context) {
    private class Shot(val t: Double, val jpeg: ByteArray)

    private val handler = Handler(HandlerThread("recorder").apply { start() }.looper)
    private val shots = ArrayDeque<Shot>()
    /** Pictures of baguettes that could not be made sense of, from the whole round. */
    private val puzzles = ArrayDeque<Shot>()
    private val rows = ArrayDeque<String>()
    private var lastShot = 0.0
    @Volatile private var busy = false
    private var best = -1

    fun newSession() { handler.post { best = -1; rows.clear(); shots.clear(); puzzles.clear() } }

    fun add(f: Frame, t: Double, s: Pilot.Step, p: Pilot) {
        val q = p.physics
        val row = "%.4f,%s,%.1f,%.1f,%.0f,%b,%.0f,%.0f,%.3f,%.0f,%.2f,%d,%s,%s".format(
            java.util.Locale.US, t, s.phase, s.scene.duckY, q.y, q.v, s.tap != Pilot.Tap.NONE, q.params.gravity, q.params.flap,
            q.params.latency, p.course.speed, p.safeFor, p.course.passed,
            p.course.gates.joinToString(" ") { "%.0f:%.0f:%.0f".format(java.util.Locale.US, it.left, it.top, it.bottom) },
            s.scene.seen.joinToString(" ") { "${it.left?.toInt()}:${it.top?.toInt()}:${it.bottom?.toInt()}" })
        var copy: ByteArray? = null
        if (t - lastShot > 0.08 && !busy) { lastShot = t; busy = true; copy = f.rgba.copyOf(f.stride * f.h) }
        val puzzled = p.course.puzzled
        val w = f.stride / 4; val h = f.h
        handler.post {
            rows.addLast(row); if (rows.size > 1500) rows.removeFirst()
            if (copy != null) {
                val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                bmp.copyPixelsFromBuffer(ByteBuffer.wrap(copy))
                val out = ByteArrayOutputStream()
                bmp.compress(Bitmap.CompressFormat.JPEG, 70, out)
                bmp.recycle()
                val shot = Shot(t, out.toByteArray())
                shots.addLast(shot); if (shots.size > 90) shots.removeFirst()
                if (puzzled) { puzzles.addLast(shot); if (puzzles.size > 60) puzzles.removeFirst() }
                busy = false
            }
        }
    }

    fun save(score: Int) = handler.post {
        if (rows.size < 60 || score < best) { rows.clear(); shots.clear(); puzzles.clear(); return@post }
        best = score
        runCatching {
            val db = context.contentResolver
            val prefs = context.getSharedPreferences("recorder", Context.MODE_PRIVATE)
            prefs.getString("uri", null)?.let { old -> runCatching { db.delete(Uri.parse(old), null, null) } }
            val uri = db.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, "duck-pilot-best-round-$score.zip")
                put(MediaStore.Downloads.MIME_TYPE, "application/zip")
            })!!
            ZipOutputStream(db.openOutputStream(uri)!!).use { zip ->
                zip.putNextEntry(ZipEntry("log.csv"))
                zip.write("t,phase,seenY,y,v,tap,gravity,flap,latency,scroll,safeFor,score,gates,seen\n".toByteArray())
                zip.write(rows.joinToString("\n").toByteArray())
                zip.closeEntry()
                for (s in (puzzles + shots).distinct()) {
                    zip.putNextEntry(ZipEntry("%.3f.jpg".format(java.util.Locale.US, s.t)))
                    zip.write(s.jpeg); zip.closeEntry()
                }
            }
            prefs.edit().putString("uri", uri.toString()).apply()
        }
        rows.clear(); shots.clear(); puzzles.clear()
    }

    companion object {
        fun lastCrash(context: Context): Uri? =
            context.getSharedPreferences("recorder", Context.MODE_PRIVATE).getString("uri", null)?.let(Uri::parse)
    }
}
