// Roller coaster: an endless neon track over a night city, generated ahead of the car.
import { T, mesh, geo, toon, flat, glow, sky, lights, sign, Bits, CONFETTI, fly, curve, damp, clamp, lerp, rand, calm } from './stage.js';
import * as A from './audio.js';
const V = (x, y, z) => new T.Vector3(x, y, z), Q = () => new T.Quaternion(), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), PI = Math.PI;
const GAP = 2.9, LANES = ['#ff4f9a', '#ffd21f', '#35d0ff'], GATE = 80; // GATE: metres of straight track before a question

/* Track pieces. Each gives length and, at progress u, pitch / roll angles (absolute) and yaw per piece. All start and end level. */
const PIECE = {
  gate: () => ({ len: GATE + 14 }),
  drop: h => ({ len: 100, pitch: u => -h * Math.sin(PI * u) ** 2 }),
  climb: h => ({ len: 84, pitch: u => h * Math.sin(PI * u) ** 2, lift: true }),
  hills: () => ({ len: 150, pitch: u => .55 * Math.sin(u * PI * 6) * Math.sin(PI * u) }),
  turn: d => ({ len: 96, yaw: d * 1.7, roll: u => -d * .95 * Math.sin(PI * u) }),
  loop: () => ({ len: 2 * PI * 14 + 24, loop: true, shift: Math.random() < .5 ? 13 : -13 }),
  screw: d => ({ len: 88, roll: u => d * 2 * PI * (u * u * (3 - 2 * u)), pitch: u => .22 * Math.sin(u * PI * 2) }),
  helix: d => ({ len: 210, yaw: d * PI * 2, roll: u => -d * .8 * Math.min(1, Math.sin(PI * u) * 3), pitch: u => -.17 * Math.min(1, Math.sin(PI * u) * 3) }),
};

