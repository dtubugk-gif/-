# Gravity Maze 2

A marble maze you play by tilting the phone. Hebrew, right to left, made for phones first. It is a separate game: it shares no storage, accounts or server with the first Gravity Maze.

Open `index.html` from any web server (`python3 -m http.server` works). There is nothing to build or install.

## What is in it

- 200 levels: ten worlds of 19 mazes and a monster. Each world brings its own surface or machine: ice, falling tiles and fire, wind and launch pads, portals, keys and timed doors, bumpers and speed strips, darkness and guards, spinning bars, magnets.
- A daily maze (the same for everyone on the same date) and an endless run against the clock.
- 39 balls. 29 are bought with coins, ten are won from the monsters.
- Tilt, finger, mouse, arrow keys or a gamepad. "Level" changes only when the player presses the calibrate button.

## Files

| File | What it does |
| --- | --- |
| `js/sim.js`, `js/boss.js` | The physics and the monster fights. No drawing. |
| `js/levels.js`, `js/seeds.js` | The level maker, and the seeds of the levels that passed. |
| `js/robot.js` | A robot player. It proves levels can be finished, sets target times, draws the hint and plays behind the title. |
| `js/view.js`, `js/worlds.js`, `js/skins.js` | The 3D board, the look of the worlds, the balls. |
| `js/input.js`, `js/audio.js`, `js/game.js` | Controls, sound, and the screens and progress. |

## Checks

`node tools/test.js` runs a quick check. `node tools/test.js 3` lets the robot play all of world 3 (0 to 9).

To make new levels: `node tools/build.js <world>` for each world, `node tools/build.js daily <0-3>`, then `node tools/build.js merge`. Only mazes the robot finishes three different ways, with all stars and no falls, are kept.

Three.js r160 is in `vendor/` (MIT licence).
