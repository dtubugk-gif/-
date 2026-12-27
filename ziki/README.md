# זיקי (Ziki): 3D games that teach a Hebrew-speaking child English

`dist/index.html` is the whole app: one offline HTML file. Double-click it, or host it anywhere.

- `src/engine.js`: what adapts to the child (spaced repetition, difficulty, pacing, confusions). Pure logic.
- `src/games.js`: the 3D games. `src/coaster.js`: the roller coaster. `src/ziki.js`: the character. `src/stage.js`: renderer and materials.
- `src/app.js`: screens, input, HUD, parents' area. `src/data.js`: words and sentences.
- `npm install && npm run build` rebuilds `dist/index.html`.
- `npm test` runs simulated learners. `node test/play.cjs - coaster run space catch tower lava` and `node test/flow.cjs <shotDir>` need Playwright.
- `tools/make_audio.py` regenerates the voice clips; `tools/check_audio.py` transcribes them to find unclear ones.

Progress is stored only in the browser (`localStorage`); the app makes no network requests.
Credits: three.js (MIT), Fredoka and Noto Color Emoji (OFL 1.1), voice by Kokoro-82M (Apache-2.0).
