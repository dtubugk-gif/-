package app.duckpilot.core

/**
 * Reads how many digits follow the word in the "BEST 28" label.
 *
 * The target is 100, so the digit count is all that is needed: three digits means it was reached.
 */
object BestScore {
    // Where the label sits, as fractions of the screen.
    const val X0 = 0.28f; const val X1 = 0.72f
    const val Y0 = 0.092f; const val Y1 = 0.121f

    /** @param argb the label area of a full-resolution screenshot. @return null when unreadable. */
    fun digits(argb: IntArray, w: Int, h: Int): Int? {
        val red = IntArray(w * h) { (argb[it] shr 16) and 255 }
        val sorted = red.sortedArray()
        val back = sorted[sorted.size / 2]
        val ink = sorted[sorted.size * 98 / 100]
        if (ink - back < 40) return null
        val cut = (back + ink) / 2

        // Letters are separate runs of inked columns.
        val runs = ArrayList<IntArray>()
        var start = -1
        for (x in 0..w) {
            val on = x < w && (0 until h).count { red[it * w + x] > cut } >= 3
            if (on && start < 0) start = x
            if (!on && start >= 0) { if (x - start >= 4) runs.add(intArrayOf(start, x)); start = -1 }
        }
        if (runs.size !in 3..12) return null
        val gaps = (1 until runs.size).map { runs[it][0] - runs[it - 1][1] }
        val space = gaps.indices.maxByOrNull { gaps[it] }!!
        val others = gaps.filterIndexed { i, _ -> i != space }
        if (gaps[space] < 5 || gaps[space] < 1.6 * others.max()) return null
        val word = space + 1
        val digits = runs.size - word
        return if (word in 2..8 && digits in 1..5) digits else null
    }
}
