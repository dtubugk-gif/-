/* Checks the rules, every campaign puzzle and the marble paths. Run: node tools/test.js */
const assert = require('assert'), E = require('../js/engine.js'), T = require('../js/track.js'), codes = require('../js/levels.js');
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok  ' + name); };

ok('cell rules', () => {
  assert.equal(E.enter('C', 1, 'T'), 1); assert.equal(E.enter('C', 1, 1), null); assert.equal(E.enter('F', 0, 2), 0); assert.equal(E.enter('F', 0, 0), null);
  assert.equal(E.enter('T', 0, 2), 0); assert.equal(E.enter('L', 0, 1), 0); assert.equal(E.enter('D', 3, 3), 'B'); assert.equal(E.enter('Y', 0, 'T', true), 2);
  for (const t of 'ICFDETLYXH') for (let o = 0; o < 4; o++) { const op = E.openings(t, o); // a marble can only pass where a hole is drawn
    for (const f of ['T', 0, 1, 2, 3]) { const out = E.enter(t, o, f, false); if (out === null) continue; assert(f === 'T' ? op.T : op.sides[f], t + o + f); if (typeof out === 'number') assert(op.sides[out]); if (out === 'B') assert(op.B); } }
});
const levels = codes.flat().map(c => { const l = E.decode(c); assert(l, c); return l; });
ok('60 puzzles in 6 chapters', () => { assert.equal(codes.length, 6); codes.forEach(c => assert.equal(c.length, 10)); assert.equal(new Set(codes.flat()).size, 60); });
ok('codes survive a round trip', () => levels.forEach((l, i) => assert.equal(E.encode(l, true), codes.flat()[i])));
ok('every stored solution works, is placeable and uses every tower', () => levels.forEach((l, i) => {
  assert(E.simulate(l, l.solution).ok, 'level ' + i);
  assert.deepEqual(l.solution.map(q => q.p).sort(), [...l.tray].sort());
  const seq = []; for (const q of l.solution) { assert(E.canPlace(l, seq, q.p, q.x, q.z), 'place ' + i); seq.push(q); }
}));
ok('nothing works before the player builds', () => levels.forEach((l, i) => assert(!E.simulate(l, []).ok, 'level ' + i)));
ok('no puzzle can be solved with a tower left over', () => levels.forEach((l, i) => l.solution.forEach((_, k) => assert(!E.simulate(l, l.solution.filter((_, j) => j !== k)).ok, i + ' minus ' + k))));
ok('solver: exactly one solution each', () => levels.forEach((l, i) => { const r = E.solve(l, { maxNodes: 2e6 }); assert(!r.capped && !r.shortcut && r.solutions.length === 1, 'level ' + i + JSON.stringify([r.capped, r.shortcut, r.solutions.length])); }));
ok('brute force agrees with the solver', () => { // tries every placement and every turn, without the solver's shortcuts
  let done = 0;
  levels.forEach((l, i) => { if (l.tray.length > 2 || l.stack > 1) return;
    const routes = new Set(), rec = (k, pl) => {
      if (k === l.tray.length) { const s = E.simulate(l, pl); if (s.ok) routes.add(pl.map(q => q.p + q.x + q.z).sort().join() + s.runs.map(r => r.steps.map(q => q.x + '' + q.y + q.z)).join('|')); return; }
      for (let x = 0; x < l.w; x++) for (let z = 0; z < l.d; z++) if (E.canPlace(l, pl, l.tray[k], x, z)) for (let r = 0; r < 4; r++) rec(k + 1, [...pl, { p: l.tray[k], x, z, r }]); };
    rec(0, []); assert.equal(routes.size, 1, 'level ' + i + ' has ' + routes.size); done++; });
  assert(done >= 10, 'covered ' + done);
});
ok('paths are continuous, forward in time and end in the goal', () => levels.forEach((l, i) => E.simulate(l, l.solution).runs.forEach(r => {
  const t = T.build(l, r); let worst = 0;
  for (let k = 1; k < t.pts.length; k++) { assert(t.t[k] >= t.t[k - 1]); worst = Math.max(worst, Math.hypot(...t.pts[k].map((v, j) => v - t.pts[k - 1][j]))); }
  assert(worst < .3, 'jump ' + worst + ' in level ' + i); assert(t.total < 16 && t.total > .6, 'time ' + t.total);
  const g = r.steps[r.steps.length - 1], e = t.pts[t.pts.length - 1]; assert(Math.hypot(e[0] - (g.x - (l.w - 1) / 2), e[2] - (g.z - (l.d - 1) / 2)) < .1);
})));
ok('missed runs build a path too', () => { const R = E.rng(5); let kinds = {}; for (let k = 0; k < 4000; k++) { const l = levels[R.int(60)], pl = []; for (const p of l.tray) { const x = R.int(l.w), z = R.int(l.d); if (E.canPlace(l, pl, p, x, z)) pl.push({ p, x, z, r: R.int(4) }); }
  for (const r of E.simulate(l, pl).runs) { const t = T.build(l, r); assert(t.pts.length && t.pts.flat().every(Number.isFinite) && t.vel.every(Number.isFinite)); kinds[r.end] = 1 + (kinds[r.end] || 0); } } console.log('    ends seen', kinds); });
ok('endless and daily puzzles are repeatable and unique', () => { for (const kind in E.ENDLESS) for (let s = 0; s < 6; s++) { const go = () => { const S = E.search(s * 77 + 1, kind); let g = 0; while (!S.next()) if (++g > 5e6) break; return S.best; }; const a = go(), b = go(); assert(a); assert.equal(E.encode(a, true), E.encode(b, true)); assert(E.simulate(a, a.solution).ok); assert(E.decode(E.encode(a))); } });
ok('bad share codes are refused', () => { for (const c of ['', 'x', '44100', '44100-zzzz', '99100-q311', '44100-q311u33', '<img>', '44103-q311u330-0', '44109-q311u330-0']) assert.equal(E.decode(c), null, c); });
console.log(n + ' checks passed');