export const makeCoaster = Game => class Coaster extends Game {
  constructor(app, round) {
    super(app, round); const s = this.scene; s.fog = new T.Fog('#2a1260', 70, 260); s.add(this.dome = sky('#070320', '#4a1a86', '#1a0a40', 1)); this.sun = lights(s, { sky: '#c9b8ff', ground: '#6a2fb0', amb: 1.7, sun: '#ffe9d0', k: 2, size: 12 }); this.view(62);
    this.P = []; this.base = 0; this.segs = []; this.pos = V(0, 62, 0); this.yaw = 0; this.s = 6; this.v = 16; this.lane = 1; this.x = 0; this.boost = 0; this.stun = 0; this.spin = 0; this.trick = 0; this.rows = []; this.coins = []; this.quiet = 0; this.plan = ['climb', 'drop']; this.bits = new Bits(s, 520);
    // city that wraps around the rider
    const tex = this.windows(), wall = flat('#ffffff', { map: tex }), top = flat('#1c1048'); this.city = new T.InstancedMesh(geo.box(), [wall, wall, top, top, wall, wall], 230); this.city.frustumCulled = false; s.add(this.city); this.blocks = Array.from({ length: 230 }, () => ({ x: rand(-260, 260), z: rand(-260, 260), w: rand(9, 19), d: rand(9, 19), h: rand(6, 30) })); const c = new T.Color(); this.blocks.forEach((_, i) => this.city.setColorAt(i, c.set(['#ffb3e6', '#a9c8ff', '#fff0b8', '#c5a8ff', '#a8fff0'][i % 5])));
    this.floor = mesh(new T.PlaneGeometry(640, 640), flat('#ffffff', { map: this.grid() }), { r: [-PI / 2, 0, 0], cast: false, in: s }); this.floor.frustumCulled = false;
    this.moon = mesh(geo.ball(32), glow('#fff3cf', 1.35, { fog: false }), { s: 13, cast: false, in: s });
    this.wheels = [0, 1].map(i => { const w = new T.Group(); for (const r of [22, 19]) mesh(geo.ring(.02, 60), glow(LANES[i * 2], 1.7), { s: r, cast: false, in: w }); for (let k = 0; k < 12; k++) { const a = k / 12 * PI * 2; mesh(geo.box(), glow('#ffffff', .8), { s: [.25, 22, .25], p: [Math.sin(a) * 11, Math.cos(a) * 11, 0], r: [0, 0, -a], cast: false, in: w }); mesh(geo.ball(10), glow(LANES[k % 3], 1.5), { s: 1.7, p: [Math.sin(a) * 22, Math.cos(a) * 22, 0], cast: false, in: w }); } w.o = [i ? 120 : -95, i ? -60 : -130]; s.add(w); return w; });
    // the car
    const car = this.car = new T.Group(), red = toon('#ff3d6e', { rim: 1 }), gold = toon('#ffc21f', { rim: .8 }), dark = toon('#2a1a55'); s.add(car); mesh(geo.soft(), red, { s: [1.75, .75, 2.5], p: [0, .5, 0], in: car }); mesh(geo.ball(24), red, { s: [.88, .5, .95], p: [0, .52, -1.25], in: car }); mesh(geo.soft(), gold, { s: [1.85, .16, 2.6], p: [0, .84, 0], in: car }); mesh(geo.soft(), dark, { s: [1.4, .5, 1.6], p: [0, .75, .1], in: car }); mesh(geo.soft(), red, { s: [1.6, .62, .3], p: [0, .95, 1.2], in: car });
    for (const k of [-1, 1]) { mesh(geo.ball(14), glow('#fff6c9', 2.2), { s: .17, p: [k * .42, .6, -2.1], cast: false, in: car }); mesh(geo.cone(8), gold, { s: [.16, .9, .5], p: [k * .95, 1, 1], r: [-.5, 0, 0], in: car }); for (const z of [-.8, .8]) mesh(geo.cyl(1, 1, 16), dark, { s: [.24, .14, .24], p: [k * .62, .18, z], r: [0, 0, PI / 2], in: car }); }
    this.flame = [-1, 1].map(k => mesh(geo.cone(10), glow('#59e1ff', 2.4), { s: [.2, 1.6, .2], p: [k * .5, .55, 2.1], r: [PI / 2, 0, 0], cast: false, in: car })); this.ziki.scale.setScalar(.8); this.ziki.rotation.y = PI; this.ziki.position.set(0, .82, .1); car.add(this.ziki);
    this.streak = Array.from({ length: 34 }, () => { const m = mesh(geo.box(), glow('#ffffff', 1.4, { transparent: true, opacity: 0, fog: false }), { s: [.04, .04, 5], cast: false, in: s }); m.o = [rand(-11, 11), rand(-6, 9), rand(-60, 6)]; return m; });
    this.fr = { p: V(0, 0, 0), q: Q() }; this.cq = Q(); this.grow(); this.frame(this.s, this.fr); this.cq.copy(this.fr.q);
  }
  windows() { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#22125c'; x.fillRect(0, 0, 64, 128); for (let j = 0; j < 12; j++) for (let i = 0; i < 5; i++) { x.fillStyle = Math.random() < .55 ? '#ffffff' : '#3a2284'; x.fillRect(5 + i * 12, 6 + j * 10, 7, 5); } const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; }
  grid() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#170a3c'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#ff4fd8'; x.fillRect(0, 60, 128, 3); x.fillRect(60, 0, 3, 128); x.fillStyle = '#ffe07a'; for (let i = 0; i < 128; i += 16) { x.fillRect(i, 66, 6, 2); x.fillRect(66, i, 2, 6); } const t = this.gt = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(16, 16); t.anisotropy = 4; return t; }

  /* ---- building track ---- */
  next() {
    if (this.plan.length) return this.plan.shift(); const y = this.pos.y, wild = calm ? ['turn', 'hills'] : ['loop', 'screw', 'helix', 'turn', 'hills', 'loop']; let k; do k = wild[Math.random() * wild.length | 0]; while (k === this.lastWild || (k === 'helix' && y < 78)); this.lastWild = k; // question, thrill, then back to a good height
    if (y < 60) this.plan = ['climb', 'gate', k]; else if (y > 92) this.plan = ['drop', 'gate', k]; else this.plan = [k]; return 'gate';
  }
  grow() { while (this.base + this.P.length < this.s + 330) this.add(this.next()); while (this.segs.length && this.segs[0].b < this.s - 45) { const g = this.segs.shift(); this.scene.remove(g.o); g.o.traverse(m => { if (m.isInstancedMesh) m.dispose(); else m.geometry?.dispose(); m.material?.dispose(); }); this.P.splice(0, g.b - this.base); this.base = g.b; } }
  add(kind) {
    const d = Math.random() < .5 ? 1 : -1, room = this.pos.y - 48, p = PIECE[kind](kind === 'drop' ? clamp(room / 46, .35, 1.15) : kind === 'climb' ? clamp((104 - this.pos.y) / 52, .3, .75) : d), a = this.base + this.P.length, n = Math.round(p.len), y0 = this.yaw, q = Q(), t = Q(), f = V(0, 0, 0);
    for (let i = 0; i < n; i++) {
      const u = i / n; let pitch = p.pitch?.(u) ?? 0; const roll = p.roll?.(u) ?? 0; if (p.loop) { const k = clamp((i - 12) / (n - 24), 0, 1); pitch = 2 * PI * k; } if (p.yaw) this.yaw = y0 + p.yaw * (u - Math.sin(2 * PI * u) / (2 * PI));
      q.setFromAxisAngle(Y, this.yaw).multiply(t.setFromAxisAngle(X, pitch)).multiply(t.setFromAxisAngle(Z, roll)); this.P.push({ p: this.pos.clone(), q: q.clone() }); f.set(0, 0, -1).applyQuaternion(q); this.pos.add(f); if (p.loop) this.pos.addScaledVector(f.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), p.shift * (Math.sin(PI * u) ** 2) * 2 / n);
    }
    if (p.yaw) this.yaw = y0 + p.yaw; const b = this.base + this.P.length; this.segs.push({ a, b, kind, wild: kind !== 'gate', lift: p.lift, o: this.lay(a, b, kind) }); if (kind !== 'gate') this.string(a, b, kind);
  }
  lay(a, b, kind) { // rails, ties, supports and light hoops for one piece
    const o = new T.Group(), from = Math.max(this.base, a - 1), N = b - from, S = 5, v = V(0, 0, 0), at = i => this.P[from + i - this.base];
    for (let l = 0; l < 3; l++) {
      const pos = new Float32Array(N * S * 6), idx = []; for (let r = 0; r < 2; r++) for (let i = 0; i < N; i++) { const f = at(i); for (let j = 0; j < S; j++) { const w = j / S * PI * 2; v.set((l - 1) * GAP + (r ? .6 : -.6) + Math.cos(w) * .1, Math.sin(w) * .1, 0).applyQuaternion(f.q).add(f.p); const k = (r * N + i) * S + j; pos.set([v.x, v.y, v.z], k * 3); if (i < N - 1) { const k2 = (r * N + i) * S + (j + 1) % S; idx.push(k, k2, k + S, k2, k2 + S, k + S); } } }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setIndex(idx); const m = mesh(g, glow(LANES[l], 1.25), { cast: false, in: o }); m.frustumCulled = false;
    }
    const inst = (g, m, list) => { if (!list.length) { m.dispose(); return; } const im = new T.InstancedMesh(g, m, list.length); list.forEach((x, i) => im.setMatrixAt(i, x)); im.frustumCulled = false; o.add(im); }, M = (p, q, s) => new T.Matrix4().compose(p, q, s), ties = [], legs = [], hoops = [], I = Q();
    for (let i = 0; i < N; i++) { const f = at(i), s = from + i; if (s % 2 === 0) for (let l = 0; l < 3; l++) ties.push(M(v.set((l - 1) * GAP, -.14, 0).applyQuaternion(f.q).add(f.p).clone(), f.q, V(1.5, .1, .28))); const up = v.set(0, 1, 0).applyQuaternion(f.q).y; if (s % 14 === 0 && up > .72) for (const k of [-1, 1]) { const w = V(k * 3.1, -.3, 0).applyQuaternion(f.q).add(f.p); legs.push(M(V(w.x, w.y / 2, w.z), I, V(.22, w.y, .22))); } if (s % (kind === 'helix' || kind === 'screw' ? 11 : 1e9) === 0) hoops.push(M(v.set(0, 1.2, 0).applyQuaternion(f.q).add(f.p).clone(), f.q, V(6, 6, 6))); }
    inst(geo.box(), toon('#8f7bd6'), ties); inst(geo.cyl(1, 1, 8), toon('#5a3fb0'), legs); inst(geo.ring(.016, 40), glow(kind === 'helix' ? '#7ee04a' : '#ff4fd8', 1.8), hoops); this.scene.add(o); return o;
  }
  string(a, b, kind) { let l = Math.random() * 3 | 0; for (let s = a + 14, i = 0; s < b - 8; s += 7, i++) { if (i % 5 === 4) { l = clamp(l + (Math.random() < .5 ? -1 : 1), 0, 2); continue; } const c = fly(1.25), f = this.P[s - this.base]; c.s = s; c.l = l; c.position.copy(V((l - 1) * GAP, 1.15, 0).applyQuaternion(f.q).add(f.p)); c.quaternion.copy(f.q); this.scene.add(c); this.coins.push(c); } }
  frame(s, out) { const i = clamp(Math.floor(s) - this.base, 0, this.P.length - 2), a = this.P[i], b = this.P[i + 1], k = clamp(s - this.base - i, 0, 1); out.p.lerpVectors(a.p, b.p, k); out.q.slerpQuaternions(a.q, b.q, k); return out; }

  /* ---- playing ---- */
  gate(seg) {
    seg.asked = true; const q = this.round.ask({ min: 3, max: 3 }); if (!q) return; const s = seg.a + GATE, f = this.frame(s, { p: V(0, 0, 0), q: Q() }), g = new T.Group(); g.position.copy(f.p); g.quaternion.copy(f.q); g.s = s; g.q = q; this.lead = clamp(q.limit * .46, 2.3, 4.3);
    g.doors = q.opts.map((id, i) => { const d = new T.Group(), w = q.mode === 'W'; d.position.set((i - 1) * GAP, 1.75 + (i === 1 ? .9 : 0), 0); d.y0 = d.position.y; d.ring = mesh(geo.ring(.07), glow(LANES[i], 1.7), { s: 1.36, cast: false, in: d }); d.sign = sign(id, w, w ? 1.95 : 2.4, '#ffffff'); d.add(d.sign); d.word = id; g.add(d); return d; }); this.scene.add(g); this.rows.push(g);
  }
  go(d) { const n = clamp(this.lane + d, 0, 2); if (n !== this.lane) { this.lane = n; A.fx('swoosh'); this.lean = d; } }
  flip() { if (this.trick > 0) return; this.trick = 1.5; this.spin = 1; A.fx('jump'); this.ziki.feel('joy', .8); if (this.seg?.wild) { this.round.earn(2, this.car.position); A.fx('coin'); } }
  key(c) { if (c === 'ArrowLeft' || c === 'KeyA') this.go(-1); if (c === 'ArrowRight' || c === 'KeyD') this.go(1); if (c === 'Space' || c === 'ArrowUp' || c === 'KeyW') this.flip(); }
  down(m) { if (m.touch) return; const k = this.mouse.x; k < -.12 ? this.go(-1) : k > .12 ? this.go(1) : this.flip(); } swipe(d) { d === 'left' ? this.go(-1) : d === 'right' ? this.go(1) : d === 'up' ? this.flip() : 0; }
  fireworks(n) { const f = this.fr; for (let i = 0; i < n; i++) this.after(i * .16, () => { const c = LANES[Math.random() * 3 | 0]; this.bits.burst(V(rand(-26, 26), rand(8, 24), -rand(45, 75)).applyQuaternion(this.cq).add(this.cam.position), [c, '#ffffff', c], 46, { speed: 17, size: .7, g: 5, up: 0, life: 1.5, bright: 2.2 }); A.fx('boom'); }); }
  step(dt) {
    this.grow(); const seg = this.seg = this.segs.find(g => this.s < g.b); if (seg.kind === 'gate' && !seg.asked && this.t > .6) this.gate(seg);
    // speed: gravity on thrills, a steady readable pace before a question
    this.stun = Math.max(0, this.stun - dt); this.boost = damp(this.boost, 0, .9, dt); this.frame(this.s, this.fr); const fall = V(0, 0, -1).applyQuaternion(this.fr.q).y, open = this.rows.find(g => !g.done); let want = open ? GATE / (this.lead || 3.6) : clamp(Math.sqrt(Math.max(260, 900 + 26 * (92 - this.fr.p.y))), 24, 46) - fall * 9; if (seg.lift) want = Math.max(24, want); want = (want + this.boost * 10) * (this.stun ? .6 : 1); this.v = damp(this.v, want, open ? 3 : 1.9, dt); const s0 = this.s; this.s += this.v * dt;
    const f = this.frame(this.s, this.fr), px = this.x; this.x = damp(this.x, (this.lane - 1) * GAP, 12, dt); const vx = (this.x - px) / Math.max(dt, .001); this.trick = Math.max(0, this.trick - dt); this.spin = Math.max(0, this.spin - dt / .75); const up = V(0, 1, 0).applyQuaternion(f.q), hop = Math.min(1, Math.abs(vx) / 16) * .5 + Math.sin(this.spin * PI) * 1.5, C = this.car;
    C.position.copy(V(this.x, .12 + hop, 0).applyQuaternion(f.q)).add(f.p); C.quaternion.copy(f.q).multiply(this._t ??= Q()).multiply(Q().setFromAxisAngle(Z, -vx * .03)).multiply(Q().setFromAxisAngle(Y, this.spin * PI * 2 - vx * .02)); if (this.stun) C.position.addScaledVector(up, Math.random() * .12);
    this.flame.forEach(j => j.scale.y = .3 + this.boost * 2.2 + Math.random() * .3); this.ziki.look.copy(V(this.x, 2, -30).applyQuaternion(f.q).add(f.p)); if (seg.wild && fall < -.35 && !this.ziki.moodT) this.ziki.feel('joy', .3); if (fall < -.5 && !this.fell) { this.fell = true; A.fx('swoosh'); } if (fall > -.1) this.fell = false;
    for (const g of [...this.rows]) {
      g.doors.forEach((o, i) => { const near = i === this.lane && !g.done, far = clamp((g.s - this.s - 20) / 70, 0, 1); o.ring.rotation.z += dt * 2; o.sign.scale.setScalar(damp(o.sign.scale.x, o.pop ?? (near ? 1.1 : 1) + far * .15, 10, dt)); if (g.show === o) o.ring.scale.setScalar(1.36 + Math.sin(this.t * 14) * .14); });
      if (!g.done && this.s >= g.s) {
        g.done = true; const o = g.doors[clamp(Math.round(this.x / GAP) + 1, 0, 2)], at = o.getWorldPosition(V(0, 0, 0)); if (this.round.guess(o.word, at)) { this.boost = 1.2 + Math.min(1.4, this.round.combo * .16); this.ziki.feel('joy', 1.2); this.bits.burst(at, CONFETTI, 50, { speed: 11, size: .26, up: 4, bright: 1.5 }); this.fireworks(2 + Math.min(4, this.round.combo >> 1)); A.fx('laser'); }
        else { g.show = g.doors.find(x => x.word === g.q.id); g.show.pop = 1.5; this.stun = 1.2; this.stage.shake = 1.2; this.ziki.feel('dizzy', 1.4); A.fx('zap'); this.bits.burst(at, ['#fff07a', '#ff9a1f'], 50, { speed: 10, size: .14, bright: 2.4 }); this.round.q = null; }
      }
      if (this.s > g.s + 16) { this.scene.remove(g); this.rows.splice(this.rows.indexOf(g), 1); }
    }
    for (const c of [...this.coins]) { if (c.s - this.s > 130) continue; c.tick(this.t); if (c.s <= this.s) { if (s0 - c.s < 2 && Math.abs((c.l - 1) * GAP - this.x) < 1.25) { this.round.earn(1); A.fx('coin'); this.bits.burst(c.position, ['#ffd21f'], 6, { speed: 4, size: .12, bright: 2 }); } this.scene.remove(c); this.coins.splice(this.coins.indexOf(c), 1); } }
    // camera rides the track, a little lazily, so loops really turn the world over
    this.cq.slerp(f.q, 1 - Math.exp(-(calm ? 4 : 7.5) * dt)); const c = this.cam, back = this.frame(Math.max(this.base, this.s - 7.4), this._b ??= { p: V(0, 0, 0), q: Q() }), k = V(this.x * .55, 3.5, 0).applyQuaternion(this.cq).add(back.p); c.position.copy(k); c.up.set(0, 1, 0).applyQuaternion(this.cq); const to = this.frame(this.s + 11, this._a ??= { p: V(0, 0, 0), q: Q() }); c.lookAt(to.p.clone().add(V(this.x * .35, 1.2, 0).applyQuaternion(to.q))); this.ff = damp(this.ff ?? 62, 58 + clamp(this.v - 20, 0, 34) * .62, 3, dt); this.stage.fov = this.ff; this.stage.lens();
    if (this.stage.shake < .12 && this.v > 38) this.stage.shake = .1; const kmh = Math.round(this.v * 3.6 / 2) * 2; if (kmh !== this.kmh && (this.quiet -= dt) <= 0) { this.quiet = .12; this.kmh = kmh; this.app.hud.note(`<span class="en">${kmh}</span> קמ״ש`); }
    this.streak.forEach(b => { b.o[2] += this.v * 1.6 * dt; if (b.o[2] > 6) b.o = [rand(-11, 11), rand(-6, 9), -60]; b.position.set(...b.o).applyQuaternion(this.cq).add(f.p); b.quaternion.copy(this.cq); b.material.opacity = clamp((this.v - 32) / 30, 0, .55); });
    const cx = f.p.x, cz = f.p.z, wrap = (v, c) => v - Math.round((v - c) / 520) * 520, o = this._o ??= new T.Object3D(); this.blocks.forEach((b, i) => { o.position.set(wrap(b.x, cx), b.h / 2, wrap(b.z, cz)); o.scale.set(b.w, b.h, b.d); o.updateMatrix(); this.city.setMatrixAt(i, o.matrix); }); this.city.instanceMatrix.needsUpdate = true; this.floor.position.set(cx, 0, cz); this.gt.offset.set(cx / 40, -cz / 40);
    this.dome.position.copy(f.p); this.moon.position.set(cx - 70, 118, cz - 150); this.wheels.forEach((w, i) => { w.position.set(wrap(w.o[0], cx), 27, wrap(w.o[1], cz)); w.rotation.z += dt * .3 * (i ? -1 : 1); }); this.sun.position.copy(f.p).add(V(6, 14, 8)); this.sun.target.position.copy(f.p);
  }
};
