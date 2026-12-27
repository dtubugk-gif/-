/* Chooses the levels. node tools/build.js 3      -> world 3
                      node tools/build.js daily 0 -> a quarter of the daily mazes
                      node tools/build.js merge   -> writes js/seeds.js
   A maze gets in only if the robot player collects all three stars and reaches the goal without a fall, three times, in three ways. */
const fs = require('fs'), os = require('os'), path = require('path'); require('../js/sim.js'); require('../js/robot.js'); require('../js/levels.js');
const { Levels, robotPlay } = globalThis, tmp = path.join(os.tmpdir(), 'gm2'); fs.mkdirSync(tmp, { recursive: true });
const RUNS = [{ speed: 3 }, { speed: 2.4, jitter: .25, t0: 1.1 }, { speed: 3.3, jitter: .15, t0: 2.3 }];
function test(m) { let t = 0; for (const r of RUNS) { const o = robotPlay(m, Object.assign({ falls: 0, limit: 75 }, r)); if (!o.won || o.stars < 3) return 0; t = Math.max(t, o.time); } return t; }
const KEYS = ['crumble', 'vents', 'wind', 'pads', 'portals', 'gates', 'doors', 'spinners', 'boosts', 'patrols', 'magnets', 'bumpers'];
function score(m, w, n) { const r = Levels.recipe(w, n); let s = Math.min(3, m.len / Math.sqrt(m.cells)) * 2, k = 0, h = 0; for (const f of KEYS) if (r[f]) { k++; h += Math.min(1, m[f].length / r[f]); } s += k ? 5 * h / k : 0; s += Math.min(1, m.holes.length / (r.holes || 1)) * 3; const q = m.stars.concat([m.start, m.goal]); let d = 9; for (let i = 0; i < 5; i++) for (let j = 0; j < i; j++) d = Math.min(d, Math.hypot(q[i][0] - q[j][0], q[i][1] - q[j][1])); return s + Math.min(3, d); }
function best(w, n, base, want) { let b = null, ok = 0, tried = 0; for (let s = 0; s < 400 && ok < want; s++) { const seed = base + s * 104729; const m = Levels.make({ w, n, seed }); if (!m) continue; tried++; const t = test(m); if (!t) continue; ok++; const v = score(m, w, n); if (!b || v > b.v) b = { v, seed, t }; } return Object.assign(b || {}, { ok, tried }); }
const [a, q] = process.argv.slice(2);
if (a === 'merge') {
  const main = [], daily = [], rd = f => JSON.parse(fs.readFileSync(path.join(tmp, f))); for (let w = 0; w < 10; w++) main.push(...rd(w + '.json')); for (let i = 0; i < 4; i++) daily.push(...rd('d' + i + '.json'));
  daily.sort((x, y) => x[4] - y[4]); const mix = daily.map(d => d.slice(0, 4)); fs.writeFileSync(path.join(__dirname, '../js/seeds.js'), `/* Written by tools/build.js. main: [seed, target seconds]. extra: [world, level, seed, target seconds]. The robot player has finished every one of these. */\n(typeof window !== 'undefined' ? window : globalThis).LEVEL_SEEDS = ${JSON.stringify({ main, extra: mix })};\n`); console.log(main.filter(Boolean).length, 'levels', mix.length, 'extra');
} else if (a === 'daily') {
  const out = []; for (let i = +q; i < 368; i += 4) { const w = i % 10, n = 2 + (i * 7) % 17, b = best(w, n, 900001 + i * 7919, 2); if (b.seed === undefined) console.log('none', w, n); else out.push([w, n, b.seed, Math.ceil(b.t * 1.35), n + w * .8]); } fs.writeFileSync(path.join(tmp, 'd' + q + '.json'), JSON.stringify(out)); console.log('daily', q, out.length);
} else {
  const w = +a, out = []; let line = ''; for (let n = 0; n < 19; n++) { const b = best(w, n, 1000 + w * 7919 + n * 131, 7); if (b.seed === undefined) { console.log('NONE', w, n, b.tried); out.push(null); } else { out.push([b.seed, Math.ceil(b.t * 1.35)]); line += ` ${b.ok}/${b.tried}`; } } out.push([0, 0]); fs.writeFileSync(path.join(tmp, w + '.json'), JSON.stringify(out)); console.log(w, line);
}
