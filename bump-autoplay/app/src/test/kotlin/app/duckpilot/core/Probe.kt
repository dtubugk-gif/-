package app.duckpilot.core

/** Prints what the pilot sees and does: seed, layout, target score, frames per second. */
object Probe {
    @JvmStatic fun main(a: Array<String>) {
        val g = FakeGame(a[0].toLong(), FakeGame.Layout.valueOf(a[1])); val p = Pilot(360, 780)
        var tr = 0L; var tp = 0L; var n = 0
        val fps = a.getOrElse(3) { "60" }.toDouble()
        while (!g.dead && g.score < a[2].toInt()) {
            g.advance(g.time + 1 / fps)
            val t0 = System.nanoTime(); val f = g.render(); val t1 = System.nanoTime()
            val s = p.onFrame(f, g.time, g.time + 0.02, true); val t2 = System.nanoTime()
            tr += t1 - t0; tp += t2 - t1; n++
            if (s.tap) g.tap(g.time + 0.02)
            if (n % (fps / 5).toInt() == 0 && g.started) println("%.2f y %.0f v %.0f safe %.2f scroll %.0f/%.0f lag %.3f %s".format(g.time, p.physics.y, p.physics.v, p.safeFor, p.scroll.speed, g.speed, p.physics.params.latency,
                s.scene.blobs.joinToString(" ") { "${it.left}-${it.right}:${it.top}-${it.bottom}${if (it.hard) "H" else "s"}" }))
        }
        println("score ${g.score} dead ${g.dead}; per frame render ${tr / n / 1000}us pilot ${tp / n / 1000}us")
    }
}
