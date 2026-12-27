/* Gravity Maze 2: the ball and everything it can touch.
   Units are maze cells. x goes right, y goes down the screen, z goes up out of the board.
   No drawing here, so the same code runs in the game, in the robot player and in the tests. */
(function (root) {
  'use strict';
  const R = .22, T = .07, H = .42, HOLE = .27, G = 42, ROLL = 5 / 7, MAX = .44, DT = 1 / 240;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const wave = (t, per, ph) => (((t + ph) % per) + per) % per;

  // how far a timed door stands out of the floor, 0 to 1
  function doorUp(d, t) { const k = wave(t, d.per, d.ph) / d.per, up = d.up || .5; return k < up ? clamp(k / .05, 0, 1) : clamp(1 - (k - up) / .05, 0, 1); }
  function ventOn(v, t) { const k = wave(t, v.per, v.ph); return k < v.on ? 1 : k > v.per - .7 ? .5 : 0; } // .5 is the warning
  function patrolAt(p, t) { const k = wave(t, p.per, p.ph) / p.per, s = .5 - .5 * Math.cos(k * 2 * Math.PI); return [p.ax + (p.bx - p.ax) * s, p.ay + (p.by - p.ay) * s]; }

  function boxesOf(m) { // join neighbouring wall pieces, so the ball never catches on a seam
    const out = [], { w, h } = m;
    for (let x = 0; x <= w; x++) for (let y = 0; y < h; y++) if (m.vw[x + y * (w + 1)]) { let e = y; while (e + 1 < h && m.vw[x + (e + 1) * (w + 1)]) e++; out.push({ x0: x - T, x1: x + T, y0: y - T, y1: e + 1 + T, h: H }); y = e; }
    for (let y = 0; y <= h; y++) for (let x = 0; x < w; x++) if (m.hw[x + y * w]) { let e = x; while (e + 1 < w && m.hw[e + 1 + y * w]) e++; out.push({ x0: x - T, x1: e + 1 + T, y0: y - T, y1: y + T, h: H }); x = e; }
    return out;
  }

  class Sim {
    constructor(map, opt) {
      const m = this.map = map; this.opt = opt || {}; this.t = this.opt.t0 || 0; this.time = 0; this.falls = 0; this.ev = []; this.state = 'play'; this.wait = 0;
      this.boxes = boxesOf(m); this.near = Array.from({ length: m.w * m.h }, () => []);
      for (const b of this.boxes) for (let y = Math.max(0, Math.floor(b.y0 - R)); y <= Math.min(m.h - 1, Math.floor(b.y1 + R)); y++) for (let x = Math.max(0, Math.floor(b.x0 - R)); x <= Math.min(m.w - 1, Math.floor(b.x1 + R)); x++) this.near[x + y * m.w].push(b);
      this.holesIn = Array.from({ length: m.w * m.h }, () => []); for (const p of m.holes) for (let y = Math.max(0, Math.floor(p[1] - HOLE)); y <= Math.min(m.h - 1, Math.floor(p[1] + HOLE)); y++) for (let x = Math.max(0, Math.floor(p[0] - HOLE)); x <= Math.min(m.w - 1, Math.floor(p[0] + HOLE)); x++) this.holesIn[x + y * m.w].push(p);
      this.star = m.stars.map(() => false); this.coin = m.coins.map(() => false); this.key = m.gates.map(() => 0); this.lamp = m.lamps.map(() => false);
      this.crumb = new Map(m.crumble.map(c => [c[0] + c[1] * m.w, { x: c[0], y: c[1], t: 0, gone: 0 }]));
      this.bump = m.bumpers.map(() => 0); this.home = m.start; this.checked = false; this.portCd = 0; this.boost = 0;
      this.b = { x: 0, y: 0, z: R, vx: 0, vy: 0, vz: 0, sx: 0, sy: 0, ground: true, air: 0 }; this.place(m.start[0], m.start[1]);
      this.boss = m.boss && root.Boss ? new root.Boss(this, m.boss) : null;
    }
    place(x, y) { Object.assign(this.b, { x, y, z: R, vx: 0, vy: 0, vz: 0, sx: 0, sy: 0, ground: true, air: 0 }); }
    emit(t, o) { this.ev.push(Object.assign({ t }, o)); }
    cell() { const m = this.map, x = Math.floor(this.b.x), y = Math.floor(this.b.y); return x < 0 || y < 0 || x >= m.w || y >= m.h ? -1 : x + y * m.w; }

    // push the ball out along n and take away the speed that goes into the surface
    hit(nx, ny, nz, depth, e, wx, wy, kind) {
      const b = this.b; b.x += nx * depth; b.y += ny * depth; b.z += nz * depth;
      const rx = b.vx - (wx || 0), ry = b.vy - (wy || 0), vn = rx * nx + ry * ny + b.vz * nz; if (vn >= 0) return 0;
      const k = -vn < .7 ? 0 : e * Math.min(1, (-vn - .7) / 2), j = -(1 + k) * vn; b.vx += j * nx; b.vy += j * ny; b.vz += j * nz;
      if (-vn > .7 && kind) this.emit('hit', { v: -vn, x: b.x - nx * R, y: b.y - ny * R, nx, ny, kind });
      return -vn;
    }
    box(o, top, kind, wx, wy) {
      const b = this.b, px = clamp(b.x, o.x0, o.x1), py = clamp(b.y, o.y0, o.y1), pz = clamp(b.z, -1, top); let dx = b.x - px, dy = b.y - py, dz = b.z - pz, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= R * R) return;
      if (d2 < 1e-9) { const l = b.x - o.x0, r = o.x1 - b.x, u = b.y - o.y0, d = o.y1 - b.y, s = Math.min(l, r, u, d); return void this.hit(s === l ? -1 : s === r ? 1 : 0, s === l || s === r ? 0 : s === u ? -1 : 1, 0, s + R, 0, wx, wy, kind); }
      const d = Math.sqrt(d2); this.hit(dx / d, dy / d, dz / d, R - d, this.map.rubber || .42, wx, wy, kind); if (dz / d > .7) b.ground = true;
    }

    step(tx, ty) {
      const dt = DT, m = this.map, b = this.b; this.t += dt;
      if (this.state === 'dead') { if ((this.wait -= dt) <= 0) { this.place(this.home[0], this.home[1]); this.state = 'play'; this.emit('spawn', { x: b.x, y: b.y }); } this.world(dt); return; }
      if (this.state !== 'play') { this.wait += dt; return; }
      this.time += dt; this.world(dt);
      const c = this.cell(), l = Math.hypot(tx, ty); if (l > MAX) { tx *= MAX / l; ty *= MAX / l; }
      const ice = c >= 0 && m.ice[c], slick = ice && b.ground;
      if (b.ground) {
        let ax = tx * G * ROLL, ay = ty * G * ROLL; // rolling, not sliding: 5/7 of gravity
        if (!slick) { const f = ax * b.vx + ay * b.vy; if (f < 0) { ax *= 1.4; ay *= 1.4; } } // braking bites a little harder than speeding up
        b.vx += ax * dt; b.vy += ay * dt;
        const v = Math.hypot(b.vx, b.vy), drag = slick ? .05 + .002 * v * v : .5 + .012 * v * v, stop = slick ? .02 : .3; // stop: the last bit of wobble dies on a level board
        if (v > 0) { const nv = Math.max(0, v - (v * drag + (l < .02 || v > .05 ? stop : 0)) * dt); b.vx *= nv / v; b.vy *= nv / v; }
        const k = slick ? 1 - Math.exp(-dt * 1.2) : 1 - Math.exp(-dt * 60); b.sx += (b.vx / R - b.sx) * k; b.sy += (b.vy / R - b.sy) * k; b.air = 0;
      } else b.air += dt;
      this.forces(dt, c); b.vz -= G * dt;
      const sp = Math.hypot(b.vx, b.vy); if (sp > 15) { b.vx *= 15 / sp; b.vy *= 15 / sp; }
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const was = b.ground; b.ground = false;
      this.floor(was);
      const c2 = this.cell(); if (c2 >= 0) for (const o of this.near[c2]) this.box(o, o.h, 'wall');
      m.gates.forEach((g, i) => { const k = this.key[i] ? clamp(1 - (this.t - this.key[i]) / .4, 0, 1) : 1; if (k > .02) this.box(g, H * k, 'gate'); });
      for (const d of m.doors) { const k = doorUp(d, this.t); if (k > .02) this.box(d, H * k, 'door'); }
      for (const s of m.spinners) this.spin(s);
      m.bumpers.forEach((o, i) => { const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy); if (d < o.r + R && b.z < .7 && d > 0) { const nx = dx / d, ny = dy / d; b.x = o.x + nx * (o.r + R); b.y = o.y + ny * (o.r + R); const vn = b.vx * nx + b.vy * ny, want = 5.4; if (vn < want) { b.vx += (want - vn) * nx; b.vy += (want - vn) * ny; } this.bump[i] = this.t; this.emit('bump', { x: o.x + nx * o.r, y: o.y + ny * o.r, i }); } });
      this.touch();
      if (this.boss && this.state === 'play') this.boss.step(dt);
    }

    world(dt) { // things that move whether or not the ball is there
      const m = this.map, c = this.state === 'play' && this.b.ground ? this.cell() : -1;
      for (const [k, o] of this.crumb) {
        if (o.gone) { if (this.t - o.gone > 3.4 && k !== this.cell()) { o.gone = 0; o.t = 0; this.emit('grow', o); } }
        else if (o.t) { if (this.t - o.t > .62) { o.gone = this.t; this.emit('drop', { x: o.x, y: o.y }); } }
        else if (k === c) { o.t = this.t; this.emit('crack', { x: o.x, y: o.y }); }
      }
      if (this.portCd > 0) this.portCd -= dt; if (this.boost > 0) this.boost -= dt;
    }
    windAt(w) { return w.gust ? .55 + .45 * Math.sin(this.t * 2.2 + w.gust) : 1; }
    forces(dt) {
      const m = this.map, b = this.b; if (!b.ground) return;
      for (const w of m.wind) if (b.x > w.x0 && b.x < w.x1 && b.y > w.y0 && b.y < w.y1) { const a = w.a * this.windAt(w); b.vx += w.dx * a * dt; b.vy += w.dy * a * dt; }
      for (const g of m.magnets) { const dx = g.x - b.x, dy = g.y - b.y, d = Math.hypot(dx, dy); if (d < g.r && d > .02) { const a = g.f * (1 - d / g.r); b.vx += dx / d * a * dt; b.vy += dy / d * a * dt; } }
    }
    floor(was) {
      const m = this.map, b = this.b, c = this.cell(), crumb = c >= 0 && this.crumb.get(c), solid = c >= 0 && m.mask[c] && !(crumb && crumb.gone);
      let hole = null, hd = 0; if (c >= 0) for (const h of this.holesIn[c]) { const d = Math.hypot(b.x - h[0], b.y - h[1]); if (d < HOLE) { hole = h; hd = d; } }
      if (hole) { // the rim is a real edge: you can lean on it, and you can still save yourself
        const ux = hd > 1e-6 ? (b.x - hole[0]) / hd : 1, uy = hd > 1e-6 ? (b.y - hole[1]) / hd : 0, dr = HOLE - hd, z = Math.max(0, b.z), dist = Math.hypot(dr, z);
        if (dist < R) { this.hit(-ux * dr / dist, -uy * dr / dist, z / dist, R - dist, 0); if (z > 0) b.ground = true; }
        if (!this.rim) this.rim = this.t;
      } else if (solid) {
        if (this.rim) { if (b.z >= R - .03 && this.t - this.rim > .05) this.emit('save', { x: b.x, y: b.y }); this.rim = 0; }
        if (b.z < R) { const v = -b.vz; b.z = R; b.vz = v > 2.2 ? v * .28 : 0; b.ground = true; if (!was && v > 2.2) { this.emit('land', { v, x: b.x, y: b.y }); b.vx *= .5; b.vy *= .5; } }
      }
      if (b.z < -1.1) this.die('fall');
    }
    spin(s) {
      const b = this.b, a = s.a0 + s.sp * this.t, ca = Math.cos(a), sa = Math.sin(a), h = s.len / 2, u = clamp((b.x - s.x) * ca + (b.y - s.y) * sa, -h, h), px = s.x + ca * u, py = s.y + sa * u, dx = b.x - px, dy = b.y - py, d = Math.hypot(dx, dy), rr = R + .1;
      if (d < rr && d > 1e-6 && b.z < .75) this.hit(dx / d, dy / d, 0, rr - d, .3, -sa * u * s.sp, ca * u * s.sp, 'spin');
    }
    die(why) { if (this.state !== 'play' || this.opt.immortal) return; if (this.boss && this.boss.hurt(why)) return; this.falls++; this.state = 'dead'; this.wait = why === 'fall' ? .35 : .7; this.rim = 0; this.emit('die', { why, x: this.b.x, y: this.b.y }); }
    touch() {
      const m = this.map, b = this.b, near = (p, r) => (b.x - p[0]) * (b.x - p[0]) + (b.y - p[1]) * (b.y - p[1]) < r * r; if (this.state !== 'play') return;
      for (let i = 0; i < m.stars.length; i++) if (!this.star[i] && b.z < 1 && near(m.stars[i], .42)) { this.star[i] = true; this.emit('star', { i, x: m.stars[i][0], y: m.stars[i][1], n: this.star.filter(Boolean).length }); }
      for (let i = 0; i < m.coins.length; i++) if (!this.coin[i] && b.z < 1 && near(m.coins[i], .36)) { this.coin[i] = true; this.emit('coin', { i, x: m.coins[i][0], y: m.coins[i][1] }); }
      for (let i = 0; i < m.lamps.length; i++) if (!this.lamp[i] && near(m.lamps[i], .6)) { this.lamp[i] = true; this.emit('lamp', { i, x: m.lamps[i][0], y: m.lamps[i][1] }); }
      m.gates.forEach((g, i) => { if (!this.key[i] && near([g.kx, g.ky], .4)) { this.key[i] = this.t; this.emit('key', { i, x: g.kx, y: g.ky }); } });
      if (m.check && !this.checked && near(m.check, .45)) { this.checked = true; this.home = m.check; this.emit('check', { x: m.check[0], y: m.check[1] }); }
      if (!b.ground) return;
      for (const p of m.portals) {
        const i = near(p[0], .26) ? 0 : near(p[1], .26) ? 1 : -1;
        if (i < 0) continue; if (this.portCd > 0) { this.portCd = .25; continue; } // standing on the exit keeps it asleep
        const o = p[1 - i]; this.emit('portal', { x: p[i][0], y: p[i][1], tx: o[0], ty: o[1] }); b.x = o[0]; b.y = o[1]; b.vx *= .6; b.vy *= .6; this.portCd = .25;
      }
      for (const p of m.pads) if (near([p.x, p.y], .24)) { const vz = 9.4, f = 2 * vz / G; b.x = p.x; b.y = p.y; b.vx = (p.tx - p.x) / f; b.vy = (p.ty - p.y) / f; b.vz = vz; b.ground = false; this.emit('jump', { x: p.x, y: p.y }); return; }
      for (const p of m.boosts) if (this.boost <= 0 && near([p.x, p.y], .34)) { b.vx = p.dx * 7.5; b.vy = p.dy * 7.5; this.boost = .5; this.emit('boost', { x: p.x, y: p.y, dx: p.dx, dy: p.dy }); }
      for (const v of m.vents) if (ventOn(v, this.t) === 1 && near([v.x, v.y], .4)) return this.die('burn');
      for (const p of m.patrols) if (near(patrolAt(p, this.t), .42)) return this.die('zap');
      if (m.goal && near(m.goal, .36)) { this.state = 'won'; this.wait = 0; this.emit('win', { x: m.goal[0], y: m.goal[1] }); }
    }
  }
  root.Sim = Sim; root.K = { R, T, H, HOLE, G, ROLL, MAX, DT, clamp, doorUp, ventOn, patrolAt, boxesOf };
})(typeof window !== 'undefined' ? window : globalThis);
