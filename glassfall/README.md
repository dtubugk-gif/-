# Glassfall

A 3D marble run logic puzzle game, inspired by tower and marble maze board games. Place and turn coloured glass towers so the marble rolls from the start tower into the dish.

Open `index.html` in a browser. There is nothing to build or install.

- `js/engine.js`: marble rules, solver and puzzle generator (no graphics)
- `js/track.js`: turns a run into a timed marble path
- `js/levels.js`: the 60 campaign puzzles, written by `tools/build-levels.js`
- `js/world.js`: 3D drawing. `js/audio.js`: sound. `js/game.js`: screens, controls, saving
- `vendor/three.min.js`: three.js 0.160.1 (MIT, see `three.LICENSE`)

```
node tools/test.js          # checks rules, puzzles and paths
node tools/build-levels.js  # makes a new set of campaign puzzles
```

`build-levels.js` replaces every campaign puzzle, so stars already saved would point at different ones.
