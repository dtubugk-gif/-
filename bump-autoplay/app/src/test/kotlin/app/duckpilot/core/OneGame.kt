package app.duckpilot.core

/** Runs a single simulated game, so that many can run side by side: `change seed fps rough`. */
object OneGame : PilotRuns() {
    @JvmStatic fun main(a: Array<String>) { play(a[1].toLong(), a[2].toDouble(), FakeGame.Change.valueOf(a[0]), a[3] == "rough") }
}
