/* The robot player. It tilts the same board with the same limits as a person.
   It checks that every level can really be finished, sets the target times, and plays behind the title. */
(function (root) {
  'use strict';
  const { R, T, HOLE, G, ROLL, MAX, DT, clamp, doorUp, ventOn, patrolAt, boxesOf } = root.K, Q = 10;

  class Robot {
    constructor(sim, o) {
      this.s = sim; this.o = Object.assign({ stars: true, speed: 3, jitter: 0 }, o); const m = sim.map; this.W = m.w * Q; this.Hh = m.h * Q; const n = this.W * this.Hh;
      this.free = new Uint8Array(n); this.cost = new Float32Array(n).fill(1); this.trig = new Uint8Array(n); const boxes = boxesOf(m);
      for (let j = 0; j < this.Hh; j++) for (let i = 0; i < this.W; i++) { const k = i + j * this.W, x = (i + .5) / Q, y = (j + .5) / Q; let f = m.mask[(i / Q | 0) + (j / Q | 0) * m.w]; for (const h of m.holes) { const d = Math.hypot(x - h[0], y - h[1]); if (d < HOLE + .03) f = 0; else if (d < HOLE + .22) this.cost[k] += 5 * (HOLE + .22 - d) / .22; } this.free[k] = f; }
      const wall = (b, set) => { for (let j = Math.max(0, Math.floor((b.y0 - R) * Q)); j < Math.min(this.Hh, Math.ceil((b.y1 + R) * Q)); j++) for (let i = Math.max(0, Math.floor((b.x0 - R) * Q)); i < Math.min(this.W, Math.ceil((b.x1 + R) * Q)); i++) { const x = (i + .5) / Q, y = (j + .5) / Q; if (Math.hypot(x - clamp(x, b.x0, b.x1), y - clamp(y, b.y0, b.y1)) < R - .02) set(i + j * this.W); } };
      for (const b of boxes) wall(b, k => { this.free[k] = 0; });
      const disc = (x, y, r, set) => { for (let j = Math.max(0, Math.floor((y - r) * Q)); j < Math.min(this.Hh, (y + r) * Q); j++) for (let i = Math.max(0, Math.floor((x - r) * Q)); i < Math.min(this.W, (x + r) * Q); i++) if (Math.hypot((i + .5) / Q - x, (j + .5) / Q - y) < r) set(i + j * this.W); };
      for (const b of m.bumpers) { disc(b.x, b.y, b.r + R + .16, k => { this.cost[k] += 8; }); disc(b.x, b.y, b.r + R, k => { this.free[k] = 0; }); }
      for (const s of m.spinners) disc(s.x, s.y, s.len / 2 + R, k => { this.cost[k] += 2; });
      for (const g of m.magnets) if (g.f > 0) disc(g.x, g.y, g.r * .7, k => { this.cost[k] += 4; });
      for (const p of m.portals) for (const q of p) disc(q[0], q[1], .3, k => { this.trig[k] = 1; }); for (const p of m.pads) disc(p.x, p.y, .28, k => { this.trig[k] = 1; });
      this.oneway = new Map(); for (const p of m.boosts) disc(p.x, p.y, .42, k => { this.oneway.set(k, p); });
      this.gate = m.gates.map(g => { const l = []; wall(g, k => l.push(k)); return l; }); this.aim = null; this.next = null; this.stuck = 0; this.r = 1;
    }
    at(x, y) { return clamp(x * Q | 0, 0, this.W - 1) + clamp(y * Q | 0, 0, this.Hh - 1) * this.W; }
    close(k, ok) { if (ok(k)) return k; const W = this.W; for (let r = 1; r < 5; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const q = k + i + j * W; if (Math.max(Math.abs(i), Math.abs(j)) === r && q >= 0 && q < this.free.length && ok(q)) return q; } return k; } // a ball that hugs a wall is just off the grid
    flow(tx, ty) { // shortest way to the target from everywhere
      const m = this.s.map, n = this.free.length, D = new Float64Array(n).fill(1e9), N = new Int32Array(n).fill(-1), W = this.W, block = new Uint8Array(n); this.gate.forEach((l, i) => { if (!this.s.key[i]) for (const k of l) block[k] = 1; });
      const B = []; const push = (k, d, from) => { if (d < D[k]) { D[k] = d; N[k] = from; const b = d * 4 | 0; (B[b] || (B[b] = [])).push(k, d); } }; const t0 = this.at(tx, ty); push(t0, 0, t0);
      const doors = new Map(); const link = (from, to) => { const k = this.at(to[0], to[1]); if (!doors.has(k)) doors.set(k, []); doors.get(k).push(this.at(from[0], from[1])); };
      for (const p of m.portals) { link(p[0], p[1]); link(p[1], p[0]); } for (const p of m.pads) link([p.x, p.y], [p.tx, p.ty]);
      for (let b = 0; b < B.length; b++) if (B[b]) for (let q = 0; q < B[b].length; q += 2) {
        const k = B[b][q], d = B[b][q + 1]; if (d > D[k]) continue; const x = k % W, y = k / W | 0; if (doors.has(k)) for (const e of doors.get(k)) push(e, d + 6, k);
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (i || j) { const u = x + i, v = y + j; if (u < 0 || v < 0 || u >= W || v >= this.Hh) continue; const e = u + v * W; if (!this.free[e] || block[e]) continue; if (i && j && (!this.free[x + v * W] || !this.free[u + y * W])) continue; const bo = this.oneway.get(e) || this.oneway.get(k); if (bo && (-i * bo.dx - j * bo.dy) < 0) continue; push(e, d + (i && j ? 1.414 : 1) * this.cost[e] + (this.trig[e] && !this.trig[k] ? 60 : 0), k); }
      }
      return { D, N };
    }
    pick() { // nearest thing still worth going to
      const s = this.s, m = s.map, me = this.at(s.b.x, s.b.y), want = []; if (this.o.stars) m.stars.forEach((p, i) => { if (!s.star[i]) want.push(p); });
      let best = null; const look = p => { const f = this.flow(p[0], p[1]); const d = f.D[this.close(me, k => f.D[k] < 1e8)]; if (d < 1e8 && (!best || d < best.d)) best = { d, f, p }; };
      want.forEach(look); const goalF = !best && m.goal ? (look(m.goal), best) : best; if (!goalF) { best = null; m.gates.forEach((g, i) => { if (!s.key[i]) look([g.kx, g.ky]); }); } this.aim = best; this.sig = this.sign();
    }
    sign() { const s = this.s; return s.star.join() + s.key.map(k => k ? 1 : 0).join() + s.falls; }
    ahead(dist) { const N = this.aim.f.N, W = this.W; let k = this.at(this.s.b.x, this.s.b.y), l = 0; k = this.close(k, q => N[q] >= 0); const out = [k]; while (l < dist) { const n = N[k]; if (n < 0 || n === k) break; const dx = n % W - k % W, dy = (n / W | 0) - (k / W | 0); if (Math.abs(dx) > 1 || Math.abs(dy) > 1) break; l += Math.hypot(dx, dy) / Q; k = n; out.push(k); } return out; }
    route() { // every point from the ball to the goal, for the hint
      const s = this.s, m = s.map, out = []; let from = [s.b.x, s.b.y]; const legs = m.gates.map((g, i) => s.key[i] ? null : [g.kx, g.ky]).filter(Boolean), keep = s.key.slice(); const leg = to => { const f = this.flow(to[0], to[1]); let k = this.close(this.at(from[0], from[1]), q => f.N[q] >= 0); if (f.N[k] < 0) return false; for (let i = 0; i < 4000; i++) { const n = f.N[k]; if (i % 2 === 0) out.push([(k % this.W + .5) / Q, ((k / this.W | 0) + .5) / Q]); if (n === k || n < 0) break; k = n; } from = to; return true; };
      if (leg(m.goal)) return out; for (let g = 0; g < 3 && legs.length; g++) { const i = legs.findIndex(leg); if (i < 0) break; const p = legs.splice(i, 1)[0]; m.gates.forEach((q, j) => { if (q.kx === p[0] && q.ky === p[1]) s.key[j] = 1; }); if (leg(m.goal)) break; } s.key = keep; return out;
    }
    danger(x, y, t0, t1) {
      const m = this.s.map, now = this.s.t; for (let t = t0; t <= t1; t += .06) {
        const T0 = now + t; for (const d of m.doors) if (x > d.x0 - R - .05 && x < d.x1 + R + .05 && y > d.y0 - R - .05 && y < d.y1 + R + .05 && doorUp(d, T0) > .02) return true;
        for (const v of m.vents) if (Math.hypot(x - v.x, y - v.y) < .46 && ventOn(v, T0) === 1) return true;
        for (const p of m.patrols) { const q = patrolAt(p, T0); if (Math.hypot(x - q[0], y - q[1]) < .62) return true; }
      }
      const c = this.s.crumb.get((x | 0) + (y | 0) * m.w); return !!(c && c.gone && now + t0 - c.gone < 3.5);
    }
    think() {
      const s = this.s, b = s.b, m = s.map; if (s.state !== 'play') return [0, 0]; if (s.boss) return this.fight(); if (!this.aim || this.sig !== this.sign()) this.pick(); if (!this.aim) return [0, 0];
      const path = this.ahead(1.7), W = this.W, P = k => [(k % W + .5) / Q, ((k / W | 0) + .5) / Q]; let sp = this.o.speed, idx = Math.min(path.length - 1, 4);
      const [ax, ay] = P(path[idx]), c = s.cell(); let cost = 1; for (let i = 0; i < Math.min(path.length, 9); i++) cost = Math.max(cost, this.cost[path[i]]); if (cost > 1.5) sp *= .62;
      const far = P(path[Math.min(path.length - 1, 9)]), d1 = Math.hypot(ax - b.x, ay - b.y) || 1, d2 = Math.hypot(far[0] - ax, far[1] - ay) || 1, turn = path.length > 9 ? ((ax - b.x) * (far[0] - ax) + (ay - b.y) * (far[1] - ay)) / d1 / d2 : 1; if (turn < .75) sp *= .7; if (c >= 0 && m.ice[c]) sp *= .6;
      const here = this.danger(b.x, b.y, 0, .5); let l = 0; for (let i = 1; i < path.length; i++) { const p = P(path[i]), q = P(path[i - 1]); l += Math.hypot(p[0] - q[0], p[1] - q[1]); const at = l / sp; if (this.danger(p[0], p[1], Math.max(0, at - .22), at + .3)) { if (!here) sp = l > .75 ? Math.min(sp, (l - .6) * 2.5) : l < .45 ? -1 : 0; break; } }
      const wx = this.o.jitter * Math.sin(s.t * 3.1 + this.o.jitter * 40), wy = this.o.jitter * Math.cos(s.t * 2.3 + this.o.jitter * 90);
      let vx = (ax - b.x) / d1 * sp + wx, vy = (ay - b.y) / d1 * sp + wy, fx = 7 * (vx - b.vx), fy = 7 * (vy - b.vy);
      for (const w of m.wind) if (b.x > w.x0 && b.x < w.x1 && b.y > w.y0 && b.y < w.y1) { const a = w.a * s.windAt(w); fx -= w.dx * a; fy -= w.dy * a; }
      for (const g of m.magnets) { const dx = g.x - b.x, dy = g.y - b.y, d = Math.hypot(dx, dy); if (d < g.r && d > .02) { const a = g.f * (1 - d / g.r); fx -= dx / d * a; fy -= dy / d * a; } }
      return [clamp(fx / G / ROLL, -MAX, MAX), clamp(fy / G / ROLL, -MAX, MAX)];
    }
  }
  Robot.prototype.fight = function () {
    const s = this.s, b = s.b, B = s.boss, W = this.W, m = s.map; let px = b.x, py = b.y; const left = B.orbs.filter(o => !o.got).sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))[0], goal = B.charged ? [B.x, 3] : left ? [left.x, left.y] : [3.5, 8]; if (left && this.pickd && this.pickd.got === false && !B.charged) { goal[0] = this.pickd.x; goal[1] = this.pickd.y; } else this.pickd = left;
    const key = B.charged ? 'c' + (B.x * 4 | 0) : goal.join(); if (key !== this.fk) { this.fk = key; this.aim = { f: this.flow(goal[0], goal[1]), p: goal }; }
    let vx, vy; if (B.charged && b.y < 4.2) { vx = B.x - b.x; vy = B.y - b.y; const l = Math.hypot(vx, vy) || 1; vx *= 5 / l; vy *= 5 / l; } else { const p = this.ahead(.6), k = p[Math.min(p.length - 1, 4)]; px = (k % W + .5) / Q; py = ((k / W | 0) + .5) / Q; const l = Math.hypot(px - b.x, py - b.y) || 1; vx = (px - b.x) / l * 3; vy = (py - b.y) / l * 3; }
    let best = 1e9, bx = vx, by = vy; for (let i = -1; i < 16; i++) { // try a few directions and take the one that keeps clear of everything
      const a = i / 16 * 2 * Math.PI, ux = i < 0 ? vx : Math.cos(a) * 3.6, uy = i < 0 ? vy : Math.sin(a) * 3.6; let c = Math.hypot(ux - vx, uy - vy) * .8;
      for (let t = .08; t < 1; t += .11) { const k = 1 - Math.exp(-t * 6), x = b.x + ux * t * k + b.vx * (1 - k) * .16, y = b.y + uy * t * k + b.vy * (1 - k) * .16; for (const o of B.shots) { const d = Math.hypot(o.x + o.vx * t - x, o.y + o.vy * t - y); if (d < .85) c += (.85 - d) * 9; } for (const o of B.strikes) { const w = o.d - o.t; if (w > 0 && w < 1.1 && Math.abs(t - w) < .3) { const d = Math.hypot(o.x - x, o.y - y); if (d < 1) c += (1.05 - d) * 9; } } for (const o of B.beams) { const T0 = o.a + (o.t + t > o.warm ? o.w * Math.min(t, o.t + t - o.warm) : 0), q = -(x - B.x) * Math.sin(T0) + (y - B.y) * Math.cos(T0), u = (x - B.x) * Math.cos(T0) + (y - B.y) * Math.sin(T0); if (u > 0 && Math.abs(q) < .75) c += (.8 - Math.abs(q)) * 8; } for (const h of m.holes) { const d = Math.hypot(h[0] - x, h[1] - y); if (d < .55) c += (.6 - d) * 16; } if (x < .3 || x > 6.7 || y > 10.7) c += 1; if (!B.charged && Math.hypot(x - B.x, y - B.y) < 1.5) c += 2; }
      if (c < best) { best = c; bx = ux; by = uy; }
    }
    return [clamp(7 * (bx - b.vx) / G / ROLL, -MAX, MAX), clamp(7 * (by - b.vy) / G / ROLL, -MAX, MAX)];
  };
  function play(map, o) { // one whole run, as fast as the computer can
    const s = new root.Sim(map, { t0: o && o.t0 || 0, hearts: o && o.hearts, quick: 1 }), r = new Robot(s, o), lim = (o && o.limit || 90) / DT; let tilt = [0, 0], i = 0;
    for (; i < lim && s.state !== 'won' && s.state !== 'lost'; i++) { if (i % 6 === 0) tilt = r.think(); s.step(tilt[0], tilt[1]); s.ev.length = 0; if ((s.boss ? 0 : s.falls > (o && o.falls || 0)) || r.aim === null && i > 60) break; }
    return { won: s.state === 'won', time: s.time, falls: s.falls, stars: s.star.filter(Boolean).length, sim: s };
  }
  root.Robot = Robot; root.robotPlay = play;
})(typeof window !== 'undefined' ? window : globalThis);
