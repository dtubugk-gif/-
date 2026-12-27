/* Turns one marble's run (a list of cells) into a smooth timed path.
   Units: a square is 1 wide and a cell is 1 tall. The board is centred on the origin. */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./engine.js') : root.Engine);
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Track = api;
})(typeof self !== 'undefined' ? self : this, function (Engine) {
  'use strict';
  const { DX, DZ } = Engine;
  const PORT = 0.36, R = 0.17, G = 15, VMIN = 1.15, VMAX = 7.5; // height of side holes, marble radius, gravity, speeds

  const bez = (a, b, c, t) => { const u = 1 - t; return [0, 1, 2].map(i => u * u * a[i] + 2 * u * t * b[i] + t * t * c[i]); };

  // Centre line of a marble inside a cell whose centre is the origin and floor is 0. inF/out: 'T', 'B' or 0-3.
  function cellCurve(inF, out) {
    const port = f => f === 'T' ? [0, 1, 0] : f === 'B' ? [0, 0, 0] : [DX[f] * .5, PORT, DZ[f] * .5];
    const a = port(inF), c = port(out), pts = [];
    const straight = (inF === 'T' && out === 'B') || (typeof inF === 'number' && typeof out === 'number' && (inF + 2) % 4 === out);
    const mid = straight ? [0, (a[1] + c[1]) / 2, 0] : [0, PORT + (inF === 'T' ? .02 : 0), 0];
    const n = straight ? 4 : 14;
    for (let i = 0; i <= n; i++) pts.push(bez(a, mid, c, i / n));
    return pts;
  }

  /* Returns { pts:[x,y,z], t:[seconds], marks:[{ t, s }], end, vel } */
  function build(level, run) {
    const ox = -(level.w - 1) / 2, oz = -(level.d - 1) / 2;
    const pts = [], t = [], marks = []; let now = 0, v = 0.5;
    const add = p => {
      const q = pts[pts.length - 1];
      if (q) {
        const ds = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); if (ds < 1e-6) return;
        if (ds > .13) { // long drops need small steps so they speed up smoothly
          const n = Math.ceil(ds / .12); for (let k = 1; k <= n; k++) add([0, 1, 2].map(i => q[i] + (p[i] - q[i]) * k / n)); return;
        }
        v = Math.sqrt(Math.max(VMIN * VMIN, Math.min(VMAX * VMAX, v * v + 2 * G * (q[1] - p[1]) - 1.6 * ds)));
        now += ds / v;
      }
      pts.push(p); t.push(now);
    };
    const place = (s, l) => [s.x + ox + l[0], s.y + l[1], s.z + oz + l[2]];
    const S = run.steps; let skip = false;
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      if (skip) { skip = false; continue; }
      if (s.kind === 'air') { cellCurve(s.face, 'B').forEach(l => add(place(s, l))); continue; }
      if (s.kind === 'cell' && s.hop === undefined) {
        marks.push({ t: now, s });
        cellCurve(s.face, s.out).forEach(l => add(place(s, l)));
        if (s.face === 'T' && s.out !== 'B') v *= .82;
        continue;
      }
      if (s.kind === 'cell' || (s.kind === 'blocked' && s.hop !== undefined)) { // spring: down to the pad, then a true arc
        add(place(s, [0, 1, 0])); add(place(s, [0, .42, 0]));
        marks.push({ t: now, s });
        const a = place(s, [0, .42, 0]), apex = s.y + 2.95, end = s.y + 2;
        const t1 = Math.sqrt(2 * (apex - a[1]) / G), t2 = Math.sqrt(2 * (apex - end) / G), T = t1 + t2, vy = G * t1;
        const cut = s.kind === 'blocked' ? .45 : 1, n = Math.ceil(52 * cut);
        for (let k = 1; k <= n; k++) {
          const u = T * cut * k / n;
          pts.push([a[0] + DX[s.hop] * 2 * u / T, a[1] + vy * u - G * u * u / 2, a[2] + DZ[s.hop] * 2 * u / T]); t.push(now + u);
        }
        now += T * cut; v = Math.max(1.5, G * t2 * .8);
        skip = s.kind === 'cell' && S[i + 1] && S[i + 1].kind === 'air';
        continue;
      }
      if (s.kind === 'goal' || s.kind === 'wrong') {
        marks.push({ t: now, s });
        const a = s.face === 'T' ? [0, 1, 0] : [DX[s.face] * .5, PORT, DZ[s.face] * .5], n = 40, bx = s.face === 'T' ? .12 : DX[s.face] * .5, bz = s.face === 'T' ? 0 : DZ[s.face] * .5;
        if (s.face === 'T') { add(place(s, a)); add(place(s, [0, .3, 0])); }
        // spiral to rest in the dish
        const r0 = Math.hypot(bx, bz) * .5, a0 = Math.atan2(bz, bx), h0 = s.face === 'T' ? .3 : PORT;
        for (let k = 0; k <= n; k++) { const u = k / n, e = (1 - u) * (1 - u), ang = a0 + u * 9, rr = r0 * e * (s.face === 'T' ? Math.min(1, u * 6) : 1 + (1 - Math.min(1, u * 4)));
          const p = place(s, [Math.cos(ang) * rr, .235 + (h0 - .235) * Math.pow(1 - u, 4), Math.sin(ang) * rr]);
          const q = pts[pts.length - 1], ds = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); now += Math.max(ds / (2.6 * (1 - u) + .5), .012); pts.push(p); t.push(now); }
        continue;
      }
      if (s.kind === 'blocked') { // stops at the wall or lid it hit
        if (s.face === 'T') add(place(s, [0, 1 + R, 0]));
        else { const f = s.face; add(place(s, [DX[f] * (.43 + R), PORT, DZ[f] * (.43 + R)])); }
        marks.push({ t: now, s });
        continue;
      }
      if (s.kind === 'floor') { add([s.x + ox, R, s.z + oz]); marks.push({ t: now, s }); }
      if (s.kind === 'off') marks.push({ t: now, s });
    }
    const n = pts.length - 1, a = pts[Math.max(0, n - 1)], b = pts[n], dt = Math.max(1e-3, t[n] - t[Math.max(0, n - 1)]);
    let vel = [0, 1, 2].map(i => (b[i] - a[i]) / dt); const sp = Math.hypot(...vel); if (sp > 8) vel = vel.map(q => q * 8 / sp);
    return { pts, t, marks, end: run.end, vel, total: now };
  }

  // Position at time q. Keeps a cursor so playback is cheap.
  function at(track, q, cur) {
    const { pts, t } = track; let i = cur && cur.i || 0; if (t[i] > q) i = 0;
    while (i < t.length - 2 && t[i + 1] <= q) i++;
    if (cur) cur.i = i;
    if (t.length < 2) return pts[0];
    const u = Math.min(1, Math.max(0, (q - t[i]) / Math.max(1e-6, t[i + 1] - t[i])));
    return [0, 1, 2].map(k => pts[i][k] + (pts[i + 1][k] - pts[i][k]) * u);
  }
  return { PORT, R, G, cellCurve, build, at };
});
