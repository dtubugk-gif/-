package app.duckpilot.core

import java.io.File

/** Prints what the vision finds in recorded frames, given as binary PPM files. */
object Replay {
    @JvmStatic fun main(a: Array<String>) {
        var eye: Vision? = null
        for (f in File(a[0]).listFiles()!!.filter { it.extension == "ppm" }.sorted()) {
            val b = f.readBytes()
            val (_, w, h) = String(b, 0, 40, Charsets.ISO_8859_1).split(Regex("\\s+"))
            val n = w.toInt() * h.toInt(); val o = b.size - n * 3
            val px = ByteArray(n * 4)
            for (i in 0 until n) for (k in 0 until 3) px[i * 4 + k] = b[o + i * 3 + k]
            val s = (eye ?: Vision(360, h.toInt()).also { eye = it }).analyze(Frame(360, h.toInt(), px, w.toInt() * 4), null)
            println("${f.name} duck ${if (s.duckVisible) "%.0f".format(s.duckY) else "-"} again ${s.againY} " +
                s.seen.joinToString { "${it.left} ${it.top}-${it.bottom}" })
        }
    }
}
