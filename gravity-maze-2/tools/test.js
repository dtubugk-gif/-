/* node tools/test.js            quick check (about 20 seconds)
   node tools/test.js 3          the robot plays every maze of world 3
   Everything here runs without a browser. */
const path = require('path'), D = path.join(__dirname, '..', 'js'); global.window = global; global.addEventListener = () => {}; for (const f of ['seeds', 'sim', 'boss', 'robot', 'levels', 'input']) require(path.join(D, f + '.js'));
let bad = 0, n = 0; const ok = (t, name, more) => { n++; if (!t) { bad++; console.log('FAIL', name, more || ''); } };
const world = process.argv[2];
if (world !== undefined) { for (let i = +world * 20; i < +world * 20 + 20; i++) { const m = Levels.get(i), r = robotPlay(m, { limit: 150 }); ok(r.won && (m.boss || r.stars === 3), 'level ' + (i + 1), JSON.stringify({ won: r.won, stars: r.stars, falls: r.falls })); } }
else {
  for (let i = 0; i < 200; i++) { const m = Levels.get(i); ok(m && m.start && (m.goal || m.boss), 'level exists ' + i); ok(m.boss || m.stars.length === 3, 'three stars ' + i); ok(m.boss || m.par >= 8, 'target time ' + i); ok(!m.holes.some(h => Math.hypot(h[0] - m.start[0], h[1] - m.start[1]) < .7), 'no hole under the start ' + i); }
  ok(JSON.stringify(Levels.get(57).stars) === JSON.stringify(Levels.get(57).stars), 'the same level every time'); ok(LEVEL_SEEDS.extra.length > 300, 'mazes for the daily and endless games');
  { // browsers sort in different orders and round hypot differently. The mazes must not care, or players get mazes nobody checked
    const text = m => JSON.stringify(m, (k, v) => v && v.buffer ? Array.from(v) : v), all = () => { const o = []; for (let i = 0; i < 200; i++) o.push(text(Levels.get(i))); for (const e of LEVEL_SEEDS.extra) o.push(text(Levels.remix(e[0], e[1], e[2]))); return o; }, a = all(), sort = Array.prototype.sort, hyp = Math.hypot;
    Array.prototype.sort = function (f) { for (let i = 1; i < this.length; i++) for (let j = i; j > 0 && f(this[j], this[j - 1]) < 0; j--) [this[j], this[j - 1]] = [this[j - 1], this[j]]; return this; }; Math.hypot = (...v) => hyp(...v) * (1 + 2e-16);
    const b = all(); Array.prototype.sort = sort; Math.hypot = hyp; ok(a.every((x, i) => x === b[i]), 'every browser builds the same mazes');
  }
  for (const i of [0, 9, 26, 47, 66, 88, 109, 127, 145, 166, 191, 19, 99]) { const m = Levels.get(i), r = robotPlay(m, { limit: 120 }); ok(r.won, 'robot finishes ' + i); ok(m.boss || r.stars === 3, 'robot finds the stars ' + i); }
  const roll = (tx, ty, sec) => { const m = Levels.make({ w: 0, n: 6, seed: 5 }) || Levels.get(6), s = new Sim(Object.assign(m, { holes: [] }), {}); for (let i = 0; i < sec * 240; i++) s.step(tx, ty); return s; };
  const s = roll(.3, 0, 8); ok(Math.hypot(s.b.vx, s.b.vy) < .05, 'the ball rests against a wall'); ok(Math.abs(s.b.z - K.R) < .002, 'and stays on the floor', s.b.z); ok(roll(0, 0, 3).b.vx === 0, 'a level board does not move the ball');
  for (const [b, g] of [[0, 0], [32, 0], [45, 5], [75, 0]]) { const L = Input.lean, z = L(b, g, [b, g]); ok(Math.hypot(z[0], z[1]) < 1e-9, 'level is level at ' + b); ok(L(b + 10, g, [b, g])[1] > .15, 'towards you rolls down at ' + b); ok(L(b - 10, g, [b, g])[1] < -.15, 'away rolls up at ' + b); if (b < 60) { ok(L(b, g + 10, [b, g])[0] > .1, 'right is right at ' + b); ok(L(b, g - 10, [b, g])[0] < -.1, 'left is left at ' + b); } }
  { const m = Levels.get(8), h = m.holes[0], q = new Sim(m, {}); q.place(h[0], h[1]); let died = false; for (let i = 0; i < 480; i++) { q.step(0, 0); if (q.ev.some(e => e.t === 'die')) died = true; q.ev.length = 0; } ok(died && q.falls === 1 && q.state === 'play' && Math.hypot(q.b.x - m.start[0], q.b.y - m.start[1]) < .1, 'falling brings you back to the start'); }
}
console.log(`${n - bad} of ${n} checks passed`); process.exit(bad ? 1 : 0);
